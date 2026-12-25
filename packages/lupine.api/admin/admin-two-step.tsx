import { createField } from 'lupine.web';
import { encodeQR } from 'lupine.native.components/qrcode';
import { adminCall, AdminPage, attempt, Button, Card, confirmSheet, copyText, createLoad, Field, Notice, openDialog, promptSheet, toast, when } from './ui/admin-ui';

/** a QR code as SVG (dark on white, as scanners want it) */
const QrSvg = (p: { text: string; size?: number }) => {
  const q = encodeQR(p.text, { ecLevel: 'M' });
  const m = 4;
  const n = q.size + m * 2;
  let d = '';
  for (let y = 0; y < q.size; y++) for (let x = 0; x < q.size; x++) if (q.modules[y * q.size + x]) d += `M${x + m} ${y + m}h1v1h-1z`;
  return (
    <svg xmlns='http://www.w3.org/2000/svg' viewBox={`0 0 ${n} ${n}`} width={p.size || 200} height={p.size || 200} shape-rendering='crispEdges'>
      <rect width={n} height={n} fill='#ffffff' />
      <path d={d} fill='#000000' />
    </svg>
  );
};

const showBackupCodes = (codes: string[]) => {
  let copied = false;
  openDialog({
    title: 'Backup codes',
    canClose: async () => copied || (await confirmSheet("You have not copied the backup codes, and they can't be shown again.", 'Close')),
    content: () => (
      <div>
        <Notice>Keep these codes where you keep passwords. Each one signs you in once without the phone.</Notice>
        <pre class='adm-mono' style={{ fontSize: '15px', lineHeight: '1.8', columns: 2 }}>{codes.join('\n')}</pre>
      </div>
    ),
    footer: (close) => (
      <>
        <Button kind='primary' icon='copy' onClick={async () => (copied = await copyText(codes.join('\n')))}>
          Copy
        </Button>
        <Button
          onClick={() => {
            copied = true;
            close();
          }}
        >
          I have kept them
        </Button>
      </>
    ),
  });
};

const openSetup = async (onDone: () => void) => {
  let started: { secret: string; url: string };
  try {
    started = await adminCall('/two-step/start');
  } catch (e) {
    await attempt(() => Promise.reject(e));
    return;
  }
  const code = createField('');
  openDialog({
    title: 'Two-step sign-in',
    content: () => (
      <div>
        <p class='adm-hint'>
          Scan it with an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password …), then type the
          code that the app shows.
        </p>
        <div style={{ textAlign: 'center', margin: '12px 0' }}>
          <QrSvg text={started.url} size={220} />
        </div>
        <Field label='Or type the key into the app'>
          <input class='adm-input adm-mono' readonly={true} value={started.secret.replace(/(.{4})/g, '$1 ').trim()} onFocus={(e: any) => e.target.select()} />
        </Field>
        <Field label='The code of the app'>
          <input class='adm-input adm-mono' inputMode='numeric' autocomplete='one-time-code' maxLength={6} autofocus {...code.input} />
        </Field>
      </div>
    ),
    footer: (close) => (
      <Button
        kind='primary'
        disabled={() => !/^\d{6}$/.test(code().trim())}
        onClick={() =>
          attempt(async () => {
            const r = await adminCall('/two-step/confirm', { code: code().trim() });
            close();
            onDone();
            showBackupCodes(r.backupCodes || []);
          })
        }
      >
        Turn on
      </Button>
    ),
  });
};

/** each admin turns on their own: a code of an authenticator app after the password */
export const AdminTwoStepPage = () => {
  const data = createLoad(() => adminCall('/two-step/status'));
  const endOthers = async () => {
    if (!(await confirmSheet('Sign out the other devices?', 'Sign out'))) return;
    if (await attempt(async () => (await adminCall('/two-step/end-others', {}), true))) toast('Done');
  };
  const onOff = async () => {
    const code = await promptSheet('A code of the app (or a backup code) to turn it off');
    if (!code) return;
    await attempt(() => adminCall('/two-step/off', { code }));
    data.reload();
  };
  return (
    <AdminPage>
      <Card
        title='Two-step sign-in'
        actions={() =>
          data()?.on ? (
            data()?.fromEnv ? null : (
              <Button kind='ghost' onClick={onOff}>
                Turn off
              </Button>
            )
          ) : data() ? (
            <Button kind='primary' icon='key' onClick={() => openSetup(data.reload)}>
              Turn on
            </Button>
          ) : null
        }
      >
        <p class='adm-hint'>
          After the password, a code of an authenticator app on your phone: someone who learns the password can't sign in
          without the phone.
        </p>
        {() =>
          data.error() ? (
            <Notice kind='err'>{data.error()}</Notice>
          ) : !data() ? null : data()!.on ? (
            <div>
              <p>
                <span class='adm-tag ok'>On</span> {data()!.since ? 'since ' + when(data()!.since) : ''}
              </p>
              {data()!.fromEnv ? (
                <p class='adm-hint'>Its key is in the .env of the server (DEV_ADMIN_TOTP).</p>
              ) : (
                <p class='adm-hint'>Backup codes left: {data()!.backupsLeft}</p>
              )}
            </div>
          ) : (
            <p>
              <span class='adm-tag'>Off</span>
            </p>
          )
        }
      </Card>
      <Card
        title='Other devices'
        actions={() => (
          <Button kind='ghost' onClick={endOthers}>
            Sign out the other devices
          </Button>
        )}
      >
        <p class='adm-hint'>
          Ends your sign-ins in all other browsers, also those of a cookie that somebody copied. You stay signed in here.
          Changing the two-step sign-in does the same.
        </p>
      </Card>
    </AdminPage>
  );
};
