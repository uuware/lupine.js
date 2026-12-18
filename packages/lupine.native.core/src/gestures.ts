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
  /**
   * zoom: a pinch of a trackpad, or a wheel with ctrl (scale: by how much since the last one); zoomend: it stopped;
   * secondary: a right click (macOS, Windows, a browser), where it is, when no view around it has a long press
   */
  type: 'start' | 'move' | 'end' | 'cancel' | 'zoom' | 'zoomend' | 'secondary';
  /** the finger this is about */
  point: TouchPoint;
  /** all fingers on the view */
  touches: TouchPoint[];
  time: number;
  /** zoom: the factor since the last zoom event */
  scale?: number;
}

/** onWheel: how far it would scroll (px; right and down are positive, as a scroll view moves), where it is in the view */
export interface WheelInfo {
  dx: number;
  dy: number;
  x: number;
  y: number;
}
/** "dx,dy,x,y" as the hosts send it */
export const parseWheel = (text: string): WheelInfo => {
  const [dx, dy, x, y] = text.split(',').map(Number);
  return { dx: dx || 0, dy: dy || 0, x, y };
};

/** "type,time,index[,scale]|id,x,y,pageX,pageY;..." as the hosts send it */
export const parseTouch = (text: string): TouchEvent => {
  const [head, list] = text.split('|');
  const [type, time, index, scale] = head.split(',');
  const all = list.split(';').map((p) => {
    const [id, x, y, pageX, pageY] = p.split(',').map(Number);
    return { id, x, y, pageX, pageY };
  });
  const point = all[Number(index)] || all[0];
  const touches = type === 'end' || type === 'cancel' ? all.filter((p) => p !== point) : all;
  const e: TouchEvent = { type: type as TouchEvent['type'], time: Number(time), point, touches: type === 'zoom' || type === 'zoomend' || type === 'secondary' ? [] : touches };
  if (scale !== undefined) e.scale = Number(scale);
  return e;
};

export interface PanState extends TouchPoint {
  /** since the start */
  dx: number;
  dy: number;
  /** pixels per second */
  vx: number;
  vy: number;
}

export interface PinchState {
  /** since the pinch started */
  scale: number;
  /** where it started, in the view */
  x: number;
  y: number;
  /** how far the middle of the fingers moved since (0 for a trackpad or a wheel) */
  dx: number;
  dy: number;
}

/**
 * onTouch handler for one or two fingers:
 *   <View onTouch={gesture({ onPan: (p) => setX(p.dx), onTap: ... })} />
 * A pinch comes from two fingers, from a pinch on a trackpad (macOS, Windows, a browser) or from a wheel with ctrl
 * (Windows, a browser): onPinchStart, onPinch (scale since the start), onPinchEnd, the same for all of them.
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
  /** a finger held still, or a right click: where (a context menu) */
  onLongPress?: (p: TouchPoint) => void;
  onPinchStart?: (p: { x: number; y: number }) => void;
  onPinch?: (p: PinchState) => void;
  onPinchEnd?: () => void;
}) => {
  let start: TouchPoint | null = null;
  let last: { point: TouchPoint; time: number }[] = [];
  let moved = false;
  let pinch: { distance: number; x: number; y: number } | null = null;
  let timer: any;
  let lastTap = 0;
  // a pinch of a trackpad or a wheel: no fingers, it ends when the host says so or when it rests
  let zoom: { scale: number; x: number; y: number } | null = null;
  let zoomTimer: any;
  const endZoom = () => {
    clearTimeout(zoomTimer);
    if (!zoom) return;
    zoom = null;
    p.onPinchEnd?.();
  };
  const state = (point: TouchPoint, time: number): PanState => {
    const from = last.find((l) => time - l.time < 100) || last[0];
    const dt = from ? Math.max(1, time - from.time) / 1000 : 1;
    return { ...point, dx: point.pageX - start!.pageX, dy: point.pageY - start!.pageY, vx: from ? (point.pageX - from.point.pageX) / dt : 0, vy: from ? (point.pageY - from.point.pageY) / dt : 0 };
  };
  const spread = (t: TouchPoint[]) => ({ distance: Math.hypot(t[0].pageX - t[1].pageX, t[0].pageY - t[1].pageY) || 1, x: (t[0].x + t[1].x) / 2, y: (t[0].y + t[1].y) / 2 });
  return (e: TouchEvent) => {
    // a right click: the long press of a mouse (not while a finger or a button is down)
    if (e.type === 'secondary') return void (!start && !pinch && p.onLongPress?.(e.point));
    if (e.type === 'zoom' || e.type === 'zoomend') {
      if (!p.onPinch) return;
      if (e.type === 'zoomend' || pinch) return void endZoom();
      if (!zoom) {
        zoom = { scale: 1, x: e.point.x, y: e.point.y };
        p.onPinchStart?.({ x: zoom.x, y: zoom.y });
      }
      zoom.scale *= e.scale && isFinite(e.scale) && e.scale > 0 ? e.scale : 1;
      p.onPinch({ scale: zoom.scale, x: zoom.x, y: zoom.y, dx: 0, dy: 0 });
      clearTimeout(zoomTimer);
      zoomTimer = setTimeout(endZoom, 300);
      return;
    }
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
        endZoom();
        moved = true;
        pinch = spread(e.touches);
        p.onPinchStart?.({ x: pinch.x, y: pinch.y });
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
