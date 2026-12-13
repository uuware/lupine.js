import { createEffect, createSignal, Text, View } from 'lupine.native.core';
import { Button, ChoiceCard, Chips, col, EmptyView, Icon, MessageBox, Result, router, Screen, Section, Stepper, t, TextField, theme, Toast, tr } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';
import { service, shop } from '../shop.config';
import { BookingStatusTag, Tile, weekdayName } from '../shell/parts';
import { bookings, me, takenOn } from '../shell/store';
import { day, L, money } from '../shell/texts';

/** the days that can be booked, from today */
const days = () => Array.from({ length: shop.booking.days }, (_, i) => new Date(Date.now() + i * 86400000));
const dayLabel = (d: Date, i: number) => (i === 0 ? t('booking.today', 'Today') : i === 1 ? t('booking.tomorrow', 'Tomorrow') : `${weekdayName(d.getDay())} ${d.getDate()}`);
const priceText = (cents: number) => (cents ? money(cents) : t('booking.free', 'Free'));

/** Book a service: what, which day and time (full or past times can't be taken), how many people, who. */
export const Booking = () => {
  const [chosen, setChosen] = createSignal(shop.services[0]?.id || '');
  const [date, setDate] = createSignal(day(new Date()));
  const [time, setTime] = createSignal('');
  const [taken, setTaken] = createSignal<{ [time: string]: number }>({});
  const [people, setPeople] = createSignal(1);
  const [name, setName] = createSignal(me.profile().name);
  const [phone, setPhone] = createSignal(me.profile().phone);
  const [note, setNote] = createSignal('');
  const [tried, setTried] = createSignal(false);
  const [sending, setSending] = createSignal(false);

  // the times taken on the day (of everyone, when there is a server)
  const load = async (d: string) => setTaken(await takenOn(d));
  createEffect(() => void load(date()));

  const past = (tm: string) => date() === day(new Date()) && tm <= `${String(new Date().getHours()).padStart(2, '0')}:${String(new Date().getMinutes()).padStart(2, '0')}`;
  const full = (tm: string) => (taken()[tm] || 0) >= shop.booking.perTime;
  const nameError = () => (tried() && !name().trim() ? t('checkout.needName', 'Your name, for the shop') : null);
  const timeError = () => tried() && !time();

  const send = async () => {
    setTried(true);
    if (!name().trim() || !time()) return;
    setSending(true);
    me.save(name().trim(), phone().trim());
    const answer = await bookings.book({ service: chosen(), date: date(), time: time(), people: people(), name: name().trim(), phone: phone().trim(), note: note().trim() });
    setSending(false);
    if (answer.status !== 'ok') {
      Toast.error(t('booking.full', 'This time was just taken: pick another one'));
      setTime('');
      void load(date());
      return;
    }
    Toast.success(t('booking.booked', 'Booked'));
    setTime('');
    setTried(false);
    void load(date());
    router.push(`/booking/${answer.id}`);
  };

  return (
    <Screen title={tr('nav.booking', 'Book')} grouped right={
        <View testID='booking-mine' onPress={() => router.push('/bookings')} style={{ padding: 8 }}>
          <Icon name={icons.listChecks} size={22} color={col('primary')} />
        </View>
      } testID='page-booking'>
      <View style={{ paddingBottom: 24 }}>
        <Section title={tr('booking.what', 'What')}>
          <View style={{ padding: 12, gap: 10 }}>
            {shop.services.map((s) => (
              <ChoiceCard testID={`service-${s.id}`} title={() => `${s.emoji ? `${s.emoji} ` : ''}${L(s.name)}`} description={() => `${L(s.description)} · ${t('booking.minutes', '{n} min', { n: s.minutes })} · ${priceText(s.price)}`} on={() => chosen() === s.id} onPress={() => setChosen(s.id)} mark='radio' />
            ))}
          </View>
        </Section>
        <Section title={tr('booking.when', 'When')}>
          <View style={{ padding: 12, gap: 12 }}>
            <Chips
              testID='booking-day'
              options={days().map((d, i) => ({ value: day(d), label: () => dayLabel(d, i) }))}
              value={date}
              onChange={(d) => {
                setDate(d);
                setTime('');
              }}
            />
            <View testID='booking-time' style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {shop.booking.times.map((tm) => {
                const off = () => past(tm) || full(tm);
                const on = () => time() === tm;
                return (
                  <View
                    testID={`booking-time-${tm.replace(':', '')}`}
                    onPress={() => !off() && setTime(tm)}
                    style={{ height: 32, paddingHorizontal: 13, borderRadius: 16, justifyContent: 'center', opacity: () => (off() ? 0.4 : 1), backgroundColor: () => theme().c[on() ? 'primary' : 'separator'] }}
                  >
                    <Text testID={`booking-time-${tm.replace(':', '')}-text`} style={{ fontSize: 14, color: () => theme().c[on() ? 'onPrimary' : 'text'], fontWeight: () => (on() ? '600' : '400') }}>{() => (full(tm) ? `${tm} · ${t('booking.isFull', 'full')}` : tm)}</Text>
                  </View>
                );
              })}
            </View>
            {() => (timeError() ? <Text style={{ fontSize: 13, color: col('error') }}>{tr('booking.needTime', 'Pick a time')}</Text> : null)}
          </View>
        </Section>
        <Section title={tr('booking.who', 'Who')}>
          <View style={{ padding: 12, gap: 12 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text style={{ flex: 1, fontSize: 15, color: col('text') }}>{tr('booking.people', 'People')}</Text>
              <Stepper testID='booking-people' value={people} onChange={setPeople} min={1} max={10} />
            </View>
            <TextField testID='booking-name' label={tr('checkout.name', 'Name')} value={name} onChangeText={setName} error={nameError} />
            <TextField testID='booking-phone' label={tr('checkout.phone', 'Phone (optional)')} value={phone} onChangeText={setPhone} />
            <TextField testID='booking-note' label={tr('checkout.note', 'Note (optional)')} value={note} onChangeText={setNote} />
          </View>
        </Section>
        <View style={{ marginTop: 18, marginHorizontal: 16 }}>
          <Button testID='booking-send' title={tr('booking.send', 'Book')} kind='primary' size='large' block loading={sending} onPress={send} />
        </View>
      </View>
    </Screen>
  );
};

export const Bookings = () => (
  <Screen title={tr('booking.mine', 'My bookings')} onBack={router.back} grouped testID='page-bookings'>
    {() =>
      bookings.list().length ? (
        <Section>
          {bookings.list().map((b, i) => {
            const s = service(b.service);
            return (
              <View testID={`booking-${i}`} onPress={() => router.push(`/booking/${b.id}`)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12 }}>
                <Tile emoji={s?.emoji} size={40} />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 15, color: col('text') }}>{() => (s ? L(s.name) : b.service)}</Text>
                  <Text style={{ fontSize: 13, color: col('textTertiary') }}>{() => `${b.date} ${b.time} · ${t('booking.peopleN', '{n} people', { n: b.people })}`}</Text>
                </View>
                <BookingStatusTag status={b.status} testID={`booking-${i}-status`} />
              </View>
            );
          })}
        </Section>
      ) : (
        <EmptyView icon={icons.calendar} title={tr('booking.none', 'No bookings yet')} />
      )
    }
  </Screen>
);

export const BookingDetail = (p: { id: string }) => {
  const cancel = async () => {
    const ok = await MessageBox.confirm({ message: t('booking.cancelAsk', 'Cancel this booking?'), okText: t('booking.cancel', 'Cancel the booking'), cancelText: t('order.keep', 'Keep it'), destructive: true });
    if (!ok) return;
    const answer = await bookings.cancel(p.id);
    if (answer.status === 'ok') Toast.success(t('booking.cancelled', 'The booking is cancelled'));
    else Toast.error(t('booking.cantCancel', 'It can no longer be cancelled here: call the shop'));
  };
  return (
    <Screen title={tr('booking.title', 'Booking')} onBack={router.back} grouped testID='page-booking-detail'>
      {() => {
        const b = bookings.get(p.id);
        if (!b) return <Result status='404' title={tr('booking.missing', 'No such booking')} />;
        const s = service(b.service);
        return (
          <View style={{ paddingBottom: 24 }}>
            <View style={{ alignItems: 'center', gap: 8, paddingTop: 24, paddingBottom: 8 }}>
              <Tile emoji={s?.emoji} size={64} />
              <Text testID='booking-service' style={{ fontSize: 20, fontWeight: '700', color: col('text') }}>{() => (s ? L(s.name) : b.service)}</Text>
              <Text testID='booking-when' style={{ fontSize: 28, fontWeight: '800', color: b.status === 'cancelled' ? col('textTertiary') : shop.color }}>{`${b.date} ${b.time}`}</Text>
              <View style={{ flexDirection: 'row' }}>
                <BookingStatusTag status={b.status} testID='booking-status' />
              </View>
            </View>
            <Section>
              <View style={{ padding: 16, gap: 6 }}>
                <Text style={{ fontSize: 15, color: col('text') }}>{() => `${t('booking.people', 'People')}: ${b.people}`}</Text>
                {s && <Text style={{ fontSize: 15, color: col('text') }}>{() => `${t('booking.minutes', '{n} min', { n: s.minutes })} · ${priceText(s.price)}`}</Text>}
                <Text style={{ fontSize: 13, color: col('textTertiary') }}>{() => `${b.name}${b.phone ? ` · ${b.phone}` : ''}`}</Text>
                {b.note ? <Text style={{ fontSize: 13, color: col('textTertiary') }}>{b.note}</Text> : null}
                {!b.sent && b.status !== 'cancelled' && <Text style={{ fontSize: 12, color: col('textTertiary') }}>{tr('booking.notSent', 'Kept on this phone; tell the shop your name when you come')}</Text>}
              </View>
            </Section>
            {(b.status === 'booked' || b.status === 'confirmed') && (
              <View style={{ marginTop: 18, marginHorizontal: 16 }}>
                <Button testID='booking-cancel' title={tr('booking.cancel', 'Cancel the booking')} kind='outline' block onPress={cancel} />
              </View>
            )}
          </View>
        );
      }}
    </Screen>
  );
};
