import { Text, View } from 'lupine.native.core';
import { col, LanguageRow, MessageBox, Progress, Row, router, Screen, Section, t, Tag, ThemeRow, Toast, tr } from 'lupine.native.components';
import { QRCode } from 'lupine.native.components/qrcode';
import * as icons from 'lupine.core/icons';
import { shop } from '../shop.config';
import { bookings, clearAll, customerId, me, member, orders } from '../shell/store';
import { L, money } from '../shell/texts';

/** the number on the card: the id of this device, in groups of four */
const cardNumber = () => customerId().slice(0, 12).toUpperCase().replace(/(.{4})/g, '$1 ').trim();

/** The member card (the shop scans its code), points and level, the coupons, the orders and bookings, settings. */
export const Mine = () => {
  const used = () => member.usedCoupons();
  const clear = async () => {
    const ok = await MessageBox.confirm({ message: t('mine.clearAsk', 'Clear the orders, bookings and points of this phone?'), okText: t('mine.clear', 'Clear'), destructive: true });
    if (!ok) return;
    clearAll();
    Toast.success(t('mine.cleared', 'Cleared'));
  };
  return (
    <Screen title={tr('nav.mine', 'Mine')} grouped testID='page-mine'>
      <View style={{ paddingBottom: 24 }}>
        {/* the card */}
        <View testID='member-card' style={{ margin: 16, borderRadius: 18, padding: 18, gap: 14, backgroundColor: shop.color }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text style={{ flex: 1, fontSize: 18, fontWeight: '700', color: '#ffffff' }}>{() => L(shop.name)}</Text>
            <Tag testID='member-level' label={() => L(member.level().name)} kind='solid' tone='#00000033' size='small' round />
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
            <View style={{ backgroundColor: '#ffffff', borderRadius: 10, padding: 6 }}>
              <QRCode testID='member-qr' value={customerId()} size={96} margin={1} />
            </View>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={{ fontSize: 13, color: '#ffffffcc' }}>{() => me.profile().name || t('mine.member', 'Member')}</Text>
              <Text testID='member-points' style={{ fontSize: 30, fontWeight: '800', color: '#ffffff' }}>{() => String(member.points())}</Text>
              <Text style={{ fontSize: 13, color: '#ffffffcc' }}>{tr('mine.points', 'points')}</Text>
            </View>
          </View>
          {() => {
            const next = member.next();
            if (!next) return <Text style={{ fontSize: 13, color: '#ffffffcc' }}>{tr('mine.top', 'The highest level')}</Text>;
            const from = member.level().points;
            return (
              <View style={{ gap: 6 }}>
                <Progress value={(member.points() - from) / (next.level.points - from)} color='#ffffff' trackColor='#ffffff40' />
                <Text testID='member-next' style={{ fontSize: 13, color: '#ffffffcc' }}>{() => t('mine.next', '{n} points to {level}', { n: next.need, level: L(next.level.name) })}</Text>
              </View>
            );
          }}
          <Text style={{ fontSize: 12, letterSpacing: 2, color: '#ffffffb3' }}>{cardNumber()}</Text>
        </View>

        {shop.coupons.length > 0 && (
          <Section title={tr('mine.coupons', 'Coupons')}>
            {shop.coupons.map((c) => (
              <View testID={`coupon-${c.id}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, opacity: () => (used().includes(c.id) ? 0.45 : 1) }}>
                <View style={{ width: 84, alignItems: 'center' }}>
                  <Text numberOfLines={1} style={{ fontSize: 18, fontWeight: '800', color: shop.color }}>{money(c.off)}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 15, color: col('text') }}>{() => L(c.name)}</Text>
                  <Text style={{ fontSize: 12, color: col('textTertiary') }}>{() => t('mine.couponMin', 'For orders from {min}', { min: money(c.min) })}</Text>
                </View>
                {() => (used().includes(c.id) ? <Tag label={tr('mine.used', 'Used')} size='small' /> : <Tag label={tr('mine.unused', 'To use')} tone={shop.color} size='small' />)}
              </View>
            ))}
          </Section>
        )}

        <Section>
          <Row label={tr('orders.title', 'My orders')} icon={icons.receipt} iconColor={shop.color} value={() => String(orders.list().length || '')} onPress={() => router.push('/orders')} testID='mine-orders' />
          {shop.services.length > 0 && <Row label={tr('booking.mine', 'My bookings')} icon={icons.calendar} iconColor='#34c759' value={() => String(bookings.list().length || '')} onPress={() => router.push('/bookings')} testID='mine-bookings' />}
          <Row label={tr('home.store', 'The shop')} icon={icons.mapPin} iconColor='#ff9f0a' onPress={() => router.push('/store')} testID='mine-store' />
        </Section>
        <Section>
          <LanguageRow testID='mine-language' />
          <ThemeRow testID='mine-theme' />
        </Section>
        <Section>
          <Row label={tr('mine.clearAll', 'Clear the data of this phone')} destructive onPress={clear} testID='mine-clear' />
        </Section>
      </View>
    </Screen>
  );
};
