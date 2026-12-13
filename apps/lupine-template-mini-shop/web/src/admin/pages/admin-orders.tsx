import { Toast } from 'lupine.native.components';
import { createSignal, CssProps, getRenderPageProps, onCleanup, onMount } from 'lupine.web';
import { product, shop, spec } from '../../../../app/src/shop.config';
import { hhmm, L, money, todayText } from './shop-texts';

// The orders of a day, the newest first; the status is changed here (the app of the customer reads it back). New
// orders come in by themselves (every 20 seconds while the page is open).

const STATUS = ['new', 'accepted', 'ready', 'done', 'cancelled'];
const NAMES: { [s: string]: string } = { new: 'New', accepted: 'Being made', ready: 'Ready', done: 'Done', cancelled: 'Cancelled' };

const itemsText = (items: { product: string; choices: number[]; qty: number }[]) =>
  items
    .map((l) => {
      const p = product(l.product);
      const options = (p?.specs || []).map((id, i) => L(spec(id)?.options[l.choices[i] ?? 0]?.name)).join(', ');
      return `${p ? L(p.name) : l.product} ×${l.qty}${options ? ` (${options})` : ''}`;
    })
    .join('; ');

export const AdminOrdersPage = () => {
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
    const result = await fetchData('/api/shop/admin/order-status', { id, status });
    if (result.json?.status === 'ok') Toast.success(`${NAMES[status]}`);
    else Toast.error(result.json?.message || 'Failed');
    await load();
  };

  const load = async () => {
    const result = await fetchData(`/api/shop/admin/orders?day=${day}`);
    if (result.json?.status !== 'ok') {
      setContent(<div>{result.json?.message || 'Failed'}</div>);
      return;
    }
    const orders: any[] = result.json.orders;
    const open = orders.filter((o) => o.status !== 'done' && o.status !== 'cancelled').length;
    const sum = orders.filter((o) => o.status !== 'cancelled').reduce((s, o) => s + o.total, 0);
    setContent(
      <div>
        <div class='muted'>
          {orders.length} orders, {open} open, {money(sum)}
        </div>
        <table>
          <tr>
            <th>No.</th>
            <th>Time</th>
            <th>Customer</th>
            <th>Items</th>
            <th>Total</th>
            <th>Status</th>
          </tr>
          {orders.map((o) => (
            <tr class={o.status}>
              <td class='code'>{o.code}</td>
              <td>
                {hhmm(o.created_at)}
                <div class='muted'>{L(shop.orderKinds.find((k) => k.id === o.kind)?.name)}</div>
              </td>
              <td>
                {o.name}
                <div class='muted'>{o.phone}</div>
              </td>
              <td>
                {itemsText(o.items)}
                {o.note ? <div class='muted'>{o.note}</div> : ''}
              </td>
              <td>
                {money(o.total)}
                {o.discount ? <div class='muted'>-{money(o.discount)}</div> : ''}
              </td>
              <td>
                <select class='input-base' onChange={(e: any) => setStatus(o.id, e.target.value)}>
                  {STATUS.map((s) => (
                    <option value={s} selected={o.status === s}>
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
    timer = setInterval(() => day === todayText() && load(), 20000);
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
