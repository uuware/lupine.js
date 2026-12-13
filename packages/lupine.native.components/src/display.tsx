// Things that show something in a page: Tag (a small label), Alert (a note in the page: info, success, warning, error),
// IconTile (an icon on a tile of color), Marker (a line of a log, or a label between lines).
import { Child, createSignal, MaybeSignal, Style, Text, View, ViewStyle } from 'lupine.native.core';
import * as icons from 'lupine.core/icons';
import { Icon, IconName } from './icons';
import { Spin } from './motion';
import { theme, ThemeColors } from './theme';
import { Color, Str, val } from './ui';

type Box = Style<ViewStyle>;
/** the colors of the theme by meaning, or any color */
export type Tone = 'default' | 'primary' | 'success' | 'info' | 'warning' | 'error' | (string & {});
const named: { [k: string]: [keyof ThemeColors, keyof ThemeColors] } = {
  primary: ['primary', 'primaryBg'],
  success: ['success', 'successBg'],
  info: ['info', 'infoBg'],
  warning: ['warning', 'warningBg'],
  error: ['error', 'errorBg'],
};
/** [the strong color, a light background] of a tone */
export const toneColors = (tone: Tone = 'default'): [string, string] => {
  const c = theme().c;
  if (tone === 'default') return [c.textSecondary, c.separator];
  const n = named[tone];
  if (n) return [c[n[0]] as string, c[n[1]] as string];
  return [tone, `${tone}22`];
};

export interface TagProps {
  label?: Str;
  /** the meaning (primary, success, warning, error, info) or a color '#7048e8' */
  tone?: MaybeSignal<Tone>;
  /** soft (a light background, the default), solid, outline */
  kind?: 'soft' | 'solid' | 'outline';
  size?: 'small' | 'medium';
  icon?: IconName;
  /** fully round ends */
  round?: boolean;
  /** an x to close it: onClose */
  onClose?: () => void;
  onPress?: () => void;
  style?: Box;
  testID?: string;
  children?: Child;
}
/** A small label to show something (a state, a category); Chips are to choose. <Tag label='New' tone='success' /> */
export const Tag = (p: TagProps) => {
  const small = p.size === 'small';
  const colors = () => toneColors(val(p.tone ?? 'default'));
  const kind = p.kind ?? 'soft';
  const fg = () => (kind === 'solid' ? '#ffffff' : colors()[0]);
  const font = small ? 11 : 13;
  return (
    <View
      testID={p.testID} onPress={p.onPress}
      style={{
        flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 4,
        height: small ? 20 : 26, paddingHorizontal: small ? 6 : 9, borderRadius: p.round ? 13 : small ? 4 : 6,
        borderWidth: kind === 'outline' ? 1 : 0, borderColor: () => colors()[0],
        backgroundColor: () => (kind === 'solid' ? colors()[0] : kind === 'soft' ? colors()[1] : 'transparent'),
        ...p.style,
      }}
    >
      {p.icon && <Icon name={p.icon} size={font + 2} color={fg} />}
      {p.label !== undefined && <Text testID={p.testID && `${p.testID}-label`} numberOfLines={1} style={{ fontSize: font, fontWeight: '500', color: fg }}>{p.label}</Text>}
      {p.children}
      {p.onClose && (
        <View testID={p.testID && `${p.testID}-close`} onPress={p.onClose} style={{ marginRight: -3, padding: 2 }}>
          <Icon name={icons.x} size={font} color={fg} strokeWidth='bold' />
        </View>
      )}
    </View>
  );
};

export interface AlertProps {
  kind?: 'info' | 'success' | 'warning' | 'error';
  title?: Str;
  text?: Str;
  /** another icon, or false for none */
  icon?: IconName | false;
  /** an x to close it; it hides itself unless visible is given */
  closable?: boolean;
  onClose?: () => void;
  visible?: MaybeSignal<boolean>;
  /** a button on the right: { label, onPress } or anything */
  action?: { label: Str; onPress: () => void } | Child;
  /** a line of the color at the left instead of a border all around */
  bar?: boolean;
  color?: Color;
  style?: Box;
  testID?: string;
  children?: Child;
}
const alertIcons = { info: icons.info, success: icons.circleCheck, warning: icons.triangleAlert, error: icons.circleX };

/** A note in the page (Banner comes from the top, Toast goes away by itself): <Alert kind='warning' title='Offline' text='...' closable /> */
export const Alert = (p: AlertProps) => {
  const kind = p.kind ?? 'info';
  const [closed, setClosed] = createSignal(false);
  const shown = () => (p.visible === undefined ? !closed() : val(p.visible));
  const colors = () => toneColors(kind);
  const fg = () => (p.color ? val(p.color) : colors()[0]);
  const action = p.action as { label: Str; onPress: () => void } | undefined;
  const isButton = !!action && typeof action === 'object' && 'onPress' in action && 'label' in action;
  return () =>
    shown() ? (
      <View
        testID={p.testID}
        style={{
          flexDirection: 'row', alignItems: 'flex-start', gap: 10, padding: 12, paddingLeft: p.bar ? 14 : 12, borderRadius: 10,
          backgroundColor: () => colors()[1], borderWidth: p.bar ? 0 : 1, borderColor: () => `${fg()}40`,
          ...(p.bar ? { borderLeftWidth: 4, borderLeftColor: fg } : null), ...p.style,
        }}
      >
        {p.icon !== false && <Icon name={p.icon || alertIcons[kind]} size={20} color={fg} />}
        <View style={{ flex: 1, gap: 2 }}>
          {p.title !== undefined && <Text testID={p.testID && `${p.testID}-title`} style={{ fontSize: 15, fontWeight: '600', color: () => theme().c.text }}>{p.title}</Text>}
          {p.text !== undefined && <Text testID={p.testID && `${p.testID}-text`} style={{ fontSize: 14, color: () => theme().c.textSecondary }}>{p.text}</Text>}
          {p.children}
        </View>
        {isButton ? (
          <View testID={p.testID && `${p.testID}-action`} onPress={action!.onPress} style={{ paddingHorizontal: 4, paddingVertical: 1 }}>
            <Text style={{ fontSize: 14, fontWeight: '600', color: fg }}>{action!.label}</Text>
          </View>
        ) : (
          (p.action as Child) ?? null
        )}
        {p.closable && (
          <View
            testID={p.testID && `${p.testID}-close`}
            onPress={() => {
              setClosed(true);
              p.onClose?.();
            }}
            style={{ padding: 2 }}
          >
            <Icon name={icons.x} size={18} color={() => theme().c.textTertiary} />
          </View>
        )}
      </View>
    ) : null;
};

// ---- IconTile: an icon on a tile of color

const tileSizes = { small: 32, medium: 44, large: 56, xlarge: 72 };
export interface IconTileProps {
  icon: MaybeSignal<IconName>;
  /** the meaning (primary, success, warning, error, info) or a color '#7048e8'; default primary */
  tone?: MaybeSignal<Tone>;
  /** soft (a light tile, the default), solid, outline, gradient (the color from light to strong) */
  variant?: 'soft' | 'solid' | 'outline' | 'gradient';
  /** small 32, medium 44 (default), large 56, xlarge 72, or a number */
  size?: keyof typeof tileSizes | number;
  /** rounded (default), circle, square */
  shape?: 'rounded' | 'circle' | 'square';
  onPress?: () => void;
  style?: Box;
  testID?: string;
}
/** An icon on a tile of color: the start of a row in a list, a feature, an empty page, a figure on a dashboard. */
export const IconTile = (p: IconTileProps) => {
  const s = typeof p.size === 'number' ? p.size : tileSizes[p.size ?? 'medium'];
  const variant = p.variant ?? 'soft';
  const colors = () => toneColors(val(p.tone ?? 'primary'));
  const strong = variant === 'solid' || variant === 'gradient';
  const radius = p.shape === 'circle' ? s / 2 : p.shape === 'square' ? 0 : Math.round(s * 0.26);
  return (
    <View
      testID={p.testID} onPress={p.onPress}
      style={{
        width: s, height: s, borderRadius: radius, alignItems: 'center', justifyContent: 'center',
        backgroundColor: () => (variant === 'solid' ? colors()[0] : variant === 'soft' ? colors()[1] : variant === 'gradient' ? colors()[0] : 'transparent'),
        ...(variant === 'gradient' ? { backgroundImage: () => `linear-gradient(135deg, ${colors()[0]}99 0%, ${colors()[0]} 100%)` } : null),
        borderWidth: variant === 'outline' ? 1.5 : 0, borderColor: () => colors()[0], ...p.style,
      }}
    >
      <Icon name={p.icon} size={Math.round(s * 0.5)} color={() => (strong ? '#ffffff' : colors()[0])} />
    </View>
  );
};

// ---- Marker: a line of a log, or a label between lines

export type MarkerStatus = 'neutral' | 'info' | 'success' | 'warning' | 'error' | 'running' | 'pending';
const markerIcons: Record<MarkerStatus, IconName> = {
  neutral: icons.circleDot, info: icons.info, success: icons.circleCheck, warning: icons.triangleAlert, error: icons.circleX, running: icons.loaderCircle, pending: icons.circleDashed,
};
const markerTone: Record<MarkerStatus, Tone> = { neutral: 'default', info: 'info', success: 'success', warning: 'warning', error: 'error', running: 'primary', pending: 'default' };
export interface MarkerProps {
  text: Str;
  /** its icon and color: neutral (default), info, success, warning, error, running (turns), pending */
  status?: MaybeSignal<MarkerStatus>;
  icon?: MaybeSignal<IconName>;
  /** on the right: a time, how long it took */
  meta?: Str;
  /** line (default): an icon and the text; divider: the text between two lines (a day in a chat, a new part of a run) */
  kind?: 'line' | 'divider';
  onPress?: () => void;
  style?: Box;
  testID?: string;
}
/** A line of status in a log or a run of an agent (an icon, the text, a time), or a label between two lines. */
export const Marker = (p: MarkerProps) => {
  const status = () => val(p.status ?? 'neutral');
  const fg = () => (status() === 'neutral' || status() === 'pending' ? theme().c.textSecondary : toneColors(markerTone[status()])[0]);
  const icon = () => (p.icon !== undefined ? val(p.icon) : markerIcons[status()]);
  const meta = p.meta !== undefined && <Text testID={p.testID && `${p.testID}-meta`} style={{ fontSize: 12, color: () => theme().c.textTertiary }}>{p.meta}</Text>;
  if (p.kind === 'divider') {
    const line = <View style={{ flex: 1, height: 1, backgroundColor: () => theme().c.separator }} />;
    return (
      <View testID={p.testID} onPress={p.onPress} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6, ...p.style }}>
        {line}
        {p.icon !== undefined || p.status !== undefined ? <Icon name={icon} size={14} color={fg} /> : null}
        <Text testID={p.testID && `${p.testID}-text`} numberOfLines={1} style={{ fontSize: 12, fontWeight: '500', color: () => theme().c.textSecondary }}>{p.text}</Text>
        {meta}
        {line}
      </View>
    );
  }
  return (
    <View testID={p.testID} onPress={p.onPress} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4, ...p.style }}>
      {() => (status() === 'running' && p.icon === undefined ? <Spin style={{ width: 16, height: 16 }}><Icon name={icons.loaderCircle} size={16} color={fg} /></Spin> : <Icon name={icon} size={16} color={fg} />)}
      <Text testID={p.testID && `${p.testID}-text`} numberOfLines={1} style={{ flex: 1, fontSize: 13, color: () => (status() === 'pending' ? theme().c.textTertiary : theme().c.text) }}>{p.text}</Text>
      {meta}
    </View>
  );
};
