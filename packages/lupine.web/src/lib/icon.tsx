import { iconData, IconDef, iconNegative, uniqueIdGenerator } from 'lupine.core';
import { bindGlobalStyle } from '../core/bind-styles';

const Svg = 'svg' as any;
const Path = 'path' as any;
const G = 'g' as any;
const Defs = 'defs' as any;
const Gradient = 'linearGradient' as any;
const Stop = 'stop' as any;
const Line = 'line' as any;
const Mask = 'mask' as any;
const Rect = 'rect' as any;
const Span = 'span' as any;

/** the sizes by name, px: xs 14, sm 18, md 22, lg 28, xl 36 (as in native apps); 1em without a size */
export const iconSizes = { xs: 14, sm: 18, md: 22, lg: 28, xl: 36 } as const;
/** the line by name: thin 1.5, regular 2, bold 2.5 */
export const iconStrokes = { thin: 1.5, regular: 2, bold: 2.5 } as const;
export type IconAnimation = 'spin' | 'pulse' | 'beat' | 'beatFade' | 'fade' | 'bounce' | 'shake' | 'wiggle' | 'ring' | 'flip' | 'rays';

/** The same props as the Icon of lupine.native.components (see there); class, style and the rest go to the svg. */
export interface IconProps {
  name: IconDef;
  size?: number | string | keyof typeof iconSizes;
  /** a CSS color; the color of the text by default */
  color?: string;
  fill?: boolean;
  strokeWidth?: number | keyof typeof iconStrokes;
  duotone?: boolean | string;
  gradient?: string[];
  gradientAngle?: number;
  rotate?: number;
  flipH?: boolean;
  flipV?: boolean;
  glow?: boolean | string;
  shadow?: boolean | string;
  frame?: 'circle' | 'square' | 'rounded';
  frameColor?: string;
  frameBorder?: string;
  framePadding?: number | string;
  badge?: number | string | boolean | null;
  badgeColor?: string;
  animation?: IconAnimation | null;
  duration?: number;
  delay?: number;
  iterations?: number;
  reverse?: boolean;
  paused?: boolean;
  class?: string | (() => string);
  style?: any;
  [prop: string]: any;
}

const durations: { [a in IconAnimation]: number } = { spin: 1200, pulse: 1000, beat: 1200, beatFade: 1000, fade: 1200, bounce: 1000, shake: 1000, wiggle: 1200, ring: 1400, flip: 1600, rays: 1800 };
const gradientId = /* @__PURE__ */ uniqueIdGenerator('lig');
const maskId = /* @__PURE__ */ uniqueIdGenerator('lim');

// the motions, as those of the native Icon; none when the system asks for less motion
const motionStyles = {
  '.ln-icon-move': {
    animationDuration: 'var(--ln-icon-duration, 1s)',
    animationDelay: 'var(--ln-icon-delay, 0s)',
    animationIterationCount: 'var(--ln-icon-iterations, infinite)',
    animationTimingFunction: 'ease-in-out',
    transformOrigin: 'center',
    transformBox: 'fill-box',
  },
  '.ln-icon-paused': { animationPlayState: 'paused' },
  '.ln-icon-spin': { animationName: 'ln-icon-spin', animationTimingFunction: 'linear' },
  '.ln-icon-spin.ln-icon-reverse': { animationDirection: 'reverse' },
  '.ln-icon-pulse': { animationName: 'ln-icon-pulse' },
  '.ln-icon-beat': { animationName: 'ln-icon-beat' },
  '.ln-icon-beatFade': { animationName: 'ln-icon-beat-fade' },
  '.ln-icon-fade': { animationName: 'ln-icon-fade' },
  '.ln-icon-bounce': { animationName: 'ln-icon-bounce' },
  '.ln-icon-shake': { animationName: 'ln-icon-shake' },
  '.ln-icon-wiggle': { animationName: 'ln-icon-wiggle' },
  '.ln-icon-ring': { animationName: 'ln-icon-ring', transformOrigin: 'top center' },
  '.ln-icon-flip': { animationName: 'ln-icon-flip' },
  '.ln-icon-rays': { animationName: 'ln-icon-rays', animationTimingFunction: 'linear' },
  '@keyframes ln-icon-spin': { '0%': { transform: 'rotate(0deg)' }, '100%': { transform: 'rotate(360deg)' } },
  '@keyframes ln-icon-pulse': { '0%, 100%': { transform: 'scale(1)' }, '50%': { transform: 'scale(1.15)' } },
  '@keyframes ln-icon-beat': { '0%, 28%, 70%, 100%': { transform: 'scale(1)' }, '14%': { transform: 'scale(1.25)' }, '42%': { transform: 'scale(1.18)' } },
  '@keyframes ln-icon-beat-fade': { '0%, 100%': { transform: 'scale(1)', opacity: '0.45' }, '50%': { transform: 'scale(1.125)', opacity: '1' } },
  '@keyframes ln-icon-fade': { '0%, 100%': { opacity: '1' }, '50%': { opacity: '0.3' } },
  '@keyframes ln-icon-bounce': {
    '0%, 10%, 64%, 100%': { transform: 'translateY(0) scale(1)' },
    '30%': { transform: 'translateY(-45%) scale(1.05)' },
    '50%': { transform: 'translateY(0) scale(0.95)' },
    '57%': { transform: 'translateY(-12%) scale(1)' },
  },
  '@keyframes ln-icon-shake': {
    '0%, 56%, 100%': { transform: 'translateX(0)' },
    '8%, 24%': { transform: 'translateX(-14%)' },
    '16%, 32%': { transform: 'translateX(14%)' },
    '40%': { transform: 'translateX(-8%)' },
    '48%': { transform: 'translateX(8%)' },
  },
  '@keyframes ln-icon-wiggle': {
    '0%, 56%, 100%': { transform: 'rotate(0deg)' },
    '8%': { transform: 'rotate(15deg)' },
    '16%': { transform: 'rotate(-13deg)' },
    '24%': { transform: 'rotate(10deg)' },
    '32%': { transform: 'rotate(-8deg)' },
    '40%': { transform: 'rotate(5deg)' },
    '48%': { transform: 'rotate(-3deg)' },
  },
  '@keyframes ln-icon-ring': {
    '0%, 50%, 100%': { transform: 'rotate(0deg)' },
    '7%': { transform: 'rotate(22deg)' },
    '14%': { transform: 'rotate(-20deg)' },
    '21%': { transform: 'rotate(16deg)' },
    '28%': { transform: 'rotate(-12deg)' },
    '35%': { transform: 'rotate(8deg)' },
    '42%': { transform: 'rotate(-4deg)' },
  },
  '@keyframes ln-icon-flip': { '0%': { transform: 'scaleX(1)' }, '50%': { transform: 'scaleX(-1)' }, '100%': { transform: 'scaleX(1)' } },
  '@keyframes ln-icon-rays': { '0%': { transform: 'scale(0.85) rotate(0deg)', opacity: '1' }, '100%': { transform: 'scale(1.35) rotate(25deg)', opacity: '0' } },
  '.ln-icon-box': { position: 'relative', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: '0', verticalAlign: '-0.125em', lineHeight: '1' },
  '.ln-icon-box > .ln-icon': { verticalAlign: '0' },
  '.ln-icon-frame': { backgroundColor: 'var(--primary-bg-color, #e8f1ff)', color: 'var(--primary-color, #1677ff)' },
  '.ln-icon-rays-svg': { position: 'absolute', left: '-50%', top: '-50%', width: '200%', height: '200%', overflow: 'visible', pointerEvents: 'none' },
  '.ln-icon-badge': {
    position: 'absolute', top: '-0.35em', right: '-0.55em', minWidth: '1.45em', height: '1.45em', padding: '0 0.3em', boxSizing: 'border-box', borderRadius: '0.75em',
    backgroundColor: 'var(--error-color, #e5383b)', color: '#ffffff', fontSize: '0.5em', fontWeight: '700', lineHeight: '1.45em', textAlign: 'center',
    boxShadow: '0 0 0 0.15em var(--primary-bg-color, #ffffff)',
  },
  '.ln-icon-badge.ln-icon-dot': { top: '0.05em', right: '0.05em', minWidth: '0.75em', width: '0.75em', height: '0.75em', padding: '0' },
  '.ln-icon-stack': { position: 'relative', display: 'inline-block', flexShrink: '0', verticalAlign: '-0.125em' },
  '.ln-icon-stack > *': { position: 'absolute' },
  '@media (prefers-reduced-motion: reduce)': { '.ln-icon-move': { animation: 'none' } },
};

const px = (v: number | string) => (typeof v === 'number' ? `${v}px` : v);
const sizeOf = (size: IconProps['size']) => (size === undefined ? '1em' : typeof size === 'number' ? `${size}px` : size in iconSizes ? `${iconSizes[size as keyof typeof iconSizes]}px` : size);

/**
 * An icon of lupine.core/icons (24 x 24, strokes), or the app's own ({ name: path data }), the same as in native apps:
 *   import * as icons from 'lupine.core/icons';   <Icon name={icons.x} onClick={...} />
 * 1em and the color of the text by default, as a font icon was. A page has only the icons that it uses. The looks
 * (size, strokeWidth, fill, duotone, gradient, rotate, flipH, flipV, glow, shadow, frame, badge) and the motions
 * (animation: spin, pulse, beat, beatFade, fade, bounce, shake, wiggle, ring, flip, rays) are those of the native Icon.
 */
export const Icon = (props: IconProps) => {
  const {
    name, size, color, fill, strokeWidth, duotone, gradient, gradientAngle, rotate, flipH, flipV, glow, shadow, frame, frameColor, frameBorder, framePadding,
    badge, badgeColor, animation, duration, delay, iterations, reverse, paused, class: className, style, ...rest
  } = props;
  const s = sizeOf(size);
  const fancy = !!(animation || frame || (badge !== undefined && badge !== null) || gradient || duotone || glow || shadow || flipH || flipV || rotate);
  if (fancy) bindGlobalStyle('ln-icon-styles', motionStyles as any, false, true);
  const move = animation && animation !== 'rays' ? ` ln-icon-move ln-icon-${animation}${reverse ? ' ln-icon-reverse' : ''}${paused ? ' ln-icon-paused' : ''}` : '';
  const base = `ln-icon${move}`;
  const cls = typeof className === 'function' ? () => `${base} ${className()}` : className ? `${base} ${className}` : base;
  const width = strokeWidth === undefined ? 2 : typeof strokeWidth === 'number' ? strokeWidth : iconStrokes[strokeWidth];
  const d = iconData(name);
  const mirror = flipH || flipV ? `translate(${flipH ? 24 : 0} ${flipV ? 24 : 0}) scale(${flipH ? -1 : 1} ${flipV ? -1 : 1})` : undefined;
  let paint = 'currentColor';
  let defs = null;
  if (gradient?.length) {
    const id = gradientId();
    const a = ((gradientAngle ?? 135) * Math.PI) / 180;
    const half = 12 * (Math.abs(Math.cos(a)) + Math.abs(Math.sin(a)));
    const [cx, cy] = [Math.cos(a) * half, Math.sin(a) * half];
    const list = gradient.length === 1 ? [gradient[0], gradient[0]] : gradient;
    paint = `url(#${id})`;
    defs = (
      <Defs>
        <Gradient id={id} gradientUnits='userSpaceOnUse' x1={12 - cx} y1={12 - cy} x2={12 + cx} y2={12 + cy}>
          {list.map((c, i) => <Stop offset={i / (list.length - 1)} stop-color={c} />)}
        </Gradient>
      </Defs>
    );
  }
  // filled as a negative: the outline filled, the lines inside it taken away (see iconNegative of lupine.core)
  const negative = fill ? iconNegative(d) : null;
  const cut = negative?.cut ? maskId() : undefined;
  const filter = glow
    ? `drop-shadow(0 0 0.18em ${typeof glow === 'string' ? glow : gradient?.[0] ?? 'currentColor'})`
    : shadow
      ? `drop-shadow(0 0.08em 0.1em ${typeof shadow === 'string' ? shadow : 'rgba(0,0,0,0.35)'})`
      : undefined;
  const timing = animation
    ? { '--ln-icon-duration': `${duration ?? durations[animation]}ms`, '--ln-icon-delay': `${delay ?? 0}ms`, '--ln-icon-iterations': iterations === undefined ? 'infinite' : String(iterations) }
    : null;
  const svg = (
    <Svg
      class={cls}
      width={frame ? '100%' : s}
      height={frame ? '100%' : s}
      viewBox='0 0 24 24'
      fill='none'
      stroke={paint}
      stroke-width={String(width)}
      stroke-linecap='round'
      stroke-linejoin='round'
      aria-hidden={rest.title ? undefined : 'true'}
      style={{
        verticalAlign: '-0.125em', flexShrink: 0, ...(color && !frame ? { color } : null), ...(rotate ? { rotate: `${rotate}deg` } : null), ...(filter ? { filter } : null), ...timing,
        ...(frame ? null : style),
      }}
      {...(frame ? null : rest)}
    >
      {defs}
      {cut ? (
        <Defs>
          <Mask id={cut} maskUnits='userSpaceOnUse' x='-2' y='-2' width='28' height='28'>
            <Rect x='-2' y='-2' width='28' height='28' fill='white' stroke='none' />
            <Path d={negative!.cut} stroke='black' stroke-width={String(width)} />
          </Mask>
        </Defs>
      ) : null}
      <G transform={mirror}>
        {duotone ? <Path d={d} fill={typeof duotone === 'string' ? duotone : 'currentColor'} fill-opacity='0.25' stroke='none' /> : null}
        {negative ? (
          <G mask={cut ? `url(#${cut})` : undefined}>
            <Path d={negative.body} fill={paint} stroke='none' />
            {negative.edge ? <Path d={negative.edge} /> : null}
          </G>
        ) : (
          <Path d={d} />
        )}
      </G>
    </Svg>
  );
  const shownBadge = badge === undefined || badge === null || badge === false || badge === 0 || badge === '' ? null : badge;
  const rays =
    animation === 'rays' ? (
      <Svg class='ln-icon-rays-svg' viewBox='-24 -24 48 48' fill='none' stroke='currentColor' stroke-width='1.5' stroke-linecap='round' aria-hidden='true'>
        <G class={`ln-icon-move ln-icon-rays${paused ? ' ln-icon-paused' : ''}`} style={timing}>
          {Array.from({ length: 8 }, (_, i) => {
            const a = (i / 8) * Math.PI * 2;
            return <Line x1={Math.cos(a) * 15} y1={Math.sin(a) * 15} x2={Math.cos(a) * 20} y2={Math.sin(a) * 20} />;
          })}
        </G>
      </Svg>
    ) : null;
  if (!frame && shownBadge === null && !rays) return svg;
  const pad = frame ? (framePadding === undefined ? `calc(${s} * 0.4)` : px(framePadding)) : '0';
  return (
    <Span
      class={`ln-icon-box${frame ? ' ln-icon-frame' : ''}`}
      style={{
        width: frame ? `calc(${s} + ${pad} * 2)` : s, height: frame ? `calc(${s} + ${pad} * 2)` : s, ...(frame ? { padding: pad, boxSizing: 'border-box' } : null),
        borderRadius: frame === 'circle' ? '50%' : frame === 'rounded' ? '28%' : undefined, ...(frameColor ? { backgroundColor: frameColor } : null),
        ...(frameBorder ? { border: `1px solid ${frameBorder}` } : null), ...(color ? { color } : null), ...style,
      }}
      {...(frame ? rest : null)}
    >
      {rays}
      {svg}
      {shownBadge === null ? null : (
        <Span class={`ln-icon-badge${shownBadge === true ? ' ln-icon-dot' : ''}`} style={badgeColor ? { backgroundColor: badgeColor } : undefined}>
          {shownBadge === true ? '' : typeof shownBadge === 'number' && shownBadge > 99 ? '99+' : String(shownBadge)}
        </Span>
      )}
    </Span>
  );
};

/** where a layer of IconStack sits */
export type IconPlace = 'center' | 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
export type IconLayer = IconProps & { place?: IconPlace; offset?: [number, number] };

/** Icons over each other, the first at the bottom (as IconStack of lupine.native.components). */
export const IconStack = ({ size, layers, class: className, style }: { size?: IconProps['size']; layers: IconLayer[]; class?: string; style?: any }) => {
  bindGlobalStyle('ln-icon-styles', motionStyles as any, false, true);
  const s = sizeOf(size);
  const at = (place: IconPlace | undefined, offset: [number, number] | undefined) => {
    const [v, h] = (place ?? 'center').split('-');
    const o = offset ?? [0, 0];
    const center = !place || place === 'center';
    return {
      left: center || !h ? '50%' : h === 'left' ? '0' : 'auto',
      right: !center && h === 'right' ? '0' : 'auto',
      top: center ? '50%' : v === 'top' ? '0' : 'auto',
      bottom: !center && v === 'bottom' ? '0' : 'auto',
      transform: `${center ? 'translate(-50%, -50%) ' : ''}translate(${o[0]}px, ${o[1]}px)`,
      lineHeight: '0',
    };
  };
  return (
    <Span class={className ? `ln-icon-stack ${className}` : 'ln-icon-stack'} style={{ width: s, height: s, ...style }}>
      {layers.map(({ place, offset, ...icon }) => (
        <Span style={at(place, offset)}>
          <Icon {...icon} size={icon.size ?? s} />
        </Span>
      ))}
    </Span>
  );
};
