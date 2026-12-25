import { common, wantAgent, WantAgent } from '@kit.AbilityKit';
import { avSession } from '@kit.AVSessionKit';
import { backgroundTaskManager } from '@kit.BackgroundTasksKit';
import native from 'libentry.so';

// What plays, in the control center and on the lock screen, and a long task that lets the app go on in the background
// (only in apps with the permission 'backgroundAudio'). See mediaControls in src/device.ts.
export class PlaybackControls {
  private context: common.UIAbilityContext;
  private session: avSession.AVSession | null = null;
  private running: boolean = false;

  constructor(context: common.UIAbilityContext) {
    this.context = context;
  }

  private tell(action: string): void {
    native.webEvent(0, 'playback', action);
  }

  async set(title: string, subtitle: string, album: string, artwork: string, actions: string[], playing: boolean, duration: number, position: number): Promise<void> {
    if (!this.session) {
      const made = await avSession.createAVSession(this.context, 'lupine', 'audio');
      this.session = made;
      made.on('play', () => this.tell('play'));
      made.on('pause', () => this.tell('pause'));
      made.on('stop', () => this.tell('stop'));
      if (actions.includes('next')) made.on('playNext', () => this.tell('next'));
      if (actions.includes('previous')) made.on('playPrevious', () => this.tell('previous'));
      if (actions.includes('forward')) made.on('fastForward', () => this.tell('forward'));
      if (actions.includes('backward')) made.on('rewind', () => this.tell('backward'));
      if (actions.includes('seek')) made.on('seek', (time: number) => this.tell(`seek,${time / 1000}`));
      await made.activate();
    }
    const metadata: avSession.AVMetadata = { assetId: title, title: title, artist: subtitle, album: album };
    if (duration > 0) metadata.duration = Math.round(duration * 1000);
    if (artwork.startsWith('/')) metadata.mediaImage = `file://${artwork}`;
    await this.session.setAVMetadata(metadata);
    await this.session.setAVPlaybackState({
      state: playing ? avSession.PlaybackState.PLAYBACK_STATE_PLAY : avSession.PlaybackState.PLAYBACK_STATE_PAUSE,
      speed: 1,
      position: { elapsedTime: Math.round(position * 1000), updateTime: Date.now() },
    });
    if (playing && !this.running) {
      const agent: WantAgent = await wantAgent.getWantAgent({
        wants: [{ bundleName: this.context.abilityInfo.bundleName, abilityName: this.context.abilityInfo.name }],
        actionType: wantAgent.OperationType.START_ABILITY,
        requestCode: 0,
        actionFlags: [wantAgent.WantAgentFlags.UPDATE_PRESENT_FLAG],
      });
      await backgroundTaskManager.startBackgroundRunning(this.context, backgroundTaskManager.BackgroundMode.AUDIO_PLAYBACK, agent);
      this.running = true;
    } else if (!playing) await this.rest();
  }

  private async rest(): Promise<void> {
    if (!this.running) return;
    this.running = false;
    await backgroundTaskManager.stopBackgroundRunning(this.context);
  }

  async clear(): Promise<void> {
    const old = this.session;
    this.session = null;
    await this.rest();
    if (old) await old.destroy();
  }
}
