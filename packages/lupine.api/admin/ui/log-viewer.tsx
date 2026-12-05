import { createEffect, createMemo, createSignal, onCleanup, onMount } from 'lupine.core';
import { For } from 'lupine.web';
import { createField } from 'lupine.web';
import { Button, bytes, toastError } from './admin-ui';

export type LogFile = { name: string; size: number };
export type LogChunk = { content: string; offset: number; size: number; fileId: string; rotated: boolean };
export type LogSource = {
  label: string;
  files: () => Promise<LogFile[]>;
  /** what came after `offset` (-1: the end of the file) */
  tail: (name: string, offset: number, fileId: string) => Promise<LogChunk>;
  download?: (name: string) => void;
};

const MAX_LINES = 20000;
const SHOWN_LINES = 3000;
const LEVELS = ['all', 'info', 'warn', 'error'];
const levelOf = (line: string) =>
  /\b(ERROR|FATAL)\b/i.test(line) ? 3 : /\bWARN(ING)?\b/i.test(line) ? 2 : /\bDEBUG\b/i.test(line) ? 0 : 1;
const CLASSES = ['debug', '', 'warn', 'err'];
type Line = { text: string; level: number };

/** A log file as it grows: asks every second, follows rotations; filter by level and text, pause, wrap. */
export const LogViewer = (props: { source: LogSource; height?: string; onClose?: () => void }) => {
  const { source } = props;
  const [files, setFiles] = createSignal<LogFile[]>([]);
  const name = createField('');
  const [lines, setLines] = createSignal<Line[]>([]);
  const [paused, setPaused] = createSignal(false);
  const follow = createField(true);
  const wrap = createField(true);
  const level = createField('all');
  const filter = createField('');
  const [state, setState] = createSignal({ dot: '', text: 'Connecting ...', size: 0 });
  let box: HTMLElement;
  let pos = { offset: -1, fileId: '', partial: '' };
  let busy = false;
  let gone = false;

  const loadFiles = async () => {
    try {
      const list = await source.files();
      setFiles(list);
      if (!list.some((f) => f.name === name()))
        select(list.find((f) => f.name === 'log-0.log')?.name || list[0]?.name || '');
    } catch (e: any) {
      toastError(e);
      setState({ dot: 'err', text: e.message, size: 0 });
    }
  };
  const select = (file: string) => {
    name.set(file);
    pos = { offset: -1, fileId: '', partial: '' };
    setLines([]);
    poll();
  };
  const poll = async () => {
    const file = name();
    if (!file || paused() || busy || gone) return;
    busy = true;
    try {
      const r = await source.tail(file, pos.offset, pos.fileId);
      if (gone || file !== name()) return;
      // eslint-disable-next-line no-control-regex
      const rows = (pos.partial + r.content).replace(/\u001b\[[0-9;]*m/g, '').split('\n');
      pos = { offset: r.offset, fileId: r.fileId, partial: rows.pop() || '' };
      if (r.rotated) rows.unshift('-------- log rotated --------');
      if (rows.length)
        setLines((old) => [...old, ...rows.map((text) => ({ text, level: levelOf(text) }))].slice(-MAX_LINES));
      setState({ dot: 'ok', text: 'live', size: r.size });
    } catch (e: any) {
      if (!gone) setState({ dot: 'err', text: e.message, size: 0 });
    } finally {
      busy = false;
      // another file was chosen meanwhile
      if (file !== name()) poll();
    }
  };
  onMount(() => {
    loadFiles();
    const timer = setInterval(poll, 1000);
    onCleanup(() => {
      gone = true;
      clearInterval(timer);
    });
  });

  const shown = createMemo(() => {
    const min = LEVELS.indexOf(level());
    const text = filter().trim().toLowerCase();
    const out: Line[] = [];
    const all = lines();
    for (let i = all.length - 1; i >= 0 && out.length < SHOWN_LINES; i--) {
      if ((min <= 0 || all[i].level >= min) && (!text || all[i].text.toLowerCase().includes(text))) out.push(all[i]);
    }
    return out.reverse();
  });
  createEffect(() => {
    shown();
    if (follow()) setTimeout(() => box && (box.scrollTop = box.scrollHeight), 30);
  });

  return (
    <div>
      <div class='adm-row'>
        <span class={() => 'adm-dot ' + (paused() ? 'warn' : state().dot)}></span>
        <b>{source.label}</b>
        <select class='adm-input' value={name} onChange={(e: any) => select(e.target.value)}>
          <For each={files}>
            {(f) => <option value={f.name} selected={f.name === name()}>{`${f.name} (${bytes(f.size)})`}</option>}
          </For>
        </select>
        <Button icon='refresh' kind='ghost' small title='Reload the list' onClick={loadFiles} />
        <select class='adm-input' title='Level' {...level.input} onChange={level.input.onInput}>
          {LEVELS.map((l) => (
            <option value={l}>{l === 'all' ? 'all levels' : l + ' +'}</option>
          ))}
        </select>
        <input class='adm-input' placeholder='Filter ...' style={{ width: '150px' }} {...filter.input} />
        <span class='adm-grow'></span>
        <label class='adm-check'>
          <input type='checkbox' {...follow.check} /> follow
        </label>
        <label class='adm-check'>
          <input type='checkbox' {...wrap.check} /> wrap
        </label>
        <Button onClick={() => setPaused(!paused())}>{() => (paused() ? 'Resume' : 'Pause')}</Button>
        <Button onClick={() => setLines([])}>Clear</Button>
        {source.download && (
          <Button icon='download' title='Download' onClick={() => name() && source.download!(name())} />
        )}
        {props.onClose && <Button onClick={props.onClose}>Close</Button>}
      </div>
      <div
        ref={(el: any) => (box = el)}
        class={() => 'adm-log' + (wrap() ? '' : ' nowrap')}
        style={{ height: props.height || '62vh' }}
        onWheel={(e: WheelEvent) => e.deltaY < 0 && follow.set(false)}
      >
        <For
          each={shown}
          fallback={
            <div class='note'>{() => (lines().length ? 'No line matches the filter.' : 'Waiting for lines ...')}</div>
          }
        >
          {(line) => <div class={CLASSES[line.level]}>{line.text || ' '}</div>}
        </For>
      </div>
      <div class='adm-row adm-muted adm-small'>
        <span>{() => (paused() ? 'paused' : state().text)}</span>
        <span class='adm-grow'></span>
        <span>{() => `${lines().length} lines (${shown().length} shown) · file ${bytes(state().size)}`}</span>
      </div>
    </div>
  );
};
