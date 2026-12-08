import { createSignal, View } from 'lupine.native.core';
import * as icons from 'lupine.core/icons';
import { Autocomplete, AutocompleteOption } from '../../autocomplete';
import { OTP } from '../../otp';
import { Button, T } from '../../index';
import type { Example } from '../types';

const fruits = ['Apple', 'Apricot', 'Avocado', 'Banana', 'Blackberry', 'Blueberry', 'Cherry', 'Coconut', 'Grape', 'Kiwi', 'Lemon', 'Mango', 'Orange', 'Papaya', 'Peach', 'Pear', 'Pineapple', 'Plum', 'Strawberry', 'Watermelon'];
const cities: AutocompleteOption[] = [
  { label: 'Tokyo', value: 'tokyo', description: 'Japan' },
  { label: 'Toronto', value: 'toronto', description: 'Canada' },
  { label: 'Paris', value: 'paris', description: 'France' },
  { label: 'Berlin', value: 'berlin', description: 'Germany' },
  { label: 'Beijing', value: 'beijing', description: 'China' },
  { label: 'Boston', value: 'boston', description: 'United States' },
  { label: 'Sydney', value: 'sydney', description: 'Australia' },
  { label: 'São Paulo', value: 'sao-paulo', description: 'Brazil' },
];
/** a search that takes a while, as one on a server would */
const findCity = (query: string) => new Promise<AutocompleteOption[]>((done) => setTimeout(() => done(cities.filter((c) => c.label.toLowerCase().includes(query.toLowerCase()))), 600));

const AutocompleteDemo = () => {
  const [fruit, setFruit] = createSignal('');
  const [picked, setPicked] = createSignal('');
  const [city, setCity] = createSignal('');
  const [cityValue, setCityValue] = createSignal('');
  return (
    <>
      <Autocomplete
        testID='ac' label='Fruit' placeholder='Type "ap"' options={fruits} value={fruit} onChangeText={setFruit} onSelect={(o) => setPicked(o.value)}
        clearable emptyText='No such fruit' hint='From a list: the typed part is in bold'
      />
      <T kind='caption' testID='ac-value'>{() => `${fruit()} | ${picked()}`}</T>
      <Autocomplete
        testID='ac-city' label='City' placeholder='Type 2 letters' icon={icons.mapPin} search={findCity} minChars={2} value={city} onChangeText={setCity}
        onSelect={(o) => setCityValue(o.value)} emptyText='No city found' autoSelect hint='A search that takes a while; Enter takes the first one'
      />
      <T kind='caption' testID='ac-city-value'>{cityValue}</T>
      <Autocomplete label='All on focus' placeholder='minChars 0' options={fruits} minChars={0} maxItems={20} />
    </>
  );
};

const OtpDemo = () => {
  const [code, setCode] = createSignal('');
  const [done, setDone] = createSignal('');
  const [error, setError] = createSignal<string | null>(null);
  const [pin, setPin] = createSignal('');
  const verify = (c: string) => {
    setDone(c);
    setError(c === '123456' ? null : 'Wrong code, try 123456');
  };
  return (
    <>
      <OTP testID='otp' label='Verification code' value={code} onChange={(c) => (setCode(c), setError(null))} onComplete={verify} error={error} shake />
      <T kind='caption' testID='otp-value'>{() => `${code()} | ${done()}`}</T>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button testID='otp-reset' size='small' title='Clear' onPress={() => (setCode(''), setDone(''), setError(null))} />
      </View>
      <OTP testID='pin' label='PIN' length={4} secure size='large' value={pin} onChange={setPin} center />
      <T kind='caption' testID='pin-value'>{pin}</T>
      <OTP label='Letters and digits' length={5} kind='text' size='small' />
      <OTP label='Disabled' length={4} value='12' disabled />
    </>
  );
};

export const formsMore: Example[] = [
  { id: 'autocomplete', title: 'Autocomplete: suggestions from a list or a search', render: AutocompleteDemo },
  { id: 'otp', title: 'OTP: a one-time code, a PIN', render: OtpDemo },
];
