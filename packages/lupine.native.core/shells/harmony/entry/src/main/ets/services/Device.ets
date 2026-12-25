import { common } from '@kit.AbilityKit';
import { util } from '@kit.ArkTS';
import { preferences } from '@kit.ArkData';
import { reminderAgentManager } from '@kit.BackgroundTasksKit';
import { BusinessError } from '@kit.BasicServicesKit';
import { textToSpeech } from '@kit.CoreSpeechKit';
import { geoLocationManager } from '@kit.LocationKit';
import { notificationManager } from '@kit.NotificationKit';
import { sensor } from '@kit.SensorServiceKit';
import native from 'libentry.so';

// The services of the device for harmony_host.cpp (notifications, speech, motion, where it is): it calls call() with
// the name of the call of src/device.ts and its arguments as text, the answers go back with native.reply(), what
// happens later as events of the app (node 0) with native.webEvent(0, ...).

// what the app's own reminders have, so that a Want of another app is not taken for a tap on one (EntryAbility.ets)
export function tapKey(context: common.Context): string {
  const store = preferences.getPreferencesSync(context, { name: 'lupine_taps' });
  let key = String(store.getSync('key', ''));
  if (!key) {
    key = util.generateRandomUUID(false);
    store.putSync('key', key);
    store.flush();
  }
  return key;
}

// a notification that has started the app or brought it back (EntryAbility): sent when the app runs
export class Launch {
  static notification: string = '';
}

interface Scheduled {
  id: string;
  reminder: number;
  title: string;
  body: string;
  at: number;
  repeat: string;
}

const DAY = 86400000;

function message(e: Object): string {
  const b = e as BusinessError;
  if (!b || !b.message) return String(e);
  return b.code === undefined ? b.message : `${b.message} (${b.code})`;
}

function position(p: geoLocationManager.Location): string {
  // "latitude,longitude,accuracy,altitude,heading,speed,time" as in toPosition of src/device.ts
  return [p.latitude, p.longitude, p.accuracy, p.altitude, p.direction, p.speed, p.timeStamp].join(',');
}

export class DeviceServices {
  private context: common.UIAbilityContext;
  private store: preferences.Preferences | null = null;
  private engine: textToSpeech.TextToSpeechEngine | null = null;
  private speaking: Map<string, number> = new Map();
  private moving: boolean = false;
  private where: ((p: geoLocationManager.Location) => void) | null = null;

  constructor(context: common.UIAbilityContext) {
    this.context = context;
  }

  call(call: number, name: string, args: string[]): void {
    this.run(name, args, call).then((r) => native.reply(call, true, r)).catch((e: Object) => native.reply(call, false, message(e)));
  }

  callSync(name: string, args: string[]): void {
    if (name === 'speech.stop' && this.engine) this.engine.stop();
  }

  private async run(name: string, a: string[], call: number): Promise<string | null> {
    switch (name) {
      case 'notifications.permission':
        try {
          await notificationManager.requestEnableNotification(this.context);
          return 'granted';
        } catch (e) {
          return 'denied';
        }
      case 'notifications.schedule':
        await this.schedule(a[0], a[1], a[2], Number(a[3]), a[4], a[5]);
        return null;
      case 'notifications.cancel':
        await this.cancel(a[0]);
        return null;
      case 'notifications.cancelAll':
        await reminderAgentManager.cancelAllReminders();
        await this.save([]);
        return null;
      case 'notifications.pending':
        return (await this.pending()).map((n) => [n.id, n.title, n.body, String(n.at)].join('\u001f')).join('\u001e');
      case 'notifications.setBadge':
        await notificationManager.setBadgeNumber(Number(a[0]));
        return null;
      case 'speech.speak':
        // the answer when it has been said or stopped
        await this.speak(call, a[0], a[1], a[2], Number(a[3]), Number(a[4]), Number(a[5]));
        return new Promise<string | null>(() => {});
      case 'motion.start':
        this.startMotion(Number(a[0]) || 50);
        return null;
      case 'motion.stop':
        this.stopMotion();
        return null;
      case 'geolocation.get': {
        const request: geoLocationManager.CurrentLocationRequest = {
          priority: a[0] === '1' ? geoLocationManager.LocationRequestPriority.ACCURACY : geoLocationManager.LocationRequestPriority.LOW_POWER,
          timeoutMs: 10000,
        };
        if (!geoLocationManager.isLocationEnabled()) throw new Error('geolocation: location is off');
        try {
          return position(await geoLocationManager.getCurrentLocation(request));
        } catch (e) {
          // none in time (indoors, a phone without a fix): the last one that the system knows
          try {
            return position(geoLocationManager.getLastLocation());
          } catch (none) {
            throw new Error(`geolocation: ${message(e)}`);
          }
        }
      }
      case 'geolocation.start': {
        this.stopLocation();
        const request: geoLocationManager.LocationRequest = {
          priority: a[0] === '1' ? geoLocationManager.LocationRequestPriority.ACCURACY : geoLocationManager.LocationRequestPriority.LOW_POWER,
          timeInterval: 1,
          distanceInterval: 0,
        };
        const where = (p: geoLocationManager.Location) => native.webEvent(0, 'geolocation', position(p));
        geoLocationManager.on('locationChange', request, where);
        this.where = where;
        return null;
      }
      case 'geolocation.stop':
        this.stopLocation();
        return null;
      default:
        throw new Error(`${name} is not available on harmony yet`);
    }
  }

  // ---- notifications: reminders of the system (reminderAgentManager), they come also when the app does not run.
  // What they are is kept here too (pending() as on the other platforms).

  private async records(): Promise<Scheduled[]> {
    if (!this.store) this.store = await preferences.getPreferences(this.context, 'lupine_notifications');
    return JSON.parse(String(await this.store.get('list', '[]'))) as Scheduled[];
  }

  private async save(list: Scheduled[]): Promise<void> {
    if (!this.store) this.store = await preferences.getPreferences(this.context, 'lupine_notifications');
    await this.store.put('list', JSON.stringify(list));
    await this.store.flush();
  }

  private async schedule(id: string, title: string, body: string, at: number, repeat: string, data: string): Promise<void> {
    if (!(await notificationManager.isNotificationEnabled())) throw new Error('notifications: denied');
    await this.cancel(id);
    const d = new Date(at);
    const request: reminderAgentManager.ReminderRequestCalendar = {
      reminderType: reminderAgentManager.ReminderType.REMINDER_TYPE_CALENDAR,
      dateTime: { year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate(), hour: d.getHours(), minute: d.getMinutes(), second: d.getSeconds() },
      title: title,
      content: body,
      wantAgent: { pkgName: this.context.abilityInfo.bundleName, abilityName: 'EntryAbility', parameters: { lupineNotification: id, lupineData: data, lupineTap: tapKey(this.context) } },
    };
    // Monday 1 ... Sunday 7
    if (repeat === 'day') request.daysOfWeek = [1, 2, 3, 4, 5, 6, 7];
    else if (repeat === 'week') request.daysOfWeek = [d.getDay() === 0 ? 7 : d.getDay()];
    let reminder = 0;
    try {
      reminder = await reminderAgentManager.publishReminder(request);
    } catch (e) {
      // how many the system counts for this app (a limit of 30)
      const valid = await reminderAgentManager.getAllValidReminders().then((r) => String(r.length), () => '?');
      throw new Error(`${message(e)}, notification ${id}, ${valid} valid reminders`);
    }
    const list = (await this.records()).filter((n) => n.id !== id);
    list.push({ id: id, reminder: reminder, title: title, body: body, at: at, repeat: repeat });
    await this.save(list);
  }

  private async cancel(id: string): Promise<void> {
    const list = await this.records();
    const found = list.find((n) => n.id === id);
    if (!found) return;
    try {
      await reminderAgentManager.cancelReminder(found.reminder);
    } catch (e) {
      // it has come already
    }
    await this.save(list.filter((n) => n.id !== id));
  }

  // those that are still to come, at their next time
  private async pending(): Promise<Scheduled[]> {
    const valid = new Set<number>((await reminderAgentManager.getAllValidReminders()).map((r) => r.reminderId));
    const now = Date.now();
    const list = (await this.records()).filter((n) => valid.has(n.reminder) && (n.repeat !== '' || n.at > now));
    for (const n of list) {
      const step = n.repeat === 'day' ? DAY : n.repeat === 'week' ? 7 * DAY : 0;
      if (step) while (n.at <= now) n.at += step;
    }
    await this.save(list);
    return list;
  }

  // ---- speech: the engine of the system (Core Speech Kit, Chinese voices; English words are read too)

  private async speak(call: number, utterance: string, text: string, lang: string, rate: number, pitch: number, volume: number): Promise<void> {
    if (!this.engine) {
      try {
        this.engine = await textToSpeech.createEngine({ language: 'zh-CN', person: 0, online: 1 });
      } catch (e) {
        throw new Error(`no speech engine: ${message(e)}`);
      }
      this.engine.setListener({
        onStart: () => {},
        onComplete: (requestId: string, response: textToSpeech.CompleteResponse) => {
          // 1: it has been played (0: only made)
          if (response.type === 1) this.done(requestId, true, null);
        },
        onStop: (requestId: string) => this.done(requestId, true, null),
        onError: (requestId: string, code: number, text: string) => this.done(requestId, false, `speech: ${text} (${code})`),
      });
    }
    const requestId = `lupine-${utterance}-${Date.now()}`;
    this.speaking.set(requestId, call);
    // speed 0.5 ... 2, volume 0 ... 2, pitch 0.5 ... 2
    this.engine.speak(text, { requestId: requestId, extraParams: { speed: Math.min(2, Math.max(0.5, rate)), volume: Math.min(2, Math.max(0, volume * 2)), pitch: Math.min(2, Math.max(0.5, pitch)) } });
  }

  private done(requestId: string, ok: boolean, text: string | null): void {
    const call = this.speaking.get(requestId);
    if (call === undefined) return;
    this.speaking.delete(requestId);
    native.reply(call, ok, text);
  }

  // ---- motion: "acceleration, with gravity, rotation rate (degrees/s), the rotation matrix" (18 numbers, as Android)

  private startMotion(interval: number): void {
    this.stopMotion();
    let acceleration: number[] = [0, 0, 0];
    let gravity: number[] = [0, 0, 9.81];
    let turning: number[] = [0, 0, 0];
    let matrix: number[] = [];
    let last = 0;
    const send = () => {
      const now = Date.now();
      if (now - last < interval) return;
      last = now;
      const linear = [acceleration[0] - gravity[0], acceleration[1] - gravity[1], acceleration[2] - gravity[2]];
      const turns = turning.map((r) => (r * 180) / Math.PI);
      native.webEvent(0, 'motion', linear.concat(acceleration, turns, matrix.length === 9 ? matrix : [0, 0, 0]).join(','));
    };
    const options: sensor.Options = { interval: Math.max(10, interval) * 1000000 };
    // without an accelerometer: no motion (the answer of motion.start says so)
    sensor.on(sensor.SensorId.ACCELEROMETER, (d: sensor.AccelerometerResponse) => {
      acceleration = [d.x, d.y, d.z];
      send();
    }, options);
    this.moving = true;
    try {
      sensor.on(sensor.SensorId.GRAVITY, (d: sensor.GravityResponse) => {
        gravity = [d.x, d.y, d.z];
      }, options);
    } catch (e) {
    }
    try {
      sensor.on(sensor.SensorId.GYROSCOPE, (d: sensor.GyroscopeResponse) => {
        turning = [d.x, d.y, d.z];
      }, options);
    } catch (e) {
    }
    try {
      sensor.on(sensor.SensorId.ROTATION_VECTOR, (d: sensor.RotationVectorResponse) => {
        // from the device to the earth, by rows (getRotationMatrixFromVector of Android)
        const x = d.x, y = d.y, z = d.z, w = d.w;
        matrix = [1 - 2 * y * y - 2 * z * z, 2 * x * y - 2 * z * w, 2 * x * z + 2 * y * w,
          2 * x * y + 2 * z * w, 1 - 2 * x * x - 2 * z * z, 2 * y * z - 2 * x * w,
          2 * x * z - 2 * y * w, 2 * y * z + 2 * x * w, 1 - 2 * x * x - 2 * y * y];
      }, options);
    } catch (e) {
    }
  }

  private stopMotion(): void {
    if (!this.moving) return;
    this.moving = false;
    const off: (() => void)[] = [() => sensor.off(sensor.SensorId.ACCELEROMETER), () => sensor.off(sensor.SensorId.GRAVITY),
      () => sensor.off(sensor.SensorId.GYROSCOPE), () => sensor.off(sensor.SensorId.ROTATION_VECTOR)];
    for (const f of off) {
      try {
        f();
      } catch (e) {
      }
    }
  }

  private stopLocation(): void {
    if (!this.where) return;
    try {
      geoLocationManager.off('locationChange', this.where);
    } catch (e) {
    }
    this.where = null;
  }
}
