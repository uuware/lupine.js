import { createSignal, View } from 'lupine.native.core';
import * as icons from 'lupine.core/icons';
import { col, T, TextField } from '../../index';
import type { Example } from '../types';

const Floating = () => {
  const [name, setName] = createSignal('');
  const [mail, setMail] = createSignal('');
  const [touched, setTouched] = createSignal(false);
  const bad = () => touched() && !!mail() && !/^\S+@\S+\.\S+$/.test(mail());
  return (
    <View style={{ gap: 14 }}>
      <TextField testID='fl-name' floating label='Name *' value={name} onChangeText={setName} />
      <TextField
        testID='fl-mail' floating label='E-Mail *' placeholder='name@example.com' keyboardType='email' value={mail} onChangeText={setMail}
        onBlur={() => setTouched(true)} error={() => (bad() ? 'Not an e-mail address' : undefined)}
      />
      <TextField testID='fl-message' floating multiline label='Message *' />
      <TextField testID='fl-search' floating icon={icons.search} label='Search' clearable />
      <T kind='caption' style={{ color: col('textTertiary') }}>The label is in the field while it is empty; with the focus or a text it moves onto the border.</T>
    </View>
  );
};

export const formsFloating: Example[] = [
  {
    id: 'floating-label', title: 'TextField: a floating label', render: Floating,
    test: async (t) => {
      // the label against the input (the field's testID): on its line, or above it
      const y = (id: string) => Number(t.act(`${id}-label`, 'screenY')) - Number(t.act(id, 'screenY'));
      t.check('Floating label: in the field', Math.abs(y('fl-name')) < 8, true);
      t.check('Floating label: in the field, with an icon', Math.abs(y('fl-search')) < 8 && Number(t.act('fl-search-label', 'screenX')) > Number(t.act('fl-name-label', 'screenX')) + 15, true);
      t.act('fl-name', 'focus');
      await t.sleep(300);
      t.check('Floating label: up with the focus', y('fl-name') < -10, true);
      await t.type('fl-name', 'Ada');
      t.act('fl-name', 'blur');
      await t.sleep(300);
      t.check('Floating label: stays up with a text', y('fl-name') < -10, true);
      t.check('Floating label: an empty one stays down', Math.abs(y('fl-message')) < 8, true);
      t.act('fl-mail', 'focus');
      await t.type('fl-mail', 'ada@');
      t.act('fl-mail', 'blur');
      await t.sleep(300);
      t.check('Floating label: the error', t.exists('fl-mail-error'), true);
      t.act('fl-message', 'focus');
      await t.sleep(300);
      await t.shot('forms-floating', 100);
      t.act('fl-message', 'blur');
    },
  },
];
