import { fork, ChildProcess } from 'child_process';

export class ServerLoader {
  private app: ChildProcess | null = null;
  private mainFile: string = '';
  private isRestarting: boolean = false;
  private isShuttingDown: boolean = false;
  private lastCrashAt: number = 0;

  public startApp = (mainFile?: string) => {
    if (mainFile) {
      this.mainFile = mainFile;
    }

    if (!this.mainFile) {
      throw new Error('Loader: mainFile is not defined. Cannot start the application.');
    }

    console.log('Loader: starting app...', this.mainFile);
    const child = fork(this.mainFile, [], {
      env: { ...process.env, FROM_LOADER: '1', ...(this.isRestarting ? { RESTARTING: '1' } : {}) },
    });
    this.app = child;

    // child->parent
    child.on('message', async (msg: any) => {
      if (msg?.id === 'debug' && msg?.message === 'restartApp') {
        console.log('Loader: app requested restart.');
        await this.restartApp();
      }
    });

    // child exit
    child.on('exit', (code, signal) => {
      console.log('Loader: app exited with code', code, 'signal', signal);
      if (this.app === child) {
        this.app = null;
      }
      if (!this.isRestarting && !this.isShuttingDown && code !== 0) {
        const now = Date.now();
        const delayMs = now - this.lastCrashAt < 5000 ? 3000 : 500;
        this.lastCrashAt = now;
        console.warn(`Loader: unexpected exit (code=${code}), restarting in ${delayMs}ms...`);
        setTimeout(() => {
          if (!this.isRestarting && !this.isShuttingDown && !this.app) {
            this.startApp();
          }
        }, delayMs);
      }
    });
  };

  public restartApp = async () => {
    if (this.isRestarting) return;
    if (!this.app) {
      this.startApp();
      return;
    }

    this.isRestarting = true;
    const child = this.app;
    return new Promise<void>((resolve) => {
      let settled = false;
      const finishRestart = () => {
        if (settled) return;
        settled = true;
        clearTimeout(killTimer);
        console.log('Loader: app fully exited, restarting...');
        try {
          this.startApp();
        } finally {
          this.isRestarting = false;
          resolve();
        }
      };

      const killTimer = setTimeout(() => {
        if (!settled && child.exitCode === null) {
          console.warn('Loader: shutdown timed out, sending SIGKILL...');
          try {
            child.kill('SIGKILL');
          } catch {}
        }
      }, 5000);

      child.once('exit', finishRestart);

      console.log('Loader: sending shutdown to app...');
      try {
        if (child.connected) {
          child.send({ id: 'debug', message: 'shutdown' });
        } else {
          child.kill('SIGTERM');
        }
      } catch {
        try {
          child.kill('SIGTERM');
        } catch {}
      }
    });
  };
}

export const serverLoader = /* @__PURE__ */ new ServerLoader();
