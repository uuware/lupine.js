import { Toast } from 'lupine.native.components';
import { createSignal, CssProps, getRenderPageProps, onCleanup, onMount } from 'lupine.web';
import { service, shop } from '../../../../app/src/shop.config';
import { L, todayText } from './shop-texts';

// The bookings from a day on (today), by date and time; the status is changed here (the app reads it back).

const STATUS = ['booked', 'confirmed', 'done', 'cancelled'];
const NAMES: { [s: string]: string } = { booked: 'Booked', confirmed: 'Confirmed', done: 'Done', cancelled: 'Cancelled' };

export const AdminBookingsPage = () => {
  const css: CssProps = {
    padding: '16px',
    '.top': { display: 'flex', gap: '12px', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap' },
    table: { width: '100%', borderCollapse: 'collapse' },
    'th, td': { textAlign: 'left', padding: '8px 6px', borderBottom: '1px solid var(--primary-border-color, #ddd)', verticalAlign: 'top' },
    '.code': { fontSize: '20px', fontWeight: 'bold', color: shop.color },
    '.cancelled td': { opacity: 0.45 },
    '.muted': { opacity: 0.7, fontSize: '13px' },
  };
  const fetchData = (url: string, data?: object) => getRenderPageProps().renderPageFunctions.fetchData(url, data);
  let day = todayText();
  const [content, setContent] = createSignal<any>('Loading …');

  const setStatus = async (id: string, status: string) => {
    const result = await fetchData('/api/shop/admin/booking-status', { id, status });
    if (result.json?.status === 'ok') Toast.success(`${NAMES[status]}`);
    else Toast.error(result.json?.message || 'Failed');
    await load();
  };

  const load = async () => {
    const result = await fetchData(`/api/shop/admin/bookings?from=${day}`);
    if (result.json?.status !== 'ok') {
      setContent(<div>{result.json?.message || 'Failed'}</div>);
      return;
    }
    const bookings: any[] = result.json.bookings;
    setContent(
      <div>
        <div class='muted'>{bookings.filter((b) => b.status !== 'cancelled').length} bookings</div>
        <table>
          <tr>
            <th>Day</th>
            <th>Time</th>
            <th>What</th>
            <th>People</th>
            <th>Customer</th>
            <th>Status</th>
          </tr>
          {bookings.map((b) => (
            <tr class={b.status}>
              <td>{b.date}</td>
              <td class='code'>{b.time}</td>
              <td>
                {L(service(b.service)?.name) || b.service}
                {b.note ? <div class='muted'>{b.note}</div> : ''}
              </td>
              <td>{b.people}</td>
              <td>
                {b.name}
                <div class='muted'>{b.phone}</div>
              </td>
              <td>
                <select class='input-base' onChange={(e: any) => setStatus(b.id, e.target.value)}>
                  {STATUS.map((s) => (
                    <option value={s} selected={b.status === s}>
                      {NAMES[s]}
                    </option>
                  ))}
                </select>
              </td>
            </tr>
          ))}
        </table>
      </div>
    );
  };

  let timer: any;
  onMount(async () => {
    await load();
    timer = setInterval(() => load(), 60000);
  });
  onCleanup(() => clearInterval(timer));

  return (
    <div css={css}>
      <div class='top'>
        <input
          type='date'
          class='input-base'
          value={day}
          onChange={(e: any) => {
            day = e.target.value || todayText();
            void load();
          }}
        />
        <button class='button-base' onClick={() => load()}>
          Refresh
        </button>
      </div>
      {content}
    </div>
  );
};
