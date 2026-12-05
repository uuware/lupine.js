export interface TouchPoint {
  id: number;
  /** in the view */
  x: number;
  y: number;
  /** in the window */
  pageX: number;
  pageY: number;
}
export interface TouchEvent {
  type: 'start' | 'move' | 'end' | 'cancel';
  /** the finger this is about */
  point: TouchPoint;
  /** all fingers on the view */
  touches: TouchPoint[];
  time: number;
}

/** "type,time,index|id,x,y,pageX,pageY;..." as the hosts send it */
export const parseTouch = (text: string): TouchEvent => {
  const [head, list] = text.split('|');
  const [type, time, index] = head.split(',');
  const all = list.split(';').map((p) => {
    const [id, x, y, pageX, pageY] = p.split(',').map(Number);
    return { id, x, y, pageX, pageY };
  });
  const point = all[Number(index)] || all[0];
  const touches = type === 'end' || type === 'cancel' ? all.filter((p) => p !== point) : all;
  return { type: type as TouchEvent['type'], time: Number(time), point, touches };
};

export interface PanState extends TouchPoint {
  /** since the start */
  dx: number;
  dy: number;
  /** pixels per second */
  vx: number;
  vy: number;
}

/**
 * onTouch handler for one or two fingers:
 *   <View onTouch={gesture({ onPan: (p) => setX(p.dx), onTap: ... })} />
 */
export const gesture = (p: {
  /** movement before it is a pan, default 4 */
  slop?: number;
  /** what starts to move the other way isn't a pan */
  axis?: 'x' | 'y';
  onStart?: (p: TouchPoint) => void;
  onPan?: (p: PanState) => void;
  onEnd?: (p: PanState, cancelled: boolean) => void;
  onTap?: (p: TouchPoint) => void;
  onDoubleTap?: (p: TouchPoint) => void;
  onLongPress?: (p: TouchPoint) => void;
  onPinch?: (p: { scale: number; x: number; y: number; dx: number; dy: number }) => void;
  onPinchEnd?: () => void;
}) => {
  let start: TouchPoint | null = null;
  let last: { point: TouchPoint; time: number }[] = [];
  let moved = false;
  let pinch: { distance: number; x: number; y: number } | null = null;
  let timer: any;
  let lastTap = 0;
  const state = (point: TouchPoint, time: number): PanState => {
    const from = last.find((l) => time - l.time < 100) || last[0];
    const dt = from ? Math.max(1, time - from.time) / 1000 : 1;
    return { ...point, dx: point.pageX - start!.pageX, dy: point.pageY - start!.pageY, vx: from ? (point.pageX - from.point.pageX) / dt : 0, vy: from ? (point.pageY - from.point.pageY) / dt : 0 };
  };
  const spread = (t: TouchPoint[]) => ({ distance: Math.hypot(t[0].pageX - t[1].pageX, t[0].pageY - t[1].pageY) || 1, x: (t[0].x + t[1].x) / 2, y: (t[0].y + t[1].y) / 2 });
  return (e: TouchEvent) => {
    if (e.type === 'start') {
      if (e.touches.length === 1) {
        start = e.point;
        last = [{ point: e.point, time: e.time }];
        moved = false;
        p.onStart?.(e.point);
        if (p.onLongPress) {
          timer = setTimeout(() => {
            moved = true;
            p.onLongPress!(start!);
          }, 500);
        }
      } else if (e.touches.length === 2 && p.onPinch) {
        clearTimeout(timer);
        moved = true;
        pinch = spread(e.touches);
      }
    } else if (e.type === 'move') {
      if (pinch && e.touches.length >= 2) {
        const now = spread(e.touches);
        p.onPinch!({ scale: now.distance / pinch.distance, x: pinch.x, y: pinch.y, dx: now.x - pinch.x, dy: now.y - pinch.y });
      } else if (start && e.point.id === start.id && !pinch) {
        if (!moved && Math.hypot(e.point.pageX - start.pageX, e.point.pageY - start.pageY) < (p.slop ?? 4)) return;
        if (!moved) clearTimeout(timer);
        if (!moved && p.axis && (p.axis === 'x') !== Math.abs(e.point.pageX - start.pageX) > Math.abs(e.point.pageY - start.pageY)) return void (start = null);
        moved = true;
        last.push({ point: e.point, time: e.time });
        if (last.length > 20) last.shift();
        p.onPan?.(state(e.point, e.time));
      }
    } else {
      if (pinch && e.touches.length < 2) {
        pinch = null;
        p.onPinchEnd?.();
        if (e.touches.length === 1) start = e.touches[0];
      }
      if (e.touches.length || !start) return;
      clearTimeout(timer);
      if (!moved && e.type === 'end') {
        const double = p.onDoubleTap && e.time - lastTap < 300;
        lastTap = double ? 0 : e.time;
        if (double) p.onDoubleTap!(e.point);
        else p.onTap?.(e.point);
      }
      p.onEnd?.(state(e.point, e.time), e.type === 'cancel');
      start = null;
    }
  };
};
