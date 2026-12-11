import { Want } from '@kit.AbilityKit';

// A plugin of the app on HarmonyOS ("harmony" in lupineNative of its package.json, see bin/plugins.js): an ArkTS class
// for the calls whose names start with its prefix ("wechat."). call() answers with what goes back to JS (text, a
// number, a boolean, an ArrayBuffer or null); want() gets the Wants that start the app or bring it back (the answer
// of another app, such as WeChat) and says whether it was one for it.
export interface LupinePlugin {
  prefix: string;
  call(name: string, args: (Object | null)[]): Promise<Object | null>;
  want(want: Want): boolean;
}

export class PluginHost {
  private static list: LupinePlugin[] = [];
  private static started: boolean = false;
  // those that came before the plugins were made (the Want that started the app)
  private static waiting: Want[] = [];

  static start(list: LupinePlugin[]): void {
    PluginHost.list = list;
    PluginHost.started = true;
    const waiting = PluginHost.waiting;
    PluginHost.waiting = [];
    for (const w of waiting) PluginHost.want(w);
  }

  static find(name: string): LupinePlugin | undefined {
    return PluginHost.list.find((p) => name.startsWith(p.prefix));
  }

  static want(want: Want): void {
    if (!PluginHost.started) {
      PluginHost.waiting.push(want);
      return;
    }
    for (const p of PluginHost.list) {
      try {
        if (p.want(want)) return;
      } catch (e) {
        console.error(`lupine: plugin ${p.prefix} want: ${JSON.stringify(e)}`);
      }
    }
  }
}
