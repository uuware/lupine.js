import { fork, ChildProcess } from 'child_process';

export class ServerLoader {
  private app: ChildProcess | null = null;
  private mainFile: string = '';
  private isRestarting: boolean = false;
  private isShuttingDown: boolean = false;
  private lastCrashAt: number = 0;
  private isBound: boolean = false;

  // Ctrl+C, kill, systemd's stop, or the dev tool (lupine-build) gone: the app shuts down (saves its data),
  // then the loader ends. Before, the loader and its app could be left running, keeping the ports.
  private bindProcess() {
    if (this.isBound) return;
    this.isBound = true;
    // output to a closed pipe (the dev tool gone) is not an error that ends the loader before its app
    process.stdout.on('error', () => {});
    process.stderr.on('error', () => {});
    process.on('SIGINT', () => this.shutdown('SIGINT'));
    process.on('SIGTERM', () => this.shutdown('SIGTERM'));
    // started by lupine-build --dev: ends with it, even when it was killed (SIGKILL) or crashed
    const devParent = Number(process.env.LUPINE_DEV_PARENT_PID);
    if (devParent > 0) {
      setInterval(() => {
        try {
          process.kill(devParent, 0);
        } catch (err: any) {
          if (err.code === 'ESRCH') this.shutdown('lupine-build has ended');
        }
      }, 1000).unref();
    }
  }

  public shutdown = (reason: string) => {
    if (this.isShuttingDown) return;
    this.isShuttingDown = true;
    const child = this.app;
    if (!child || child.exitCode !== null || child.signalCode !== null) {
      process.exit(0);
    }
    console.log(`Loader: ${reason}, shutting down the app...`);
    const killTimer = setTimeout(() => {
      console.warn('Loader: shutdown timed out, sending SIGKILL...');
      try {
        child.kill('SIGKILL');
      } catch {}
    }, 5000);
    child.once('exit', () => {
      clearTimeout(killTimer);
      process.exit(0);
    });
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
  };

  public startApp = (mainFile?: string) => {
    if (mainFile) {
      this.mainFile = mainFile;
    }

    if (!this.mainFile) {
      throw new Error('Loader: mainFile is not defined. Cannot start the application.');
    }
    if (this.isShuttingDown) return;
    this.bindProcess();

    console.log('Loader: starting app...', this.mainFile);
    const child = fork(this.mainFile, process.argv.slice(2), {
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
          if (!this.isShuttingDown) this.startApp();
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
