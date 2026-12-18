// The forms of members (the accounts of visitors: api/members.ts): a Form whose "account" is one of these sends its
// fields to /api/cms/member/<kind> instead of a collection. The renderer and the designer (its field list) use them.

import type { CollectionField, FormCollection } from './collections';

export type AccountForm = 'login' | 'register' | 'password' | 'profile';
export const ACCOUNT_FORMS: AccountForm[] = ['login', 'register', 'password', 'profile'];

const email: CollectionField = { name: 'email', type: 'email', label: { en: 'Email', zh: '邮箱' }, required: true, max: 200 };
const password: CollectionField = { name: 'password', type: 'text', label: { en: 'Password', zh: '密码' }, required: true, secret: true, min: 8, max: 200 };
const password2: CollectionField = { name: 'password2', type: 'text', label: { en: 'The password again', zh: '再输一次密码' }, required: true, secret: true, max: 200 };
const name: CollectionField = { name: 'name', type: 'text', label: { en: 'Name', zh: '名字' }, max: 60 };

const FIELDS: { [k in AccountForm]: CollectionField[] } = {
  login: [email, { ...password, min: undefined }],
  register: [name, email, password, password2],
  password: [{ ...password, name: 'old', label: { en: 'The password now', zh: '现在的密码' }, min: undefined }, { ...password, label: { en: 'The new password', zh: '新密码' } }, password2],
  profile: [name],
};

export const ACCOUNT_LABELS: { [k in AccountForm]: { en: string; zh: string } } = {
  login: { en: 'Sign in', zh: '登录' },
  register: { en: 'Sign up', zh: '注册' },
  password: { en: 'Change the password', zh: '修改密码' },
  profile: { en: 'The account', zh: '账号资料' },
};

/** the fields of an account form, as a collection of a form */
export const accountForm = (kind: string): FormCollection | undefined => {
  const fields = FIELDS[kind as AccountForm];
  if (!fields) return undefined;
  const names = fields.map((f) => f.name);
  return { name: `$account:${kind}`, label: ACCOUNT_LABELS[kind as AccountForm], fields, create: names, update: names };
};
