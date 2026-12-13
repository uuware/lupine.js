---
title: Chat and AI
---

# Chat and AI

Parts for conversations: between people (bubbles, groups, days, the state of what was sent) and with an assistant (an answer that streams in, its thoughts, the tools it calls). They don't send anything themselves: the app keeps the messages in a signal and changes them as answers come.

## Messages

```tsx
import { createSignal, Show, View } from 'lupine.native.core';
import { ChatList, ChatMessage, col, MessageStatus, PromptInput, TypingDots } from 'lupine.native.components';
import { sendMessage } from './api'; // (text, files) => Promise<void>, a call of your own

export const Conversation = (p: { typing: () => boolean }) => {
  const [messages, setMessages] = createSignal<ChatMessage[]>([
    { id: 1, name: 'Ada', text: 'Are you coming tomorrow?', time: Date.now() - 3600000 },
    { id: 2, mine: true, text: 'Yes, at seven.', time: Date.now() - 3500000, status: 'read' },
  ]);
  const send = (text: string, files: string[]) => {
    const [status, setStatus] = createSignal<MessageStatus>('sending');
    setMessages([...messages(), { id: Date.now(), mine: true, text, time: Date.now(), status }]);
    sendMessage(text, files).then(() => setStatus('sent'), () => setStatus('failed'));
  };
  return (
    <View style={{ flex: 1, backgroundColor: col('bg') }}>
      <ChatList messages={messages} onRetry={(m) => console.log('again', m.id)} footer={<Show when={p.typing}><TypingDots /></Show>} />
      <PromptInput attach='images' onSend={send} style={{ margin: 8 }} />
    </View>
  );
};
```

A `ChatMessage`:

| Field | Meaning |
| --- | --- |
| `id` | unique in the list |
| `mine` | on the right, in the primary color |
| `name` `avatar` | the sender; a picture (a path or an address), without it the initials of the name |
| `text` | the text; a signal when it grows |
| `markdown` | the text is Markdown |
| `content()` | anything, under the text or instead of it |
| `time` | ms, as `Date.now()` |
| `status` | `'sending'`, `'sent'`, `'read'` or `'failed'` (a signal when it changes) |
| `plain` | no bubble, the whole width: an answer of an assistant |

| Name | Props |
| --- | --- |
| `ChatList` | messages that stay at the bottom as they come (when you have scrolled up, a button goes down), with the days between them: `messages`, `renderMessage(m, info)` (another look; `info()` is its place in its group), `onRetry(m)`, `groupMinutes` (5), `showNames`, `showAvatars`, `header`, `footer` (someone writing, suggestions), `empty`, `style`. It needs a height (`flex: 1`) |
| `ChatBubble` | one message: the fields above, and `first` / `last` (in a group: the name over the first, the avatar and the time at the last), `showName`, `showAvatar`, `onRetry` (a failed one is sent again), `onLongPress` |
| `PromptInput` | a field that grows with its text, attachments as chips, send and stop: `onSend(text, files)` (return `false` to keep the text in the field), `value` with `onChangeText`, `busy` with `onStop` (a stop button instead of send), `placeholder`, `attach` (`'images'` or `'files'`: a button to attach them), `maxLines` (6, then it scrolls), `enterSends` (default on desktops and in pages: Enter sends, Shift+Enter or Alt+Enter is a new line; phones send with the button), `disabled`, `style` |
| `TypingDots` | three dots while someone writes |

Messages of one sender within `groupMinutes` are a group: the name is shown once and the avatar and the time at the last one.

<img src="/lupine.js/assets/doc/demo/chat.png" width="320" alt="ChatList, PromptInput">

## An assistant

```tsx
import { createSignal } from 'lupine.native.core';
import { ChatList, ChatMessage, PromptInput, StreamingMarkdown, Suggestions, Thinking, ToolCall, ToolStatus } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';
import { askModel } from './api'; // a call of your own that reports the parts of an answer as they come

export const Assistant = () => {
  const [messages, setMessages] = createSignal<ChatMessage[]>([]);
  const [busy, setBusy] = createSignal(false);
  const ask = (question: string) => {
    const [thinking, setThinking] = createSignal(true);
    const [thoughts, setThoughts] = createSignal('');
    const [tool, setTool] = createSignal<ToolStatus>('running');
    const [result, setResult] = createSignal<unknown>(undefined);
    const [text, setText] = createSignal('');
    const [streaming, setStreaming] = createSignal(true);
    setBusy(true);
    setMessages([
      ...messages(),
      { id: `q${Date.now()}`, mine: true, text: question, time: Date.now() },
      {
        id: `a${Date.now()}`,
        plain: true,
        time: Date.now(),
        content: () => (
          <>
            <Thinking running={thinking} text={thoughts} />
            <ToolCall name='get_weather' args={{ city: 'Auckland' }} status={tool} result={result} />
            <StreamingMarkdown text={text} cursor={streaming} fontSize={15} />
          </>
        ),
      },
    ]);
    askModel(question, {
      onThought: (part: string) => setThoughts(thoughts() + part),
      onTool: (answer: unknown) => (setThinking(false), setResult(answer), setTool('done')),
      onText: (part: string) => (setThinking(false), setText(text() + part)),
      onEnd: () => (setStreaming(false), setBusy(false)),
    });
  };
  const prompts = ['What is the weather tomorrow?', 'Show me a counter in code'];
  return (
    <>
      <ChatList messages={messages} showAvatars={false} empty={<Suggestions items={prompts} onPick={ask} icon={icons.sparkles} />} />
      <PromptInput busy={busy} onStop={() => setBusy(false)} onSend={(question) => ask(question)} attach='files' placeholder='Ask anything' />
    </>
  );
};
```

| Name | Props |
| --- | --- |
| `StreamingMarkdown` | Markdown whose text grows, such as an answer that streams in: only its last block is drawn again. `text` (a signal), `cursor` (a mark at the end while it comes), and `fontSize`, `onLink`, `image`, `style` as in `Markdown` |
| `Thinking` | what an assistant thinks before it answers: a spinner while `running`, then how long it took (`seconds`, default measured). A press unfolds the `text` (Markdown); `open` unfolds it at the start |
| `ToolCall` | a tool that an assistant calls: `name`, `status` (`'running'`, `'done'`, `'failed'`), `icon`; a press unfolds `args` and `result` (objects as indented JSON, texts as they are); `open` |
| `Suggestions` | prompts to tap instead of typing them: `items`, `onPick(text)`, `icon`, `style` |

Code blocks in the answers are in colors ([`CodeBlock`](media#code)). A message with `markdown: true` shows its text the same way.

## The steps of an agent

```tsx
import { createSignal } from 'lupine.native.core';
import { Trace, TraceStep } from 'lupine.native.components';

export const Run = () => {
  const [steps, setSteps] = createSignal<TraceStep[]>([
    { id: 'think', title: 'Understand the request', kind: 'thought', status: 'done', duration: 820, detail: 'Weeks start on Monday.' },
    { id: 'search', title: 'Search the code', kind: 'search', status: 'done', duration: 1430, output: { files: ['pickers.tsx'] }, steps: [{ id: 'grep', title: 'grep firstDay', kind: 'tool', status: 'done' }] },
    { id: 'test', title: 'Run the tests', kind: 'code', status: 'running' },
  ]);
  return <Trace title='Run' steps={steps} />;
};
```

`Trace` shows what an agent did, step by step: each with its state (`'pending'`, `'running'` (it turns), `'done'`, `'failed'`, `'skipped'`), an icon of its `kind` (`thought`, `tool`, `search`, `read`, `write`, `code`, `message`, `other`) or `icon`, how long it took (`duration`, ms), and inside, `detail` (Markdown), `output` (objects as indented JSON) and `steps` of its own. The header sums them up (7 steps · 4.5 s, and how many failed) and folds the whole run; a press on a step unfolds it (and it stays unfolded when the steps change). Props: `steps`, `title`, `open`. `traceSummary(steps)` and `formatDuration(ms)` are the parts.

When the list was scrolled up, the button of `ChatList` that goes down counts the messages that came since. `ref={(h) => ...}` gives `scrollToEnd(animated?)` and `scrollTo(y, animated?)`.

<img src="/lupine.js/assets/doc/demo/trace.png" width="300" alt="Trace">

## Helpers

| Name | Meaning |
| --- | --- |
| `chatGroups(messages, gap?)` | for each message: `first` and `last` of its group, and `day` when a new day begins with it |
| `streamChunks(text)` | Markdown split into the blocks that don't change any more as text is added at the end |
| `clockTime(time)`, `dayLabel(time)` | 09:05; Today, Yesterday, or the date |
| `formatJson(value)` | an object as indented JSON, a text as it is |

The [examples](overview#the-examples) have both a conversation and an assistant whose answers come word by word from a timer, without a network.
