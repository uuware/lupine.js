import { createSignal } from 'lupine.core';
import { Show } from 'lupine.web';
import { createField } from 'lupine.web';
import { adminCall, AdminPage, attempt, Button, Card, confirmSheet, createLoad } from './ui/admin-ui';

export const CreateTablesPage = () => {
  const [result, setResult] = createSignal('');
  const onClick = async () => {
    if (!(await confirmSheet('Run the install script of this app?\nIt creates the tables.', 'Start'))) return;
    await attempt(async () => setResult(JSON.stringify((await adminCall('/db/install')).result, null, 4)));
  };
  return (
    <AdminPage>
      <Card
        title='Create tables'
        actions={
          <Button kind='primary' onClick={onClick}>
            Start
          </Button>
        }
      >
        <p class='adm-hint'>
          Runs resources/install.&lt;database&gt;.sql of the data folder: for a new database, or after all tables were
          dropped.
        </p>
        <Show when={result}>
          <pre class='adm-log'>{result}</pre>
        </Show>
      </Card>
    </AdminPage>
  );
};

const HISTORY_KEY = 'admin-sql-history';
const readHistory = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
  } catch {
    return [];
  }
};
const isRead = (sql: string) => /^\s*(select|show|describe|desc|explain|with|pragma)\b/i.test(sql);

/** the result of a statement: rows as a table, everything else as JSON */
const SqlResult = ({ result }: { result: any }) => {
  const rows = Array.isArray(result) ? result : [];
  if (!rows.length || typeof rows[0] !== 'object') return <pre class='adm-log'>{JSON.stringify(result, null, 4)}</pre>;
  const columns = Object.keys(rows[0]);
  return (
    <div>
      <div class='adm-hint'>{`${rows.length} rows${rows.length > 1000 ? ', the first 1000 are shown' : ''}`}</div>
      <div class='adm-table-wrap'>
        <table class='adm-table'>
          <thead>
            <tr>
              {columns.map((c) => (
                <th>{c}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, 1000).map((r) => (
              <tr>
                {columns.map((c) => (
                  <td title={String(r[c] ?? '')}>
                    {r[c] === null ? (
                      <i class='adm-muted'>null</i>
                    ) : typeof r[c] === 'object' ? (
                      JSON.stringify(r[c])
                    ) : (
                      String(r[c])
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export const RunSqlPage = () => {
  const sql = createField("SELECT 'Hello world'");
  const [result, setResult] = createSignal<{ value?: any; error?: string; ms?: number } | null>(null);
  const [history, setHistory] = createSignal(readHistory());
  const run = async () => {
    const text = sql().trim();
    if (!text || (!isRead(text) && !(await confirmSheet('This changes the database:\n' + text.slice(0, 300), 'Run'))))
      return;
    const next = [text, ...history().filter((h) => h !== text)].slice(0, 30);
    localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
    setHistory(next);
    setResult({ value: 'Running...' });
    const start = performance.now();
    try {
      const json = await adminCall('/db/run-sql', { sql: text });
      setResult({ value: json.result, ms: Math.round(performance.now() - start) });
    } catch (e: any) {
      setResult({ error: e.message });
    }
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) run();
  };
  return (
    <AdminPage>
      <Card
        title='Run SQL'
        actions={
          <>
            <select
              class='adm-input'
              style={{ width: '160px' }}
              onChange={(e: any) => e.target.value && sql.set(e.target.value)}
            >
              <option value=''>History ...</option>
              {() => history().map((h) => <option value={h}>{h.slice(0, 80)}</option>)}
            </select>
            <Button kind='primary' icon='play' title='Ctrl + Enter' onClick={run}>
              Run
            </Button>
          </>
        }
      >
        <textarea
          class='adm-input adm-mono'
          style={{ height: '160px' }}
          spellcheck={false}
          {...sql.input}
          onKeyDown={onKeyDown}
        ></textarea>
        <div class='adm-row'>
          {() =>
            result() &&
            (result()!.error ? (
              <div class='adm-notice err adm-grow'>{result()!.error}</div>
            ) : (
              <div style={{ width: '100%' }}>
                <SqlResult result={result()!.value} />
                {result()!.ms !== undefined && <div class='adm-muted adm-small'>{result()!.ms + ' ms'}</div>}
              </div>
            ))
          }
        </div>
      </Card>
    </AdminPage>
  );
};
