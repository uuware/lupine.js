import { act, check, click, exists, openGroup, shot, showDemo, sleep, text, type, until } from '../tester';

export const testFormsMore = async () => {
  await openGroup('forms');

  // ---- Autocomplete
  await showDemo('autocomplete');
  await type('ac', 'ap');
  check('Autocomplete: suggestions', await until(() => exists('ac-option-Apple'), 2000), true);
  check('Autocomplete: only those with the text', exists('ac-option-Grape') && !exists('ac-option-Banana'));
  await shot('autocomplete', 300);
  await click('ac-option-Apricot', 300);
  check('Autocomplete: chosen', act('ac', 'text'), 'Apricot');
  check('Autocomplete: onChangeText, onSelect', text('ac-value'), 'Apricot | Apricot');
  check('Autocomplete: closed', await until(() => !exists('ac-list'), 1500), true);
  await click('ac-clear', 100);
  check('Autocomplete: cleared', act('ac', 'text'), '');
  await type('ac', 'zz');
  check('Autocomplete: empty text', await until(() => exists('ac-empty'), 2000), true);
  await click('ac-clear', 400);
  check('Autocomplete: no list without text', exists('ac-list'), false);

  await type('ac-city', 'to');
  check('Autocomplete: a search, loading', await until(() => exists('ac-city-loading') || exists('ac-city-spinner'), 2000), true);
  check('Autocomplete: a search, found', await until(() => exists('ac-city-option-tokyo'), 4000), true);
  check('Autocomplete: a search, filtered', exists('ac-city-option-paris'), false);
  await shot('autocomplete-search', 300);
  await click('ac-city-option-toronto', 300);
  check('Autocomplete: a search, chosen', act('ac-city', 'text'), 'Toronto');
  check('Autocomplete: a search, onSelect', text('ac-city-value'), 'toronto');
  await sleep(300);

  // ---- OTP
  await showDemo('otp');
  await type('otp', '12');
  check('OTP: a box each', text('otp-char-0') + text('otp-char-1') + text('otp-char-2'), '12');
  await type('otp', '3456');
  await sleep(100);
  check('OTP: onComplete', text('otp-value'), '123456 | 123456');
  check('OTP: right, no error', exists('otp-error'), false);
  await shot('otp', 300);
  await click('otp-reset', 200);
  check('OTP: cleared', act('otp', 'text'), '');
  await type('otp', '98-76 54');
  await sleep(100);
  check('OTP: a pasted code fills all', text('otp-value'), '987654 | 987654');
  check('OTP: wrong, an error', exists('otp-error'), true);
  await shot('otp-error', 500);
  await click('otp-reset', 200);
  await type('otp', '5');
  await type('otp', 'x');
  check('OTP: only digits', act('otp', 'text'), '5');

  await type('pin', '1234');
  await sleep(100);
  check('OTP: secure', text('pin-char-0'), '•');
  check('OTP: secure, the value', text('pin-value'), '1234');
};
