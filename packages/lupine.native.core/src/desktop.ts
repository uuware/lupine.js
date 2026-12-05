// What only desktops have (macOS, Windows).
import { onCleanup } from 'lupine.core';
import { services } from './app-services';

const call = (name: string, ...args: any[]) => services().call(`desktop.${name}`, ...args);

export const desktop = {
  /** 'program': where the files of lupineNative.<platform>.files are */
  folder: (kind: 'program' | 'home' | 'videos' | 'downloads' | 'temp'): string => services().callSync('desktop.folder', kind),
  /** '' if cancelled, as with saveFile */
  pickFolder: (): Promise<string> => call('pickFolder'),
  /** Asks where to write a file. */
  saveFile: (name: string): Promise<string> => call('saveFile', name),
  /** Shows a file in the Finder or the Explorer. */
  reveal: (path: string): Promise<void> => call('reveal', path),
  /** Opens a file or a folder with its program. */
  open: (path: string): Promise<void> => call('open', path),
  /** Files that are dropped on the window: their paths, and where (in the window). Until the owner is gone. */
  onDrop: (fn: (paths: string[], x: number, y: number) => void): (() => void) => {
    services().callSync('desktop.acceptDrops');
    const off = services().on('drop', (text: string) => {
      const [at, ...paths] = text.split('\n');
      const [x, y] = at.split(',').map(Number);
      fn(paths, x, y);
    });
    onCleanup(off);
    return off;
  },
};
