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

A **Form** block whose **Or: an account of a member** is set is an account form: **Sign in**, **Sign up**, **Change the password** or **The account** (the name). Its fields are there by themselves; a **Send button** sends it. The action **Sign the member out** of a button signs out.

On the web a member's sign-in is a cookie; an app keeps its token.

## Roles

Roles are words: `member`, `staff`, `vip`. A member has some (Edit › Roles, with commas). They are used in three places:

- **Who may see it** of a page (the page panel of the designer): only signed in, or some roles. Others see the page `403` of the site (make one with that id: a text and a sign-in form, for example);
- the **rules** of a collection ([Data](data#rules-who-may-do-what)): `login` (signed in), roles, and filters such as "created by is `$USER`" (their own records);
- **Who may run it** of a flow ([Flows](flows)).

In texts and conditions, the member is `user`: `{{user.name}}`, **Shown when** `user` (signed in), `!user` (not).

## Members who manage the site

A member with the role `admin` (Edit › Roles: `member, admin`) signs in at `/admin` with their email and password and manages the site like the `ADMIN_USER` of `.env`: the pages under **Manage**, Pages, Data, Flows and Members. The tools of the server, **Steps** and putting back the template stay for the devadmin. Other roles: `new CmsApi({ memberAdmins: ['admin', 'editor'] })`; `memberAdmins: false`: none.
