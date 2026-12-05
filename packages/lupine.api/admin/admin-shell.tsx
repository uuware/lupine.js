import { createSignal, onCleanup } from 'lupine.core';
import { For } from 'lupine.web';
import { createField } from 'lupine.web';
import { adminCall, AdminPage, Button, Card, createLoad } from './ui/admin-ui';

const HISTORY_KEY = 'admin-shell-history';
const QUICK = [
  'uptime',
  'df -h',
  'free -m',
  'ls -la',
  'ps aux | sort -rnk 4 | head -15',
  'du -sh * | sort -h | tail -20',
];
type Line = { text: string; kind: '' | 'step' | 'err' | 'note' };

const readHistory = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
  } catch {
    return [];
  }
};

/**
 * A shell on the server (DEV_ENABLE_SHELL=true) over the web socket of the dev service: it stays open, so the folder and
 * variables are kept, and what a program asks for can be typed. Not a terminal.
 */
const Shell = (props: { cwd: string; shell: string; posix: boolean }) => {
  const cmd = createField('');
  const [cwd, setCwd] = createSignal(props.cwd);
  const [lines, setLines] = createSignal<Line[]>([]);
  const [running, setRunning] = createSignal(false);
  const [online, setOnline] = createSignal(false);
  let history = readHistory();
  let at = -1;
  let socket: WebSocket | undefined;
  let partial = '';
  let box: HTMLElement;

  const print = (text: string, kind: Line['kind'] = '') => {
    setLines((old) => [...old, ...text.split('\n').map((t) => ({ text: t, kind }))].slice(-5000));
    setTimeout(() => box && (box.scrollTop = box.scrollHeight), 30);
  };
  const onData = (data: string) => {
    const rows = (partial + data).replace(/\r/g, '').split('\n');
    partial = rows.pop() || '';
    for (const row of rows) {
      // eslint-disable-next-line no-control-regex
      const end = /^\u0001(\d+)\u0001(.*)\u0001$/.exec(row);
      if (end) {
        // the line break before the mark
        setLines((old) => (old.length && !old[old.length - 1].text ? old.slice(0, -1) : old));
        if (end[1] !== '0') print(`[exit code ${end[1]}]`, 'err');
        setCwd(end[2]);
        setRunning(false);
      } else print(row);
    }
    // a question of a program has no line break
    if (partial && !partial.startsWith('\u0001')) {
      const text = partial;
      setTimeout(() => {
        if (partial !== text) return;
        partial = '';
        print(text);
      }, 300);
    }
  };
  const connect = () =>
    new Promise<WebSocket>((resolve, reject) => {
      if (socket?.readyState === WebSocket.OPEN) return resolve(socket);
      const s = new WebSocket(`${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/debug/client`);
      socket = s;
      s.onopen = () => {
        setOnline(true);
        setCwd(props.cwd);
        resolve(s);
      };
      s.onmessage = (m) => {
        const text = m.data.toString();
        // messages of the dev service for pages that reload themselves
        if (/^\{"message":"(flag|Refresh)"/.test(text)) return;
        if (text.startsWith('{"message":"shell-error"')) return print(JSON.parse(text).error, 'err');
        onData(text);
      };
      s.onclose = () => {
        setOnline(false);
        setRunning(false);
        print('Connection closed', 'note');
        reject(new Error('Connection failed'));
      };
    });
  onCleanup(() => socket && ((socket.onclose = null), socket.close()));

  const run = async (text: string) => {
    if (text === 'clear' && !running()) return setLines([]);
    if (!text.trim() && !running()) return;
    cmd.set('');
    at = -1;
    try {
      const s = await connect();
      if (running()) {
        print(text, 'note');
        return s.send(JSON.stringify({ message: 'shell', cmd: text }));
      }
      history = [text, ...history.filter((h) => h !== text)].slice(0, 100);
      localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
      print(`${cwd()} $ ${text}`, 'step');
      if (props.posix) setRunning(true);
      s.send(JSON.stringify({ message: 'shell', cmd: text, mark: true }));
    } catch (e: any) {
      print(e.message, 'err');
    }
  };
  const stop = () => {
    socket?.send(JSON.stringify({ message: 'shell-stop' }));
    setRunning(false);
    setCwd(props.cwd);
    print('[stopped, the next command starts a new shell]', 'err');
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Enter') return run(cmd());
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    at = Math.max(-1, Math.min(history.length - 1, at + (e.key === 'ArrowUp' ? 1 : -1)));
    cmd.set(at >= 0 ? history[at] : '');
  };

  return (
    <Card
      title='Shell'
      actions={
        <>
          <span class={() => 'adm-dot ' + (running() ? 'warn' : online() ? 'ok' : '')}></span>
          <span class='adm-muted'>{props.shell}</span>
          <Button onClick={() => setLines([])}>Clear</Button>
        </>
      }
    >
      <div class='adm-chips adm-row'>
        {QUICK.map((q) => (
          <button type='button' class='adm-chip click adm-mono adm-small' disabled={running} onClick={() => run(q)}>
            {q}
          </button>
        ))}
      </div>
      <div ref={(el: any) => (box = el)} class='adm-log' style={{ height: '56vh' }}>
        <For
          each={lines}
          fallback={
            <div class='note'>Commands run on the server. Arrow up and down: history; clear: empties this.</div>
          }
        >
          {(l) => <div class={l.kind}>{l.text || ' '}</div>}
        </For>
      </div>
      <div class='adm-row'>
        <span class='adm-mono adm-muted adm-small'>{() => (running() ? 'input' : cwd()) + ' $'}</span>
        <input
          class='adm-input adm-mono adm-grow'
          autocomplete='off'
          spellcheck={false}
          {...cmd.input}
          onKeyDown={onKeyDown}
        />
        <Button kind='primary' onClick={() => run(cmd())}>
          {() => (running() ? 'Send' : 'Run')}
        </Button>
        <Button kind='danger' icon='stop' disabled={() => !running()} onClick={stop}>
          Stop
        </Button>
      </div>
    </Card>
  );
};

export const AdminShellPage = () => {
  const data = createLoad(() => adminCall('/server/shell'));
  return (
    <AdminPage>
      {() =>
        data() &&
        (data().enabled ? (
          <Shell cwd={data().cwd} shell={data().shell} posix={data().posix} />
        ) : (
          <Card title='Shell'>
            <p class='adm-hint'>The shell is off. To use it, add this to the .env file of the server and restart it:</p>
            <pre class='adm-log'>DEV_ENABLE_SHELL=true</pre>
          </Card>
        ))
      }
    </AdminPage>
  );
};
