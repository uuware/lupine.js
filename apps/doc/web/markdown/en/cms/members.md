---
title: Members
---

# Members

Members are the accounts of visitors: they sign up and sign in on the site (and in the apps), and pages and records can be only for them, or for some roles. They are not the editors: editors sign in to the admin.

<img src="/lupine.js/assets/doc/cms/en/members.png" width="100%" alt="Site › Members">

**Site › Members** lists them: the email, the name, the roles, when they signed up and last signed in. **Edit** changes the name, the roles or the password (a new password signs them out everywhere); **Switch off** stops an account without deleting it; **Delete** asks first (the records they saved stay).

**New member** makes one by hand:

<img src="/lupine.js/assets/doc/cms/en/members-new.png" width="100%" alt="A new member">

## Switching them on

Members are a choice of the server. When they are off, the page says so and **New member** can't be pressed. The developer switches them on in `api/src/service/api.ts`:

```ts
new CmsApi({ langs: ['zh', 'en'], members: true, seedBundle: siteFile });
// or with options
new CmsApi({ members: { signup: false, roles: ['member'], days: 30 } });
```

| | |
| --- | --- |
| `signup` | visitors may sign up (default `true`); `false`: only editors add members |
| `roles` | the roles of a new member (default `['member']`) |
| `days` | a sign-in lasts this many days after it was last used (default 30) |

The CMS Starter has them on.

## Sign up and sign in on a page

A **Form** block whose **Or: an account of a member** is set is an account form: **Sign in**, **Sign up**, **Change the password**, **The account** (the name) or **Delete the account**. Its fields are there by themselves; a **Send button** sends it. The action **Sign the member out** of a button signs out.

On the web a member's sign-in is a cookie; an app keeps its token.

## Deleting the account

The App Store asks that an app with accounts lets people delete theirs in the app. The account form **Delete the account** does it: the member types the password and sends; they are signed out, and the account is gone. An account without a password (signed in with Apple, Google or WeChat) is deleted when its sign-in is less than 10 minutes old; otherwise they are asked to sign in again first.

Deleting a member (they do it, or an editor does it in Members) takes away:

- their sign-ins, notices and comments (the answers to their comments stay, on their own);
- their records in collections: by default the records stay without them (**created by** becomes empty: orders, bookings); a collection whose **When a member deletes the account** is **Delete them too** loses them (profiles, notes);
- the member on payments (the payments stay).

The history of records stays. The app's own tables: `onMemberDeleted(fn)` of `lupine.cms/api` is called first, with `{ id, user, email }`.

```ts
import { onMemberDeleted } from 'lupine.cms/api';

onMemberDeleted(async ({ user }) => {
  await db.execute('DELETE FROM my_points WHERE member = ?', [user]);
});
```

## Sign in with Apple, Google, WeChat or a phone

Besides an email and a password, members may sign in with another account. The first time makes a new member; an email that Apple or Google says is theirs signs in the member who has it, once that member has shown the email is theirs too: a new password by a code sent to it (Forgot password), or an account made by Apple or Google with it. An account made with an email and a password is not enough, as anyone may sign up with any email; such a member is asked to set a new password by email first. (A site that can't send mail gives the account to the one Apple or Google say owns the email, and ends the password and sign-ins of whoever made it.) One member may use several.

Set the ones the site has in its `.env` (`KEY:<app>` before `KEY`, for one app of the server):

| Key | For |
| --- | --- |
| `MEMBER_APPLE_CLIENT_IDS` | Apple: the bundle id of the app, the services id of the web (commas) |
| `MEMBER_GOOGLE_CLIENT_IDS` | Google: the client ids (web, iOS, Android) |
| `MEMBER_WECHAT_APP_ID`, `MEMBER_WECHAT_APP_SECRET` | WeChat in the app (the open platform) |
| `MEMBER_WEAPP_APP_ID`, `MEMBER_WEAPP_APP_SECRET` | a WeChat mini program |
| `MEMBER_DOUYIN_APP_ID`, `MEMBER_DOUYIN_APP_SECRET` | a Douyin mini program |
| `MEMBER_PHONE_COUNTRY` | the country code for phone numbers written without one (`86`); without it members type `+86 …` |
| `MEMBER_SMS_PER_HOUR` | codes by SMS for the whole site in an hour (300) |

The server checks what the app sends: the tokens of Apple and Google by their keys (no package needed), the codes of WeChat and Douyin with the secret. An app of the same WeChat open platform and its mini program share the member (the union id).

**On a page**, a button with the action **Sign in with Apple, Google, WeChat …** signs in. In a mini program it works by itself. In an app, it asks the app for the proof, which the plugins of [lupine.native.plugins](../native/plugins) give:

```ts
import { setMemberProof } from 'lupine.cms';
import { AppleSignIn } from 'lupine.native.plugins/apple-signin';
import { GoogleSignIn } from 'lupine.native.plugins/google-signin';
import { Wechat } from 'lupine.native.plugins/wechat';

setMemberProof(async (provider, { nonce }) => {
  if (provider === 'apple') return AppleSignIn.signIn({ nonce }); // { token, nonce, name … }
  if (provider === 'google') return { token: await GoogleSignIn.signIn({ webClientId: '…', iosClientId: '…', nonce }), nonce };
  if (provider === 'wechat') return { code: (await Wechat.login(nonce)).code, state: nonce };
  return null;
});
```

`nonce` is a random text of the site for this one sign-in (`POST /api/cms/member/nonce`, 10 minutes): the token has it, so one that somebody caught can't be used again. `GoogleSignIn.signInWithBrowser` (Android without Google services) works the same way, with the same `nonce`. When all your apps send it, `MEMBER_NONCE=required` refuses sign-ins without.

`site.logins` in a page has the ways the site has (`apple`, `google`, `wechat`, `weapp`, `douyin`, `phone`; `/api/cms/member/me` answers them too): a button **Shown when** `contains(site.logins, 'apple')`. An app on the App Store with Google or WeChat sign-in must offer Apple too.

**A phone**: two account forms, as for a forgotten password. **Sign in with a phone: get a code** sends a code by SMS; **Sign in with a phone: the code** signs in. The SMS service is the app's (Aliyun, Tencent Cloud, Twilio …):

```ts
import { defineSmsSender } from 'lupine.cms/api';

defineSmsSender(async (to, text, { code, lang }) => {
  await mySmsService.send(to, text); // or its template with code
});
```

A phone gets a code at most once a minute and 5 times an hour, an address 20 times an hour; a code works for 10 minutes, 5 tries from one address and 20 from all. Asked for again while it is good, the same code comes: nobody can make it useless.

A member without an email (a phone, WeChat) gets no mail; in pages `user.phone` is their number. They may set a password (**Change the password** without the old one) and sign in with it too only if they have an email.

## Roles

Roles are words: `member`, `staff`, `vip`. A member has some (Edit › Roles, with commas). They are used in three places:

- **Who may see it** of a page (the page panel of the designer): only signed in, or some roles. Others see the page `403` of the site (make one with that id: a text and a sign-in form, for example);
- the **rules** of a collection ([Data](data#rules-who-may-do-what)): `login` (signed in), roles, and filters such as "created by is `$USER`" (their own records);
- **Who may run it** of a flow ([Flows](flows)).

In texts and conditions, the member is `user`: `{{user.name}}`, **Shown when** `user` (signed in), `!user` (not).

## Members who manage the site

A member with the role `admin` (Edit › Roles: `member, admin`) signs in at `/admin` with their email and password and manages the site like the `ADMIN_USER` of `.env`: the pages under **Manage**, Pages, Data, Flows and Members. The tools of the server, **Steps** and putting back the template stay for the devadmin. Other roles: `new CmsApi({ memberAdmins: ['admin', 'editor'] })`; `memberAdmins: false`: none.

A member who signs in to the admin can turn on **two-step sign-in** there (**Account › Two-step sign-in**, [Security](../lupine.api/security#two-step-sign-in)): the site then asks for the code of the authenticator app whichever way they sign in (a password, Apple, Google, a phone), and before it takes a new password by mail.
