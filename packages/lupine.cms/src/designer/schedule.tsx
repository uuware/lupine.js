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

/** ⏱ 12-20 09:00 publish */
export const scheduleText = (s: Schedule) => `⏱ ${when(s.at)} ${s.action === 'publish' ? T('schedule.publish', 'publish') : T('schedule.offline', 'offline')}`;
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
    { label: () => T('schedule.inAnHour', 'In an hour'), date: () => new Date(Math.ceil((Date.now() + 3600000) / 300000) * 300000) },
    { label: () => T('schedule.tomorrow900', 'Tomorrow 9:00'), date: () => at(1, 9) },
    { label: () => T('schedule.nextMonday900', 'Next Monday 9:00'), date: monday },
  ];
  const cancel = async () => {
    const r = await call('admin/page/unschedule', { id: o.id, action: o.action });
    if (r.status !== 'ok') return setError(r.message || r.code);
    o.done(r.schedules);
    closeModal();
  };
  openModal({
    title: o.action === 'publish' ? T('schedule.publishAtATime', 'Publish at a time') : T('schedule.takeOfflineAtA', 'Take offline at a time'),
    okText: now ? T('schedule.change', 'Change') : T('schedule.set', 'Set'),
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
            <input class='cms-input' style='margin-top:10px' placeholder={T('schedule.aNoteOptional', 'A note (optional)')} value={note} onInput={(e: any) => setNote(e.target.value)} />
            <p class='cms-hint'>
              {T('schedule.whatIsPublishedThen', 'What is published then is the draft as it is now (saved). Later changes are not in it: to publish them too, set the time again. Publishing now cancels this.')}
            </p>
          </>
        ) : (
          <p class='cms-hint'>{T('schedule.thenVisitorsNoLonger', 'Then visitors no longer see it (the draft stays: it can be published again).')}</p>
        )}
        {now ? (
          <p class='cms-hint'>
            {T('schedule.setNow', 'Set now: {at} ({by}).', { at: when(now.at), by: now.created_by })}{' '}
            <a class='cms-link' onClick={() => void cancel()}>{T('schedule.cancelIt', 'Cancel it')}</a>
          </p>
        ) : null}
        <div class='cms-error'>{error}</div>
      </div>
    ),
    ok: async () => {
      const time = new Date(value());
      if (!value() || isNaN(time.getTime())) return (setError(T('schedule.chooseATime', 'Choose a time')), false);
      if (o.before && !(await o.before())) return (setError(T('schedule.theDraftCouldNot', 'The draft could not be saved first')), false);
      const r = await call('admin/page/schedule', { id: o.id, action: o.action, at: time.toISOString(), note: note(), ...(o.rev?.() ? { rev: o.rev() } : {}) });
      if (r.status !== 'ok') {
        const text: { [code: string]: () => string } = {
          past_time: () => T('schedule.thatTimeHasPassed', 'That time has passed'),
          offline_first: () => T('schedule.itMustGoOffline', 'It must go offline after it is published'),
          conflict: () => T('schedule.thePageWasChanged', 'The page was changed elsewhere: open it again'),
        };
        setError(text[r.code]?.() || r.message || r.code);
        return false;
      }
      o.done(r.schedules);
    },
  });
};
