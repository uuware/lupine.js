import { createSignal, Image, MaybeSignal, onCleanup, Text, View } from 'lupine.native.core';
import { Button, Card, col, EmptyView, Icon, IconName, router, t, Toast, tr } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';
import { Answer, api } from './api';
import { Story } from './stories';

// Pieces that several pages use.

export const back = () => void router.back();

/** the message of the API as a toast; true if it went well */
export const report = (answer: Answer, success?: string) => {
  if (answer.status === 'ok') {
    Toast.success(success || answer.message || t('api.done', 'Done'));
    return true;
  }
  Toast.error(answer.message || t('api.failed', 'Something went wrong'));
  return false;
};

export const categoryName = (c: string) =>
  ({
    all: t('cat.all', 'All'),
    chinese: t('cat.chinese', 'Chinese'),
    europe: t('cat.europe', 'Europe'),
    asia: t('cat.asia', 'Asia'),
    dimension: t('cat.dimension', 'Dimension'),
    ancient: t('cat.ancient', 'Ancient'),
    simple: t('cat.simple', 'Simple'),
  })[c] || c;

const Count = (p: { icon: IconName; n: number }) => (
  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
    <Icon name={p.icon} size={14} color={col('textTertiary')} />
    <Text style={{ fontSize: 12, color: col('textTertiary') }}>{String(p.n)}</Text>
  </View>
);

/** a story in the grid of the home page */
export const StoryCard = (p: { story: Story }) => (
  <Card onPress={() => router.push(`/story/${p.story.id}`)} style={{ padding: 0, overflow: 'hidden' }} testID={`story-${p.story.id}`}>
    <Image src={p.story.cover} resizeMode='cover' style={{ width: '100%', aspectRatio: 800 / 520 }} />
    <View style={{ padding: 10, gap: 4 }}>
      <Text numberOfLines={1} style={{ fontSize: 15, fontWeight: '600', color: col('text') }}>{p.story.title}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Text numberOfLines={1} style={{ flex: 1, fontSize: 12, color: col('textSecondary') }}>{p.story.author}</Text>
        <Count icon={icons.eye} n={p.story.views} />
        <Count icon={icons.heart} n={p.story.favorites} />
      </View>
    </View>
  </Card>
);

/** a story in a list: the favorites */
export const StoryRow = (p: { story: Story; testID?: string }) => (
  <Card onPress={() => router.push(`/story/${p.story.id}`)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 8 }} testID={p.testID}>
    <Image src={p.story.cover} resizeMode='cover' style={{ width: 72, height: 47, borderRadius: 6 }} />
    <View style={{ flex: 1, gap: 2 }}>
      <Text numberOfLines={1} style={{ fontSize: 16, color: col('text') }}>{p.story.title}</Text>
      <Text numberOfLines={1} style={{ fontSize: 12, color: col('textSecondary') }}>{p.story.author}</Text>
    </View>
    <Icon name={icons.chevronRight} size={16} color={col('textTertiary')} />
  </Card>
);

/** in place of a page that needs a sign-in */
export const SignInFirst = (p: { title: MaybeSignal<string>; testID: string }) => (
  <View style={{ alignItems: 'center', gap: 4, paddingBottom: 24 }}>
    <EmptyView icon={icons.lock} title={p.title} />
    <Button title={tr('auth.signIn', 'Sign in')} kind='primary' onPress={() => router.push('/login')} testID={p.testID} />
  </View>
);

/** Sends a code by e-mail (sign-in, a new password), then waits a minute, as the API does. */
export const CodeButton = (p: { email: () => string; ready: () => boolean; onInvalid: () => void; testID: string }) => {
  const [wait, setWait] = createSignal(0);
  const [busy, setBusy] = createSignal(false);
  let timer: ReturnType<typeof setInterval> | undefined;
  onCleanup(() => clearInterval(timer));
  const send = async () => {
    if (!p.ready()) return p.onInvalid();
    if (busy() || wait() > 0) return;
    setBusy(true);
    const answer = await api.sendCode(p.email());
    setBusy(false);
    if (!report(answer, t('auth.codeSent', 'If the address has an account, a code is on its way'))) return;
    setWait(60);
    clearInterval(timer);
    timer = setInterval(() => {
      setWait(wait() - 1);
      if (wait() <= 0) clearInterval(timer);
    }, 1000);
  };
  return (
    <Button
      title={() => (wait() > 0 ? t('auth.sendAgainIn', 'Send again in {n} s', { n: wait() }) : t('auth.sendCode', 'Send a code'))}
      kind='outline' block loading={busy} disabled={() => wait() > 0} onPress={send} testID={p.testID}
    />
  );
};
