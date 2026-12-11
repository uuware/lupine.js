import { common } from '@kit.AbilityKit';
import { LupinePlugin } from './Plugin';

// the plugins of the app: lupine-native writes this file (bin/plugins.js), this one is for an app without them
export function createPlugins(context: common.UIAbilityContext): LupinePlugin[] {
  return [];
}
