import { DPad as PlainDPad, Joystick as PlainJoystick } from './view';
import { theme } from '../index';

/** Four buttons in a cross; they repeat while they are held. In the color of the theme. */
export const DPad = (p: Parameters<typeof PlainDPad>[0]) => <PlainDPad {...p} color={p.color ?? (() => theme().c.primary)} />;

/** onMove gets x and y from -1 to 1, 0 0 when it is let go. */
export const Joystick = (p: Parameters<typeof PlainJoystick>[0]) => <PlainJoystick {...p} color={p.color ?? (() => theme().c.primary)} />;
