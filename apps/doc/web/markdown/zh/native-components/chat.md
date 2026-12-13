---
title: 对话与 AI
---

# 对话与 AI

用于对话的部件：人与人之间的对话（气泡、分组、日期、已发送消息的状态），以及和助手的对话（流式出现的回答、它的思考过程、它调用的工具）。这些部件自己不发送任何东西：应用把消息放在一个 signal 里，回答到来时修改它们。

## 消息

```tsx
import { createSignal, Show, View } from 'lupine.native.core';
import { ChatList, ChatMessage, col, MessageStatus, PromptInput, TypingDots } from 'lupine.native.components';
import { sendMessage } from './api'; // (text, files) => Promise<void>，自己写的请求

export const Conversation = (p: { typing: () => boolean }) => {
  const [messages, setMessages] = createSignal<ChatMessage[]>([
    { id: 1, name: 'Ada', text: '明天你来吗？', time: Date.now() - 3600000 },
    { id: 2, mine: true, text: '来，七点到。', time: Date.now() - 3500000, status: 'read' },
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

一条 `ChatMessage`：

| 字段 | 说明 |
| --- | --- |
| `id` | 在列表里唯一 |
| `mine` | 显示在右边，用主色 |
| `name` `avatar` | 发送者；头像图片（路径或地址），没有时显示名字的首字母 |
| `text` | 文字；会增长时给 signal |
| `markdown` | 文字是 Markdown |
| `content()` | 任意内容，显示在文字下面或代替文字 |
| `time` | 毫秒数，和 `Date.now()` 一样 |
| `status` | `'sending'`、`'sent'`、`'read'` 或 `'failed'`（会变化时给 signal） |
| `plain` | 不要气泡，占满整个宽度：助手的回答 |

| 名称 | 属性 |
| --- | --- |
| `ChatList` | 新消息到来时保持在底部（向上翻过时会出现一个回到底部的按钮），消息之间显示日期：`messages`、`renderMessage(m, info)`（换一种样子；`info()` 是它在分组里的位置）、`onRetry(m)`、`groupMinutes`（5）、`showNames`、`showAvatars`、`header`、`footer`（有人正在输入、建议）、`empty`、`style`。它需要一个高度（`flex: 1`） |
| `ChatBubble` | 一条消息：上面的字段，以及 `first` / `last`（在分组里：名字在第一条上方，头像和时间在最后一条旁边）、`showName`、`showAvatar`、`onRetry`（重新发送失败的消息）、`onLongPress` |
| `PromptInput` | 随文字增高的输入框，附件显示为小标签，带发送和停止按钮：`onSend(text, files)`（返回 `false` 时文字留在输入框里），`value` 加 `onChangeText`，`busy` 加 `onStop`（用停止按钮代替发送按钮），`placeholder`，`attach`（`'images'` 或 `'files'`：添加附件的按钮），`maxLines`（6，再多就滚动），`enterSends`（桌面系统和网页默认开启：回车发送，Shift+回车或 Alt+回车换行；手机用按钮发送），`disabled`，`style` |
| `TypingDots` | 有人正在输入时的三个点 |

同一发送者在 `groupMinutes` 之内的消息是一组：名字只显示一次，头像和时间显示在最后一条旁边。

<img src="/lupine.js/assets/doc/demo/chat.png" width="320" alt="ChatList、PromptInput">

## 助手

```tsx
import { createSignal } from 'lupine.native.core';
import { ChatList, ChatMessage, PromptInput, StreamingMarkdown, Suggestions, Thinking, ToolCall, ToolStatus } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';
import { askModel } from './api'; // 自己写的请求，回答的各个部分到来时通知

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
  const prompts = ['明天天气怎么样？', '用代码写一个计数器'];
  return (
    <>
      <ChatList messages={messages} showAvatars={false} empty={<Suggestions items={prompts} onPick={ask} icon={icons.sparkles} />} />
      <PromptInput busy={busy} onStop={() => setBusy(false)} onSend={(question) => ask(question)} attach='files' placeholder='问点什么' />
    </>
  );
};
```

| 名称 | 属性 |
| --- | --- |
| `StreamingMarkdown` | 文字不断增长的 Markdown，比如流式出现的回答：只重画最后一块。`text`（signal）、`cursor`（文字还在到来时末尾的标记），以及和 `Markdown` 相同的 `fontSize`、`onLink`、`image`、`style` |
| `Thinking` | 助手回答之前的思考：`running` 期间显示加载图标，之后显示用了多久（`seconds`，默认自动计时）。点击展开 `text`（Markdown）；`open` 让它一开始就展开 |
| `ToolCall` | 助手调用的工具：`name`、`status`（`'running'`、`'done'`、`'failed'`）、`icon`；点击展开 `args` 和 `result`（对象显示为缩进的 JSON，文字原样显示）；`open` |
| `Suggestions` | 可以直接点的提问，免得打字：`items`、`onPick(text)`、`icon`、`style` |

回答里的代码块带颜色（[`CodeBlock`](media#代码)）。`markdown: true` 的消息也这样显示文字。

## 智能体的步骤

```tsx
import { createSignal } from 'lupine.native.core';
import { Trace, TraceStep } from 'lupine.native.components';

export const Run = () => {
  const [steps, setSteps] = createSignal<TraceStep[]>([
    { id: 'think', title: '理解请求', kind: 'thought', status: 'done', duration: 820, detail: '一周从星期一开始。' },
    { id: 'search', title: '搜索代码', kind: 'search', status: 'done', duration: 1430, output: { files: ['pickers.tsx'] }, steps: [{ id: 'grep', title: 'grep firstDay', kind: 'tool', status: 'done' }] },
    { id: 'test', title: '运行测试', kind: 'code', status: 'running' },
  ]);
  return <Trace title='运行' steps={steps} />;
};
```

`Trace` 一步一步地显示智能体做了什么：每一步有它的状态（`'pending'`、`'running'`（会转动）、`'done'`、`'failed'`、`'skipped'`）、表示它的 `kind` 的图标（`thought`、`tool`、`search`、`read`、`write`、`code`、`message`、`other`）或 `icon`、用了多久（`duration`，毫秒），展开后是 `detail`（Markdown）、`output`（对象显示为缩进的 JSON）和它自己的 `steps`。头部汇总所有步骤（7 步 · 4.5 秒，以及失败了几个），点它可以折叠整个过程；点一个步骤会展开它（步骤变化时它保持展开）。属性：`steps`、`title`、`open`。`traceSummary(steps)` 和 `formatDuration(ms)` 是它的组成部分。

列表向上翻过以后，`ChatList` 回到底部的按钮会显示之后来了几条新消息。`ref={(h) => ...}` 提供 `scrollToEnd(animated?)` 和 `scrollTo(y, animated?)`。

<img src="/lupine.js/assets/doc/demo/trace.png" width="300" alt="Trace">

## 辅助函数

| 名称 | 说明 |
| --- | --- |
| `chatGroups(messages, gap?)` | 每条消息的 `first` 和 `last`（是否是分组的第一条、最后一条），以及新的一天从它开始时的 `day` |
| `streamChunks(text)` | 把 Markdown 切成在末尾继续追加文字时不会再变的若干块 |
| `clockTime(time)`、`dayLabel(time)` | 09:05；今天、昨天或日期 |
| `formatJson(value)` | 对象写成缩进的 JSON，文字原样返回 |

[示例](overview#示例)里有一段人与人的对话，还有一个助手：它的回答由定时器一个词一个词地给出，不需要网络。
