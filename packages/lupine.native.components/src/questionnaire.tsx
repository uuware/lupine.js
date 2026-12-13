// A questionnaire: Questionnaire (questions of several kinds: one choice, several, a scale, stars, yes or no, a text;
// one at a time with a progress bar, or all in one page; required ones checked; questions that depend on earlier
// answers). questionError and visibleQuestions are the pure part.
import { Child, MaybeSignal, Style, Text, View, ViewStyle } from 'lupine.native.core';
import { createMemo, createSignal, untrack } from 'lupine.core';
import { CheckboxGroup, Options, Progress, RadioGroup, Stars } from './controls';
import { t, tr } from './i18n';
import { col, theme } from './theme';
import { Button, Str, TextField, val } from './ui';

export type QuestionType = 'single' | 'multiple' | 'scale' | 'rating' | 'yesno' | 'text';
export interface Question {
  id: string;
  type: QuestionType;
  title: Str;
  description?: Str;
  required?: boolean;
  /** single, multiple */
  options?: Options<string>;
  /** scale: the lowest and highest (default 1 and 5; 0 and 10 for a net promoter score); multiple: how many at least and at most; rating: the stars (max) */
  min?: number;
  max?: number;
  /** scale: the words at its two ends */
  labels?: [Str, Str];
  /** text */
  placeholder?: Str;
  multiline?: boolean;
  /** asked only when the answers so far say so */
  when?: (answers: Answers) => boolean;
}
export type Answers = { [id: string]: unknown };

/** the questions that are asked with these answers (when) */
export const visibleQuestions = (questions: readonly Question[], answers: Answers) => questions.filter((q) => !q.when || q.when(answers));

const empty = (v: unknown) => v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0) || (typeof v === 'string' && !v.trim());
/** what is wrong with an answer: required, too few or too many chosen; null when it is fine */
export const questionError = (q: Question, answer: unknown): string | null => {
  if (empty(answer)) return q.required ? t('ln.required', 'Required') : null;
  if (q.type === 'multiple' && Array.isArray(answer)) {
    if (q.min !== undefined && answer.length < q.min) return t('ln.chooseAtLeast', 'Choose at least {n}', { n: q.min });
    if (q.max !== undefined && answer.length > q.max) return t('ln.chooseAtMost', 'Choose at most {n}', { n: q.max });
  }
  return null;
};

export interface QuestionnaireProps {
  questions: readonly Question[];
  /** the answers (by the id of the question); without it they are kept inside */
  value?: MaybeSignal<Answers>;
  onChange?: (answers: Answers) => void;
  /** all answered and fine; may be async (the button shows that it waits) */
  onSubmit: (answers: Answers) => unknown;
  /** one question at a time (default) or all of them in one page */
  paged?: boolean;
  submitText?: Str;
  /** shown instead of the questions after onSubmit */
  done?: Child;
  style?: Style<ViewStyle>;
  testID?: string;
}

/**
 * <Questionnaire questions={[{ id: 'nps', type: 'scale', min: 0, max: 10, title: 'Would you recommend us?' }, ...]} onSubmit={send} />
 * testIDs: <testID>-q-<id> (a question), -q-<id>-<option> (an option, a number of a scale, -yes/-no), -q-<id>-error,
 * -progress, -back, -next, -submit, -done.
 */
export const Questionnaire = (p: QuestionnaireProps) => {
  const id = p.testID ?? 'quiz';
  const [own, setOwn] = createSignal<Answers>({});
  const answers = () => (p.value === undefined ? own() : val(p.value));
  const setAnswer = (qid: string, v: unknown) => {
    const next = { ...answers(), [qid]: v };
    if (p.value === undefined) setOwn(next);
    p.onChange?.(next);
  };
  // the same list while the same questions are asked: they are not made again with each answer
  let asked: Question[] = [];
  const visible = createMemo(() => {
    const now = visibleQuestions(p.questions, answers());
    return now.length === asked.length && now.every((q, i) => q === asked[i]) ? asked : (asked = now);
  });
  const paged = p.paged !== false;
  const [index, setIndex] = createSignal(0);
  const [tried, setTried] = createSignal<{ [id: string]: boolean }>({});
  const [sending, setSending] = createSignal(false);
  const [finished, setFinished] = createSignal(false);
  const errorOf = (q: Question) => (tried()[q.id] ? questionError(q, answers()[q.id]) : null);
  const current = () => visible()[Math.min(index(), visible().length - 1)];

  const body = (q: Question) => {
    const qid = `${id}-q-${q.id}`;
    const a = () => answers()[q.id];
    switch (q.type) {
      case 'single':
        return <RadioGroup testID={qid} cards options={q.options ?? []} value={() => (a() as string) ?? null} onChange={(v) => setAnswer(q.id, v)} />;
      case 'multiple':
        return <CheckboxGroup testID={qid} cards options={q.options ?? []} value={() => (a() as string[]) ?? []} onChange={(v) => setAnswer(q.id, v)} max={q.max} />;
      case 'yesno':
        return (
          <RadioGroup testID={qid} cards horizontal options={[{ label: tr('ln.yes', 'Yes'), value: 'yes' }, { label: tr('ln.no', 'No'), value: 'no' }]} value={() => (a() as string) ?? null} onChange={(v) => setAnswer(q.id, v)} />
        );
      case 'rating':
        return <Stars testID={qid} size={34} max={q.max ?? 5} value={() => Number(a() ?? 0)} onChange={(v) => setAnswer(q.id, v)} />;
      case 'text':
        return <TextField testID={qid} multiline={q.multiline} minRows={q.multiline ? 3 : undefined} placeholder={q.placeholder} value={() => (a() as string) ?? ''} onChangeText={(v) => setAnswer(q.id, v)} />;
      case 'scale': {
        const min = q.min ?? 1;
        const max = q.max ?? 5;
        const numbers = Array.from({ length: max - min + 1 }, (_, i) => min + i);
        return (
          <View style={{ gap: 6 }}>
            <View style={{ flexDirection: 'row', gap: numbers.length > 7 ? 3 : 6 }}>
              {numbers.map((n) => {
                const on = () => a() === n;
                return (
                  <View
                    testID={`${qid}-${n}`} onPress={() => setAnswer(q.id, n)}
                    style={{
                      flex: 1, height: 40, borderRadius: 8, alignItems: 'center', justifyContent: 'center', borderWidth: 1,
                      borderColor: () => theme().c[on() ? 'primary' : 'border'], backgroundColor: () => theme().c[on() ? 'primary' : 'buttonBg'],
                    }}
                  >
                    <Text style={{ fontSize: 15, fontWeight: '600', color: () => theme().c[on() ? 'onPrimary' : 'text'] }}>{String(n)}</Text>
                  </View>
                );
              })}
            </View>
            {q.labels && (
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ fontSize: 12, color: col('textTertiary') }}>{q.labels[0]}</Text>
                <Text style={{ fontSize: 12, color: col('textTertiary') }}>{q.labels[1]}</Text>
              </View>
            )}
          </View>
        );
      }
    }
  };
  const question = (q: Question, number?: number) => (
    <View testID={`${id}-q-${q.id}`} style={{ gap: 10 }}>
      <View style={{ gap: 3 }}>
        <Text style={{ fontSize: 17, fontWeight: '600', color: col('text') }}>
          {() => `${number !== undefined ? `${number}. ` : ''}${val(q.title)}`}
          {q.required ? <Text style={{ color: col('error') }}> *</Text> : null}
        </Text>
        {q.description !== undefined && <Text style={{ fontSize: 14, color: col('textSecondary') }}>{q.description}</Text>}
      </View>
      {body(q)}
      {() => {
        const e = errorOf(q);
        return e ? <Text testID={`${id}-q-${q.id}-error`} style={{ fontSize: 13, color: col('error') }}>{e}</Text> : null;
      }}
    </View>
  );
  const check = (list: readonly Question[]) => {
    setTried({ ...tried(), ...Object.fromEntries(list.map((q) => [q.id, true])) });
    return list.every((q) => !questionError(q, answers()[q.id]));
  };
  const submit = async () => {
    if (!check(visible())) {
      if (paged) setIndex(Math.max(0, visible().findIndex((q) => questionError(q, answers()[q.id]))));
      return;
    }
    setSending(true);
    try {
      // only the answers of the questions that were asked
      const given = Object.fromEntries(visible().map((q) => [q.id, answers()[q.id]]).filter(([, v]) => !empty(v)));
      await p.onSubmit(given);
      setFinished(true);
    } finally {
      setSending(false);
    }
  };
  const next = () => {
    if (!check([current()])) return;
    if (index() < visible().length - 1) setIndex(index() + 1);
    else submit();
  };
  const last = () => index() >= visible().length - 1;
  return (
    <View testID={id} style={{ gap: 18, ...p.style }}>
      {() =>
        finished() && p.done !== undefined ? (
          <View testID={`${id}-done`}>{p.done}</View>
        ) : paged ? (
          <View style={{ gap: 18 }}>
            <View style={{ gap: 6 }}>
              <Text testID={`${id}-progress`} style={{ fontSize: 13, color: col('textSecondary') }}>{() => `${Math.min(index(), visible().length - 1) + 1} / ${visible().length}`}</Text>
              <Progress value={() => (Math.min(index(), visible().length - 1) + 1) / Math.max(1, visible().length)} height={4} />
            </View>
            {() => {
              const q = current();
              return q ? untrack(() => question(q)) : null;
            }}
            <View style={{ flexDirection: 'row', gap: 10 }}>
              {() => (index() > 0 ? <Button testID={`${id}-back`} title={tr('ln.previous', 'Back')} onPress={() => setIndex(index() - 1)} /> : null)}
              <View style={{ flex: 1 }} />
              {() =>
                last() ? (
                  <Button testID={`${id}-submit`} kind='primary' loading={sending} title={p.submitText ?? tr('ln.submit', 'Submit')} onPress={next} />
                ) : (
                  <Button testID={`${id}-next`} kind='primary' title={tr('ln.next', 'Next')} onPress={next} />
                )
              }
            </View>
          </View>
        ) : (
          <View style={{ gap: 24 }}>
            {() => visible().map((q, i) => untrack(() => question(q, i + 1)))}
            <Button testID={`${id}-submit`} kind='primary' block loading={sending} title={p.submitText ?? tr('ln.submit', 'Submit')} onPress={submit} />
          </View>
        )
      }
    </View>
  );
};
