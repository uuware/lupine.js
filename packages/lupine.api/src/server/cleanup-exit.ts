import cluster from 'cluster';
import { appStorage } from './app-shared-storage';

export const _exitApp = {
  isExiting: false,
  // the primary is stopping its workers (shutdown): one that exits is not replaced
  isStopping: false,
};

const shutdownClosers: Array<() => Promise<void>> = [];
export const registerShutdownCloser = (closer: () => Promise<void>) => {
  shutdownClosers.push(closer);
};

export const cleanupAndExit = async () => {
  if (_exitApp.isExiting) return;
  _exitApp.isExiting = true;

  console.log(`${process.pid} - Process on exit/signal cleanup.`);
  if (shutdownClosers.length > 0) {
    await Promise.race([
      Promise.allSettled(shutdownClosers.map((fn) => fn())),
      new Promise((resolve) => setTimeout(resolve, 1500)),
    ]);
  }
  // save shared storage first
  if (cluster.isPrimary) {
    // save only happens once
    await appStorage.save('', true);
  }

  process.exit(0);
};
