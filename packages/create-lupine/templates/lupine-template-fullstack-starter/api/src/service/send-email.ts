import * as NodeMailer from 'nodemailer';
import { apiStorage, Logger } from 'lupine.api';

const logger = new Logger('email-api');
/**
 * a mail to the address of the site; throws when it can't be sent. The address is a setting that only the server knows
 * (API settings of the admin: siteEmail); before, it was a web setting, which every visitor can read: used without it
 */
export const sendSiteEmail = async (subject: string, body: string) => {
  const siteEmail = (await apiStorage.getApi('siteEmail')) || (await apiStorage.getWeb('siteEmail')) || '';
  if (!siteEmail) throw new Error('siteEmail is not set (/admin: Settings > API settings)');
  await sendEmail(siteEmail, subject, body);
};

/** SEND_EMAIL_USER and SEND_EMAIL_PASS (an app password) of .env: a Gmail account that sends the mails; throws without them */
const account = () => {
  const user = process.env['SEND_EMAIL_USER'];
  const pass = process.env['SEND_EMAIL_PASS'];
  if (!user || !pass) throw new Error('SEND_EMAIL_USER and SEND_EMAIL_PASS are not set in .env');
  const transporter = NodeMailer.createTransport({ service: 'gmail', auth: { user, pass }, connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 20000 });
  return { user, transporter };
};

/** does the mail work now? (signs in, sends nothing); throws when it doesn't */
export const checkEmail = async () => {
  await account().transporter.verify();
};

/** sends while the caller waits (no queue, no second try): throws when it didn't go out, so that the page can say it at once */
export const sendEmail = async (to: string, subject: string, body: string) => {
  const { user, transporter } = account();
  const info = await transporter.sendMail({ from: user, to, subject, text: body });
  logger.info(`mail sent: ${info.response}`);
};
