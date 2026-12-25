import { native, nativeView, Platform, Style, ViewStyle, VNode } from 'lupine.native.core';

/** e.message if the user has cancelled */
export const CANCELLED = 'cancelled';

export interface AppleIdentity {
  /** for the server: a JWT of https://appleid.apple.com, its audience is the id of the app, its nonce the SHA-256 (hex) of `nonce` */
  token: string;
  nonce: string;
  /** for the server, to get (and later revoke) a token of Apple */
  code: string;
  /** stable for the developer */
  user: string;
  /** only the first time */
  name: string;
  email: string;
}

export const AppleSignIn = {
  available: () => Platform.OS === 'ios' || Platform.OS === 'macos',
  /** nonce: a random text of your server for this sign-in (default: one of the device); the token has its SHA-256 */
  signIn: async (p: { nonce?: string } = {}): Promise<AppleIdentity> => JSON.parse(await native.call('apple.signIn', p.nonce || '')),
};

const NativeButton = nativeView<any>('apple.button');

/** The button as Apple wants it, in the language of the device. */
export const AppleSignInButton = (p: { onPress: () => void; look?: 'black' | 'white' | 'outline'; radius?: number; style?: Style<ViewStyle>; testID?: string }): VNode =>
  NativeButton({ testID: p.testID, look: p.look || 'black', radius: p.radius ?? 8, onTap: p.onPress, style: { height: 48, ...p.style } });
