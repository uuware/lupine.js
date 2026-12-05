import cluster, { Worker } from 'cluster';
import { Logger, LogWriter, LogWriterMessageId } from '../lib';
import { processDebugMessage, sendRestartAppMsgToLoader } from './process-dev-requests';
import { _exitApp, cleanupAndExit } from './cleanup-exit';

export type AppMessageProps = {
  id: string;
  message: string;
  appName?: string;
  [id: string]: any;
};
const _savedMessageHandler: {
  fromPrimary: { [messageId: string]: (msgObject: AppMessageProps) => void };
  fromWorker: { [messageId: string]: (msgObject: AppMessageProps, worker?: Worker) => void };
} = {
  fromPrimary: {},
  fromWorker: {},
};

export const registerMessageHandlerFromPrimary = (messageId: string, handler: (msgObject: AppMessageProps) => void) => {
  _savedMessageHandler.fromPrimary[messageId] = handler;
};

export const registerMessageHandlerFromWorker = (
  messageId: string,
  handler: (msgObject: AppMessageProps, worker?: Worker) => void
) => {
  _savedMessageHandler.fromWorker[messageId] = handler;
};

const logger = new Logger('app-message');
// send msg to all clients
const broadcast = (msgObject: AppMessageProps) => {
  for (let i in cluster.workers) {
    if (cluster.workers[i]) cluster.workers[i].send(msgObject);
  }
};

// this is a worker and msg is from Primary
// when debug is on, it's in primary, but it shouldn't receive those msgs
export const processMessageFromPrimary = (msgObject: AppMessageProps) => {
  if (!msgObject || !msgObject.id) {
    logger.warn(`Unknown message from master in work: ${cluster.worker?.id}`);
    return;
  }

  const primaryFn = _savedMessageHandler.fromPrimary[msgObject.id];
  if (primaryFn) {
    primaryFn(msgObject);
    return;
  }

  if (msgObject.id == 'debug') {
    processDebugMessage(msgObject);
    // } else if (msgObject.id == AppSharedStorageMessageId) {
    //   appStorage.messageFromPrimaryProcess(msgObject);
  } else {
    logger.warn(`Unknown message: ${msgObject.id}`);
  }
};

// this is primary, msg is from a client
export const processMessageFromWorker = (msgObject: AppMessageProps, worker?: Worker) => {
  if (!msgObject || !msgObject.id) {
    if (msgObject['watch:require']) return;
    logger.warn(`Unknown message from work: ${cluster.worker?.id}`);
    return;
  }

  const workerFn = _savedMessageHandler.fromWorker[msgObject.id];
  if (workerFn) {
    workerFn(msgObject, worker);
    return;
  }

  if (msgObject.id == LogWriterMessageId) {
    LogWriter.messageFromSubProcess(msgObject as any);
    // } else if (msgObject.id == AppSharedStorageMessageId) {
    //   appStorage.messageFromSubProcess(msgObject);
  } else if (msgObject.id == 'debug') {
    logger.debug(
      `Message from worker ${cluster.worker?.id}, message: ${msgObject.message}, appName: ${msgObject.appName}`
    );
    if (msgObject.message === 'restartApp') {
      sendRestartAppMsgToLoader();
      return;
    } else if (msgObject.message === 'refresh' || msgObject.message === 'reloadCerts') {
      broadcast(msgObject);
    } else if (msgObject.message === 'shutdown') {
      _exitApp.isStopping = true;
      // Create a trackable flush queue for the broadcast
      const flushPromises: Promise<void>[] = [];
      const exitPromises: Promise<void>[] = [];
      for (let i in cluster.workers) {
        const worker = cluster.workers[i];
        if (worker) {
          exitPromises.push(
            new Promise<void>((resolve) => {
              if (worker.isDead()) {
                resolve();
              } else {
                worker.once('exit', () => resolve());
              }
            })
          );
          flushPromises.push(
            new Promise((resolve) => worker.send(msgObject, undefined, undefined, () => resolve()))
          );
        }
      }

      // Wait for IPC flush and graceful worker exit (bounded by timeout) before primary cleanup & exit
      const flushTimeout = new Promise((resolve) => setTimeout(resolve, 500));
      Promise.race([Promise.all(flushPromises), flushTimeout]).then(() => {
        const exitTimeout = new Promise((resolve) => setTimeout(resolve, 1500));
        Promise.race([Promise.all(exitPromises), exitTimeout]).finally(async () => {
          console.log(`[server primary] Received shutdown command, workers exited (or timed out).`);
          await cleanupAndExit();
        });
      });
    } else {
      logger.warn(`Unknown message: ${msgObject.id}`);
    }
  } else {
    logger.warn(`Unknown message id: ${msgObject.id}`);
  }
};

// this is primary, and receive messages from loader
export const receiveMessageFromLoader = () => {
  process.on('message', async (msg: AppMessageProps) => {
    if (msg?.id === 'debug' && msg?.message === 'shutdown') {
      console.log(`App ${process.pid}: received shutdown message from loader.`);
      processMessageFromWorker(msg);
    }
  });
};
