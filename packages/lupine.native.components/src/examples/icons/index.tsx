import { createSignal, Text, View } from 'lupine.native.core';
import { Button, col, IconAnimation, T } from '../../index';
import type { IconDef, IconProps } from '../../index';
import type { Example } from '../types';
import { iconBrowserExample, IconPanel } from './browser';

export { IconPanel };
import { c, iconLook, Look, Pick, stackLook } from './looks';
import * as icons from 'lupine.core/icons';

const row = { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 18 } as const;
const cell = { alignItems: 'center', gap: 6, minWidth: 64 } as const;
const label = { fontSize: 11, color: col('textSecondary') } as const;
const slash = { slash: 'M3 3L21 21' };

// Every example is a look: pressed, the panel at the top shows the picked icon so, and copies its code.
const Sample = (p: { look: Look; icon: IconDef; label?: string; testID?: string; labelColor?: string; extra?: Partial<IconProps> }) => (
  <View style={cell}>
    <Pick look={p.look} icon={p.icon} testID={p.testID} extra={p.extra} />
    {p.label && <Text style={p.labelColor ? { ...label, color: p.labelColor } : label}>{p.label}</Text>}
  </View>
);

const sizes = (['xs', 'sm', 'md', 'lg', 'xl'] as const).map((size) => ({ size, look: iconLook({ size }) }));
const size48 = iconLook({ size: 48 });
const weights = (['thin', 'regular', 'bold'] as const).map((w) => ({ w, look: iconLook({ size: 'xl', strokeWidth: w }) }));
const filled = iconLook({ size: 'xl', fill: true, color: '#ff2d55' });
const duotone = iconLook({ size: 'xl', duotone: true, color: '#ff2d55' });
// filled: a closed shape inside another one is a hole
const filledLook = iconLook({ size: 'xl', fill: true });
const holes = [icons.circleStop, icons.camera, icons.disc, icons.settings, icons.toggleRight, icons.image, icons.eye, icons.target];
const Sizes = () => (
  <>
    <View style={row}>
      {sizes.map(({ size, look }) => <Sample look={look} icon={icons.star} label={size} testID={`icon-${size}`} />)}
      <Sample look={size48} icon={icons.star} label='48' />
    </View>
    <View style={row}>
      {weights.map(({ w, look }) => <Sample look={look} icon={icons.heart} label={w} />)}
      <Sample look={filled} icon={icons.heart} label='fill' />
      <Sample look={duotone} icon={icons.heart} label='duotone' testID='icon-duotone' />
    </View>
    <View style={row}>
      {holes.map((icon, i) => <Sample look={filledLook} icon={icon} label={i ? undefined : 'fill: holes'} testID={i ? undefined : 'icon-holes'} />)}
    </View>
  </>
);

const plain = iconLook({ size: 'lg' });
const rotations = [0, 90, 180, 270].map((deg) => ({ deg, look: iconLook({ size: 'lg', rotate: deg }) }));
const flipH = iconLook({ size: 'lg', flipH: true });
const flipV = iconLook({ size: 'lg', flipV: true });
const dark = [
  { label: 'gradient', icon: icons.heart, testID: 'icon-gradient', look: iconLook({ size: 'xl', gradient: ['#ff5f6d', '#ffc371'] }) },
  { label: '3 colors', icon: icons.music, look: iconLook({ size: 'xl', strokeWidth: 'bold', gradient: ['#36d1dc', '#5b86e5', '#a85bff'], gradientAngle: 90 }) },
  { label: 'filled', icon: icons.star, look: iconLook({ size: 'xl', fill: true, gradient: ['#f6d29a', '#c07f3c'] }) },
  { label: 'glow', icon: icons.sun, look: iconLook({ size: 'xl', color: '#ffd166', glow: true }) },
  { label: 'glow color', icon: icons.bell, look: iconLook({ size: 'xl', color: '#7cf', glow: '#39f' }) },
];
const shadow = iconLook({ size: 'xl', color: c('primary'), shadow: true });
const Looks = () => (
  <>
    <View style={row}>
      <Sample look={plain} icon={icons.undo} label='undo' />
      {rotations.map(({ deg, look }) => <Sample look={look} icon={icons.chevronLeft} label={`rotate ${deg}`} />)}
      <Sample look={flipH} icon={icons.undo} label='flipH' />
      <Sample look={flipV} icon={icons.undo} label='flipV' />
    </View>
    <View style={{ ...row, padding: 16, borderRadius: 12, backgroundColor: '#15161c' }}>
      {dark.map((d) => <Sample look={d.look} icon={d.icon} label={d.label} testID={d.testID} labelColor='#aaa' />)}
    </View>
    <View style={row}>
      <Sample look={shadow} icon={icons.home} label='shadow' />
    </View>
  </>
);

const frames = [
  { icon: icons.user, testID: 'icon-circle', look: iconLook({ size: 'md', frame: 'circle' }) },
  { icon: icons.mail, look: iconLook({ size: 'md', frame: 'rounded', frameColor: '#fff1e6', color: '#e8590c' }) },
  { icon: icons.camera, look: iconLook({ size: 'md', frame: 'square', frameColor: c('bgSecondary'), frameBorder: c('border'), color: c('text') }) },
  { icon: icons.check, look: iconLook({ size: 'md', frame: 'circle', frameColor: c('success'), color: '#ffffff', strokeWidth: 'bold' }) },
  { icon: icons.triangleAlert, look: iconLook({ size: 'lg', frame: 'rounded', frameColor: c('warningBg'), color: c('warning') }) },
];
const badges = [
  { icon: icons.bell, testID: 'icon-dot', look: iconLook({ size: 'lg', badge: true }) },
  { icon: icons.messageCircle, look: iconLook({ size: 'lg', badge: 3 }) },
  { icon: icons.mail, testID: 'icon-many', look: iconLook({ size: 'lg', badge: 128 }) },
  { icon: icons.user, look: iconLook({ size: 'lg', badge: 'new', badgeColor: c('success') }) },
  { icon: icons.settings, look: iconLook({ size: 'md', frame: 'circle', badge: true }) },
];
// the layer whose name is null takes the picked icon
const stacks = [
  { icon: icons.check, testID: 'icon-stack', look: stackLook('xl', [{ name: icons.circle, code: 'icons.circle', fill: true, color: c('success') }, { name: null, size: 20, color: '#ffffff', strokeWidth: 'bold' }]) },
  { icon: icons.camera, look: stackLook('xl', [{ name: null }, { name: slash, code: `{ slash: '${slash.slash}' }`, color: c('error') }]) },
  { icon: icons.file, look: stackLook('xl', [{ name: null }, { name: icons.plus, code: 'icons.plus', size: 16, place: 'bottom-right', frame: 'circle', framePadding: 1, frameColor: c('primary'), color: '#ffffff', strokeWidth: 'bold', offset: [4, 4] }]) },
  { icon: icons.heart, look: stackLook('xl', [{ name: null, size: 34, fill: true, color: '#ffd6e0' }, { name: null, size: 22, fill: true, color: '#ff2d55' }]) },
];
const Frames = () => (
  <>
    <View style={row}>{frames.map((f) => <Pick look={f.look} icon={f.icon} testID={f.testID} />)}</View>
    <View style={row}>{badges.map((f) => <Pick look={f.look} icon={f.icon} testID={f.testID} />)}</View>
    <View style={row}>{stacks.map((f) => <Pick look={f.look} icon={f.icon} testID={f.testID} />)}</View>
  </>
);

const all: IconAnimation[] = ['spin', 'pulse', 'beat', 'beatFade', 'fade', 'bounce', 'shake', 'wiggle', 'ring', 'flip', 'rays'];
const pictures: { [a in IconAnimation]: IconDef } = {
  spin: icons.refreshCw, pulse: icons.heart, beat: icons.heart, beatFade: icons.heart, fade: icons.eye, bounce: icons.download, shake: icons.lock,
  wiggle: icons.bell, ring: icons.bell, flip: icons.star, rays: icons.sun,
};
const moves = Object.fromEntries(
  all.map((a) => [a, iconLook({ size: 'lg', animation: a, color: a === 'beat' || a === 'pulse' || a === 'beatFade' ? '#ff2d55' : a === 'rays' ? '#f59f00' : c('primary'), ...(a === 'beat' ? { fill: true } : {}) })]),
) as { [a in IconAnimation]: Look };
const Motion = () => {
  const [paused, setPaused] = createSignal(false);
  return (
    <>
      <View style={{ ...row, gap: 24, paddingVertical: 8 }}>
        {all.map((a) => (
          <View style={{ ...cell, minWidth: 70 }}>
            <Pick look={moves[a]} icon={pictures[a]} testID={`icon-${a}`} extra={{ paused }} />
            <Text style={label}>{a}</Text>
          </View>
        ))}
      </View>
      <View style={row}>
        <Button testID='icon-pause' size='small' title={() => (paused() ? 'Play' : 'Pause')} onPress={() => setPaused(!paused())} />
        <T kind='caption' testID='icon-paused'>{() => (paused() ? 'paused' : 'moving')}</T>
      </View>
      <T kind='caption'>The system setting "reduce motion" stops them all.</T>
    </>
  );
};

export const iconExamples: Example[] = [
  iconBrowserExample,
  { id: 'icon-sizes', title: 'Icon: size, strokeWidth, fill (a shape inside another one is a hole), duotone', render: Sizes },
  { id: 'icon-looks', title: 'Icon: rotate, flipH, flipV, gradient, glow, shadow', render: Looks },
  { id: 'icon-frames', title: 'Icon: frame, badge; IconStack', render: Frames },
  { id: 'icon-motion', title: 'Icon: animation (spin, pulse, beat, fade, bounce, shake, wiggle, ring, flip, rays)', render: Motion },
];
