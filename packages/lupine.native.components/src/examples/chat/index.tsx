import { createSignal, onCleanup, Show, View } from 'lupine.native.core';
import * as icons from 'lupine.core/icons';
import { Button, ChatList, ChatMessage, col, MessageStatus, PromptInput, StreamingMarkdown, Suggestions, T, Thinking, ToolCall, ToolStatus, TypingDots } from '../../index';
import type { Example } from '../types';

const minutes = (n: number) => Date.now() - n * 60000;
const yesterday = (h: number, m: number) => {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  d.setHours(h, m, 0, 0);
  return d.getTime();
};

/** a conversation of two: groups, days, the state of what I sent, a failed one to send again, someone writing */
const Messages = () => {
  const status = (s: MessageStatus) => createSignal<MessageStatus>(s);
  const [failed, setFailed] = status('failed');
  const [list, setList] = createSignal<ChatMessage[]>([
    { id: 1, name: 'Ada', text: 'Are you coming to the rehearsal tomorrow?', time: yesterday(18, 2) },
    { id: 2, mine: true, text: 'Yes, at seven.', time: yesterday(18, 5), status: 'read' },
    { id: 3, name: 'Ada', text: 'Good morning!', time: minutes(42) },
    { id: 4, name: 'Ada', text: 'I have the new scores. Shall I bring a copy for you as well?', time: minutes(41) },
    { id: 5, name: 'Ada', text: 'They are a bit heavy 😅', time: minutes(40) },
    { id: 6, mine: true, text: 'Please do, thank you!', time: minutes(12), status: 'read' },
    { id: 7, mine: true, text: 'This one did not get through.', time: minutes(11), status: failed },
  ]);
  const [typing, setTyping] = createSignal(false);
  const timers: ReturnType<typeof setTimeout>[] = [];
  const later = (ms: number, fn: () => void) => timers.push(setTimeout(fn, ms));
  onCleanup(() => timers.forEach(clearTimeout));
  let next = 100;
  const send = (text: string, files: string[]) => {
    const [state, setState] = status('sending');
    const body = files.length ? `${text}${text ? '\n' : ''}📎 ${files.length}` : text;
    setList([...list(), { id: next++, mine: true, text: body, time: Date.now(), status: state }]);
    later(500, () => setState('sent'));
    later(1100, () => (setState('read'), setTyping(true)));
    later(2300, () => {
      setTyping(false);
      setList([...list(), { id: next++, name: 'Ada', text: 'Got it 👍', time: Date.now() }]);
    });
  };
  return (
    <View style={{ height: 520, borderRadius: 12, overflow: 'hidden', borderWidth: 1, borderColor: col('separator'), backgroundColor: col('bg') }}>
      <ChatList
        testID='msgs' messages={list}
        onRetry={(m) => {
          if (m.id !== 7) return;
          setFailed('sending');
          later(600, () => setFailed('sent'));
        }}
        footer={<Show when={typing}><View style={{ marginTop: 10, marginLeft: 40 }}><TypingDots testID='msgs-typing' /></View></Show>}
      />
      <PromptInput testID='msgs-input' attach='images' onSend={send} style={{ margin: 8 }} />
    </View>
  );
};

// ---- an assistant, without a network: the answer comes word by word from a timer

const answers: { [k: string]: { thoughts: string; tool?: { name: string; args: unknown; result: unknown }; text: string } } = {
  weather: {
    thoughts: 'The user asks about the **weather**. I should look it up for their city, then give a short summary and what to wear.',
    tool: { name: 'get_weather', args: { city: 'Auckland', days: 2 }, result: { today: { high: 21, low: 14, sky: 'sunny' }, tomorrow: { high: 18, low: 12, sky: 'rain' } } },
    text: '## Auckland\n\nToday is **sunny**, 14 to 21 °C. Tomorrow brings *rain* and it gets cooler.\n\n| Day | Sky | °C |\n|:----|:----|---:|\n| Today | Sunny | 21 |\n| Tomorrow | Rain | 18 |\n\nTake an umbrella tomorrow.',
  },
  code: {
    thoughts: 'A counter with a signal: show `createSignal`, a button, and explain that only the text changes.',
    text: 'Here is a counter:\n\n```tsx\nconst Counter = () => {\n  const [count, setCount] = createSignal(0);\n  return <Button title={() => `Clicked ${count()}`} onPress={() => setCount(count() + 1)} />;\n};\n```\n\nOnly the title is drawn again when `count` changes:\n\n1. the signal is read inside a function\n2. the function runs again when it changes\n3. nothing else is touched',
  },
  plan: {
    thoughts: 'Three steps are enough; keep each one short.',
    text: 'A plan for the week:\n\n- **Monday**: scales, 20 minutes\n- **Wednesday**: the first movement, slowly\n- **Friday**: play it through once, record it\n\n> Rest on the other days.',
  },
};
const prompts = ['What is the weather tomorrow?', 'Show me a counter in code', 'Make a practice plan for the week'];
const pick = (q: string) => answers[/weather/i.test(q) ? 'weather' : /code|counter/i.test(q) ? 'code' : 'plan'];

const Assistant = () => {
  const [list, setList] = createSignal<ChatMessage[]>([]);
  const [busy, setBusy] = createSignal(false);
  let timer: ReturnType<typeof setInterval> | undefined;
  let stop = () => {};
  onCleanup(() => stop());
  let next = 1;
  /** words of a text, a few at a time */
  const stream = (text: string, set: (s: string) => void, done: () => void, ms = 35) => {
    const words = text.split(/(?<=\s)/);
    let n = 0;
    timer = setInterval(() => {
      n = Math.min(words.length, n + 1 + (n % 3));
      set(words.slice(0, n).join(''));
      if (n >= words.length) {
        clearInterval(timer);
        done();
      }
    }, ms);
  };
  const ask = (question: string) => {
    if (busy() || !question) return;
    const a = pick(question);
    const [thinking, setThinking] = createSignal(true);
    const [thoughts, setThoughts] = createSignal('');
    const [tool, setTool] = createSignal<ToolStatus>('running');
    const [result, setResult] = createSignal<unknown>(undefined);
    const [toolShown, setToolShown] = createSignal(false);
    const [text, setText] = createSignal('');
    const [streaming, setStreaming] = createSignal(false);
    const id = next++;
    setBusy(true);
    setList([
      ...list(),
      { id: `q${id}`, mine: true, text: question, time: Date.now() },
      {
        id: `a${id}`, plain: true, name: 'Assistant', time: Date.now(),
        content: () => (
          <>
            <Thinking testID={`ai-think-${id}`} running={thinking} text={thoughts} />
            <Show when={toolShown}>
              <ToolCall testID={`ai-tool-${id}`} name={a.tool?.name ?? ''} args={a.tool?.args} status={tool} result={result} />
            </Show>
            <StreamingMarkdown testID={`ai-text-${id}`} text={text} cursor={streaming} fontSize={15} />
          </>
        ),
      },
    ]);
    const finish = () => {
      clearInterval(timer);
      setThinking(false);
      setStreaming(false);
      setBusy(false);
      stop = () => {};
    };
    stop = finish;
    const answer = () => {
      setStreaming(true);
      stream(a.text, setText, finish, 30);
    };
    stream(a.thoughts, setThoughts, () => {
      setThinking(false);
      if (!a.tool) return answer();
      setToolShown(true);
      timer = setTimeout(() => {
        setTool('done');
        setResult(a.tool!.result);
        answer();
      }, 700) as any;
    }, 45);
  };
  return (
    <View style={{ height: 560, borderRadius: 12, overflow: 'hidden', borderWidth: 1, borderColor: col('separator'), backgroundColor: col('bg') }}>
      <ChatList
        testID='ai' messages={list} showAvatars={false}
        empty={
          <View style={{ alignItems: 'center', gap: 14, paddingTop: 70 }}>
            <View style={{ width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: col('primaryBg') }}>
              <T style={{ fontSize: 26 }}>✨</T>
            </View>
            <T kind='subtitle'>How can I help?</T>
            <Suggestions testID='ai-sugg' items={prompts} onPick={ask} icon={icons.sparkles} style={{ justifyContent: 'center' }} />
          </View>
        }
        footer={
          <Show when={() => list().length > 0 && !busy()}>
            <Suggestions testID='ai-more' items={prompts} onPick={ask} style={{ marginTop: 14 }} />
          </Show>
        }
      />
      <PromptInput testID='ai-input' attach='files' busy={busy} onStop={() => stop()} onSend={(t) => ask(t)} placeholder='Ask anything' style={{ margin: 8 }} />
    </View>
  );
};

/** the pieces by themselves */
const Parts = () => {
  const text = '### Streaming\n\nA text that **grows** while it comes: only its last block is drawn again.\n\n- one\n- two\n\n```ts\nconst done = true;\n```';
  const [shown, setShown] = createSignal(text);
  const [running, setRunning] = createSignal(false);
  let timer: ReturnType<typeof setInterval> | undefined;
  onCleanup(() => clearInterval(timer));
  const replay = () => {
    clearInterval(timer);
    let n = 0;
    setRunning(true);
    timer = setInterval(() => {
      n = Math.min(text.length, n + 4);
      setShown(text.slice(0, n));
      if (n >= text.length) (clearInterval(timer), setRunning(false));
    }, 30);
  };
  return (
    <>
      <StreamingMarkdown testID='parts-md' text={shown} cursor={running} fontSize={15} />
      <Button testID='parts-replay' size='small' title='Again' icon={icons.refreshCw} style={{ alignSelf: 'flex-start' }} onPress={replay} />
      <Thinking testID='parts-think' running={false} seconds={4} text='First the question, then the **tools**, then the answer.' />
      <ToolCall testID='parts-tool' name='search_docs' args={{ query: 'DataTable frozen' }} status='done' result='3 pages found' />
      <ToolCall name='send_mail' args='to: ada@example.com' status='running' />
      <ToolCall name='delete_file' args={{ path: '/tmp/x' }} status='failed' result={{ error: 'not allowed' }} />
    </>
  );
};

export const chat: Example[] = [
  { id: 'chat-messages', title: 'ChatList, ChatBubble, PromptInput, TypingDots', render: Messages },
  { id: 'chat-ai', title: 'An assistant: StreamingMarkdown, Thinking, ToolCall, Suggestions', render: Assistant },
  { id: 'chat-parts', title: 'StreamingMarkdown, Thinking, ToolCall', render: Parts },
];
