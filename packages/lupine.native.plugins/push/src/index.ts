import { native, notifications, Platform } from 'lupine.native.core';

// Push notifications: the token of this device for the server (APNs on iOS, Firebase Cloud Messaging on Android, Push
// Kit on HarmonyOS), which sends with it (lupine.api/push; a CMS site: setPushDevice of lupine.cms). A tapped one comes
// to onNotification of lupine.native.core as { id, data }: the data the server gave (data.link …), as with the
// notifications of the app itself.

export type PushPlatform = 'ios' | 'android' | 'harmony';

const platform = (): PushPlatform | null => (Platform.OS === 'ios' || Platform.OS === 'android' || Platform.OS === 'harmony' ? Platform.OS : null);

export const Push = {
  available: () => platform() !== null,
  platform,
  /** asks for the permission of notifications (once), then the token; an error when it is denied or not available */
  token: async (): Promise<string> => {
    if (!platform()) throw new Error('push: not on this platform');
    if ((await notifications.requestPermission()) !== 'granted') throw new Error('push: denied');
    return native.call('push.token');
  },
  /** the device for the server: { platform, token }; null when there is none (denied, not available, no network) */
  device: async (): Promise<{ platform: PushPlatform; token: string } | null> => {
    try {
      return { platform: platform()!, token: await Push.token() };
    } catch (e) {
      console.warn(String((e as Error)?.message || e));
      return null;
    }
  },
  /** a new token while the app runs (the system has changed it): give it to the server again */
  onToken: (fn: (token: string) => void) => native.on('push.token', (t) => fn(String(t))),
  /** no more pushes to this device until token() again (Android, HarmonyOS: the token is deleted; iOS: unregistered) */
  stop: (): Promise<void> => native.call('push.stop'),
};
