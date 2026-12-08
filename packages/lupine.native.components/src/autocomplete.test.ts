import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { filterOptions, matchParts, matchRank, toAutocompleteOption } from './autocomplete';

describe('autocomplete', () => {
  it('options: a text or an object, the value defaults to the label', () => {
    assert.deepEqual(toAutocompleteOption('Apple'), { label: 'Apple', value: 'Apple' });
    assert.deepEqual(toAutocompleteOption({ label: 'Tokyo', description: 'Japan' }), { label: 'Tokyo', value: 'Tokyo', description: 'Japan' });
    assert.equal(toAutocompleteOption({ label: 'Tokyo', value: 'tyo' }).value, 'tyo');
  });
  it('ranks: the start, the start of a word, inside', () => {
    assert.equal(matchRank('Apple', 'ap'), 0);
    assert.equal(matchRank('Green apple', 'AP'), 1);
    assert.equal(matchRank('Grape', 'ap'), 2);
    assert.equal(matchRank('Banana', 'ap'), -1);
    assert.equal(matchRank('Banana', '  '), 0);
  });
  it('filters: those with the text, the better ones first, at most max', () => {
    const list = ['Grape', 'Banana', 'Apricot', 'Green apple', 'Apple'];
    assert.deepEqual(filterOptions(list, 'ap').map((o) => o.label), ['Apricot', 'Apple', 'Green apple', 'Grape']);
    assert.deepEqual(filterOptions(list, 'ap', 2).map((o) => o.label), ['Apricot', 'Apple']);
    assert.equal(filterOptions(list, '').length, 5);
    assert.deepEqual(filterOptions(list, 'x', 9, (o) => o.label.length === 6).map((o) => o.label), ['Banana']);
  });
  it('marks the typed text, in any case, every time', () => {
    assert.deepEqual(matchParts('Banana', 'AN'), [
      { text: 'B', match: false },
      { text: 'an', match: true },
      { text: 'an', match: true },
      { text: 'a', match: false },
    ]);
    assert.deepEqual(matchParts('Apple', 'ap'), [{ text: 'Ap', match: true }, { text: 'ple', match: false }]);
    assert.deepEqual(matchParts('Apple', ''), [{ text: 'Apple', match: false }]);
    assert.deepEqual(matchParts('Apple', 'x'), [{ text: 'Apple', match: false }]);
  });
});
