/** @jsxImportSource lupine.web */
// Publishing or taking a page offline at a time: the window that sets it, the short text of one.
// What is published then is a copy of the draft as it is when it is set (a later change is not in it).

import { createSignal } from 'lupine.web';
import { call, Schedule } from './store';
import { closeModal, openModal, T } from './ui';
import { when } from './pages';

const two = (n: number) => String(n).padStart(2, '0');
/** for <input type=datetime-local>: 2026-12-20T09:00 (local) */
const local = (d: Date) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${two(d.getHours())}:${two(d.getMinutes())}`;
const at = (days: number, hour: number) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(hour, 0, 0, 0);
  return d;
};

/** ⏱ 12-20 09:00 发布 */
export const scheduleText = (s: Schedule) => `⏱ ${when(s.at)} ${s.action === 'publish' ? T('发布', 'publish') : T('下线', 'offline')}`;
/** the draft was changed after the copy to publish was made */
export const scheduleOld = (s: Schedule, rev: number) => s.action === 'publish' && rev > s.rev;

export interface ScheduleOptions {
  id: string;
  action: Schedule['action'];
  /** the page's schedules now */
  schedules: Schedule[];
  /** the revision of the draft (it must still be that one: read after before(), which saves it) */
  rev?: () => number | undefined;
  before?: () => Promise<boolean>;
  done: (schedules: Schedule[]) => void;
}

export const openSchedule = (o: ScheduleOptions) => {
  const now = o.schedules.find((x) => x.action === o.action);
  const publishAt = o.schedules.find((x) => x.action === 'publish');
  const first = now ? new Date(now.at) : o.action === 'unpublish' && publishAt ? new Date(Date.parse(publishAt.at) + 7 * 86400000) : at(1, 9);
  const [value, setValue] = createSignal(local(first));
  const [note, setNote] = createSignal(now?.note || '');
  const [error, setError] = createSignal('');
  // next Monday (a Monday: the one after)
  const monday = () => at(((8 - new Date().getDay()) % 7) || 7, 9);
  const quick: { label: () => string; date: () => Date }[] = [
    { label: () => T('1 小时后', 'In an hour'), date: () => new Date(Math.ceil((Date.now() + 3600000) / 300000) * 300000) },
    { label: () => T('明天 9:00', 'Tomorrow 9:00'), date: () => at(1, 9) },
    { label: () => T('下周一 9:00', 'Next Monday 9:00'), date: monday },
  ];
  const cancel = async () => {
    const r = await call('admin/page/unschedule', { id: o.id, action: o.action });
    if (r.status !== 'ok') return setError(r.message || r.code);
    o.done(r.schedules);
    closeModal();
  };
  openModal({
    title: o.action === 'publish' ? T('定时发布', 'Publish at a time') : T('定时下线', 'Take offline at a time'),
    okText: now ? T('改时间', 'Change') : T('定好', 'Set'),
    body: (
      <div class='cms-sched-form' data-testid='cms-schedule'>
        <div class='cms-line'>
          <input class='cms-input' type='datetime-local' value={value} min={local(new Date())} onInput={(e: any) => (setValue(e.target.value), setError(''))} />
        </div>
        <div class='cms-line' style='margin-top:6px;gap:6px'>
          {quick.map((q) => (
            <button class='cms-btn small' onClick={() => (setValue(local(q.date())), setError(''))}>{q.label()}</button>
          ))}
        </div>
        {o.action === 'publish' ? (
          <>
            <input class='cms-input' style='margin-top:10px' placeholder={T('说明（可不填）', 'A note (optional)')} value={note} onInput={(e: any) => setNote(e.target.value)} />
            <p class='cms-hint'>
              {T(
                '到时发布的是现在的草稿（存好的这一版）。之后再改的内容不在里面：要发布它们，就再定一次时间。现在就发布的话，这个定时会取消。',
                'What is published then is the draft as it is now (saved). Later changes are not in it: to publish them too, set the time again. Publishing now cancels this.',
              )}
            </p>
          </>
        ) : (
          <p class='cms-hint'>{T('到时访客就看不到这一页了（草稿还在，可以再发布）。', 'Then visitors no longer see it (the draft stays: it can be published again).')}</p>
        )}
        {now ? (
          <p class='cms-hint'>
            {T(`现在定的是 ${when(now.at)}（${now.created_by}）。`, `Set now: ${when(now.at)} (${now.created_by}).`)}{' '}
            <a class='cms-link' onClick={() => void cancel()}>{T('取消这个定时', 'Cancel it')}</a>
          </p>
        ) : null}
        <div class='cms-error'>{error}</div>
      </div>
    ),
    ok: async () => {
      const time = new Date(value());
      if (!value() || isNaN(time.getTime())) return (setError(T('请选一个时间', 'Choose a time')), false);
      if (o.before && !(await o.before())) return (setError(T('没能先保存草稿', 'The draft could not be saved first')), false);
      const r = await call('admin/page/schedule', { id: o.id, action: o.action, at: time.toISOString(), note: note(), ...(o.rev?.() ? { rev: o.rev() } : {}) });
      if (r.status !== 'ok') {
        const text: { [code: string]: () => string } = {
          past_time: () => T('这个时间已经过了', 'That time has passed'),
          offline_first: () => T('下线时间要在发布时间之后', 'It must go offline after it is published'),
          conflict: () => T('页面在别处被改过，请重新打开', 'The page was changed elsewhere: open it again'),
        };
        setError(text[r.code]?.() || r.message || r.code);
        return false;
      }
      o.done(r.schedules);
    },
  });
};
