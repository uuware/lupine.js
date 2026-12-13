// A conversation: bubbles in a list that stays at the bottom, and what a chat with an assistant needs besides (a text
// that grows while it comes, its thinking, the tools it calls, suggestions, a field to write in).
import { Child, For, Handle, measureText, MaybeSignal, pickFiles, pickImages, Platform, ScrollView, Show, Spinner, Style, Text, TextInput, View, ViewStyle } from 'lupine.native.core';
import { Accessor, createEffect, createMemo, createSignal, onCleanup, untrack } from 'lupine.core';
import * as icons from 'lupine.core/icons';
import { Tag } from './display';
import { t, tr } from './i18n';
import { Icon, IconName } from './icons';
import { onKey } from './keys';
import { Collapse } from './lists';
import { Markdown, RichTextProps } from './markdown';
import { formatDate } from './pickers';
import { col, theme } from './theme';
import { Avatar, Str, val } from './ui';
import { fileName, isImageFile } from './upload';

// ---- what is worked out (chat.test.ts)

const two = (n: number) => String(n).padStart(2, '0');
/** 09:05 */
export const clockTime = (time: number) => {
  const d = new Date(time);
  return `${two(d.getHours())}:${two(d.getMinutes())}`;
};
const midnight = (time: number) => {
  const d = new Date(time);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
};
/** 0 today, 1 yesterday ... (days of the calendar, here) */
export const daysAgo = (time: number, now = Date.now()) => Math.round((midnight(now) - midnight(time)) / 86400000);
/** Today, Yesterday, or the date */
export const dayLabel = (time: number, now = Date.now()) => {
  const ago = daysAgo(time, now);
  return ago === 0 ? t('ln.today', 'Today') : ago === 1 ? t('ln.yesterday', 'Yesterday') : formatDate(new Date(time));
};

export interface GroupInfo {
  /** the first and the last of messages of one sender close to each other */
  first: boolean;
  last: boolean;
  /** a new day begins with it: the time of its day */
  day: number | null;
}
/** Where each message is: groups of one sender within `gap` milliseconds, and the days. */
export const chatGroups = (messages: readonly { mine?: boolean; name?: string; time?: number; plain?: boolean }[], gap = 5 * 60000): GroupInfo[] => {
  const together = (a: (typeof messages)[number], b: (typeof messages)[number]) =>
    !!a.mine === !!b.mine && a.name === b.name && !a.plain && !b.plain && (a.time === undefined || b.time === undefined || (b.time - a.time <= gap && midnight(a.time) === midnight(b.time)));
  return messages.map((m, i) => {
    const before = messages[i - 1];
    const after = messages[i + 1];
    const day = m.time !== undefined && (!before || before.time === undefined || midnight(before.time) !== midnight(m.time)) ? midnight(m.time) : null;
    return { first: !before || day !== null || !together(before, m), last: !after || (after.time !== undefined && m.time !== undefined && midnight(after.time) !== midnight(m.time)) || !together(m, after), day };
  });
};

/**
 * Markdown in parts that don't change any more as text is added at the end: blocks between empty lines (not in code).
 * Only the last part is drawn again while a text streams in.
 */
export const streamChunks = (text: string): string[] => {
  const lines = text.split('\n');
  const chunks: string[] = [];
  let current: string[] = [];
  let fence = '';
  lines.forEach((line, i) => {
    const complete = i < lines.length - 1;
    const mark = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (complete && mark && (!fence || (mark[0] === fence[0] && mark.length >= fence.length && !line.trim().slice(mark.length).trim()))) fence = fence ? '' : mark;
    if (!fence && complete && !line.trim()) {
      if (current.some((l) => l.trim())) chunks.push(current.join('\n'));
      current = [];
    } else current.push(line);
  });
  chunks.push(current.join('\n'));
  return chunks;
};

/** How many lines a text takes in a field this wide (words that fit on a line stay on it). */
export const countLines = (text: string, width: number, measure: (s: string) => number) => {
  if (width <= 0) return 1;
  let lines = 0;
  for (const paragraph of text.split('\n')) {
    let used = 0;
    lines++;
    for (const word of paragraph.split(/(?<=\s)/)) {
      const w = measure(word);
      if (used > 0 && used + measure(word.trimEnd()) > width) {
        lines++;
        used = 0;
      }
      // a word longer than a line
      if (w > width) {
        lines += Math.ceil(w / width) - 1;
        used = w % width;
      } else used += w;
    }
  }
  return lines;
};

/** a single new line typed (Enter) into a text: the text without it; otherwise null */
export const typedNewline = (before: string, after: string): string | null => {
  if (after.length !== before.length + 1) return null;
  let i = 0;
  while (i < before.length && before[i] === after[i]) i++;
  return after[i] === '\n' && after.slice(i + 1) === before.slice(i) ? before : null;
};

/** an object as indented JSON, a text as it is */
export const formatJson = (value: unknown): string => {
  if (value === undefined) return '';
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value, null, 2) ?? String(value);
  } catch {
    return String(value);
  }
};

// ---- a message

export type MessageStatus = 'sending' | 'sent' | 'read' | 'failed';
export interface ChatMessage {
  id: string | number;
  /** on the right, in the color of the theme */
  mine?: boolean;
  name?: string;
  /** a picture (a path or an address); without: the initials of the name */
  avatar?: string;
  text?: MaybeSignal<string>;
  /** the text is Markdown */
  markdown?: boolean;
  /** anything, under the text (or instead of it) */
  content?: () => Child;
  /** milliseconds, as Date.now() */
  time?: number;
  status?: MaybeSignal<MessageStatus>;
  /** no bubble: the whole width (an answer of an assistant) */
  plain?: boolean;
}

export interface ChatBubbleProps extends ChatMessage {
  /** the first and the last of a group (chatGroups): the name over the first, the avatar and the time at the last */
  first?: MaybeSignal<boolean>;
  last?: MaybeSignal<boolean>;
  /** the name over the bubbles of others, default true */
  showName?: boolean;
  /** the avatar beside the bubbles of others, default true */
  showAvatar?: boolean;
  /** a failed one: sent again */
  onRetry?: () => void;
  onLongPress?: () => void;
  testID?: string;
}

const statusIcons = { sending: icons.clock, sent: icons.check, read: icons.checkCheck, failed: icons.circleAlert };

/** One message: a bubble (mine on the right), the avatar and the name of others, the time and the state. */
export const ChatBubble = (p: ChatBubbleProps) => {
  const first = () => val(p.first ?? true);
  const last = () => val(p.last ?? true);
  const mine = !!p.mine;
  // mine: white on the color of the theme; with Markdown on its light color
  const solid = mine && !p.markdown;
  const avatar = !mine && !p.plain && p.showAvatar !== false;
  const id = p.testID;
  const big = 18;
  const small = 5;
  const status = () => (p.status === undefined ? undefined : val(p.status));
  const body = (
    <>
      {p.text !== undefined &&
        (p.markdown ? (
          <StreamingMarkdown text={p.text} fontSize={15} testID={id && `${id}-text`} />
        ) : (
          <Text selectable testID={id && `${id}-text`} style={{ fontSize: 16, lineHeight: 22, color: col(solid ? 'onPrimary' : 'text') }}>{p.text}</Text>
        ))}
      {p.content?.()}
    </>
  );
  const meta = () =>
    last() && (p.time !== undefined || status()) ? (
      <View testID={id && `${id}-meta`} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 3, alignSelf: mine ? 'flex-end' : 'flex-start', paddingHorizontal: p.plain ? 0 : 4 }}>
        {p.time !== undefined && <Text style={{ fontSize: 11, color: col('textTertiary') }}>{clockTime(p.time)}</Text>}
        {status() === 'failed' ? (
          <View testID={id && `${id}-retry`} onPress={p.onRetry} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Icon name={icons.circleAlert} size={13} color={col('error')} />
            <Text style={{ fontSize: 12, color: col('error') }}>{p.onRetry ? tr('ln.notSentRetry', 'Not sent, tap to retry') : tr('ln.notSent', 'Not sent')}</Text>
          </View>
        ) : status() ? (
          <Icon testID={id && `${id}-status`} name={statusIcons[status()!]} size={13} color={col(status() === 'read' ? 'primary' : 'textTertiary')} />
        ) : null}
      </View>
    ) : null;
  return (
    <View testID={id} style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, justifyContent: mine ? 'flex-end' : 'flex-start', marginTop: () => (first() ? 10 : 2) }}>
      {avatar && <View style={{ width: 32, marginBottom: () => (last() && p.time !== undefined ? 19 : 0) }}>{() => (last() ? <Avatar name={p.name} src={p.avatar} size='sm' color='auto' /> : null)}</View>}
      <View style={{ ...(p.plain ? { flex: 1 } : { maxWidth: '80%', flexShrink: 1 }), alignItems: mine ? 'flex-end' : 'flex-start' }}>
        {!mine && p.name && p.showName !== false && (() => (first() ? <Text testID={id && `${id}-name`} style={{ fontSize: 12, color: col('textSecondary'), marginBottom: 3, marginLeft: p.plain ? 0 : 4 }}>{p.name}</Text> : null))}
        {p.plain ? (
          <View style={{ alignSelf: 'stretch', gap: 10 }}>{body}</View>
        ) : (
          <View
            onLongPress={p.onLongPress}
            style={{
              paddingHorizontal: 13, paddingVertical: 8, gap: 8,
              backgroundColor: () => theme().c[solid ? 'primary' : mine ? 'primaryBg' : 'hover'],
              opacity: () => (status() === 'sending' ? 0.75 : 1),
              borderTopLeftRadius: () => (!mine && !first() ? small : big), borderBottomLeftRadius: () => (!mine && !last() ? small : big),
              borderTopRightRadius: () => (mine && !first() ? small : big), borderBottomRightRadius: () => (mine && !last() ? small : big),
            }}
          >
            {body}
          </View>
        )}
        {meta}
      </View>
    </View>
  );
};

// ---- the list

export interface ChatListProps<M extends ChatMessage> {
  messages: MaybeSignal<readonly M[]>;
  /** another look of a message (ChatBubble by default); info: its place in its group */
  renderMessage?: (m: M, info: Accessor<GroupInfo>) => Child;
  onRetry?: (m: M) => void;
  /** minutes between the messages of a group, default 5 */
  groupMinutes?: number;
  showNames?: boolean;
  showAvatars?: boolean;
  /** over the messages, and under them (someone writing, suggestions) */
  header?: Child;
  footer?: Child;
  empty?: Child;
  /** to scroll it from outside */
  ref?: (handle: ChatListHandle) => void;
  style?: Style<ViewStyle>;
  testID?: string;
}
export interface ChatListHandle {
  /** down to the newest message (and it stays there as they come) */
  scrollToEnd: (animated?: boolean) => void;
  scrollTo: (y: number, animated?: boolean) => void;
}

/** Messages that stay at the bottom as they come (unless scrolled up: then a button goes down, with how many came since), with the days between them. It needs a height (flex: 1). */
export const ChatList = <M extends ChatMessage>(p: ChatListProps<M>) => {
  const id = p.testID || 'chat';
  const list = () => val(p.messages);
  const groups = createMemo(() => {
    const ms = list();
    const info = chatGroups(ms, (p.groupMinutes ?? 5) * 60000);
    return new Map(ms.map((m, i) => [m.id, info[i]]));
  });
  let scroll: Handle | undefined;
  const [view, setView] = createSignal(0);
  const [content, setContent] = createSignal(0);
  const [bottom, setBottom] = createSignal(true);
  let lastY = 0;
  const toEnd = (animated = false) => scroll?.scrollTo({ y: Math.max(0, untrack(content) - untrack(view)), animated });
  p.ref?.({
    scrollToEnd: (animated = false) => (setBottom(true), toEnd(animated)),
    scrollTo: (y, animated = false) => scroll?.scrollTo({ y, animated }),
  });
  // the content grows (a message, a text that streams): down with it, unless the user has scrolled up
  createEffect(() => {
    content();
    view();
    if (untrack(bottom)) toEnd();
  });
  // how many messages there were when the user scrolled up: those after them are new
  const [seen, setSeen] = createSignal(0);
  createEffect(() => {
    if (!bottom()) setSeen(untrack(list).length);
  });
  const fresh = () => Math.max(0, list().length - seen());
  const one = (m: M) => {
    const info = () => groups().get(m.id) ?? { first: true, last: true, day: null };
    return (
      <View>
        {() => {
          const day = info().day;
          return day === null ? null : (
            <View testID={`${id}-day-${day}`} style={{ alignItems: 'center', marginTop: 14, marginBottom: 2 }}>
              <Text style={{ fontSize: 12, fontWeight: '500', color: col('textSecondary'), paddingHorizontal: 10, paddingVertical: 3, borderRadius: 10, backgroundColor: col('hover'), overflow: 'hidden' }}>{dayLabel(day)}</Text>
            </View>
          );
        }}
        {p.renderMessage ? (
          p.renderMessage(m, info)
        ) : (
          <ChatBubble {...m} first={() => info().first} last={() => info().last} showName={p.showNames} showAvatar={p.showAvatars} onRetry={p.onRetry && (() => p.onRetry!(m))} testID={`${id}-msg-${m.id}`} />
        )}
      </View>
    );
  };
  return (
    <View testID={id} style={{ flex: 1, ...p.style }}>
      <ScrollView
        ref={(h) => (scroll = h)} testID={`${id}-scroll`} style={{ flex: 1 }}
        onLayout={(l) => setView(l.height)}
        onScroll={(s) => {
          // up: the user reads; a larger content alone (y the same) changes nothing
          const near = s.y + s.height >= s.contentHeight - 40;
          if (s.y < lastY - 0.5) setBottom(near);
          else if (near) setBottom(true);
          lastY = s.y;
        }}
      >
        <View onLayout={(l) => setContent(l.height)} style={{ paddingHorizontal: 12, paddingBottom: 12 }}>
          {p.header}
          <For each={list}>{one}</For>
          {p.empty && (() => (list().length ? null : p.empty))}
          {p.footer}
        </View>
      </ScrollView>
      <Show when={() => !bottom() && content() > view()}>
        <View
          testID={`${id}-down`} onPress={() => (setBottom(true), toEnd(true))}
          style={{
            position: 'absolute', right: 14, bottom: 12, minWidth: 36, height: 36, borderRadius: 18, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4,
            paddingHorizontal: () => (fresh() ? 12 : 0), backgroundColor: () => theme().c[fresh() ? 'primary' : 'bgElevated'], borderWidth: 1, borderColor: () => theme().c[fresh() ? 'primary' : 'separator'],
            boxShadow: '0 2px 6px rgba(0,0,0,0.18)',
          }}
        >
          <Icon name={icons.chevronDown} size={20} color={() => theme().c[fresh() ? 'onPrimary' : 'text']} />
          {() => (fresh() ? <Text testID={`${id}-new`} style={{ fontSize: 13, fontWeight: '600', color: col('onPrimary') }}>{t('ln.newMessages', '{n} new', { n: fresh() })}</Text> : null)}
        </View>
      </Show>
    </View>
  );
};

// ---- an answer that streams in

/** Markdown whose text grows (an answer that streams in): only its last block is drawn again (blocks: testID-0, testID-1 ...). cursor: a mark at the end while it comes. */
export const StreamingMarkdown = (p: RichTextProps & { text: MaybeSignal<string>; cursor?: MaybeSignal<boolean> }) => {
  const chunks = createMemo(() => {
    const list = streamChunks(val(p.text));
    if (p.cursor !== undefined && val(p.cursor)) list[list.length - 1] += ' ▍';
    return list;
  });
  // one view for each block, by its number: the blocks before the last one keep theirs
  let numbers: number[] = [];
  const indexes = createMemo(() => (numbers.length === chunks().length ? numbers : (numbers = chunks().map((_, i) => i))));
  return (
    <View testID={p.testID} style={{ gap: Math.round((p.fontSize ?? 16) * 0.6), ...p.style }}>
      <For each={indexes}>{(i: number) => <Markdown {...p} style={undefined} testID={p.testID && `${p.testID}-${i}`} text={() => chunks()[i] ?? ''} />}</For>
    </View>
  );
};

/** What an assistant thinks before it answers: a spinner while it does, how long it took when done; the text unfolds. */
export const Thinking = (p: {
  running: MaybeSignal<boolean>;
  /** the thoughts (Markdown) */
  text?: MaybeSignal<string>;
  /** seconds; default: measured while running */
  seconds?: MaybeSignal<number>;
  /** unfolded at the start */
  open?: boolean;
  testID?: string;
}) => {
  const [open, setOpen] = createSignal(!!p.open);
  const [took, setTook] = createSignal(0);
  let since = Date.now();
  createEffect(() => {
    if (val(p.running)) since = Date.now();
    else setTook(Math.max(1, Math.round((Date.now() - since) / 1000)));
  });
  const running = () => val(p.running);
  return (
    <View testID={p.testID} style={{ alignSelf: 'stretch' }}>
      <View testID={p.testID && `${p.testID}-toggle`} onPress={() => setOpen(!open())} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4, alignSelf: 'flex-start' }}>
        {() => (running() ? <Spinner size='small' /> : <Icon name={icons.sparkles} size={16} color={col('textSecondary')} />)}
        <Text testID={p.testID && `${p.testID}-title`} style={{ fontSize: 14, fontWeight: '500', color: col('textSecondary') }}>
          {() => (running() ? t('ln.thinking', 'Thinking…') : t('ln.thoughtFor', 'Thought for {n} s', { n: p.seconds !== undefined ? val(p.seconds) : took() }))}
        </Text>
        {p.text !== undefined && <Icon name={() => (open() ? icons.chevronUp : icons.chevronDown)} size={15} color={col('textTertiary')} />}
      </View>
      {p.text !== undefined && (
        <Collapse open={open}>
          <View style={{ flexDirection: 'row', gap: 10, paddingTop: 4, paddingBottom: 6 }}>
            <View style={{ width: 2, borderRadius: 1, backgroundColor: col('separator') }} />
            <StreamingMarkdown testID={p.testID && `${p.testID}-text`} text={p.text} fontSize={14} style={{ flex: 1, opacity: 0.75 }} />
          </View>
        </Collapse>
      )}
    </View>
  );
};

// ---- a call of a tool

export type ToolStatus = 'running' | 'done' | 'failed';
/** A tool that an assistant calls: its name and state; the arguments and the result unfold. */
export const ToolCall = (p: {
  name: Str;
  /** an object (shown as JSON) or a text */
  args?: unknown;
  status: MaybeSignal<ToolStatus>;
  result?: MaybeSignal<unknown>;
  icon?: IconName;
  open?: boolean;
  testID?: string;
}) => {
  const [open, setOpen] = createSignal(!!p.open);
  const status = () => val(p.status);
  const result = () => (p.result === undefined ? undefined : val(p.result));
  const code = (label: Str, s: () => string, tid?: string) => (
    <View style={{ gap: 4 }}>
      <Text style={{ fontSize: 12, fontWeight: '600', color: col('textSecondary') }}>{label}</Text>
      <View style={{ borderRadius: 8, padding: 10, backgroundColor: col('hover') }}>
        <Text selectable testID={tid} style={{ fontFamily: 'monospace', fontSize: 12, lineHeight: 17, color: col('text') }}>{s}</Text>
      </View>
    </View>
  );
  return (
    <View testID={p.testID} style={{ alignSelf: 'stretch', borderRadius: 10, borderWidth: 1, borderColor: col('separator'), backgroundColor: col('bgElevated'), overflow: 'hidden' }}>
      <View testID={p.testID && `${p.testID}-toggle`} onPress={() => setOpen(!open())} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, height: 40 }}>
        <Icon name={p.icon ?? icons.wrench} size={16} color={col('textSecondary')} />
        <Text numberOfLines={1} style={{ flex: 1, fontSize: 14, fontWeight: '600', color: col('text') }}>{p.name}</Text>
        {() =>
          status() === 'running' ? (
            <Spinner size='small' />
          ) : (
            <Icon testID={p.testID && `${p.testID}-${status()}`} name={status() === 'done' ? icons.circleCheck : icons.circleX} size={17} color={col(status() === 'done' ? 'success' : 'error')} />
          )
        }
        <Icon name={() => (open() ? icons.chevronUp : icons.chevronDown)} size={15} color={col('textTertiary')} />
      </View>
      <Collapse open={open}>
        <View style={{ gap: 10, paddingHorizontal: 12, paddingBottom: 12 }}>
          {p.args !== undefined && code(tr('ln.arguments', 'Arguments'), () => formatJson(p.args), p.testID && `${p.testID}-args`)}
          {() => (result() === undefined ? null : code(tr('ln.result', 'Result'), () => formatJson(result()), p.testID && `${p.testID}-result`))}
        </View>
      </Collapse>
    </View>
  );
};

// ---- the run of an agent

export type TraceStatus = 'pending' | 'running' | 'done' | 'failed' | 'skipped';
export type TraceKind = 'thought' | 'tool' | 'search' | 'read' | 'write' | 'code' | 'message' | 'other';
export interface TraceStep {
  id: string;
  title: string;
  status: TraceStatus;
  /** its icon: thought, tool, search, read, write, code, message */
  kind?: TraceKind;
  icon?: IconName;
  /** a line under the title */
  detail?: string;
  /** what it gave (a text, or an object shown as JSON): unfolds */
  output?: unknown;
  /** milliseconds */
  duration?: number;
  /** steps inside it (a tool that ran others) */
  steps?: readonly TraceStep[];
}
const traceKindIcons: Record<TraceKind, IconName> = {
  thought: icons.sparkles, tool: icons.wrench, search: icons.search, read: icons.fileText, write: icons.pencil, code: icons.code, message: icons.messageCircle, other: icons.circleDot,
};
/** 120 ms, 1.2 s, 1 m 5 s */
export const formatDuration = (ms: number) => (ms < 1000 ? `${Math.round(ms)} ms` : ms < 60000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.floor(ms / 60000)} m ${Math.round((ms % 60000) / 1000)} s`);
/** all steps (with those inside), how long they took together (of the top ones), how many failed, whether one runs */
export const traceSummary = (steps: readonly TraceStep[]) => {
  let count = 0;
  let failed = 0;
  let running = false;
  const walk = (list: readonly TraceStep[]) => {
    for (const s of list) {
      count++;
      if (s.status === 'failed') failed++;
      if (s.status === 'running') running = true;
      if (s.steps) walk(s.steps);
    }
  };
  walk(steps);
  return { count, failed, running, duration: steps.reduce((sum, s) => sum + (s.duration ?? 0), 0) };
};

/**
 * What an agent did, step by step, on a line: each with its state (a spinner while it runs), how long it took, and
 * what it gave (unfolds); steps inside steps. <Trace title='Run' steps={steps} /> — steps may be a signal that grows.
 * testIDs: <testID>-header, -summary, and for each step <testID>-<id> (-toggle, -duration, -output).
 */
export const Trace = (p: { steps: MaybeSignal<readonly TraceStep[]>; title?: Str; /** the steps shown at the start (default true) */ open?: boolean; style?: Style<ViewStyle>; testID?: string }) => {
  const id = p.testID ?? 'trace';
  const [shown, setShown] = createSignal(p.open !== false);
  // which steps are unfolded, by id (kept when the steps change)
  const opened = new Map<string, [() => boolean, (v: boolean) => void]>();
  const openOf = (stepId: string) => {
    if (!opened.has(stepId)) opened.set(stepId, createSignal(false));
    return opened.get(stepId)!;
  };
  const summary = createMemo(() => traceSummary(val(p.steps)));
  const statusIcon = (s: TraceStep) => {
    const c = theme().c;
    if (s.status === 'running') return <Spinner size='small' />;
    const [name, color] =
      s.status === 'done' ? [icons.circleCheck, c.success] : s.status === 'failed' ? [icons.circleX, c.error] : s.status === 'skipped' ? [icons.circleMinus, c.textTertiary] : [icons.circleDashed, c.textTertiary];
    return <Icon name={name} size={18} color={color} />;
  };
  const row = (s: TraceStep, last: boolean, depth: number): Child => {
    const [open, setOpen] = openOf(s.id);
    const more = s.output !== undefined || !!s.steps?.length;
    const tid = `${id}-${s.id}`;
    return (
      <View testID={tid} style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ width: 20, alignItems: 'center' }}>
          <View style={{ height: 22, justifyContent: 'center' }}>{statusIcon(s)}</View>
          {!last && <View style={{ flex: 1, width: 2, borderRadius: 1, backgroundColor: col('separator'), marginVertical: 2 }} />}
        </View>
        <View style={{ flex: 1, paddingBottom: last ? 0 : 10 }}>
          <View testID={`${tid}-toggle`} onPress={more ? () => setOpen(!open()) : undefined} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 22 }}>
            <Icon name={s.icon ?? traceKindIcons[s.kind ?? 'other']} size={14} color={col('textSecondary')} />
            <Text numberOfLines={1} style={{ flex: 1, fontSize: 14, fontWeight: '500', color: () => theme().c[s.status === 'pending' || s.status === 'skipped' ? 'textTertiary' : 'text'] }}>{s.title}</Text>
            {s.duration !== undefined && <Text testID={`${tid}-duration`} style={{ fontSize: 12, color: col('textTertiary') }}>{formatDuration(s.duration)}</Text>}
            {more && <Icon name={() => (open() ? icons.chevronUp : icons.chevronDown)} size={14} color={col('textTertiary')} />}
          </View>
          {s.detail && <Text numberOfLines={2} style={{ fontSize: 13, color: () => theme().c[s.status === 'failed' ? 'error' : 'textSecondary'], marginTop: 1 }}>{s.detail}</Text>}
          {more && (
            <Collapse open={open}>
              <View style={{ gap: 8, paddingTop: 6 }}>
                {s.output !== undefined && (
                  <View style={{ borderRadius: 8, padding: 10, backgroundColor: col('hover') }}>
                    <Text selectable testID={`${tid}-output`} style={{ fontFamily: 'monospace', fontSize: 12, lineHeight: 17, color: col('text') }}>{formatJson(s.output)}</Text>
                  </View>
                )}
                {s.steps?.length ? <View>{s.steps.map((c, i) => row(c, i === s.steps!.length - 1, depth + 1))}</View> : null}
              </View>
            </Collapse>
          )}
        </View>
      </View>
    );
  };
  return (
    <View testID={id} style={{ alignSelf: 'stretch', borderRadius: 10, borderWidth: 1, borderColor: col('separator'), backgroundColor: col('bgElevated'), overflow: 'hidden', ...p.style }}>
      <View testID={`${id}-header`} onPress={() => setShown(!shown())} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, height: 42, paddingHorizontal: 12 }}>
        {() => (summary().running ? <Spinner size='small' /> : <Icon name={summary().failed ? icons.circleAlert : icons.listChecks} size={17} color={() => theme().c[summary().failed ? 'error' : 'textSecondary']} />)}
        <Text numberOfLines={1} style={{ fontSize: 14, fontWeight: '600', color: col('text') }}>{p.title ?? tr('ln.trace', 'Steps')}</Text>
        <Text testID={`${id}-summary`} numberOfLines={1} style={{ flex: 1, fontSize: 13, color: col('textTertiary') }}>
          {() => {
            const s = summary();
            return [t('ln.steps', '{n} steps', { n: s.count }), s.failed ? t('ln.failed', '{n} failed', { n: s.failed }) : '', s.duration ? formatDuration(s.duration) : ''].filter(Boolean).join(' · ');
          }}
        </Text>
        <Icon name={() => (shown() ? icons.chevronUp : icons.chevronDown)} size={15} color={col('textTertiary')} />
      </View>
      <Collapse open={shown}>
        <View style={{ paddingHorizontal: 12, paddingBottom: 12, paddingTop: 2 }}>
          {() => {
            const list = val(p.steps);
            return list.map((s, i) => row(s, i === list.length - 1, 0));
          }}
        </View>
      </Collapse>
    </View>
  );
};

// ---- suggestions

/** Prompts to tap instead of typing them. */
export const Suggestions = (p: { items: MaybeSignal<readonly string[]>; onPick: (text: string) => void; icon?: IconName; style?: Style<ViewStyle>; testID?: string }) => (
  <View testID={p.testID} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, ...p.style }}>
    {() =>
      val(p.items).map((s, i) => (
        <View
          testID={p.testID && `${p.testID}-${i}`} onPress={() => p.onPick(s)}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: '100%', paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16, borderWidth: 1, borderColor: col('border'), backgroundColor: col('bgElevated') }}
        >
          {p.icon && <Icon name={p.icon} size={14} color={col('primary')} />}
          <Text numberOfLines={2} style={{ flexShrink: 1, fontSize: 14, color: col('text') }}>{s}</Text>
        </View>
      ))
    }
  </View>
);

// ---- the field to write in

export interface PromptInputProps {
  /** the text, when the app keeps it (with onChangeText) */
  value?: Accessor<string>;
  onChangeText?: (text: string) => void;
  /** the text and the attached files (paths); false: it stays in the field */
  onSend: (text: string, files: string[]) => void | boolean;
  /** while busy (an answer comes): a stop button instead of send */
  busy?: MaybeSignal<boolean>;
  onStop?: () => void;
  placeholder?: Str;
  /** a button to attach pictures (pickImages) or files (pickFiles) */
  attach?: 'images' | 'files';
  /** lines before it scrolls, default 6 */
  maxLines?: number;
  /** Enter sends: default on desktops and in pages (Shift+Enter or Alt+Enter: a new line). Phones send with the button. */
  enterSends?: boolean;
  disabled?: MaybeSignal<boolean>;
  style?: Style<ViewStyle>;
  testID?: string;
}

const fontSize = 16;
const lineHeight = 21;

/** A field that grows with its text, attachments as chips, send and stop. */
export const PromptInput = (p: PromptInputProps) => {
  const id = p.testID || 'prompt';
  const [own, setOwn] = createSignal('');
  const text = p.value ?? own;
  const setText = (s: string) => {
    if (!p.value) setOwn(s);
    p.onChangeText?.(s);
  };
  const [files, setFiles] = createSignal<readonly string[]>([]);
  const [width, setWidth] = createSignal(0);
  const busy = () => val(p.busy ?? false);
  const off = () => val(p.disabled ?? false);
  const enterSends = p.enterSends ?? (Platform.OS === 'macos' || Platform.OS === 'windows' || Platform.OS === 'web');
  const lines = createMemo(() => Math.min(p.maxLines ?? 6, countLines(text(), width() - 4, (s) => measureText(s, `${fontSize}px sans-serif`).width)));
  // the height of its text from the platform (onContentSize), at most maxLines; the estimate until it has said it
  const [content, setContent] = createSignal(0);
  const height = () => {
    const most = (p.maxLines ?? 6) * lineHeight + 2;
    return content() > 0 ? Math.min(most, Math.max(lineHeight + 2, Math.ceil(content()))) : lines() * lineHeight + 2;
  };
  // Shift+Enter (or Alt+Enter) comes as a key just before the new line it types: that one stays
  let newlineAt = -1;
  if (enterSends) onKey((k) => k.field && k.key === 'Enter' && (k.shift || k.alt) && void (newlineAt = Date.now()), { fields: true });
  const canSend = () => !off() && !busy() && (text().trim() !== '' || files().length > 0);
  const send = (s = text()) => {
    if (off() || busy() || (!s.trim() && !files().length)) return;
    if (p.onSend(s.trim(), [...files()]) === false) return;
    setText('');
    setFiles([]);
  };
  const attach = async () => {
    const picked = p.attach === 'images' ? await pickImages({ multiple: true }) : await pickFiles({ multiple: true });
    if (picked.length) setFiles([...files(), ...picked.filter((f) => !files().includes(f))]);
  };
  const round = (name: Accessor<IconName>, on: () => boolean, press: () => void, tid: string, filled: () => boolean) => (
    <View
      testID={tid} onPress={() => on() && press()}
      style={{ width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: () => (filled() ? theme().c.primary : 'transparent'), opacity: () => (on() ? 1 : 0.4) }}
    >
      <Icon name={name} size={18} color={() => (filled() ? theme().c.onPrimary : theme().c.textSecondary)} strokeWidth='bold' />
    </View>
  );
  return (
    <View testID={id} style={{ borderRadius: 18, borderWidth: 1, borderColor: col('inputBorder'), backgroundColor: col('inputBg'), paddingHorizontal: 6, paddingVertical: 6, gap: 6, ...p.style }}>
      {() =>
        files().length ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingHorizontal: 4, paddingTop: 2 }}>
            {files().map((f, i) => (
              <Tag testID={`${id}-file-${i}`} label={fileName(f)} icon={isImageFile(f) ? icons.image : icons.file} round style={{ maxWidth: 220 }} onClose={() => setFiles(files().filter((x) => x !== f))} />
            ))}
          </View>
        ) : null
      }
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 4 }}>
        {p.attach && round(() => icons.paperclip, () => !off(), () => void attach(), `${id}-attach`, () => false)}
        <View style={{ flex: 1, paddingVertical: 6, paddingHorizontal: 6 }} onLayout={(l) => setWidth(l.width - 12)}>
          <TextInput
            bare multiline testID={`${id}-input`} value={text} editable={() => !off()}
            placeholder={p.placeholder ?? (() => t('ln.message', 'Message'))} placeholderColor={col('textTertiary')}
            onChangeText={(s) => {
              const before = untrack(text);
              const without = enterSends ? typedNewline(before, s) : null;
              const kept = without !== null && newlineAt >= 0 && Date.now() - newlineAt < 500;
              newlineAt = -1;
              if (without === null || kept) return setText(s);
              // Enter: send what was there
              setText(without);
              send(without);
            }}
            onContentSize={(c) => setContent(c.height)}
            style={{ height, fontSize, lineHeight, color: col('inputText'), backgroundColor: col('inputBg') }}
          />
        </View>
        {() =>
          busy() && p.onStop
            ? round(() => icons.square, () => true, p.onStop, `${id}-stop`, () => true)
            : round(() => icons.arrowUp, canSend, () => send(), `${id}-send`, canSend)
        }
      </View>
    </View>
  );
};

/** three dots while someone writes */
export const TypingDots = (p: { testID?: string }) => {
  const [step, setStep] = createSignal(0);
  const timer = setInterval(() => setStep((s) => (s + 1) % 3), 400);
  onCleanup(() => clearInterval(timer));
  return (
    <View testID={p.testID} style={{ flexDirection: 'row', gap: 4, alignSelf: 'flex-start', paddingHorizontal: 14, paddingVertical: 12, borderRadius: 18, backgroundColor: col('hover') }}>
      {[0, 1, 2].map((i) => <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: col('textSecondary'), opacity: () => (step() === i ? 1 : 0.35) }} />)}
    </View>
  );
};
