import { createSignal } from 'lupine.core';
import { For, Show } from 'lupine.web';
import { ActionMenu, adminCall, AdminPage, attempt, Button, Card, confirmSheet, createLoad, Field, LupineStateHint, openDialog, Table, toast, toastError, when } from './ui/admin-ui';
import { tookText } from './admin-site-backup';

type When = { every?: number; at?: string[]; days?: number[]; monthDays?: number[]; tz?: string };
type Run = {
  id: string;
  job: string;
  slot: string;
  by: string;
  at: string;
  end?: string;
  ms?: number;
  status: 'running' | 'ok' | 'failed' | 'skipped';
  error?: string;
  note?: string;
};
type Job = {
  name: string;
  label: string;
  when: When;
  codeWhen: When;
  changed: boolean;
  paused: boolean;
  next: string | null;
  running: boolean;
  last?: Run;
  timeout: number;
  catchUp: boolean;
};

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** { every: 15 } → every 15 min; { at: ['03:30'], days: [1] } → 03:30 · Mon */
export const whenText = (w: When) => {
  const parts = [w.every ? `every ${w.every} min` : (w.at || []).join(', ')];
  if (w.days?.length) parts.push(w.days.map((d) => DAYS[d]).join(' '));
  if (w.monthDays?.length) parts.push('days ' + w.monthDays.map((d) => (d === -1 ? 'last' : d)).join(', '));
  if (w.tz) parts.push(w.tz);
  return parts.join(' · ');
};
const runText = (r?: Run) =>
  !r
    ? '-'
    : `${r.status}${r.ms !== undefined ? ' · ' + tookText(r.ms) : ''}${r.error ? ' · ' + r.error : r.note ? ' · ' + r.note : ''}`;

const openRuns = (job: Job) => {
  const runs = createLoad<{ runs: Run[] }>(() => adminCall('/jobs/runs', { name: job.name }));
  openDialog({
    title: 'Runs of ' + job.label,
    width: '820px',
    content: () => (
      <Table
        columns={[
          { title: 'Started', cell: (r: Run) => when(r.at) },
          { title: 'Due', cell: (r) => (r.slot.startsWith('now:') ? 'by hand' : r.slot.replace('T', ' ')) },
          { title: 'By', cell: (r) => r.by },
          { title: 'State', cell: (r) => r.status },
          { title: 'Took', cell: (r) => (r.ms !== undefined ? tookText(r.ms) : '') },
          { title: 'Result', cell: (r) => r.error || r.note || '' },
        ]}
        rows={() => runs()?.runs || []}
        empty={() => runs.error() || (runs() ? 'No runs kept (jobs of every minute keep only those that did something or failed)' : 'Loading …')}
      />
    ),
  });
};

const editWhen = (job: Job, done: () => void) => {
  const w = job.when;
  const [kind, setKind] = createSignal<'every' | 'at'>(w.every ? 'every' : 'at');
  const [every, setEvery] = createSignal(String(w.every || 60));
  const [at, setAt] = createSignal((w.at || ['03:30']).join(', '));
  const [days, setDays] = createSignal<number[]>(w.days || []);
  const [monthDays, setMonthDays] = createSignal((w.monthDays || []).join(', '));
  const [tz, setTz] = createSignal(w.tz || '');
  const browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  openDialog({
    title: 'The time of ' + job.label,
    width: '620px',
    content: () => (
      <div>
        <p class='adm-hint'>{`The code says: ${whenText(job.codeWhen)}. "Back to the code's time" undoes this.`}</p>
        <div class='adm-row' style={{ gap: '16px' }}>
          <label class='adm-check'>
            <input type='radio' name='job-kind' checked={() => kind() === 'every'} onChange={() => setKind('every')} /> every … minutes
          </label>
          <label class='adm-check'>
            <input type='radio' name='job-kind' checked={() => kind() === 'at'} onChange={() => setKind('at')} /> at times of the day
          </label>
        </div>
        <Show when={() => kind() === 'every'}>
          <Field label='Minutes (from midnight: 15 → :00 :15 :30 :45)'>
            <input class='adm-input' type='number' min='1' max='1440' value={every} onChange={(e: any) => setEvery(e.target.value)} />
          </Field>
        </Show>
        <Show when={() => kind() === 'at'}>
          <Field label='Times (HH:MM, more with commas)'>
            <input class='adm-input' value={at} onChange={(e: any) => setAt(e.target.value)} />
          </Field>
        </Show>
        <div class='adm-row' style={{ flexWrap: 'wrap', gap: '10px', margin: '8px 0' }}>
          <span class='adm-muted'>Days of the week (none: all)</span>
          <For each={DAYS}>
            {(d: string, i: () => number) => (
              <label class='adm-check'>
                <input
                  type='checkbox'
                  checked={() => days().includes(i())}
                  onChange={(e: any) => setDays(e.target.checked ? [...days(), i()].sort() : days().filter((x) => x !== i()))}
                />{' '}
                {d}
              </label>
            )}
          </For>
        </div>
        <Field label='Days of the month (1–31, -1 = the last; none: all)'>
          <input class='adm-input' value={monthDays} placeholder='1, 15, -1' onChange={(e: any) => setMonthDays(e.target.value)} />
        </Field>
        <div class='adm-row' style={{ alignItems: 'flex-end', gap: '8px' }}>
          <Field label='Time zone'>
            <input class='adm-input' value={tz} onChange={(e: any) => setTz(e.target.value.trim())} />
          </Field>
          <Show when={() => tz() !== browserTz}>
            <Button kind='ghost' onClick={() => setTz(browserTz)}>
              {`Use ${browserTz}`}
            </Button>
          </Show>
        </div>
      </div>
    ),
    footer: (close) => (
      <Button
        kind='primary'
        onClick={() =>
          attempt(async () => {
            const list = monthDays()
              .split(/[\s,]+/)
              .filter(Boolean)
              .map(Number);
            const value: When = kind() === 'every' ? { every: Number(every()) } : { at: at().split(/[\s,]+/).filter(Boolean) };
            if (days().length && days().length < 7) value.days = days();
            if (list.length) value.monthDays = list;
            if (tz()) value.tz = tz();
            await adminCall('/jobs/when', { name: job.name, when: value });
            close();
            toast('Saved');
            done();
          })
        }
      >
        Save
      </Button>
    ),
  });
};

/** Admin › Jobs: what runs at times (the code's jobs, the CMS's), the last result; run now, pause, another time. */
export const AdminJobsPage = () => {
  const data = createLoad<{ jobs: Job[] }>(() => adminCall('/jobs/list'));
  const [busy, setBusy] = createSignal('');
  const runNow = async (job: Job) => {
    if (!(await confirmSheet(`Run ${job.label} now?`, 'Run'))) return;
    setBusy(job.name);
    await attempt(async () => {
      const { run } = await adminCall('/jobs/run', { name: job.name, wait: true });
      run.status === 'ok' ? toast(`${job.label}: ok${run.note ? ' · ' + run.note : ''}`) : toastError(runText(run));
    });
    setBusy('');
    data.reload();
  };
  const pause = (job: Job, paused: boolean) =>
    attempt(async () => {
      await adminCall('/jobs/pause', { name: job.name, paused });
      data.reload();
    });
  const reset = async (job: Job) => {
    if (!(await confirmSheet(`Back to the time and state the code gives ${job.label}?\n${whenText(job.codeWhen)}`))) return;
    await attempt(() => adminCall('/jobs/reset', { name: job.name }));
    data.reload();
  };
  return (
    <AdminPage>
      <Card title='Jobs' actions={<Button icon='refresh' kind='ghost' small title='Refresh' onClick={data.reload} />}>
        <p class='adm-hint'>
          What runs at times: the jobs of the code (defineJob), the backup of the site, the CMS (flows).
          Each time runs on one server only; a time missed while no server ran is not made up. A time set here wins
          over the code's until "Back to the code's time".
        </p>
        <Table
          columns={[
            {
              title: 'Job',
              cell: (j: Job) => (
                <div>
                  <div>{j.label}</div>
                  <div class='adm-muted'>{j.name}</div>
                </div>
              ),
            },
            { title: 'When', cell: (j) => whenText(j.when) + (j.changed ? ' (changed)' : '') },
            { title: 'Next', cell: (j) => (j.paused ? 'paused' : j.running ? 'running …' : when(j.next)) },
            { title: 'Last', cell: (j) => (j.last ? `${when(j.last.at)} · ${runText(j.last)}` : '-') },
            {
              title: '',
              class: 'act',
              cell: (j) => (
                <div class='adm-row tight' style={{ flexWrap: 'nowrap' }}>
                  <Button disabled={() => !!busy() || j.running} onClick={() => runNow(j)}>
                    {() => (busy() === j.name ? 'Running …' : 'Run now')}
                  </Button>
                  <ActionMenu
                    label='More'
                    items={[j.paused ? 'Resume' : 'Pause', 'Time ...', 'Runs ...', ...(j.changed ? ["Back to the code's time"] : [])]}
                    onSelect={(v) => {
                      if (v === 'Resume' || v === 'Pause') pause(j, v === 'Pause');
                      else if (v === 'Time ...') editWhen(j, data.reload);
                      else if (v === 'Runs ...') openRuns(j);
                      else reset(j);
                    }}
                  />
                </div>
              ),
            },
          ]}
          rows={() => data()?.jobs || []}
          empty={() => data.error() || (data() ? 'No jobs' : 'Loading …')}
        />
      </Card>
      <LupineStateHint feature='Scheduled jobs (claims, locks, custom times, pause state, and run history)' />
    </AdminPage>
  );
};
