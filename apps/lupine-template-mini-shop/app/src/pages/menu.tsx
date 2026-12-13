import { createEffect, createSignal, For, insets, ScrollView, Show, Text, View } from 'lupine.native.core';
import { Badge, BottomSheet, Button, Chips, col, EmptyView, Header, Icon, router, Stepper, t, Toast, tr, useFocused } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';
import { Product, shop, spec, unitPrice } from '../shop.config';
import { cart, CartLine, lineTotal } from '../shell/cart';
import { Tile } from '../shell/parts';
import { L, money } from '../shell/texts';

const [category, setCategory] = createSignal(shop.categories[0]?.id || '');
// the product whose options are being chosen (the sheet)
const [picking, setPicking] = createSignal<Product | null>(null);
const [cartOpen, setCartOpen] = createSignal(false);

/** the order page with a product open (the home page) */
export const openProduct = (id: string) => {
  const p = shop.products.find((x) => x.id === id);
  if (!p) return;
  setCategory(p.category);
  router.navigate('/order');
  setPicking(p);
};

/** the text of the options of a line: 'Large, Iced, Oat milk' */
export const choicesText = (p: Product, choices: number[]) => (p.specs || []).map((id, i) => L(spec(id)?.options[choices[i] ?? 0]?.name)).join(', ');

/** Choosing the options of a product and how many. */
const ProductSheet = () => {
  const [choices, setChoices] = createSignal<number[]>([]);
  const [qty, setQty] = createSignal(1);
  createEffect(() => {
    const p = picking();
    if (p) {
      setChoices((p.specs || []).map((id) => spec(id)?.initial ?? 0));
      setQty(1);
    }
  });
  const add = () => {
    const p = picking()!;
    cart.add(p.id, choices(), qty());
    setPicking(null);
    Toast.success(t('menu.added', 'Added to the cart'));
  };
  return (
    <BottomSheet visible={() => !!picking()} onClose={() => setPicking(null)} testID='product-sheet'>
      {() => {
        const p = picking();
        if (!p) return null;
        return (
          <View style={{ padding: 16, gap: 16 }}>
            <View style={{ flexDirection: 'row', gap: 14 }}>
              <Tile emoji={p.emoji} image={p.image} size={72} />
              <View style={{ flex: 1, gap: 4 }}>
                <Text testID='sheet-name' style={{ fontSize: 19, fontWeight: '700', color: col('text') }}>{() => L(p.name)}</Text>
                {p.description && <Text style={{ fontSize: 14, color: col('textSecondary') }}>{() => L(p.description)}</Text>}
              </View>
            </View>
            {(p.specs || []).map((id, i) => {
              const s = spec(id);
              if (!s) return null;
              return (
                <View style={{ gap: 8 }}>
                  <Text style={{ fontSize: 14, fontWeight: '600', color: col('textSecondary') }}>{() => L(s.name)}</Text>
                  <Chips
                    testID={`spec-${id}`}
                    options={s.options.map((o, k) => ({ value: k, label: () => (o.price ? `${L(o.name)} +${money(o.price)}` : L(o.name)) }))}
                    value={() => choices()[i] ?? 0}
                    onChange={(k) => setChoices(choices().map((c, j) => (j === i ? k : c)))}
                  />
                </View>
              );
            })}
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Text testID='sheet-price' style={{ fontSize: 22, fontWeight: '700', color: shop.color }}>{() => money(unitPrice(p, choices()) * qty())}</Text>
              <Stepper testID='sheet-qty' value={qty} onChange={setQty} min={1} max={20} />
            </View>
            <Button testID='sheet-add' title={tr('menu.add', 'Add to cart')} kind='primary' size='large' block onPress={add} />
          </View>
        );
      }}
    </BottomSheet>
  );
};

/** What is in the cart, with + and -. */
const CartSheet = () => (
  <BottomSheet visible={cartOpen} onClose={() => setCartOpen(false)} testID='cart-sheet'>
    <View style={{ padding: 16, gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Text style={{ flex: 1, fontSize: 17, fontWeight: '700', color: col('text') }}>{tr('cart.title', 'Cart')}</Text>
        <Button testID='cart-clear' title={tr('cart.clear', 'Empty it')} kind='ghost' size='small' icon={icons.trash} onPress={() => (cart.clear(), setCartOpen(false))} />
      </View>
      <For each={cart.lines}>
        {(l: CartLine, i: () => number) => {
          const p = shop.products.find((x) => x.id === l.product)!;
          return (
            <View testID={`cart-line-${i()}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Tile emoji={p.emoji} image={p.image} size={44} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text numberOfLines={1} style={{ fontSize: 15, color: col('text') }}>{() => L(p.name)}</Text>
                <Text numberOfLines={1} style={{ fontSize: 12, color: col('textTertiary') }}>{() => choicesText(p, l.choices)}</Text>
                <Text style={{ fontSize: 14, fontWeight: '600', color: col('text') }}>{() => money(lineTotal(l))}</Text>
              </View>
              <Stepper testID={`cart-qty-${i()}`} value={l.qty} onChange={(n) => cart.setQty(l, n)} min={0} max={20} />
            </View>
          );
        }}
      </For>
    </View>
  </BottomSheet>
);

/** The bar at the bottom: how many, how much, to the order. */
const CartBar = () => (
  <Show when={() => cart.count() > 0}>
    <View testID='cart-bar' style={{ flexDirection: 'row', alignItems: 'center', gap: 12, margin: 12, paddingLeft: 16, paddingRight: 6, height: 56, borderRadius: 28, backgroundColor: '#222222' }}>
      <View testID='cart-open' onPress={() => setCartOpen(true)} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <View>
          <Icon name={icons.shoppingBag} size={26} color='#ffffff' />
          <View style={{ position: 'absolute', top: -6, right: -10 }}>
            <Badge testID="cart-count" count={cart.count} />
          </View>
        </View>
        <Text testID='cart-total' style={{ fontSize: 18, fontWeight: '700', color: '#ffffff' }}>{() => money(cart.total())}</Text>
      </View>
      <Button testID='cart-checkout' title={tr('cart.checkout', 'Check out')} kind='primary' style={{ borderRadius: 22, height: 44 }} onPress={() => (setCartOpen(false), router.push('/checkout'))} />
    </View>
  </Show>
);

/** The menu: the categories on the left, their products on the right, the cart at the bottom. */
export const Menu = () => {
  // back on this tab: the sheets that another page left open are closed
  const focused = useFocused();
  createEffect(() => {
    if (!focused()) setCartOpen(false);
  });
  const list = () => shop.products.filter((p) => p.category === category());
  return (
    <View testID='page-order' style={{ flex: 1, backgroundColor: col('bg') }}>
      <Header title={tr('nav.order', 'Order')} />
      <View style={{ flex: 1, flexDirection: 'row' }}>
        <ScrollView style={{ width: 92, flexGrow: 0, backgroundColor: col('bgSecondary') }}>
          {shop.categories.map((c) => (
            <View
              testID={`cat-${c.id}`} onPress={() => setCategory(c.id)}
              style={{ paddingVertical: 16, alignItems: 'center', gap: 4, backgroundColor: () => (category() === c.id ? col('bg')() : 'transparent') }}
            >
              <Text style={{ fontSize: 20 }}>{c.emoji}</Text>
              <Text style={{ fontSize: 13, color: () => (category() === c.id ? shop.color : col('textSecondary')()), fontWeight: () => (category() === c.id ? '700' : '400') }}>{() => L(c.name)}</Text>
            </View>
          ))}
        </ScrollView>
        <ScrollView style={{ flex: 1 }}>
          <View style={{ padding: 12, gap: 14 }}>
            {() =>
              list().length ? (
                list().map((p) => (
                  <View testID={`product-${p.id}`} onPress={() => !p.soldOut && setPicking(p)} style={{ flexDirection: 'row', gap: 12, opacity: p.soldOut ? 0.45 : 1 }}>
                    <Tile emoji={p.emoji} image={p.image} size={72} />
                    <View style={{ flex: 1, gap: 4 }}>
                      <Text numberOfLines={1} style={{ fontSize: 16, fontWeight: '600', color: col('text') }}>{() => L(p.name)}</Text>
                      {p.description && <Text numberOfLines={2} style={{ fontSize: 13, color: col('textTertiary') }}>{() => L(p.description)}</Text>}
                      <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 'auto' }}>
                        <Text style={{ flex: 1, fontSize: 16, fontWeight: '700', color: shop.color }}>{money(p.price)}</Text>
                        {p.soldOut ? (
                          <Text style={{ fontSize: 13, color: col('textTertiary') }}>{tr('menu.soldOut', 'Sold out')}</Text>
                        ) : (
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                            {() => (cart.countOf(p.id) ? <Text testID={`product-${p.id}-count`} style={{ fontSize: 13, color: col('textSecondary') }}>×{cart.countOf(p.id)}</Text> : null)}
                            <View style={{ width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: shop.color }}>
                              <Icon name={icons.plus} size={18} color='#ffffff' />
                            </View>
                          </View>
                        )}
                      </View>
                    </View>
                  </View>
                ))
              ) : (
                <EmptyView icon={icons.coffee} title={tr('menu.empty', 'Nothing here yet')} />
              )
            }
          </View>
        </ScrollView>
      </View>
      <CartBar />
      <ProductSheet />
      <CartSheet />
    </View>
  );
};
