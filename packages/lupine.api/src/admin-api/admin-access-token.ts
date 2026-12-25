import { ServerRequest, CryptoUtils, DEV_ADMIN_USER_KEY_NAME, DEV_ADMIN_PASS_KEY_NAME } from 'lupine.api';
import { adminTokenHelper } from './admin-token-helper';
import { loginGuard } from './admin-api-helper';

/**
 * The key that a client sends instead of logging in (deploy.js, uploads of other tools): a token of the Access
 * tokens page, or <DEV_ADMIN_USER>:<password>. Wrong keys count as failed logins of the client (loginGuard).
 * ok: it may; locked: too many wrong keys from this client (answer with loginGuard.sendLocked); wrong: it may not.
 */
// (failures of keys: a sign-in with a name of the admin doesn't take them back)
const KEY = '#key';
export const checkAccessToken = async (req: ServerRequest, accessToken: unknown): Promise<'ok' | 'locked' | 'wrong'> => {
  if (!(await loginGuard.begin(req, KEY))) return 'locked';
  const token = typeof accessToken === 'string' ? accessToken : '';
  if (token && (await adminTokenHelper.validateToken(token))) {
    loginGuard.clear(req, KEY);
    return 'ok';
  }
  const envPass = process.env[DEV_ADMIN_PASS_KEY_NAME] || '';
  const envUser = process.env[DEV_ADMIN_USER_KEY_NAME] || '';
  const prefix = envUser + ':';
  if (envPass && envUser && token.startsWith(prefix)) {
    // username:password (layered scrypt)
    const password = token.substring(prefix.length);
    if (password.length <= 256 && (await CryptoUtils.verifyPasswordLayeredAsync(password, envPass)).valid) {
      loginGuard.clear(req, KEY);
      return 'ok';
    }
  }
  return 'wrong';
};
