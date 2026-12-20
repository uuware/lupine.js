// The senders of push notifications for the site's apps, from the keys of .env (KEY:<app> first). In the api of
// the app:
//
//   import { usePush } from 'lupine.cms/push';
//   usePush();
//
// iOS: APNS_KEY (the .p8 key: its text or its path), APNS_KEY_ID, APNS_TEAM_ID, APNS_TOPIC (the bundle id),
// APNS_SANDBOX=1 (apps run from Xcode). Android: FCM_SERVICE_ACCOUNT (the JSON of a service account of the Firebase
// project, or its path). HarmonyOS: HARMONY_PUSH_SERVICE_ACCOUNT (the JSON of a service account of AppGallery
// Connect, or its path), HARMONY_PUSH_PROJECT_ID (if not that of the account), HARMONY_PUSH_CATEGORY (default
// MARKETING), HARMONY_PUSH_TEST=1. A platform without its keys gets nothing.
import { apnsSender, fcmSender, harmonyPushSender } from 'lupine.api/push';
import { appEnv } from './mail';
import { definePushSender } from './push';

export const usePush = () => {
  const env = (k: string) => (appEnv(k) || '').trim();
  if (env('APNS_KEY') && env('APNS_KEY_ID') && env('APNS_TEAM_ID') && env('APNS_TOPIC')) {
    definePushSender(apnsSender({ key: env('APNS_KEY').replace(/\\n/g, '\n'), keyId: env('APNS_KEY_ID'), teamId: env('APNS_TEAM_ID'), topic: env('APNS_TOPIC'), sandbox: env('APNS_SANDBOX') === '1' }));
  }
  if (env('FCM_SERVICE_ACCOUNT')) definePushSender(fcmSender({ serviceAccount: env('FCM_SERVICE_ACCOUNT') }));
  if (env('HARMONY_PUSH_SERVICE_ACCOUNT')) {
    definePushSender(
      harmonyPushSender({ serviceAccount: env('HARMONY_PUSH_SERVICE_ACCOUNT'), projectId: env('HARMONY_PUSH_PROJECT_ID') || undefined, category: env('HARMONY_PUSH_CATEGORY') || undefined, test: env('HARMONY_PUSH_TEST') === '1' }),
    );
  }
};
