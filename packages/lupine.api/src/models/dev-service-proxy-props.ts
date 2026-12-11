import { IncomingMessage } from 'http';
import { Duplex } from 'stream';

export interface IDevServiceProxy {
  handleUpgrade?: (req: IncomingMessage, socket: Duplex, head: Buffer) => void;
  broadcastRefresh?: () => void;
  // a message to all clients of /debug (lupine-native dev: a new build of a native app)
  broadcast?: (msg: string) => void;
  shellDirectCmd?: (cmd: string) => Promise<string>;
}
