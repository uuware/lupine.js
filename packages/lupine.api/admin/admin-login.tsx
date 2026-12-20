import { CssProps, PageProps, refreshPage } from 'lupine.web';
import { createField } from 'lupine.web';
import { adminCss } from './admin-css';
import { adminFrameHelper } from './admin-frame-helper';
import { adminText } from './ui/admin-lang';
import { Field, promptSheet, toastError } from './ui/admin-ui';
import { bindAdminUiCss } from './ui/admin-ui-css';

const fetchLogin = async (props: PageProps, username: string, password: string, code?: string) => {
  const data = await props.renderPageFunctions.fetchData('/api/admin/auth', {
    u: username,
    p: password,
    ...(code ? { c: code } : {}),
  });
  return data.json;
};

const AdminLogin = (props: PageProps) => {
  bindAdminUiCss();
  const username = createField('');
  const password = createField('');
  const onLogin = async (e: Event) => {
    e.preventDefault();
    let auth = await fetchLogin(props, username(), password());
    // two-step sign-in: the code of the authenticator app (or a backup code); again after a wrong one
    while (auth && (auth.code === 'two_step' || auth.code === 'wrong_code')) {
      const code = await promptSheet(auth.code === 'wrong_code' ? 'The code is wrong. The code of the authenticator app' : 'The code of the authenticator app');
      if (!code) return;
      auth = await fetchLogin(props, username(), password(), code);
    }
    if (!auth || auth.status !== 'ok') {
      toastError((auth && auth.message) || 'Login failed');
      return;
    }
    if (auth.devLogin || (await adminFrameHelper.getAppAdminHookCheckLogin()?.(auth))) {
      await refreshPage(adminFrameHelper.getBase());
    }
  };
  const css: CssProps = {
    ...adminCss,
    width: '100%',
    minHeight: '100%',
    overflowY: 'auto',
    backgroundColor: 'var(--adm-back)',
    '.&-box': { width: '380px', maxWidth: 'calc(100% - 32px)', margin: '12vh auto 16px', padding: '28px' },
    '.adm-card-title': { fontSize: '20px', marginBottom: '16px' },
    '.adm-btn': { width: '100%', height: '40px' },
  };
  return (
    <div css={css} class='adm admin-login'>
      <form class='&-box adm-card' onSubmit={onLogin}>
        <h1 class='adm-card-title'>{adminFrameHelper.getConsoleTitle()}</h1>
        <Field label={adminText('Username')}>
          <input class='adm-input' type='text' name='username' autocomplete='username' autofocus {...username.input} />
        </Field>
        <Field label={adminText('Password')}>
          <input
            class='adm-input'
            type='password'
            name='password'
            autocomplete='current-password'
            {...password.input}
          />
        </Field>
        <button class='adm-btn primary' type='submit'>
          {adminText('Login')}
        </button>
      </form>
    </div>
  );
};

export const AdminLoginPage = async (props: PageProps) => <AdminLogin {...props} />;
