import { Text, View } from 'lupine.native.core';
import { col, Row, router, Screen, Section, t, Tag, tr } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';
import { shop } from '../shop.config';
import { callShop, isOpen, openMap, weekdayName } from '../shell/parts';
import { L } from '../shell/texts';

/** 'Monday – Friday' of days in a row, else 'Saturday, Sunday' */
const daysText = (days: number[]) => {
  const sorted = [...days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
  const row = sorted.every((d, i) => i === 0 || (sorted[i - 1] + 1) % 7 === d);
  return row && sorted.length > 2 ? `${weekdayName(sorted[0])} – ${weekdayName(sorted[sorted.length - 1])}` : sorted.map(weekdayName).join(', ');
};

/** Where the shop is (the map of the phone), its phone (a call) and when it is open. */
export const Store = () => (
  <Screen title={tr('home.store', 'The shop')} onBack={router.back} grouped testID='page-store'>
    <View style={{ paddingBottom: 24 }}>
      <View style={{ alignItems: 'center', gap: 8, paddingTop: 24, paddingBottom: 8 }}>
        <Text style={{ fontSize: 22, fontWeight: '700', color: col('text') }}>{() => L(shop.name)}</Text>
        <View style={{ flexDirection: 'row' }}>
          <Tag testID='store-open' label={() => (isOpen() ? t('home.open', 'Open') : t('home.closed', 'Closed'))} tone={() => (isOpen() ? 'success' : 'warning')} size='small' round />
        </View>
      </View>
      <Section>
        <Row label={() => L(shop.store.address)} icon={icons.mapPin} iconColor='#ff9f0a' onPress={() => void openMap()} testID='store-map' />
        <Row label={shop.store.phone} icon={icons.phone} iconColor='#34c759' onPress={() => void callShop()} testID='store-phone' />
      </Section>
      <Section title={tr('store.hours', 'Opening hours')}>
        {shop.store.hours.map((h, i) => (
          <Row testID={`store-hours-${i}`} label={() => daysText(h.days)} value={`${h.from} – ${h.to}`} />
        ))}
      </Section>
    </View>
  </Screen>
);
