/** @jsxImportSource lupine.native.core */
// Blocks of members together: Comments (on a record of a collection with `comments`: comments.ts), NoticeBell (how
// many notices are not read) and NoticeList (the notices: notices.ts). They follow the server (live.ts): a new comment
// or notice comes without a reload.

import { Child, createSignal, onCleanup, serverRequest, Text, untrack, View } from 'lupine.native.core';
import { Avatar, Badge, Button, col, Icon, relativeTime, Stars, TextField, Toast } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';
import { defineBlock } from './registry';
import { cmsText, L } from '../shared/i18n';
import { cmsCall, watchLive } from '../render/client';
import { navigator } from '../render/nav';
import type { BlockArgs } from '../render/args';

const say = (b: BlockArgs, key: string, english: string, params?: { [name: string]: unknown }) => cmsText(key, english, b.ctx.lang, params);
const muted = () => ({ fontSize: 12, color: col('textTertiary') });

interface CommentItem {
  id: number;
  parent_id: number | null;
  name: string;
  body: string;
  rating: number | null;
  status: 'shown' | 'pending' | 'hidden';
  created_at: string;
  mine: boolean;
  replies?: CommentItem[];
}
interface CommentsAnswer {
  items: CommentItem[];
  more: boolean;
  total: number;
  rating: { avg: number; n: number } | null;
  may: { comment: boolean; moderate: boolean; rating: boolean };
}

// ---- Comments

defineBlock({
  type: 'Comments',
  label: L('blocks.comments', 'Comments'),
  category: 'data',
  icon: icons.messageCircle,
  fields: [
    { name: 'collection', type: 'collection', label: L('blocks.collection', 'Collection'), default: '', hint: L('blocks.commentsCollectionHint', 'One with comments (Data › the collection › Comments)') },
    { name: 'record', type: 'text', label: L('blocks.commentsRecord', 'The record'), default: '{{ record.id }}', bindable: true, hint: L('blocks.commentsRecordHint', 'Its id: {{ record.id }}') },
    { name: 'title', type: 'text', label: L('blocks.title', 'Title'), default: '' },
    { name: 'placeholder', type: 'text', label: L('blocks.placeholder', 'Placeholder'), default: '' },
    { name: 'login', type: 'plain', label: L('blocks.commentsLogin', 'Sign in at'), default: '/login' },
  ],
  render: (b) => <CommentsView b={b} />,
});

const CommentsView = (p: { b: BlockArgs }): Child => {
  const b = p.b;
  const c = String(untrack(() => b.get('collection')) || '');
  const id = () => Number(b.get('record')) || 0;
  const t = b.testID || 'comments';
  const [answer, setAnswer] = createSignal<CommentsAnswer | null>(null);
  const [text, setText] = createSignal('');
  const [rating, setRating] = createSignal(0);
  const [replyTo, setReplyTo] = createSignal<CommentItem | null>(null);
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal('');
  if (b.ctx.editing)
    return (
      <View testID={b.testID} style={{ ...(b.view as object), gap: 8, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: col('separator') }}>
        <Text style={{ fontWeight: '600' }}>{say(b, 'blocks.comments', 'Comments')}</Text>
        <Text style={muted()}>{c ? `${c} · ${say(b, 'comments.shownHere', 'the comments of the record are shown here')}` : say(b, 'comments.chooseCollection', 'Choose a collection with comments')}</Text>
      </View>
    );
  const load = async () => {
    if (!c || !id()) return;
    const a = await cmsCall(`/api/cms/comments?c=${encodeURIComponent(c)}&id=${id()}&limit=50`);
    if (a.status === 'ok') setAnswer(a as unknown as CommentsAnswer);
  };
  if (!serverRequest()) {
    void load();
    onCleanup(watchLive(`comment:${c}`, () => void load()));
  }
  const send = async () => {
    const body = text().trim();
    if (!body || busy()) return;
    setBusy(true);
    setError('');
    const a = await cmsCall('/api/cms/comment', { c, id: id(), body, rating: replyTo() ? undefined : rating() || undefined, parent: replyTo()?.id, lang: b.ctx.lang });
    setBusy(false);
    if (a.status !== 'ok') {
      setError(a.code === 'too_many' ? say(b, 'comments.tooMany', 'Too many at once: wait a minute.') : (a.errors?.body ? say(b, 'comments.empty', 'Write something first.') : a.message || a.code));
      return;
    }
    if ((a.item as any)?.status === 'pending') Toast.info(say(b, 'comments.waits', 'Thank you: it is shown once a moderator has seen it.'));
    setText('');
    setRating(0);
    setReplyTo(null);
    await load();
  };
  const act = async (path: string, args: { [k: string]: unknown }, ask?: string) => {
    if (ask && !(await confirmed(ask))) return;
    const a = await cmsCall(path, { c, ...args, lang: b.ctx.lang });
    if (a.status !== 'ok') Toast.info(a.message || a.code);
    await load();
  };
  const one = (x: CommentItem, reply: boolean): Child => (
    <View testID={`comment-${x.id}`} style={{ flexDirection: 'row', gap: 10, paddingVertical: 8, marginLeft: reply ? 42 : 0, opacity: x.status === 'shown' ? 1 : 0.6 }}>
      <Avatar name={x.name} size={reply ? 26 : 32} color='auto' />
      <View style={{ flex: 1, gap: 3, minWidth: 0 }}>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <Text style={{ fontWeight: '600', fontSize: 14 }}>{x.name}</Text>
          <Text style={muted()}>{relativeTime(x.created_at)}</Text>
          {x.rating ? <Stars value={x.rating} readonly size={12} /> : null}
          {x.status !== 'shown' ? <Text style={{ ...muted(), color: col('warning') }}>{x.status === 'pending' ? say(b, 'comments.pending', 'waiting for a moderator') : say(b, 'comments.hidden', 'hidden')}</Text> : null}
        </View>
        <Text style={{ fontSize: 14, lineHeight: 20 }} selectable>{x.body}</Text>
        <View style={{ flexDirection: 'row', gap: 14 }}>
          {!reply && answer()?.may.comment ? <Text testID={`comment-${x.id}-reply`} style={{ ...muted(), color: col('primary') }} onPress={() => setReplyTo(x)}>{say(b, 'comments.reply', 'Reply')}</Text> : null}
          {answer()?.may.moderate && x.status !== 'shown' ? <Text testID={`comment-${x.id}-show`} style={{ ...muted(), color: col('primary') }} onPress={() => act('/api/cms/comment/status', { comment: x.id, status: 'shown' })}>{say(b, 'comments.show', 'Show')}</Text> : null}
          {answer()?.may.moderate && x.status === 'shown' ? <Text testID={`comment-${x.id}-hide`} style={muted()} onPress={() => act('/api/cms/comment/status', { comment: x.id, status: 'hidden' })}>{say(b, 'comments.hide', 'Hide')}</Text> : null}
          {x.mine || answer()?.may.moderate ? <Text testID={`comment-${x.id}-delete`} style={muted()} onPress={() => act('/api/cms/comment/delete', { comment: x.id }, say(b, 'comments.deleteQ', 'Delete this comment?'))}>{say(b, 'comments.delete', 'Delete')}</Text> : null}
        </View>
      </View>
    </View>
  );
  const title = () => String(b.get('title') || '');
  return (
    <View testID={b.testID} style={{ ...(b.view as object), gap: 6 }}>
      {() => {
        const a = answer();
        const head = title() || say(b, 'comments.title', 'Comments');
        return (
          <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
            <Text style={{ fontSize: 17, fontWeight: '700' }}>{a?.total ? `${head} (${a.total})` : head}</Text>
            {a?.rating ? <Stars value={a.rating.avg} readonly size={14} allowHalf /> : null}
            {a?.rating ? <Text style={muted()}>{`${a.rating.avg} · ${a.rating.n}`}</Text> : null}
          </View>
        );
      }}
      {() => {
        const a = answer();
        if (!a) return null;
        if (!a.may.comment) {
          if (b.ctx.user()) return null;
          return (
            <Text testID={`${t}-login`} style={{ fontSize: 14, color: col('primary'), paddingVertical: 6 }} onPress={() => navigator.go(`${String(b.get('login') || '/login')}?next=${encodeURIComponent(b.ctx.path)}`)}>
              {say(b, 'comments.signIn', 'Sign in to comment')}
            </Text>
          );
        }
        return (
          <View style={{ gap: 8 }}>
            {() => (replyTo() ? (
              <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                <Icon name={icons.cornerDownRight} size={14} color={col('textTertiary')} />
                <Text style={muted()}>{say(b, 'comments.replyTo', 'Reply to {name}', { name: replyTo()!.name })}</Text>
                <Text style={{ ...muted(), color: col('primary') }} onPress={() => setReplyTo(null)}>×</Text>
              </View>
            ) : a.may.rating ? <Stars value={rating} onChange={setRating} size={22} allowHalf={false} testID={`${t}.rating`} /> : null)}
            <TextField value={text} onChangeText={setText} multiline minRows={2} placeholder={String(b.get('placeholder') || '') || say(b, 'comments.placeholder', 'Write a comment')} error={error} testID={`${t}.body`} />
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
              <Button title={say(b, 'comments.send', 'Send')} kind='primary' size='small' icon={icons.send} loading={busy} onPress={send} testID={`${t}.send`} />
            </View>
          </View>
        );
      }}
      {() => {
        const a = answer();
        if (!a) return null;
        if (!a.items.length) return <Text style={{ ...muted(), paddingVertical: 8 }}>{say(b, 'comments.none', 'No comments yet.')}</Text>;
        return (
          <View>
            {a.items.map((x) => (
              <View style={{ borderTopWidth: 1, borderTopColor: col('separator') }}>
                {one(x, false)}
                {(x.replies || []).map((r) => one(r, true))}
              </View>
            ))}
          </View>
        );
      }}
    </View>
  );
};

/** asks before something that can't be undone (the dialog of the app; the browser's in a page without one) */
const confirmed = async (text: string): Promise<boolean> => {
  const g = globalThis as any;
  if (typeof g.confirm === 'function') return !!g.confirm(text);
  return true;
};

// ---- notices

interface NoticeItem {
  id: number;
  title: string;
  body: string | null;
  link: string | null;
  read: boolean;
  created_at: string;
}
/** the notices of the member, shared by the bells and lists of the page; they follow the server */
const [notices, setNotices] = createSignal<{ items: NoticeItem[]; unread: number } | null>(null);
let users = 0;
let stopWatching: (() => void) | undefined;
let noticeLang = 'en';
const loadNotices = async () => {
  const a = await cmsCall(`/api/cms/notices?limit=30&lang=${encodeURIComponent(noticeLang)}`);
  if (a.status === 'ok') setNotices({ items: a.items as NoticeItem[], unread: Number(a.unread) || 0 });
  else if (a.code === 'sign_in') setNotices(null);
};
const useNotices = (lang: string) => {
  if (serverRequest()) return;
  noticeLang = lang;
  if (!users++) {
    void loadNotices();
    stopWatching = watchLive('$notice', () => void loadNotices());
  }
  onCleanup(() => {
    if (!--users) {
      stopWatching?.();
      stopWatching = undefined;
    }
  });
};
const readNotice = async (n?: NoticeItem) => {
  await cmsCall('/api/cms/notices/read', n ? { ids: [n.id] } : {});
  await loadNotices();
};

defineBlock({
  type: 'NoticeBell',
  label: L('blocks.noticeBell', 'Notice bell'),
  category: 'navigation',
  icon: icons.bell,
  fields: [
    { name: 'to', type: 'plain', label: L('blocks.noticeBellTo', 'Goes to'), default: '/notices' },
    { name: 'size', type: 'number', label: L('blocks.iconSize', 'Size'), default: 22, min: 12, max: 48 },
  ],
  render: (b) => {
    if (!b.ctx.user() && !b.ctx.editing) return null;
    if (!b.ctx.editing) useNotices(b.ctx.lang);
    const size = Number(untrack(() => b.get('size'))) || 22;
    const count = () => notices()?.unread || 0;
    return (
      <View testID={b.testID || 'notice-bell'} style={{ ...(b.view as object), padding: 4 }} onPress={b.ctx.editing ? undefined : () => navigator.go(String(b.get('to') || '/notices'))}>
        <Badge count={count} offset={[-4, -2]}>
          <Icon name={icons.bell} size={size} color={col('text')} />
        </Badge>
      </View>
    );
  },
});

defineBlock({
  type: 'NoticeList',
  label: L('blocks.noticeList', 'Notices'),
  category: 'data',
  icon: icons.bell,
  fields: [{ name: 'title', type: 'text', label: L('blocks.title', 'Title'), default: '' }],
  render: (b) => {
    if (b.ctx.editing)
      return (
        <View testID={b.testID} style={{ ...(b.view as object), padding: 12, borderRadius: 10, borderWidth: 1, borderColor: col('separator') }}>
          <Text style={muted()}>{say(b, 'notices.shownHere', 'The notices of the member who is signed in')}</Text>
        </View>
      );
    useNotices(b.ctx.lang);
    const open = async (n: NoticeItem) => {
      if (!n.read) await readNotice(n);
      if (n.link) navigator.go(n.link);
    };
    return (
      <View testID={b.testID || 'notices'} style={{ ...(b.view as object), gap: 4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Text style={{ flex: 1, fontSize: 17, fontWeight: '700' }}>{() => String(b.get('title') || '') || say(b, 'notices.title', 'Notices')}</Text>
          {() => ((notices()?.unread || 0) > 0 ? <Button title={say(b, 'notices.readAll', 'All read')} size='small' kind='ghost' icon={icons.check} onPress={() => readNotice()} testID='notices-read-all' /> : null)}
        </View>
        {() => {
          const list = notices();
          if (!list) return b.ctx.user() ? null : <Text style={muted()}>{say(b, 'notices.signIn', 'Sign in to see your notices.')}</Text>;
          if (!list.items.length) return <Text style={{ ...muted(), paddingVertical: 10 }}>{say(b, 'notices.none', 'Nothing new.')}</Text>;
          return list.items.map((n) => (
            <View testID={`notice-${n.id}`} onPress={() => open(n)} style={{ flexDirection: 'row', gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: col('separator') }}>
              <View style={{ width: 8, height: 8, borderRadius: 4, marginTop: 6, backgroundColor: n.read ? 'transparent' : col('primary') }} />
              <View style={{ flex: 1, gap: 2, minWidth: 0 }}>
                <Text style={{ fontSize: 14, fontWeight: n.read ? '400' : '600' }}>{n.title}</Text>
                {n.body ? <Text style={{ fontSize: 13, color: col('textSecondary') }} numberOfLines={2}>{n.body}</Text> : null}
                <Text style={muted()}>{relativeTime(n.created_at)}</Text>
              </View>
            </View>
          ));
        }}
      </View>
    );
  },
});
