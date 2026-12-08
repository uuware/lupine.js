import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { fileName, isImageFile, mimeType, takeFiles } from './upload';

describe('upload', () => {
  it('names and kinds of files', () => {
    assert.equal(fileName('/files/cache/picked-1733650000000-cat photo.jpg'), 'cat photo.jpg');
    assert.equal(fileName('C:\\Users\\me\\a%20b.pdf'), 'a b.pdf');
    assert.equal(fileName('https://x.org/p/q.png?w=2'), 'q.png');
    assert.equal(isImageFile('a.JPG'), true);
    assert.equal(isImageFile('data:image/png;base64,xx'), true);
    assert.equal(isImageFile('a.pdf'), false);
    assert.equal(mimeType('a.pdf'), 'application/pdf');
    assert.equal(mimeType('a.xyz'), 'application/octet-stream');
  });
  it('max and maxSize', () => {
    const files = [{ name: 'a', size: 10 }, { name: 'b', size: 5000 }, { name: 'c' }, { name: 'd', size: 1 }];
    const { taken, rejected } = takeFiles(files, 1, 3, 1000);
    assert.deepEqual(taken.map((f) => f.name), ['a', 'c']);
    assert.deepEqual(rejected, [{ name: 'b', reason: 'size' }, { name: 'd', reason: 'max' }]);
    assert.equal(takeFiles(files, 0).taken.length, 4);
  });
});
