// Bytes that are not to be read at a glance (the member's token on the device; the pages packed into an app use the
// same stream, static/pack.mjs): XOR with a stream of bytes made from a seed. Not a secret (the code is open): only not
// plain to whoever opens the file.
import { fromUtf8, seedOf, utf8, xorStream } from '../static/pack.mjs';

export { fromUtf8, seedOf, utf8, xorStream };

const HEX = '0123456789abcdef';
/** a text kept on the device not as it is: hex of its bytes XOR the stream of name */
export const hideText = (text: string, name: string): string => {
  let out = '';
  for (const b of xorStream(utf8(text), seedOf(name))) out += HEX[b >> 4] + HEX[b & 15];
  return out;
};
/** the text of hideText; '' when it isn't one */
export const showText = (hidden: string, name: string): string => {
  if (!hidden || hidden.length % 2 || /[^0-9a-f]/.test(hidden)) return '';
  const bytes = new Uint8Array(hidden.length / 2);
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hidden.slice(i * 2, i * 2 + 2), 16);
  return fromUtf8(xorStream(bytes, seedOf(name)));
};
