// The forms of members (the accounts of visitors: api/members.ts): a Form whose "account" is one of these sends its
// fields to /api/cms/member/<kind> instead of a collection. The renderer and the designer (its field list) use them.

import type { CollectionField, FormCollection } from './collections';
import type { I18nText } from './model';
import { L } from './i18n';

export type AccountForm = 'login' | 'register' | 'password' | 'profile' | 'forgot' | 'reset' | 'delete' | 'phone-code' | 'phone';
export const ACCOUNT_FORMS: AccountForm[] = ['login', 'register', 'password', 'profile', 'forgot', 'reset', 'delete', 'phone-code', 'phone'];

const email: CollectionField = { name: 'email', type: 'email', label: L('account.email', 'Email'), required: true, max: 200 };
const password: CollectionField = { name: 'password', type: 'text', label: L('account.password', 'Password'), required: true, secret: true, min: 8, max: 200 };
const password2: CollectionField = { name: 'password2', type: 'text', label: L('account.passwordAgain', 'The password again'), required: true, secret: true, max: 200 };
const phoneField: CollectionField = { name: 'phone', type: 'text', label: L('account.phone', 'Phone number'), required: true, max: 30 };
const name: CollectionField = { name: 'name', type: 'text', label: L('account.name', 'Name'), max: 60 };

const FIELDS: { [k in AccountForm]: CollectionField[] } = {
  login: [email, { ...password, min: undefined }],
  register: [name, email, password, password2],
  password: [{ ...password, name: 'old', label: L('account.passwordNow', 'The password now'), min: undefined }, { ...password, label: L('account.newPassword', 'The new password') }, password2],
  profile: [name],
  // a forgotten password: the email (a code goes to it), then the code and a new password
  forgot: [email],
  // the member deletes their account: the password says it is them (an account without one: a recent sign-in)
  delete: [{ ...password, label: L('account.passwordToDelete', 'The password (to delete the account)'), required: false, min: undefined }],
  // a phone: a code by SMS, then the code (signed in; a new member the first time)
  'phone-code': [phoneField],
  phone: [phoneField, { name: 'code', type: 'text', label: L('account.smsCodeField', 'The code from the SMS'), required: true, min: 6, max: 6 }],
  reset: [email, { name: 'code', type: 'text', label: L('account.code', 'The code from the mail'), required: true, min: 6, max: 12 }, { ...password, label: L('account.newPassword', 'The new password') }, password2],
};

export const ACCOUNT_LABELS: { [k in AccountForm]: I18nText } = {
  login: L('account.signIn', 'Sign in'),
  register: L('account.signUp', 'Sign up'),
  password: L('account.changePassword', 'Change the password'),
  profile: L('account.theAccount', 'The account'),
  forgot: L('account.forgot', 'Forgot the password'),
  reset: L('account.reset', 'A new password'),
  delete: L('account.deleteAccount', 'Delete the account'),
  'phone-code': L('account.phoneCode', 'Sign in with a phone: get a code'),
  phone: L('account.phoneSignIn', 'Sign in with a phone: the code'),
};

/** the fields of an account form, as a collection of a form */
export const accountForm = (kind: string): FormCollection | undefined => {
  const fields = FIELDS[kind as AccountForm];
  if (!fields) return undefined;
  const names = fields.map((f) => f.name);
  return { name: `$account:${kind}`, label: ACCOUNT_LABELS[kind as AccountForm], fields, create: names, update: names };
};
