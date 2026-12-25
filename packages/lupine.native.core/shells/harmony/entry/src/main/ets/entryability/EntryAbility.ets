import { AbilityConstant, common, Configuration, ConfigurationConstant, UIAbility, Want } from '@kit.AbilityKit';
import { display, window } from '@kit.ArkUI';
import { fileIo } from '@kit.CoreFileKit';
import { hiAppEvent } from '@kit.PerformanceAnalysisKit';
import native from 'libentry.so';
import { Launch, tapKey } from '../services/Device';
import { PluginHost } from '../plugins/Plugin';

// The app draws behind the status bar and the navigation indicator; the window, the parts of it that the system covers
// (insets) and dark mode go to the C++ side (harmony_host.cpp), in vp.
export default class EntryAbility extends UIAbility {
  private win: window.Window | undefined = undefined;
  private keyboard: number = 0; // px

  onCreate(want: Want, launchParam: AbilityConstant.LaunchParam): void {
    reportCrashes();
    // a tapped notification (Device.ets): "id\ndata", sent when the app runs (Index.ets)
    Launch.notification = notificationOf(want, this.context);
    // the answer of another app for a plugin (WeChat): given to the plugins once they are there
    PluginHost.want(want);
  }

  onNewWant(want: Want, launchParam: AbilityConstant.LaunchParam): void {
    const tapped = notificationOf(want, this.context);
    if (tapped) native.webEvent(0, 'notification', tapped);
    else PluginHost.want(want);
  }

  onWindowStageCreate(stage: window.WindowStage): void {
    stage.getMainWindow().then((win: window.Window) => {
      this.win = win;
      win.setWindowLayoutFullScreen(true);
      win.on('windowSizeChange', () => this.sendWindow());
      win.on('avoidAreaChange', () => this.sendWindow());
      // the keyboard: also as its own event (its avoid area may come later or not at all)
      win.on('keyboardHeightChange', (height: number) => {
        this.keyboard = height;
        this.sendWindow();
      });
      // another window in front (the consent screen of an input method): no snapshots of the app's then
      win.on('windowEvent', (type: window.WindowEventType) => {
        if (type === window.WindowEventType.WINDOW_ACTIVE) native.app('window', 'active');
        else if (type === window.WindowEventType.WINDOW_INACTIVE) native.app('window', 'inactive');
      });
      this.sendWindow();
      stage.loadContent('pages/Index');
    });
  }

  onConfigurationUpdate(config: Configuration): void {
    this.sendWindow();
  }

  onForeground(): void {
    native.app('appState', 'active');
  }

  onBackground(): void {
    native.app('appState', 'background');
  }

  private sendWindow(): void {
    const win = this.win;
    if (!win) return;
    const density = display.getDefaultDisplaySync().densityPixels;
    const rect = win.getWindowProperties().windowRect;
    let top = 0, right = 0, bottom = 0, left = 0;
    const types = [window.AvoidAreaType.TYPE_SYSTEM, window.AvoidAreaType.TYPE_CUTOUT, window.AvoidAreaType.TYPE_NAVIGATION_INDICATOR, window.AvoidAreaType.TYPE_KEYBOARD];
    for (const type of types) {
      const area = win.getWindowAvoidArea(type);
      if (area.topRect.height > 0) top = Math.max(top, area.topRect.top + area.topRect.height);
      if (area.bottomRect.height > 0) bottom = Math.max(bottom, rect.height - area.bottomRect.top);
      if (area.leftRect.width > 0) left = Math.max(left, area.leftRect.left + area.leftRect.width);
      if (area.rightRect.width > 0) right = Math.max(right, rect.width - area.rightRect.left);
    }
    bottom = Math.max(bottom, this.keyboard);
    const dark = this.context.config.colorMode === ConfigurationConstant.ColorMode.COLOR_MODE_DARK;
    native.window(rect.width / density, rect.height / density, top / density, right / density, bottom / density, left / density, dark);
  }
}

// Any app can start this one with a Want like it: reminders of the app have a random text that only it knows (tapKey in
// Device.ets), the others (Push Kit too) are 'unknown' (onNotification in device.ts).
function notificationOf(want: Want, context: common.Context): string {
  const p = want.parameters;
  if (!p || p['lupineNotification'] === undefined) return '';
  const data = p['lupineData'] === undefined ? '' : String(p['lupineData']);
  const source = String(p['lupineTap'] ?? '') === tapKey(context) ? 'local' : 'unknown';
  return `\u0001${source}\n${String(p['lupineNotification']).replace(/[\r\n]/g, ' ')}\n${data}`;
}

// The system tells the app about its last crash or freeze when it starts again: its reason and stack go to the log (warnings and
// errors: phones show only those of apps that are not debug builds), so that tests on phones of others see them.
function reportCrashes(): void {
  try {
    hiAppEvent.addWatcher({
      name: 'lupine_crash',
      appEventFilters: [{ domain: hiAppEvent.domain.OS, names: [hiAppEvent.event.APP_CRASH, hiAppEvent.event.APP_FREEZE] }],
      onReceive: (domain: string, groups: Array<hiAppEvent.AppEventGroup>) => {
        for (const group of groups) {
          for (const info of group.appEventInfos) {
            const p = info.params as Record<string, Object>;
            console.error(`lupine: crash ${info.name} ${p['crash_type'] ?? ''} at ${p['time']}: ${JSON.stringify(p['exception'] ?? '').slice(0, 300)}`);
            const logs = (p['external_log'] ?? []) as string[];
            for (const file of logs.slice(0, 1)) {
              let text = '';
              try {
                text = fileIo.readTextSync(file, { length: 65536 });
              } catch (e) {
                console.error(`lupine: crash log ${file}: ${JSON.stringify(e)}`);
              }
              const lines = text.split('\n').filter((l) => /Reason|Signal|Fault thread|Tid:|^#\d\d|LastFatalMessage|Process name|Build info|DOMAIN|STRINGID|MSG|BINDER/.test(l.trim()));
              for (const line of lines.slice(0, 80)) console.error(`lupine: crash | ${line.trim().slice(0, 300)}`);
            }
          }
        }
      }
    });
  } catch (e) {
    console.error(`lupine: no crash reports: ${JSON.stringify(e)}`);
  }
}
