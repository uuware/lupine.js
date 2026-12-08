import { createSignal, Text, View } from 'lupine.native.core';
import { Button, col, Icon, IconAnimation, IconStack, T } from '../../index';
import type { Example } from '../types';
import { iconBrowserExample } from './browser';
import * as icons from 'lupine.core/icons';

const row = { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 18 } as const;
const cell = { alignItems: 'center', gap: 6, minWidth: 64 } as const;
const label = { fontSize: 11, color: col('textSecondary') } as const;
const slash = { slash: 'M3 3L21 21' };

const Sizes = () => (
  <>
    <View style={row}>
      {(['xs', 'sm', 'md', 'lg', 'xl'] as const).map((size) => (
        <View style={cell}><Icon testID={`icon-${size}`} name={icons.star} size={size} /><Text style={label}>{size}</Text></View>
      ))}
      <View style={cell}><Icon name={icons.star} size={48} /><Text style={label}>48</Text></View>
    </View>
    <View style={row}>
      {(['thin', 'regular', 'bold'] as const).map((w) => (
        <View style={cell}><Icon name={icons.heart} size='xl' strokeWidth={w} /><Text style={label}>{w}</Text></View>
      ))}
      <View style={cell}><Icon name={icons.heart} size='xl' fill color='#ff2d55' /><Text style={label}>fill</Text></View>
      <View style={cell}><Icon testID='icon-duotone' name={icons.heart} size='xl' duotone color='#ff2d55' /><Text style={label}>duotone</Text></View>
    </View>
  </>
);

const Looks = () => (
  <>
    <View style={row}>
      <View style={cell}><Icon name={icons.undo} size='lg' /><Text style={label}>undo</Text></View>
      {[0, 90, 180, 270].map((deg) => (
        <View style={cell}><Icon name={icons.chevronLeft} size='lg' rotate={deg} /><Text style={label}>{`rotate ${deg}`}</Text></View>
      ))}
      <View style={cell}><Icon name={icons.undo} size='lg' flipH /><Text style={label}>flipH</Text></View>
      <View style={cell}><Icon name={icons.undo} size='lg' flipV /><Text style={label}>flipV</Text></View>
    </View>
    <View style={{ ...row, padding: 16, borderRadius: 12, backgroundColor: '#15161c' }}>
      <View style={cell}><Icon testID='icon-gradient' name={icons.heart} size='xl' gradient={['#ff5f6d', '#ffc371']} /><Text style={{ ...label, color: '#aaa' }}>gradient</Text></View>
      <View style={cell}><Icon name={icons.music} size='xl' strokeWidth='bold' gradient={['#36d1dc', '#5b86e5', '#a85bff']} gradientAngle={90} /><Text style={{ ...label, color: '#aaa' }}>3 colors</Text></View>
      <View style={cell}><Icon name={icons.star} size='xl' fill gradient={['#f6d29a', '#c07f3c']} /><Text style={{ ...label, color: '#aaa' }}>filled</Text></View>
      <View style={cell}><Icon name={icons.sun} size='xl' color='#ffd166' glow /><Text style={{ ...label, color: '#aaa' }}>glow</Text></View>
      <View style={cell}><Icon name={icons.bell} size='xl' color='#7cf' glow='#39f' /><Text style={{ ...label, color: '#aaa' }}>glow color</Text></View>
    </View>
    <View style={row}>
      <View style={cell}><Icon name={icons.home} size='xl' color={col('primary')} shadow /><Text style={label}>shadow</Text></View>
    </View>
  </>
);

const Frames = () => (
  <>
    <View style={row}>
      <Icon testID='icon-circle' name={icons.user} size='md' frame='circle' />
      <Icon name={icons.mail} size='md' frame='rounded' frameColor='#fff1e6' color='#e8590c' />
      <Icon name={icons.camera} size='md' frame='square' frameColor={col('bgSecondary')} frameBorder={col('border')} color={col('text')} />
      <Icon name={icons.check} size='md' frame='circle' frameColor={col('success')} color='#ffffff' strokeWidth='bold' />
      <Icon name={icons.triangleAlert} size='lg' frame='rounded' frameColor={col('warningBg')} color={col('warning')} />
    </View>
    <View style={row}>
      <Icon testID='icon-dot' name={icons.bell} size='lg' badge />
      <Icon name={icons.messageCircle} size='lg' badge={3} />
      <Icon testID='icon-many' name={icons.mail} size='lg' badge={128} />
      <Icon name={icons.user} size='lg' badge='new' badgeColor={col('success')} />
      <Icon name={icons.settings} size='md' frame='circle' badge />
    </View>
    <View style={row}>
      <IconStack testID='icon-stack' size='xl' layers={[{ name: icons.circle, fill: true, color: col('success') }, { name: icons.check, size: 20, color: '#ffffff', strokeWidth: 'bold' }]} />
      <IconStack size='xl' layers={[{ name: icons.camera }, { name: slash, color: col('error') }]} />
      <IconStack size='xl' layers={[{ name: icons.file }, { name: icons.plus, size: 16, place: 'bottom-right', frame: 'circle', framePadding: 1, frameColor: col('primary'), color: '#ffffff', strokeWidth: 'bold', offset: [4, 4] }]} />
      <IconStack size='xl' layers={[{ name: icons.heart, size: 34, fill: true, color: '#ffd6e0' }, { name: icons.heart, size: 22, fill: true, color: '#ff2d55' }]} />
    </View>
  </>
);

const all: IconAnimation[] = ['spin', 'pulse', 'beat', 'beatFade', 'fade', 'bounce', 'shake', 'wiggle', 'ring', 'flip', 'rays'];
const pictures: { [a in IconAnimation]: any } = {
  spin: icons.refreshCw, pulse: icons.heart, beat: icons.heart, beatFade: icons.heart, fade: icons.eye, bounce: icons.download, shake: icons.lock,
  wiggle: icons.bell, ring: icons.bell, flip: icons.star, rays: icons.sun,
};
const Motion = () => {
  const [paused, setPaused] = createSignal(false);
  return (
    <>
      <View style={{ ...row, gap: 24, paddingVertical: 8 }}>
        {all.map((a) => (
          <View style={{ ...cell, minWidth: 70 }}>
            <Icon testID={`icon-${a}`} name={pictures[a]} size='lg' animation={a} paused={paused} color={a === 'beat' || a === 'pulse' || a === 'beatFade' ? '#ff2d55' : a === 'rays' ? '#f59f00' : col('primary')} fill={a === 'beat'} />
            <Text style={label}>{a}</Text>
          </View>
        ))}
      </View>
      <View style={row}>
        <Button testID='icon-pause' size='small' title={() => (paused() ? 'Play' : 'Pause')} onPress={() => setPaused(!paused())} />
        <T kind='caption' testID='icon-paused'>{() => (paused() ? 'paused' : 'moving')}</T>
      </View>
      <T kind='caption'>The system setting "reduce motion" stops them all.</T>
      <View>
      </View>
    </>
  );
};

export const iconExamples: Example[] = [
  iconBrowserExample,
  { id: 'icon-sizes', title: 'Icon: size, strokeWidth, fill, duotone', render: Sizes },
  { id: 'icon-looks', title: 'Icon: rotate, flipH, flipV, gradient, glow, shadow', render: Looks },
  { id: 'icon-frames', title: 'Icon: frame, badge; IconStack', render: Frames },
  { id: 'icon-motion', title: 'Icon: animation (spin, pulse, beat, fade, bounce, shake, wiggle, ring, flip, rays)', render: Motion },
];
