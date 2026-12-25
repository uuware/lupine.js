import { apiStorage, CryptoUtils } from 'lupine.api';
import { AppSharedStorageApiPrefix } from '../models/app-shared-storage-props';
import { sharedLimit } from '../api/shared-limit';

export type TokenProps = {
  id?: string;
  token?: string;
  displayToken?: string;
  description: string;
  timestamp?: number;
  expires?: number; // ms, not set: never
  createdBy?: string;
};
// Each token is a value of its own (access-token:<id>), so that two workers that add one and remove another at the same
// moment don't undo each other. Before 1.3.8 all were one list (access-tokens): taken apart the first time.
const ONE = 'access-token:';
const OLD_LIST = 'access-tokens';

export class AdminTokenHelper {
  private static instance: AdminTokenHelper;

  private constructor() {}

  private async all(): Promise<TokenProps[]> {
    const rows = await apiStorage.getWithPrefix(AppSharedStorageApiPrefix + ONE);
    const tokens = Object.values(rows).map((v) => JSON.parse(v) as TokenProps);
    const old = JSON.parse((await apiStorage.getApi(OLD_LIST)) || '[]') as TokenProps[];
    if (old.length) {
      const ids = new Set(tokens.map((t) => t.id));
      const missing = old.filter((t) => t.id && !ids.has(t.id));
      tokens.push(...missing);
      // (one worker does it, the others read both meanwhile)
      if (await sharedLimit.once('access-tokens-apart', 3600)) {
        for (const t of missing) apiStorage.setApi(ONE + t.id, JSON.stringify(t));
        apiStorage.setApi(OLD_LIST, undefined);
        await apiStorage.save();
      }
    }
    return tokens.sort((x, y) => (x.timestamp || 0) - (y.timestamp || 0));
  }

  public static getInstance(): AdminTokenHelper {
    if (!AdminTokenHelper.instance) {
      AdminTokenHelper.instance = new AdminTokenHelper();
    }
    return AdminTokenHelper.instance;
  }

  async list(search?: string): Promise<TokenProps[]> {
    const tokenJson = await this.all();

    const searchTexts = (search || '')
      .trim()
      .split(' ')
      .filter((item) => !!item);
    const results = tokenJson.filter((item: TokenProps) =>
      searchTexts.every((text) => item.description.toLowerCase().includes(text.toLowerCase()))
    );

    // Strip the hash from the results before returning them to the API
    return results.map((item: TokenProps) => {
      const { token, ...safeItem } = item;
      return safeItem as TokenProps;
    });
  }
  async add(tokenData: TokenProps) {
    // Hash the token and create a displayToken before storing
    const plainToken = tokenData.token || '';
    tokenData.timestamp = new Date().getTime();
    tokenData.id = CryptoUtils.uuid();
    tokenData.displayToken =
      plainToken.length > 8 ? plainToken.substring(0, 8) + '...' + plainToken.substring(plainToken.length - 4) : '...';
    tokenData.token = CryptoUtils.sha256(plainToken);
    await this.write(tokenData.id, tokenData);
  }

  private async write(id: string, token: TokenProps | undefined) {
    apiStorage.setApi(ONE + id, token && JSON.stringify(token));
    await apiStorage.save();
  }

  async update(tokenData: TokenProps) {
    const item = (await this.all()).find((t) => t.id === tokenData.id);
    if (item) await this.write(item.id!, { ...item, description: tokenData.description });
  }

  async remove(id: string) {
    const item = (await this.all()).find((t) => t.id === id);
    if (item) await this.write(id, undefined);
  }

  async removeExpired() {
    const over = (await this.all()).filter((t) => t.expires && t.expires < Date.now());
    for (const t of over) await this.write(t.id!, undefined);
    return over.length;
  }

  generate() {
    return 'lpt_' + CryptoUtils.randomCharNumberString(36);
  }

  async validateToken(token: string) {
    if (!token || typeof token !== 'string' || token.length < 16) {
      return false;
    }
    const tokens = await this.all();
    const hash = CryptoUtils.sha256(token);
    let matched = false;
    for (const item of tokens) {
      if (item.token && CryptoUtils.timingSafeEqual(item.token, hash) && !(item.expires && item.expires < Date.now())) {
        matched = true;
      }
    }
    return matched;
  }
}

// add comment for tree shaking
export const adminTokenHelper = /* @__PURE__ */ AdminTokenHelper.getInstance();
