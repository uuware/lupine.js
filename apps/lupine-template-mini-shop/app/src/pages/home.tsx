import { insets, ScrollView, Text, View } from 'lupine.native.core';
import { col, Grid, IconTile, NoticeBar, router, t, Tag, tr } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';
import { shop } from '../shop.config';
import { hoursOn, isOpen, Tile } from '../shell/parts';
import { L, money } from '../shell/texts';
import { openProduct } from './menu';

/** The first page: the shop, whether it is open, the news, where to go, what people like. */
export const Home = () => {
  const today = hoursOn(new Date().getDay());
  const entries = [
    { id: 'home-order', label: tr('home.order', 'Order'), icon: icons.coffee, go: () => router.navigate('/order') },
    ...(shop.services.length ? [{ id: 'home-book', label: tr('home.book', 'Book'), icon: icons.calendar, go: () => router.navigate('/booking') }] : []),
    { id: 'home-card', label: tr('home.card', 'Member card'), icon: icons.qrCode, go: () => router.navigate('/mine') },
    { id: 'home-store', label: tr('home.store', 'The shop'), icon: icons.mapPin, go: () => router.push('/store') },
  ];
  return (
    <View testID='page-home' style={{ flex: 1, backgroundColor: col('bgSecondary') }}>
      <ScrollView style={{ flex: 1 }}>
        {/* the shop, on its color */}
        <View style={{ paddingTop: () => insets().top + 28, paddingBottom: 44, paddingHorizontal: 20, gap: 6, backgroundColor: shop.color }}>
          <Text testID='home-name' style={{ fontSize: 26, fontWeight: '700', color: '#ffffff' }}>{() => L(shop.name)}</Text>
          <Text style={{ fontSize: 15, color: '#ffffffd9' }}>{() => L(shop.slogan)}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 }}>
            <Tag testID='home-open' label={() => (isOpen() ? t('home.open', 'Open') : t('home.closed', 'Closed'))} tone={() => (isOpen() ? 'success' : 'warning')} kind='solid' size='small' round />
            <Text style={{ fontSize: 14, color: '#ffffffd9' }}>{() => (today ? `${t('home.today', 'Today')} ${today.from} – ${today.to}` : t('home.closedToday', 'Closed today'))}</Text>
          </View>
        </View>

        <View style={{ marginTop: -26, marginHorizontal: 16, gap: 14, paddingBottom: 24 }}>
          {/* where to go */}
          <View style={{ backgroundColor: col('bgElevated'), borderRadius: 14, paddingVertical: 14 }}>
            <Grid columns={entries.length} gap={4}>
              {entries.map((e) => (
                <View testID={e.id} onPress={e.go} style={{ alignItems: 'center', gap: 6 }}>
                  <IconTile icon={e.icon} tone={shop.color} size={44} />
                  <Text style={{ fontSize: 13, color: col('text') }}>{e.label}</Text>
                </View>
              ))}
            </Grid>
          </View>

          {L(shop.notice) ? <NoticeBar text={() => L(shop.notice)} testID='home-notice' /> : null}

          {/* what people like */}
          <Text style={{ fontSize: 17, fontWeight: '700', color: col('text'), marginTop: 4 }}>{tr('home.popular', 'Popular')}</Text>
          <Grid minWidth={150} gap={12}>
            {shop.products
              .filter((p) => p.popular && !p.soldOut)
              .map((p) => (
                <View testID={`popular-${p.id}`} onPress={() => openProduct(p.id)} style={{ backgroundColor: col('bgElevated'), borderRadius: 14, padding: 12, gap: 8 }}>
                  <Tile emoji={p.emoji} image={p.image} size={56} />
                  <Text numberOfLines={1} style={{ fontSize: 15, fontWeight: '600', color: col('text') }}>{() => L(p.name)}</Text>
                  <Text style={{ fontSize: 15, fontWeight: '700', color: shop.color }}>{money(p.price)}</Text>
                </View>
              ))}
          </Grid>
        </View>
      </ScrollView>
    </View>
  );
};
