// What the visitor is told of a mail (codes of the server: mail_failed, no_mail): it is sent while the page waits, so a
// mail that didn't go out is said at once, by the form or button that asked for it.

import { cmsText } from '../shared/i18n';
import type { DataAnswer } from './client';

const TEXTS: { [code: string]: string } = {
  mail_failed: 'The mail could not be sent. Try again later.',
  no_mail: "This site can't send mail.",
};
/** the error of an answer that is one of a mail, in the visitor's language ('': another error) */
export const mailErrorText = (code: string, lang: string) => (TEXTS[code] ? cmsText(`form.${code}`, TEXTS[code], lang) : '');

/** what was asked for is done, but a mail of it didn't go out (warnings of the answer); '': nothing to say */
export const mailWarning = (answer: DataAnswer, lang: string) =>
  Array.isArray(answer.warnings) && answer.warnings.some((w: any) => TEXTS[w?.code]) ? cmsText('form.saved_no_mail', 'Saved, but the mail could not be sent.', lang) : '';
