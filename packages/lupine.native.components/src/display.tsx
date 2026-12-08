// Things that show something in a page: Tag (a small label), Alert (a note in the page: info, success, warning, error).
import { Child, createSignal, MaybeSignal, Style, Text, View, ViewStyle } from 'lupine.native.core';
import * as icons from 'lupine.core/icons';
import { Icon, IconName } from './icons';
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
