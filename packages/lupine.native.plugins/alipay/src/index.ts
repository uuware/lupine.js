import { native, Platform } from 'lupine.native.core';

/** resultStatus: "9000" paid, "6001" cancelled, "8000" and "6004" unknown yet, else failed (memo) */
export interface AlipayResult {
  resultStatus?: string;
  result?: string;
  memo?: string;
}

export const Alipay = {
  /** is the SDK part of this platform? */
  available: () => Platform.OS === 'ios' || Platform.OS === 'android' || Platform.OS === 'harmony',
  /** the order that the server has signed; scheme: of the app, for the way back on iOS */
  pay: async (order: string, scheme: string): Promise<AlipayResult> => JSON.parse(await native.call('alipay.pay', order, scheme)),
};
