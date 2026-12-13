import { createSignal, onCleanup, View } from 'lupine.native.core';
import { Button, ChatList, ChatListHandle, ChatMessage, CodeBlock, col, formatDuration, Questionnaire, T, Trace, TraceStep, traceSummary } from '../../index';
import type { Example } from '../types';

// ---- Trace: a run that goes on by itself

const run: TraceStep[] = [
  { id: 'think', title: 'Understand the request', kind: 'thought', status: 'done', duration: 820, detail: 'Change the date picker so that weeks start on Monday.' },
  {
    id: 'search', title: 'Search the code', kind: 'search', status: 'done', duration: 1430, output: { query: 'firstDayOfWeek', files: ['pickers.tsx', 'date-range.tsx'] },
    steps: [
      { id: 'grep', title: 'grep firstDayOfWeek', kind: 'tool', status: 'done', duration: 310 },
      { id: 'read', title: 'Read pickers.tsx', kind: 'read', status: 'done', duration: 1120 },
    ],
  },
  { id: 'edit', title: 'Edit pickers.tsx', kind: 'write', status: 'done', duration: 2210, output: '+ const first = p.firstDay ?? 1;\n- const first = 0;' },
  { id: 'test', title: 'Run the tests', kind: 'code', status: 'running' },
  { id: 'report', title: 'Write the answer', kind: 'message', status: 'pending' },
];
const Traces = () => {
  const [steps, setSteps] = createSignal(run);
  const timers: ReturnType<typeof setTimeout>[] = [];
  onCleanup(() => timers.forEach(clearTimeout));
  const set = (id: string, change: Partial<TraceStep>) => setSteps(steps().map((s) => (s.id === id ? { ...s, ...change } : s)));
  const go = (fail: boolean) => {
    setSteps(run);
    timers.push(setTimeout(() => set('test', fail ? { status: 'failed', duration: 3100, detail: '2 of 48 failed: DatePicker › week start' } : { status: 'done', duration: 3100, output: '48 passed' }), 1200));
    timers.push(setTimeout(() => !fail && set('report', { status: 'running' }), 1300));
    timers.push(setTimeout(() => (fail ? set('report', { status: 'skipped' }) : set('report', { status: 'done', duration: 900 })), 2200));
  };
  return (
    <>
      <Trace testID='trace' title='Run' steps={steps} />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button testID='trace-go' size='small' title='Run again' onPress={() => go(false)} />
        <Button testID='trace-fail' size='small' title='Run, a test fails' onPress={() => go(true)} />
      </View>
      <T kind='caption' style={{ color: col('textTertiary') }}>Press a step to see what it gave; the header folds the whole run.</T>
    </>
  );
};

// ---- ChatList: new messages while scrolled up

const NewMessages = () => {
  const now = Date.now();
  const [list, setList] = createSignal<ChatMessage[]>(Array.from({ length: 14 }, (_, i) => ({ id: i, name: 'Ada', mine: i % 3 === 2, text: `Message ${i + 1}`, time: now - (14 - i) * 60000 })));
  let next = 100;
  let chat: ChatListHandle;
  const add = () => setList([...list(), { id: next++, name: 'Ada', text: `New message ${next - 100}`, time: Date.now() }]);
  return (
    <>
      <View style={{ height: 300, borderRadius: 12, overflow: 'hidden', borderWidth: 1, borderColor: col('separator'), backgroundColor: col('bg') }}>
        <ChatList testID='newmsgs' messages={list} ref={(h) => (chat = h)} />
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button testID='newmsgs-add' size='small' title='A new message' onPress={add} />
        <Button testID='newmsgs-top' size='small' title='To the top' onPress={() => chat.scrollTo(0)} />
      </View>
      <T kind='caption' style={{ color: col('textTertiary') }}>Scroll up, then add messages: the button down counts them.</T>
    </>
  );
};

// ---- CodeBlock: a diff, highlighted lines, a title

const diff = `import { createSignal } from 'lupine.core';

-const first = 0;
+const first = p.firstDay ?? 1;
 export const weekDays = (locale: string) => {
-  return names(locale);
+  return rotate(names(locale), first);
 };`;
const Diffs = () => (
  <>
    <CodeBlock testID='diff' title='src/pickers.tsx' language='ts' diff code={diff} lineNumbers />
    <CodeBlock testID='marked' title='counter.tsx' language='tsx' highlightLines={[2, 3]} code={'const Counter = () => {\n  const [count, setCount] = createSignal(0);\n  return <Button title={() => `${count()}`} onPress={() => setCount(count() + 1)} />;\n};'} />
  </>
);

// ---- Questionnaire

const questions = [
  { id: 'nps', type: 'scale' as const, title: 'How likely are you to recommend us to a friend?', min: 0, max: 10, labels: ['Not likely', 'Very likely'] as [string, string], required: true },
  { id: 'why', type: 'text' as const, title: 'What could we do better?', multiline: true, placeholder: 'A few words', when: (a: any) => typeof a.nps === 'number' && a.nps <= 6 },
  { id: 'use', type: 'multiple' as const, title: 'What do you use it for?', options: ['Work', 'School', 'Music', 'Games'], min: 1, required: true },
  { id: 'often', type: 'single' as const, title: 'How often?', options: [{ label: 'Every day', value: 'day' }, { label: 'Every week', value: 'week' }, { label: 'Now and then', value: 'rarely' }] },
  { id: 'stars', type: 'rating' as const, title: 'Rate the new design' },
  { id: 'news', type: 'yesno' as const, title: 'Shall we write to you about new versions?', required: true },
];
const Surveys = () => {
  const [sent, setSent] = createSignal('');
  const [again, setAgain] = createSignal(0);
  return (
    <>
      {() => (
        again(),
        (
          <Questionnaire
            testID='quiz' questions={questions}
            onSubmit={async (a) => { await new Promise((r) => setTimeout(r, 300)); setSent(JSON.stringify(a)); }}
            done={<View style={{ gap: 8 }}><T>Thank you!</T><Button testID='quiz-again' size='small' title='Once more' onPress={() => (setSent(''), setAgain(again() + 1))} style={{ alignSelf: 'flex-start' }} /></View>}
          />
        )
      )}
      <T testID='quiz-sent' kind='caption'>{() => sent() || '(not sent)'}</T>
      <T kind='caption'>All in one page (paged=false):</T>
      <Questionnaire testID='quiz2' paged={false} questions={questions.slice(2, 4)} onSubmit={(a) => setSent(JSON.stringify(a))} />
    </>
  );
};

export const chatMore: Example[] = [
  {
    id: 'trace', title: 'Trace (the steps of an agent), Marker', render: Traces,
    test: async (t) => {
      t.check('traceSummary', traceSummary(run).count, 7);
      t.check('formatDuration', formatDuration(1430), '1.4 s');
      t.check('Trace: the summary', t.text('trace-summary'), '7 steps · 4.5 s');
      t.check('Trace: folded output', t.exists('trace-search-output'), false);
      await t.click('trace-search-toggle', 400);
      t.check('Trace: unfolded', t.text('trace-search-output'), (v: string) => v.includes('pickers.tsx'));
      t.check('Trace: steps inside', t.exists('trace-grep'), true);
      await t.click('trace-fail', 1600);
      t.check('Trace: a failure', t.text('trace-summary'), (v: string) => v.includes('1 failed'));
      t.check('Trace: what was unfolded stays', t.exists('trace-search-output'), true);
      await t.shot('chat-trace');
      const tall = Number(t.act('trace', 'height'));
      await t.click('trace-header', 500);
      t.check('Trace: folded', Number(t.act('trace', 'height')) < tall - 100, true);
      await t.click('trace-header', 400);
    },
  },
  {
    id: 'chat-new', title: 'ChatList: new messages while scrolled up', render: NewMessages,
    test: async (t) => {
      await t.sleep(400);
      t.check('ChatList: at the bottom, no button', t.exists('newmsgs-down'), false);
      await t.click('newmsgs-top', 500);
      t.check('ChatList: up, the button', await t.until(() => t.exists('newmsgs-down'), 1500), true);
      await t.click('newmsgs-add', 150);
      await t.click('newmsgs-add', 300);
      t.check('ChatList: counted', t.text('newmsgs-new'), '2 new');
      await t.shot('chat-new');
      await t.click('newmsgs-down', 700);
      t.check('ChatList: down again', await t.until(() => !t.exists('newmsgs-down'), 1500), true);
    },
  },
];

export const displayDiff: Example[] = [
  {
    id: 'codediff', title: 'CodeBlock: diff, highlighted lines, title', render: Diffs,
    test: async (t) => {
      t.check('CodeBlock: title', t.text('diff-title'), 'src/pickers.tsx');
      t.check('CodeBlock: an added line', t.exists('diff-add-4'), true);
      t.check('CodeBlock: a removed line', t.exists('diff-del-3'), true);
      t.check('CodeBlock: a context line is not marked', t.exists('diff-add-5') || t.exists('diff-del-5'), false);
      t.check('CodeBlock: highlighted lines', t.exists('marked-mark-2') && t.exists('marked-mark-3') && !t.exists('marked-mark-1'), true);
      await t.shot('display-codediff');
    },
  },
];

export const formsSurvey: Example[] = [
  {
    id: 'questionnaire', title: 'Questionnaire', render: Surveys,
    test: async (t) => {
      t.check('Questionnaire: 1 of 5', t.text('quiz-progress'), '1 / 5');
      await t.click('quiz-next', 200);
      t.check('Questionnaire: required', t.exists('quiz-q-nps-error'), true);
      await t.click('quiz-q-nps-4', 150);
      t.check('Questionnaire: a question that depends on it', t.text('quiz-progress'), '1 / 6');
      await t.click('quiz-next', 300);
      t.check('Questionnaire: next', t.exists('quiz-q-why'), true);
      await t.click('quiz-back', 300);
      await t.click('quiz-q-nps-9', 150);
      t.check('Questionnaire: asked no more', t.text('quiz-progress'), '1 / 5');
      await t.click('quiz-next', 300);
      await t.click('quiz-q-use-Music', 150);
      await t.click('quiz-next', 300);
      await t.click('quiz-next', 300);
      await t.click('quiz-q-stars-4', 150);
      await t.click('quiz-next', 300);
      t.check('Questionnaire: the last one', t.exists('quiz-submit'), true);
      await t.click('quiz-q-news-yes', 150);
      await t.shot('forms-questionnaire');
      await t.click('quiz-submit', 900);
      t.check('Questionnaire: sent, only answered ones', t.text('quiz-sent'), '{"nps":9,"use":["Music"],"stars":4,"news":"yes"}');
      t.check('Questionnaire: done', t.exists('quiz-done'), true);
      await t.click('quiz-again', 300);
      // all in one page
      await t.click('quiz2-submit', 200);
      t.check('Questionnaire paged=false: errors', t.exists('quiz2-q-use-error'), true);
      await t.click('quiz2-q-use-Work', 150);
      await t.click('quiz2-q-often-week', 150);
      await t.click('quiz2-submit', 300);
      t.check('Questionnaire paged=false: sent', t.text('quiz-sent'), '{"use":["Work"],"often":"week"}');
    },
  },
];
