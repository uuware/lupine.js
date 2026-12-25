// Which addresses a link may open. openURL and the href of the web go through linkOf: an address that comes from
// content (a member's markdown, a field of a record, a page of the CMS) never runs a script in the page
// (javascript:), shows a page made of data (data:), or opens a file or a program of the computer (C:\…, \\server,
// file:, the schemes of Windows and macOS programs).

import { Platform, PlatformOS } from './platform';

const NEVER = new Set(['javascript', 'vbscript', 'data', 'file']);
const WEB = new Set(['http', 'https', 'mailto', 'tel', 'sms']);
const extra = new Set<string>();

/** schemes that links may open on Windows and macOS too, and links of content on phones, besides http(s), mailto, tel and sms ('myapp' of your own) */
export const allowLinkSchemes = (...schemes: string[]) => schemes.forEach((s) => extra.add(s.toLowerCase().replace(/:$/, '')));

/**
 * The address that a link may open, or '' (none). Every platform: never javascript:, vbscript:, data:, file:, a path
 * of Windows (C:\…, \\server\…); //host is https://host. The web: an address of the site (/about, #part) too. Phones
 * and mini programs: the schemes of other apps too (weixin://, market://), the system asks or opens them. Windows and
 * macOS: http(s), mailto, tel, sms and the schemes of allowLinkSchemes only, as the system would start any program
 * of the computer that says it opens a scheme. content: the address is from content (a member's markdown, a record): the
 * same short list on phones too, or a text could start other apps with what it likes (itms-services://, a payment).
 */
export const linkOf = (url: unknown, os: PlatformOS = Platform.OS, content = false): string => {
  if (typeof url !== 'string') return '';
  const to = url.trim();
  // browsers skip control characters and spaces in a scheme (java\tscript:)
  const plain = to.replace(/[\u0000-\u0020]+/g, '').toLowerCase();
  if (!plain || plain.startsWith('\\')) return '';
  if (plain.startsWith('//')) return 'https:' + to.slice(to.indexOf('//'));
  const scheme = /^([a-z][a-z0-9+.-]*):/.exec(plain)?.[1];
  if (!scheme) return os === 'web' ? to : '';
  if (scheme.length === 1 || NEVER.has(scheme)) return '';
  if (WEB.has(scheme) || extra.has(scheme)) return to;
  return os === 'windows' || os === 'macos' || (content && os !== 'web') ? '' : to;
};
