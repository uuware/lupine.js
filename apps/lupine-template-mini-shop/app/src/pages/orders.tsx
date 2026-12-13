import { createSignal, onMount, Text, View } from 'lupine.native.core';
import { Button, col, EmptyView, MessageBox, Result, router, Screen, Section, Steps, t, Toast, tr } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';
import { pointsOf, product, shop } from '../shop.config';
import { orderStatusText, OrderStatusTag, Tile } from '../shell/parts';
import { orders, sync } from '../shell/store';
import { L, money, shortTime } from '../shell/texts';
import { choicesText } from './menu';

/** pull down, or the page opens: the status of the orders from the server */
const useSync = () => {
  const [refreshing, setRefreshing] = createSignal(false);
  const refresh = async () => {
    setRefreshing(true);
    await sync();
    setRefreshing(false);
  };
  onMount(() => void sync());
  return { refreshing, refresh };
};

export const Orders = () => {
  const { refreshing, refresh } = useSync();
  return (
    <Screen title={tr('orders.title', 'My orders')} onBack={router.back} grouped refreshing={refreshing} onRefresh={refresh} testID='page-orders'>
      {() =>
        orders.list().length ? (
          <View style={{ padding: 16, gap: 12 }}>
            {orders.list().map((o, i) => (
              <View testID={`order-${i}`} onPress={() => router.push(`/order/${o.id}`)} style={{ backgroundColor: col('bgElevated'), borderRadius: 14, padding: 14, gap: 10 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Text style={{ flex: 1, fontSize: 13, color: col('textTertiary') }}>{shortTime(o.createdAt)}</Text>
                  <OrderStatusTag status={o.status} testID={`order-${i}-status`} />
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  {o.items.slice(0, 4).map((l) => <Tile emoji={product(l.product)?.emoji} image={product(l.product)?.image} size={40} />)}
                  <View style={{ flex: 1 }} />
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={{ fontSize: 16, fontWeight: '700', color: col('text') }}>{money(o.total)}</Text>
                    <Text style={{ fontSize: 12, color: col('textTertiary') }}>{() => t('orders.count', '{n} items', { n: o.items.reduce((n, l) => n + l.qty, 0) })}</Text>
                  </View>
                </View>
              </View>
            ))}
          </View>
        ) : (
          <EmptyView icon={icons.receipt} title={tr('orders.none', 'No orders yet')} action={tr('cart.toMenu', 'To the menu')} onAction={() => router.navigate('/order')} />
        )
      }
    </Screen>
  );
};

const STEPS = ['new', 'accepted', 'ready', 'done'] as const;

export const OrderDetail = (p: { id: string }) => {
  const { refreshing, refresh } = useSync();
  const cancel = async () => {
    const ok = await MessageBox.confirm({ message: t('order.cancelAsk', 'Cancel this order?'), okText: t('order.cancel', 'Cancel the order'), cancelText: t('order.keep', 'Keep it'), destructive: true });
    if (!ok) return;
    const answer = await orders.cancel(p.id);
    if (answer.status === 'ok') Toast.success(t('order.cancelled', 'The order is cancelled'));
    else Toast.error(t('order.cantCancel', 'The shop has started on it: ask the shop'));
  };
  return (
    <Screen title={tr('order.title', 'Order')} onBack={router.back} grouped refreshing={refreshing} onRefresh={refresh} testID='page-order-detail'>
      {() => {
        const o = orders.get(p.id);
        if (!o) return <Result status='404' title={tr('order.missing', 'No such order')} />;
        const kind = shop.orderKinds.find((k) => k.id === o.kind);
        return (
          <View style={{ paddingBottom: 24 }}>
            <View style={{ alignItems: 'center', gap: 6, paddingTop: 24, paddingBottom: 8 }}>
              <Text style={{ fontSize: 14, color: col('textSecondary') }}>{tr('order.code', 'Your number')}</Text>
              <Text testID='order-code' style={{ fontSize: 44, fontWeight: '800', color: o.status === 'cancelled' ? col('textTertiary') : shop.color }}>{o.code}</Text>
              <Text testID='order-status' style={{ fontSize: 16, fontWeight: '600', color: col('text') }}>{orderStatusText(o.status)}</Text>
              {kind && <Text style={{ fontSize: 14, color: col('textSecondary') }}>{() => L(kind.name)}</Text>}
              {!o.sent && o.status !== 'cancelled' && <Text style={{ fontSize: 12, color: col('textTertiary') }}>{tr('order.notSent', 'Kept on this phone; show the number at the counter')}</Text>}
            </View>
            {o.status !== 'cancelled' && (
              <View style={{ marginHorizontal: 16, marginTop: 8 }}>
                <Steps titles={STEPS.map((s) => () => orderStatusText(s))} step={() => STEPS.indexOf(o.status as (typeof STEPS)[number])} testID='order-steps' />
              </View>
            )}
            <Section title={tr('checkout.items', 'Items')}>
              {o.items.map((l) => {
                const pr = product(l.product);
                return (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12 }}>
                    <Tile emoji={pr?.emoji} image={pr?.image} size={40} />
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 15, color: col('text') }}>{() => `${pr ? L(pr.name) : l.product} ×${l.qty}`}</Text>
                      {pr && <Text numberOfLines={1} style={{ fontSize: 12, color: col('textTertiary') }}>{() => choicesText(pr, l.choices)}</Text>}
                    </View>
                  </View>
                );
              })}
            </Section>
            <Section>
              <View style={{ padding: 16, gap: 6 }}>
                {o.discount > 0 && <Text style={{ fontSize: 14, color: col('textSecondary') }}>{() => `${t('checkout.subtotal', 'Subtotal')} ${money(o.subtotal)} · ${t('checkout.discount', 'Coupon')} ${money(-o.discount)}`}</Text>}
                <Text testID='order-total' style={{ fontSize: 18, fontWeight: '700', color: col('text') }}>{() => `${t('checkout.total', 'Total')} ${money(o.total)}`}</Text>
                {o.status !== 'cancelled' && <Text style={{ fontSize: 13, color: col('textTertiary') }}>{() => t('order.points', '+{n} points', { n: pointsOf(o.total) })}</Text>}
                <Text style={{ fontSize: 13, color: col('textTertiary') }}>{() => `${o.name}${o.phone ? ` · ${o.phone}` : ''} · ${shortTime(o.createdAt)}`}</Text>
                {o.note ? <Text style={{ fontSize: 13, color: col('textTertiary') }}>{o.note}</Text> : null}
              </View>
            </Section>
            {o.status === 'new' && (
              <View style={{ marginTop: 18, marginHorizontal: 16 }}>
                <Button testID='order-cancel' title={tr('order.cancel', 'Cancel the order')} kind='outline' block onPress={cancel} />
              </View>
            )}
          </View>
        );
      }}
    </Screen>
  );
};
