import { createSignal, untrack, View } from 'lupine.native.core';
import { Button, createForm, rules, Screen, T, t, TextField, tr } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';
import { api } from '../shell/api';
import { back, report } from '../shell/parts';

/** The contact form: to the address of the site (siteEmail of the admin's settings). The API takes five an hour from an address. */
export const Contact = () => {
  const [busy, setBusy] = createSignal(false);
  const user = untrack(api.user);
  const form = createForm(
    { name: user?.nickname || '', email: user?.email || '', subject: '', message: '' },
    {
      name: rules.required(),
      email: [rules.required(), rules.email(t('auth.emailInvalid', 'Enter a valid e-mail address'))],
      subject: rules.required(),
      message: [rules.required(), rules.max(5000)],
    }
  );
  const send = async () => {
    if (busy() || !form.validate()) return;
    setBusy(true);
    const v = form.values();
    const answer = await api.contact({ name: v.name.trim(), email: v.email.trim(), subject: v.subject.trim(), message: v.message });
    setBusy(false);
    // empty again (the name and the e-mail of the user stay)
    if (report(answer, t('contact.sent', 'Thank you, your message was sent'))) form.reset();
  };
  return (
    <Screen title={tr('mine.contact', 'Contact us')} onBack={back} testID='page-contact'>
      <View style={{ padding: 20, gap: 14, width: '100%', maxWidth: 520, alignSelf: 'center' }}>
        <TextField label={tr('contact.name', 'Your name')} icon={icons.user} {...form.text('name')} testID='contact-name' />
        <TextField label={tr('auth.email', 'E-mail')} icon={icons.mail} keyboardType='email' {...form.text('email')} testID='contact-email' />
        <TextField label={tr('contact.subject', 'Subject')} {...form.text('subject')} testID='contact-subject' />
        <TextField label={tr('contact.message', 'Message')} multiline style={{ height: 120, paddingVertical: 8 }} {...form.text('message')} testID='contact-message' />
        <Button title={tr('contact.send', 'Send')} kind='primary' block loading={busy} onPress={send} icon={icons.mail} testID='contact-send' />
        <T kind='caption' style={{ textAlign: 'center' }}>{tr('contact.hint', 'We answer by e-mail.')}</T>
      </View>
    </Screen>
  );
};
