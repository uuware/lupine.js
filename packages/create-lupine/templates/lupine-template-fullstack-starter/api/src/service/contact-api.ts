import { ServerResponse } from 'http';
import { Logger, ServerRequest, ApiHelper, getClientIp, ipLimitKey, sharedLimit } from 'lupine.api';
import { sendSiteEmail } from './send-email';

const logger = new Logger('qa');

// a few messages per address and hour, and so many of all together, so that the form can't be used to flood the mailbox
const MAX_PER_HOUR = 5;
const MAX_OF_ALL = 100;
const oneLine = (s: unknown, max: number) => String(s).replace(/[\r\n]+/g, ' ').trim().slice(0, max);

export const addContact = async (req: ServerRequest, res: ServerResponse) => {
  // (an IPv6 address by its /64: a machine has all of them)
  const ip = ipLimitKey(getClientIp(req));
  const data = req.locals.json();
  if (!data || Array.isArray(data) || !data.name || !data.email || !data.subject || !data.message) {
    const response = {
      status: 'error',
      message: 'Wrong data.',
    };
    ApiHelper.sendJson(req, res, response);
    return true;
  }

  if ((await sharedLimit.over(`contact:${ip}`, MAX_PER_HOUR, 3600)) || (await sharedLimit.over('contact', MAX_OF_ALL, 3600))) {
    ApiHelper.sendJson(req, res, { status: 'error', message: 'Too many messages, please try again later.' });
    return true;
  }
  // what goes into a header is one line
  const subject = `Contact Form: ${oneLine(data.email, 100)} - ${oneLine(data.subject, 150)}`;
  const body = `Name: ${oneLine(data.name, 100)}
Subject: ${oneLine(data.subject, 150)}
Email: ${oneLine(data.email, 100)}
Message: ${String(data.message).slice(0, 5000)}`;

  // to the address of the site (settings: siteEmail)
  try {
    await sendSiteEmail(subject, body);
  } catch (e: any) {
    logger.error(`contact form: ${e?.message || e}`);
    ApiHelper.sendJson(req, res, { status: 'error', message: 'The message could not be sent. Please try again later.' });
    return true;
  }
  logger.info(`contact form from ${ip}`);
  const response = {
    status: 'ok',
    message: 'You have submitted the contact form.',
  };
  ApiHelper.sendJson(req, res, response);
  return true;
};
