import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { fileTypeOf } from './file-type';
import { countryOf, formatPhone, isValidPhone, parsePhone, phoneValue } from './phone';
import { emojiCategories, searchEmoji, withTone } from './emoji';

describe('fileTypeOf', () => {
  it('by extension, case and path do not matter', () => {
    assert.equal(fileTypeOf('Report.PDF').kind, 'pdf');
    assert.equal(fileTypeOf('C:\\docs\\a.docx').kind, 'document');
    assert.equal(fileTypeOf('https://x.org/a/b.mp4?x=1#t').ext, 'mp4');
    assert.equal(fileTypeOf('.xlsx').kind, 'spreadsheet');
  });
  it('brand colors and kinds', () => {
    assert.equal(fileTypeOf('a.ts').color, '#3178c6');
    assert.equal(fileTypeOf('a.png').kind, 'image');
    assert.equal(fileTypeOf('a').kind, 'other');
    assert.equal(fileTypeOf('a/').kind, 'folder');
  });
  it('MIME types', () => {
    assert.equal(fileTypeOf('application/pdf').kind, 'pdf');
    assert.equal(fileTypeOf('image/svg+xml').kind, 'image');
    assert.equal(fileTypeOf('application/vnd.ms-excel').kind, 'spreadsheet');
    assert.equal(fileTypeOf('audio/mpeg').kind, 'audio');
    assert.equal(fileTypeOf('application/x-unknown').kind, 'other');
  });
});

describe('phone', () => {
  it('parse: the longest calling code, the main country of a shared one', () => {
    assert.equal(parsePhone('+1 (415) 555-0123').country?.code, 'US');
    assert.equal(parsePhone('+12425550123').country?.code, 'BS');
    assert.equal(parsePhone('+79161234567').country?.code, 'RU');
    assert.equal(parsePhone('+77011234567', 'KZ').country?.code, 'KZ');
    assert.equal(parsePhone('+852 9123 4567').national, '91234567');
  });
  it('parse national: the trunk 0 goes, but not in Italy', () => {
    assert.equal(parsePhone('0412 345 678', 'AU').national, '412345678');
    assert.equal(parsePhone('06 1234 5678', 'IT').national, '0612345678');
  });
  it('format and value', () => {
    assert.equal(formatPhone('13800138000', countryOf('CN')), '138 0013 8000');
    assert.equal(formatPhone('9012345678', countryOf('JP')), '90-1234-5678');
    assert.equal(formatPhone('301234567', countryOf('DE')), '301 234567');
    assert.equal(phoneValue(countryOf('GB'), '7911 123456'), '+447911123456');
    assert.equal(phoneValue(countryOf('GB'), ''), '');
  });
  it('valid: all digits of a known format', () => {
    assert.equal(isValidPhone(countryOf('US'), '4155550123'), true);
    assert.equal(isValidPhone(countryOf('US'), '415555012'), false);
    assert.equal(isValidPhone(countryOf('DE'), '301234567'), true);
  });
});

describe('emoji', () => {
  it('search: all words, no doubles', () => {
    assert.deepEqual(searchEmoji('pizza').map((e) => e.char), ['🍕']);
    const hearts = searchEmoji('heart').map((e) => e.char);
    assert.equal(new Set(hearts).size, hearts.length);
    assert.ok(searchEmoji('red heart').some((e) => e.char === '❤️'));
    assert.deepEqual(searchEmoji('  '), []);
  });
  it('skin tones only where they fit', () => {
    const wave = emojiCategories.find((c) => c.id === 'people')!.emoji[0];
    assert.equal(withTone(wave, 5), '👋🏿');
    assert.equal(withTone({ char: '✌️', name: '', tone: true }, 1), '✌🏻');
    assert.equal(withTone({ char: '🍕', name: '', tone: false }, 3), '🍕');
  });
  it('every emoji has a name', () => {
    for (const c of emojiCategories) for (const e of c.emoji) assert.ok(e.char && e.name, `${c.id}: ${e.char}`);
  });
});
