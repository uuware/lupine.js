import * as fs from 'fs/promises';
import { SimpleStorage as CoreSimpleStorage } from 'lupine.core';

/** That of lupine.core, and on the server it can be saved to a file. */
export class SimpleStorage extends CoreSimpleStorage {
  async saveContent(filePath: string) {
    await fs.writeFile(filePath, JSON.stringify(this.getContent()));
    this.Dirty = false;
  }
}
