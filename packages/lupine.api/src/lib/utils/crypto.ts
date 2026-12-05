import crypto from 'crypto';
import { Buffer } from 'node:buffer';

// Hex takes two characters for each byte - Base64 takes 4 characters for every 3 bytes, so it's more efficient than hex
// https://github.com/luke-park/SecureCompatibleEncryptionExamples/blob/master/JavaScript/SCEE-Node.js
export class CryptoUtils {
  static ALGORITHM_NAME = 'aes-256-cbc';
  static ALGORITHM_NONCE_SIZE = 16; // need 16 for aes-256-cbc
  static ALGORITHM_MAC_SIZE = 32; // sha256 hmac size

  private static getEncryptionKey(key: string) {
    return crypto.createHash('sha256').update(`enc:${key}`).digest();
  }

  private static getMacKey(key: string) {
    return crypto.createHash('sha256').update(`mac:${key}`).digest();
  }

  static encrypt(text: string, key: string) {
    const nonce = crypto.randomBytes(this.ALGORITHM_NONCE_SIZE);
    const cipher = crypto.createCipheriv(this.ALGORITHM_NAME, this.getEncryptionKey(key), nonce);

    // cipher.update(text, 'utf8', 'hex') + cipher.final('hex');
    const encrypted = Buffer.concat([nonce, cipher.update(Buffer.from(text, 'utf8')), cipher.final()]);
    const mac = crypto.createHmac('sha256', this.getMacKey(key)).update(encrypted).digest();
    const buf = Buffer.concat([encrypted, mac]);
    return buf.toString('base64');
  }

  static decrypt(encryptedWithNonce: string, key: string) {
    if (
      typeof encryptedWithNonce !== 'string' ||
      encryptedWithNonce.length === 0 ||
      encryptedWithNonce.length % 4 !== 0 ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(encryptedWithNonce)
    ) {
      throw new Error('Invalid encrypted data.');
    }
    const buf = Buffer.from(encryptedWithNonce, 'base64');
    if (buf.length <= this.ALGORITHM_NONCE_SIZE + this.ALGORITHM_MAC_SIZE) {
      throw new Error('Invalid encrypted data.');
    }

    const encrypted = buf.subarray(0, -this.ALGORITHM_MAC_SIZE);
    const mac = buf.subarray(-this.ALGORITHM_MAC_SIZE);
    const expectedMac = crypto.createHmac('sha256', this.getMacKey(key)).update(encrypted).digest();
    if (!crypto.timingSafeEqual(mac, expectedMac)) {
      throw new Error('Invalid encrypted data signature.');
    }

    const nonce = encrypted.subarray(0, this.ALGORITHM_NONCE_SIZE);
    const cipherText = encrypted.subarray(this.ALGORITHM_NONCE_SIZE);

    const cipher = crypto.createDecipheriv(this.ALGORITHM_NAME, this.getEncryptionKey(key), nonce);
    const buf2 = Buffer.concat([cipher.update(cipherText), cipher.final()]);
    return buf2.toString('utf8');
  }

  /**
   * @deprecated MD5 is cryptographically broken for password storage and is NOT salted.
   * This is retained ONLY for backward compatibility with existing stored password hashes
   * (changing it would invalidate all existing user credentials).
   * New code MUST use hashPassword() / verifyPassword() which use scrypt with a random salt.
   */
  static hash(text: string) {
    return crypto.createHash('md5').update(text).digest('hex');
  }

  static sha256(text: string) {
    return crypto.createHash('sha256').update(text).digest('hex');
  }

  // ─── Salted password hashing (scrypt) ───
  // Uses Node.js built-in crypto.scrypt — no external dependencies required.
  // Output format: "scrypt$<saltHex>$<hashHex>" (hashPassword) or "scrypt2$<saltHex>$<sha256(keyHex)>" (layered).
  // One scrypt takes some 50 ms of CPU: hashPassword, verifyPassword... (crypto.scryptSync) block the worker for that
  // time, so a request (a login, a new password) uses the ...Async ones, which run in the thread pool of libuv. The sync
  // ones stay for scripts and tools.

  static readonly SCRYPT_SALT_SIZE = 16;
  static readonly SCRYPT_KEY_SIZE = 32;
  static readonly SCRYPT_N = 16384; // CPU/memory cost factor
  static readonly SCRYPT_R = 8; // block size
  static readonly SCRYPT_P = 1; // parallelization

  private static scryptOptions(): crypto.ScryptOptions {
    return { N: this.SCRYPT_N, r: this.SCRYPT_R, p: this.SCRYPT_P, maxmem: 64 * 1024 * 1024 };
  }

  private static scryptAsync(password: string, salt: Buffer): Promise<Buffer> {
    return new Promise((resolve, reject) =>
      crypto.scrypt(password, salt, this.SCRYPT_KEY_SIZE, this.scryptOptions(), (err, key) => (err ? reject(err) : resolve(key)))
    );
  }

  /** "scrypt$<saltHex>$<hashHex>" as its salt and hash, or null */
  private static parseScrypt(storedHash: unknown): { salt: Buffer; expected: Buffer } | null {
    if (typeof storedHash !== 'string') return null;
    const parts = storedHash.split('$');
    if (parts.length !== 3 || parts[0] !== 'scrypt') return null;
    return { salt: Buffer.from(parts[1], 'hex'), expected: Buffer.from(parts[2], 'hex') };
  }

  /** the salt of a layered hash (at least 8 bytes of hex), or null */
  private static layeredSalt(saltHex: string): Buffer | null {
    if (!saltHex || !/^[0-9a-f]+$/i.test(saltHex) || saltHex.length % 2 !== 0) return null;
    const salt = Buffer.from(saltHex, 'hex');
    return salt.length < 8 ? null : salt;
  }

  /** "scrypt2$<saltHex>$<verifierHex>" as its parts, or null */
  private static parseLayered(storedHash: unknown): { saltHex: string; verifierHex: string } | null {
    if (typeof storedHash !== 'string' || !storedHash) return null;
    const parts = storedHash.split('$');
    if (parts.length !== 3 || parts[0] !== 'scrypt2' || !/^[0-9a-f]{64}$/i.test(parts[2])) return null;
    return { saltHex: parts[1], verifierHex: parts[2].toLowerCase() };
  }

  /**
   * Hashes a password using scrypt with a random salt (blocks the worker: hashPasswordAsync in a request).
   * Returns a string in the format: "scrypt$<saltHex>$<hashHex>"
   */
  static hashPassword(password: string): string {
    const salt = crypto.randomBytes(this.SCRYPT_SALT_SIZE);
    const hash = crypto.scryptSync(password, salt, this.SCRYPT_KEY_SIZE, this.scryptOptions());
    return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
  }

  /** hashPassword without blocking the worker */
  static async hashPasswordAsync(password: string): Promise<string> {
    const salt = crypto.randomBytes(this.SCRYPT_SALT_SIZE);
    const hash = await this.scryptAsync(password, salt);
    return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
  }

  /**
   * Verifies a password against a scrypt hash in the format: "scrypt$<saltHex>$<hashHex>"
   * Uses timing-safe comparison to prevent timing attacks (blocks the worker: verifyPasswordAsync in a request).
   */
  static verifyPassword(password: string, storedHash: string): boolean {
    const parsed = this.parseScrypt(storedHash);
    if (!parsed || typeof password !== 'string') return false;
    const hash = crypto.scryptSync(password, parsed.salt, this.SCRYPT_KEY_SIZE, this.scryptOptions());
    return hash.length === parsed.expected.length && crypto.timingSafeEqual(hash, parsed.expected);
  }

  /** verifyPassword without blocking the worker */
  static async verifyPasswordAsync(password: string, storedHash: string): Promise<boolean> {
    const parsed = this.parseScrypt(storedHash);
    if (!parsed || typeof password !== 'string') return false;
    const hash = await this.scryptAsync(password, parsed.salt);
    return hash.length === parsed.expected.length && crypto.timingSafeEqual(hash, parsed.expected);
  }

  /**
   * Timing-safe string comparison to prevent timing side-channel leaks.
   */
  static timingSafeEqual(a: string, b: string): boolean {
    const bufA = Buffer.from(a);
    const bufB = Buffer.from(b);
    if (bufA.length !== bufB.length) {
      crypto.timingSafeEqual(bufA, bufA);
      return false;
    }
    return crypto.timingSafeEqual(bufA, bufB);
  }

  /**
   * Derives the intermediate scrypt key hex string from a plaintext password and hex salt ('' for a bad salt).
   */
  static derivePasswordKey(password: string, saltHex: string): string {
    const salt = this.layeredSalt(saltHex);
    if (!salt) return '';
    return crypto.scryptSync(password, salt, this.SCRYPT_KEY_SIZE, this.scryptOptions()).toString('hex');
  }

  /** derivePasswordKey without blocking the worker */
  static async derivePasswordKeyAsync(password: string, saltHex: string): Promise<string> {
    const salt = this.layeredSalt(saltHex);
    if (!salt) return '';
    return (await this.scryptAsync(password, salt)).toString('hex');
  }

  /**
   * Hashes a password with salted scrypt followed by SHA-256 of the derived key:
   *   "scrypt2$<saltHex>$<sha256(scryptKeyHex)>"
   * Leaking the stored hash does NOT reveal the intermediate scryptKeyHex used in session cookies.
   * (Blocks the worker: hashPasswordLayeredAsync in a request.)
   */
  static hashPasswordLayered(password: string): string {
    const saltHex = crypto.randomBytes(this.SCRYPT_SALT_SIZE).toString('hex');
    return `scrypt2$${saltHex}$${this.sha256(this.derivePasswordKey(password, saltHex))}`;
  }

  /** hashPasswordLayered without blocking the worker */
  static async hashPasswordLayeredAsync(password: string): Promise<string> {
    const saltHex = crypto.randomBytes(this.SCRYPT_SALT_SIZE).toString('hex');
    return `scrypt2$${saltHex}$${this.sha256(await this.derivePasswordKeyAsync(password, saltHex))}`;
  }

  private static layeredResult(keyHex: string, verifierHex: string): { valid: boolean; keyHex?: string } {
    if (!keyHex || !this.timingSafeEqual(this.sha256(keyHex), verifierHex)) return { valid: false };
    return { valid: true, keyHex };
  }

  /**
   * Verifies a plaintext password against a "scrypt2$<saltHex>$<verifierHex>" hash.
   * Returns { valid: true, keyHex } on success so callers can embed keyHex in session cookies.
   * (Blocks the worker: verifyPasswordLayeredAsync in a request.)
   */
  static verifyPasswordLayered(password: string, storedHash: string): { valid: boolean; keyHex?: string } {
    const parsed = this.parseLayered(storedHash);
    if (!parsed || !password || typeof password !== 'string') return { valid: false };
    return this.layeredResult(this.derivePasswordKey(password, parsed.saltHex), parsed.verifierHex);
  }

  /** verifyPasswordLayered without blocking the worker */
  static async verifyPasswordLayeredAsync(password: string, storedHash: string): Promise<{ valid: boolean; keyHex?: string }> {
    const parsed = this.parseLayered(storedHash);
    if (!parsed || !password || typeof password !== 'string') return { valid: false };
    return this.layeredResult(await this.derivePasswordKeyAsync(password, parsed.saltHex), parsed.verifierHex);
  }

  /**
   * Fast verification of an already-derived session keyHex against "scrypt2$<saltHex>$<verifierHex>".
   */
  static verifyPasswordLayeredKey(keyHex: string, storedHash: string): boolean {
    if (!keyHex || !storedHash) return false;
    const parts = storedHash.split('$');
    if (parts.length !== 3 || parts[0] !== 'scrypt2') {
      return false;
    }
    const verifierHex = parts[2];
    if (!/^[0-9a-f]{64}$/i.test(verifierHex)) {
      return false;
    }
    const actualVerifier = this.sha256(keyHex);
    return this.timingSafeEqual(actualVerifier, verifierHex.toLowerCase());
  }

  static randomString(len: number) {
    return crypto.randomBytes(len).toString('hex');
  }

  static randomNumberString(len: number) {
    return crypto.randomInt(10 ** (len - 1), 10 ** len - 1).toString();
  }

  // first char is alpha, the rest are alpha or number
  static randomCharNumberString(len: number) {
    const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
    const chars = letters + '0123456789';
    return Array.from(crypto.randomBytes(len))
      .map((b, index) => (index === 0 ? letters[b % letters.length] : chars[b % chars.length]))
      .join('');
  }

  static uuid() {
    return crypto.randomUUID();
  }
}
