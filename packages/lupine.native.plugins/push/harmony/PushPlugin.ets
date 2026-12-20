import { common, Want } from '@kit.AbilityKit';
import { BusinessError } from '@kit.BasicServicesKit';
import { pushService } from '@kit.PushKit';
import { LupinePlugin } from '../Plugin';

// Push notifications on HarmonyOS with Push Kit: the token of this device (the app needs client_id of AppGallery
// Connect: lupineNative.plugins.push.clientId, and Push Kit turned on for it there). A tapped notification opens the
// app with the data of its clickAction (lupineNotification, lupineData: see lupine.api/push), which lupine.native.core
// gives to onNotification.
export class PushPlugin implements LupinePlugin {
  prefix: string = 'push.';

  constructor(context: common.UIAbilityContext) {
  }

  want(want: Want): boolean {
    return false;
  }

  async call(name: string, a: (Object | null)[]): Promise<Object | null> {
    try {
      switch (name) {
        case 'push.token':
          return await pushService.getToken();
        case 'push.stop':
          await pushService.deleteToken();
          return null;
        default:
          throw new Error(`no such function: ${name}`);
      }
    } catch (e) {
      const err = e as BusinessError;
      throw new Error(`push: ${err.code ?? ''} ${err.message ?? String(e)}`.trim());
    }
  }
}
