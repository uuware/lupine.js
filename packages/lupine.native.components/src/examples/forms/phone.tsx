import { createSignal, View } from 'lupine.native.core';
import { Button, clearRecentEmoji, EmojiPicker, formatPhone, countryOf, isValidPhone, parsePhone, PhoneInput, pickEmoji, T, TextField } from '../../index';
import type { Example } from '../types';
import { samples } from '../media/index';

const Phones = () => {
  const [phone, setPhone] = createSignal('+8613800138000');
  const [valid, setValid] = createSignal(true);
  const [other, setOther] = createSignal('');
  return (
    <>
      <PhoneInput testID='phone' label='Phone' value={phone} onChange={(v, info) => (setPhone(v), setValid(info.valid))} preferred={['CN', 'US', 'GB', 'JP']} error={() => (valid() ? '' : 'Not complete')} />
      <T testID='phone-value' kind='caption'>{() => `${phone() || '(empty)'} · ${valid() ? 'valid' : 'not valid'}`}</T>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        <Button testID='phone-set-us' size='small' title='Set +1 415 555 0123' onPress={() => setPhone('+14155550123')} />
        <Button testID='phone-set-gb' size='small' title='Set +44 7911 123456' onPress={() => setPhone('+447911123456')} />
      </View>
      <PhoneInput testID='phone2' label='Only Europe, Germany first' defaultCountry='DE' countries={['DE', 'FR', 'IT', 'ES', 'NL', 'AT', 'CH']} onChange={setOther} hint='Paste a number with + and its country is chosen' />
      <T testID='phone2-value' kind='caption'>{() => other() || '(empty)'}</T>
    </>
  );
};

const custom = [
  { name: 'lupine', uri: samples[0] },
  { name: 'tile', uri: samples[1] },
];
const Emojis = () => {
  const [text, setText] = createSignal('');
  return (
    <>
      <TextField testID='emoji-text' label='Message' value={text} onChangeText={setText} />
      <EmojiPicker testID='emoji' custom={custom} onSelect={(c) => setText(text() + c.emoji)} />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button testID='emoji-sheet' size='small' title='pickEmoji (a sheet)' onPress={async () => { const c = await pickEmoji({ testID: 'emoji2' }); if (c) setText(text() + c.emoji); }} />
        <Button testID='emoji-clear' size='small' title='Clear recent' onPress={() => (clearRecentEmoji(), setText(''))} />
      </View>
    </>
  );
};

export const formsPhone: Example[] = [
  {
    id: 'phone', title: 'PhoneInput', render: Phones,
    test: async (t) => {
      t.check('parsePhone: China', parsePhone('+86 138 0013 8000').country?.code, 'CN');
      t.check('parsePhone: national digits', parsePhone('+86 138 0013 8000').national, '13800138000');
      t.check('parsePhone: +1 is the US', parsePhone('+14155550123').country?.code, 'US');
      t.check('parsePhone: +1 prefers Canada if asked', parsePhone('+14165550123', 'CA').country?.code, 'CA');
      t.check('parsePhone: national, the 0 taken away', parsePhone('07911 123456', 'GB').national, '7911123456');
      t.check('formatPhone: US', formatPhone('4155550123', countryOf('US')), '(415) 555-0123');
      t.check('formatPhone: while typing', formatPhone('41555', countryOf('US')), '(415) 55');
      t.check('isValidPhone', isValidPhone(countryOf('CN'), '1380013800'), false);
      t.check('PhoneInput: formatted', t.text('phone'), '138 0013 8000');
      t.check('PhoneInput: its code', t.text('phone-dial'), '+86');
      await t.click('phone-set-us', 200);
      t.check('PhoneInput: a value from outside', t.text('phone'), '(415) 555-0123');
      t.check('PhoneInput: its country', t.text('phone-dial'), '+1');
      await t.click('phone-set-gb', 200);
      t.check('PhoneInput: +44', t.text('phone'), '7911 123456');
      // the list of the countries
      await t.click('phone-country', 700);
      t.check('pickCountry: preferred first', t.exists('phone-country-CN'), true);
      await t.type('phone-country-search', 'japan');
      await t.sleep(300);
      t.check('pickCountry: search', t.exists('phone-country-DE'), false);
      await t.click('phone-country-JP', 600);
      t.check('PhoneInput: another country', t.text('phone-dial'), '+81');
      t.check('PhoneInput: the value follows', t.text('phone-value'), (v: string) => v.startsWith('+81'));
      // typing
      await t.type('phone2', '030123456');
      t.check('PhoneInput: typed, the 0 taken away', t.text('phone2-value'), '+4930123456');
      await t.shot('forms-phone');
    },
  },
  {
    id: 'emojipicker', title: 'EmojiPicker, pickEmoji', render: Emojis,
    test: async (t) => {
      await t.click('emoji-clear', 100);
      await t.click('emoji-tab-food', 200);
      t.check('EmojiPicker: a category', t.text('emoji-title'), 'Food and drink');
      await t.click('emoji-e-0', 150);
      t.check('EmojiPicker: chosen', t.text('emoji-text'), '🍏');
      await t.type('emoji-search', 'pizza');
      await t.sleep(300);
      t.check('EmojiPicker: search', t.text('emoji-title'), 'Search results');
      await t.click('emoji-e-0', 150);
      t.check('EmojiPicker: found', t.text('emoji-text'), '🍏🍕');
      await t.click('emoji-tab-recent', 200);
      t.check('EmojiPicker: recent, newest first', t.exists('emoji-e-1') && !t.exists('emoji-e-2'), true);
      await t.click('emoji-tab-people', 200);
      await t.click('emoji-tone', 200);
      await t.click('emoji-tone-3', 200);
      await t.click('emoji-e-0', 150);
      t.check('EmojiPicker: skin tone', t.text('emoji-text'), '🍏🍕👋🏽');
      await t.click('emoji-tab-custom', 200);
      await t.click('emoji-e-0', 150);
      t.check('EmojiPicker: custom', t.text('emoji-text'), '🍏🍕👋🏽:lupine:');
      await t.shot('forms-emoji');
      await t.click('emoji-tone', 200);
      await t.click('emoji-tone-0', 200);
    },
  },
];
