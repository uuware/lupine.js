import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import * as os from 'os';
import * as path from 'path';
import { resolveSafePath } from './safe-path';

describe('resolveSafePath', () => {
  it('resolves inside a folder and refuses traversal', () => {
    const base = path.resolve(os.tmpdir());
    assert.equal(resolveSafePath(base, '/a/b.txt', { checkSymlink: false }), path.join(base, 'a', 'b.txt'));
    assert.equal(resolveSafePath(base, '../x', { checkSymlink: false }), null);
    assert.equal(resolveSafePath(base, '/', { checkSymlink: false, allowRoot: false }), null);
  });

  it('works with the root folder of the disk (Files: machine)', () => {
    const root = path.parse(process.cwd()).root;
    const tmp = path.resolve(os.tmpdir());
    const rel = path.relative(root, tmp).split(path.sep).join('/');
    assert.equal(resolveSafePath(root, '/' + rel), tmp);
    assert.equal(resolveSafePath(root, '/'), path.resolve(root));
    assert.equal(resolveSafePath(root, '/../x'), null);
  });
});
