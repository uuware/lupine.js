import { createSignal, Text, View } from 'lupine.native.core';
import { Button, Chips, col, EmptyView, router, Screen, Section, t, TextField, Toast, tr } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';
import { product, shop } from '../shop.config';
import { cart, lineTotal } from '../shell/cart';
import { Tile } from '../shell/parts';
import { me, member, orders, priceOf } from '../shell/store';
import { L, money } from '../shell/texts';
import { choicesText } from './menu';

const Line = (p: { label: string | (() => string); value: () => string; strong?: boolean; testID?: string }) => (
  <View style={{ flexDirection: 'row', paddingHorizontal: 16, paddingVertical: 10 }}>
    <Text style={{ flex: 1, fontSize: p.strong ? 17 : 15, fontWeight: p.strong ? '700' : '400', color: col(p.strong ? 'text' : 'textSecondary') }}>{p.label}</Text>
    <Text testID={p.testID} style={{ fontSize: p.strong ? 19 : 15, fontWeight: p.strong ? '700' : '400', color: p.strong ? shop.color : col('text') }}>{p.value}</Text>
  </View>
);

/** The order: what is in the cart, for here or to go, who it is for, a coupon, then it is sent. */
export const Checkout = () => {
  const [kind, setKind] = createSignal(shop.orderKinds[0]?.id || '');
  const [name, setName] = createSignal(me.profile().name);
  const [phone, setPhone] = createSignal(me.profile().phone);
  const [note, setNote] = createSignal('');
  // the best coupon for the cart, unless the customer takes another one or none
  const best = () => member.couponsFor(cart.total()).reduce<string>((b, c) => (!b || c.off > (shop.coupons.find((x) => x.id === b)?.off || 0) ? c.id : b), '');
  const [chosen, setChosen] = createSignal<string | null>(null);
  const couponId = () => chosen() ?? best();
  const price = () => priceOf(cart.lines(), couponId());
  const [sending, setSending] = createSignal(false);
  const [tried, setTried] = createSignal(false);
  const nameError = () => (tried() && !name().trim() ? t('checkout.needName', 'Your name, for the shop') : null);

  const send = async () => {
    setTried(true);
    if (!name().trim()) return;
    setSending(true);
    me.save(name().trim(), phone().trim());
    const id = await orders.place({ items: cart.lines(), kind: kind(), name: name().trim(), phone: phone().trim(), note: note().trim(), coupon: couponId() });
    cart.clear();
    setSending(false);
    Toast.success(t('checkout.sent', 'Order sent'));
    router.replace(`/order/${id}`);
  };

  return (
    <Screen title={tr('checkout.title', 'Your order')} onBack={router.back} grouped testID='page-checkout'>
      {() =>
        !cart.count() ? (
          <EmptyView icon={icons.shoppingBag} title={tr('cart.empty', 'The cart is empty')} action={tr('cart.toMenu', 'To the menu')} onAction={() => router.navigate('/order')} />
        ) : (
          <View style={{ paddingBottom: 24 }}>
            {shop.orderKinds.length > 1 && (
              <View style={{ marginTop: 18, marginHorizontal: 16 }}>
                <Chips testID='checkout-kind' options={shop.orderKinds.map((k) => ({ value: k.id, label: () => L(k.name) }))} value={kind} onChange={setKind} />
              </View>
            )}
            <Section title={tr('checkout.items', 'Items')}>
              {cart.lines().map((l, i) => {
                const p = product(l.product)!;
                return (
                  <View testID={`checkout-line-${i}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12 }}>
                    <Tile emoji={p.emoji} image={p.image} size={44} />
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 15, color: col('text') }}>{() => `${L(p.name)} ×${l.qty}`}</Text>
                      <Text numberOfLines={1} style={{ fontSize: 12, color: col('textTertiary') }}>{() => choicesText(p, l.choices)}</Text>
                    </View>
                    <Text style={{ fontSize: 15, color: col('text') }}>{money(lineTotal(l))}</Text>
                  </View>
                );
              })}
            </Section>
            <Section title={tr('checkout.who', 'For the shop')}>
              <View style={{ padding: 12, gap: 12 }}>
                <TextField testID='checkout-name' label={tr('checkout.name', 'Name')} value={name} onChangeText={setName} error={nameError} />
                <TextField testID='checkout-phone' label={tr('checkout.phone', 'Phone (optional)')} value={phone} onChangeText={setPhone} />
                <TextField testID='checkout-note' label={tr('checkout.note', 'Note (optional)')} value={note} onChangeText={setNote} placeholder={t('checkout.notePlaceholder', 'Less ice, a table by the window …')} />
              </View>
            </Section>
            {shop.coupons.length > 0 && (
              <Section title={tr('checkout.coupon', 'Coupon')}>
                <View style={{ padding: 12 }}>
                  {() => {
                    const usable = member.couponsFor(cart.total());
                    return usable.length ? (
                      <Chips
                        testID='checkout-coupons'
                        options={[{ value: '', label: tr('checkout.noCoupon', 'None') }, ...usable.map((c) => ({ value: c.id, label: () => L(c.name) }))]}
                        value={couponId}
                        onChange={setChosen}
                      />
                    ) : (
                      <Text style={{ fontSize: 14, color: col('textTertiary') }}>{tr('checkout.noCoupons', 'No coupon for this amount')}</Text>
                    );
                  }}
                </View>
              </Section>
            )}
            <Section>
              <Line label={() => t('checkout.subtotal', 'Subtotal')} value={() => money(price().subtotal)} />
              {() => (price().discount ? <Line label={() => t('checkout.discount', 'Coupon')} value={() => money(-price().discount)} testID='checkout-discount' /> : null)}
              <Line label={() => t('checkout.total', 'Total')} value={() => money(price().total)} strong testID='checkout-total' />
            </Section>
            <View style={{ marginTop: 18, marginHorizontal: 16, gap: 8 }}>
              {shop.payInShop && <Text style={{ fontSize: 13, color: col('textTertiary'), textAlign: 'center' }}>{tr('checkout.payInShop', 'You pay in the shop when you pick it up')}</Text>}
              <Button testID='checkout-send' title={tr('checkout.send', 'Send the order')} kind='primary' size='large' block loading={sending} onPress={send} />
            </View>
          </View>
        )
      }
    </Screen>
  );
};
