// What a file really is: by its first bytes, not by its name or the type that the browser says (both are chosen by who
// sends it: a page with scripts that calls itself a picture).

const starts = (b: Buffer, at: number, s: string) => b.length >= at + s.length && b.toString('latin1', at, at + s.length) === s;
/** a text: no zero bytes and no markup at its start (a page in disguise) */
const plainText = (b: Buffer) => {
  const head = b.subarray(0, 8192);
  return !head.includes(0) && !/^\s*<(!doctype|html|script|svg)/i.test(head.toString('utf8', 0, 200));
};
const jpg = (b: Buffer) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
const zip = (b: Buffer) => starts(b, 0, 'PK\x03\x04');
const ole = (b: Buffer) => starts(b, 0, '\xd0\xcf\x11\xe0');
const mp4 = (b: Buffer) => starts(b, 4, 'ftyp');

/** by extension: how a file of it must start */
const CHECKS: { [ext: string]: (b: Buffer) => boolean } = {
  jpg,
  jpeg: jpg,
  png: (b) => starts(b, 0, '\x89PNG'),
  gif: (b) => starts(b, 0, 'GIF8'),
  webp: (b) => starts(b, 0, 'RIFF') && starts(b, 8, 'WEBP'),
  avif: (b) => mp4(b) && (starts(b, 8, 'avif') || starts(b, 8, 'avis')),
  bmp: (b) => starts(b, 0, 'BM'),
  ico: (b) => b[0] === 0 && b[1] === 0 && b[2] === 1 && b[3] === 0,
  svg: (b) => /<svg[\s>]/i.test(b.toString('utf8', 0, Math.min(b.length, 4096))),
  mp4,
  webm: (b) => b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3,
  pdf: (b) => starts(b, 0, '%PDF'),
  // office files are zip or ole2 inside
  zip: (b) => zip(b) || starts(b, 0, 'PK\x05\x06'),
  docx: zip,
  xlsx: zip,
  pptx: zip,
  odt: zip,
  ods: zip,
  doc: ole,
  xls: ole,
  txt: plainText,
  csv: plainText,
  md: plainText,
  json: plainText,
  mp3: (b) => starts(b, 0, 'ID3') || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0),
  m4a: mp4,
  wav: (b) => starts(b, 0, 'RIFF') && starts(b, 8, 'WAVE'),
};
const EXT_OF_MIME: { [mime: string]: string } = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/avif': 'avif',
  'image/bmp': 'bmp',
  'image/x-icon': 'ico',
  'image/svg+xml': 'svg',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'audio/mpeg': 'mp3',
  'audio/mp4': 'm4a',
  'audio/wav': 'wav',
  'application/pdf': 'pdf',
  'application/zip': 'zip',
  'application/json': 'json',
  'text/plain': 'txt',
  'text/csv': 'csv',
  'text/markdown': 'md',
  'application/msword': 'doc',
  'application/vnd.ms-excel': 'xls',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
};

/** the content starts as a file of this kind does (an extension: 'png', '.png', or a type: 'image/png'); undefined: a kind it doesn't know */
export const looksLikeFile = (kind: string, data: Buffer): boolean | undefined => {
  const k = kind.trim().toLowerCase();
  const check = CHECKS[EXT_OF_MIME[k.split(';')[0].trim()] || k.replace(/^\./, '')];
  return check ? !!data?.length && check(data) : undefined;
};
