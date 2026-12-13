import { Image, openURL, Platform, Text, View } from 'lupine.native.core';
import { col, t, Tag } from 'lupine.native.components';
import { shop } from '../shop.config';
import { L } from './texts';
import type { BookingStatus, OrderStatus } from './store';

/** the picture of a product or a service: its image, or its emoji on a tile of the color of the shop */
export const Tile = (p: { emoji?: string; image?: string; size?: number }) => {
  const size = p.size ?? 64;
  return p.image ? (
    <Image src={p.image} resizeMode='cover' style={{ width: size, height: size, borderRadius: 12, backgroundColor: col('separator') }} />
  ) : (
    <View style={{ width: size, height: size, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: `${shop.color}1f` }}>
      <Text style={{ fontSize: Math.round(size * 0.5) }}>{p.emoji || '🛍️'}</Text>
    </View>
  );
};

const orderTones: { [s in OrderStatus]: 'info' | 'primary' | 'success' | 'warning' | 'error' } = { new: 'info', accepted: 'primary', ready: 'success', done: 'success', cancelled: 'error' };
export const orderStatusText = (s: OrderStatus) =>
  ({ new: t('status.new', 'Sent'), accepted: t('status.accepted', 'Being made'), ready: t('status.ready', 'Ready'), done: t('status.done', 'Done'), cancelled: t('status.cancelled', 'Cancelled') })[s];
export const OrderStatusTag = (p: { status: OrderStatus; testID?: string }) => <Tag label={orderStatusText(p.status)} tone={orderTones[p.status]} size='small' testID={p.testID} />;

const bookingTones: { [s in BookingStatus]: 'info' | 'primary' | 'success' | 'error' } = { booked: 'info', confirmed: 'primary', done: 'success', cancelled: 'error' };
export const bookingStatusText = (s: BookingStatus) =>
  ({ booked: t('status.booked', 'Booked'), confirmed: t('status.confirmed', 'Confirmed'), done: t('status.done', 'Done'), cancelled: t('status.cancelled', 'Cancelled') })[s];
export const BookingStatusTag = (p: { status: BookingStatus; testID?: string }) => <Tag label={bookingStatusText(p.status)} tone={bookingTones[p.status]} size='small' testID={p.testID} />;

// ---- the shop

const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
/** the hours of a day of the week (0 = Sunday), or null: closed */
export const hoursOn = (weekday: number) => shop.store.hours.find((h) => h.days.includes(weekday)) || null;
export const isOpen = (now = new Date()) => {
  const h = hoursOn(now.getDay());
  const m = now.getHours() * 60 + now.getMinutes();
  return !!h && m >= minutes(h.from) && m < minutes(h.to);
};
export const weekdayName = (weekday: number) =>
  [t('week.sun', 'Sunday'), t('week.mon', 'Monday'), t('week.tue', 'Tuesday'), t('week.wed', 'Wednesday'), t('week.thu', 'Thursday'), t('week.fri', 'Friday'), t('week.sat', 'Saturday')][weekday];

/** the phone of the shop: a call (a mini program: WeChat's own dialog) */
export const callShop = () => openURL(`tel:${shop.store.phone.replace(/[^\d+]/g, '')}`);

/** the map at the shop: the map app of the phone; a mini program opens WeChat's map */
export const openMap = () => {
  const { latitude: lat, longitude: lng } = shop.store;
  const name = encodeURIComponent(L(shop.name));
  const url = Platform.select({
    ios: `https://maps.apple.com/?ll=${lat},${lng}&q=${name}`,
    macos: `https://maps.apple.com/?ll=${lat},${lng}&q=${name}`,
    default: `geo:${lat},${lng}?q=${lat},${lng}(${name})`,
    web: `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=17/${lat}/${lng}`,
    windows: `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=17/${lat}/${lng}`,
  });
  return openURL(url || '');
};
