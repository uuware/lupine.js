import assert from 'node:assert';
import { describe, it } from 'node:test';
import { noteFrequency, parseNotes } from './index';

describe('notes', () => {
  it('names', () => {
    assert.strictEqual(noteFrequency('A4'), 440);
    assert.ok(Math.abs(noteFrequency('C4') - 261.6256) < 0.001);
    assert.strictEqual(noteFrequency('C#5'), noteFrequency('Db5'));
    assert.throws(() => noteFrequency('H4'));
  });
  it('scores', () => {
    const { notes, length } = parseNotes('A4 -:0.5 [C4 E4 A4]:2!0.5 | (A4:0.25 (A3:0.25)x2 -:0.25)x2');
    assert.strictEqual(length, 1 + 0.5 + 2 + 2);
    assert.deepStrictEqual(notes.map((n) => n.at), [0, 1.5, 3.5, 3.75, 4, 4.5, 4.75, 5]);
    assert.strictEqual(notes[1].pitches.length, 3);
    assert.strictEqual(notes[1].volume, 0.5);
    assert.deepStrictEqual(notes[3].pitches, [220]);
    assert.throws(() => parseNotes('A4 ?'), /"\?"/);
    assert.throws(() => parseNotes('A'), /notes/);
  });
});
