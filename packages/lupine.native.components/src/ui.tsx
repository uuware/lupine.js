import {
  Child,
  createMotion,
  Handle,
  Image,
  insets,
  MaybeSignal,
  measureText,
  ScrollView,
  ScrollViewProps,
  Style,
  StyleProp,
  Text,
  TextChild,
  TextInput,
  TextInputProps,
  TextStyle,
  View,
  ViewStyle,
  windowInfo,
} from 'lupine.native.core';
import { Accessor, createEffect, createSignal, MediaQueryMaxWidth, onCleanup, untrack } from 'lupine.core';
import { t } from './i18n';
import { Icon, IconName } from './icons';

export { Icon };
import { col, theme, ThemeColors } from './theme';
import { openLink, webHref } from './router';
import * as icons from 'lupine.core/icons';

export const val = <T,>(v: MaybeSignal<T>): T => (typeof v === 'function' ? (v as Accessor<T>)() : v);
/** A prop that may be missing, a value or a function -> a function */
const fn = <T,>(v: MaybeSignal<T> | undefined, fallback: T): Accessor<T> => () => (v === undefined ? fallback : val(v));

export type Str = MaybeSignal<string>;
export type Color = MaybeSignal<string>;
type Box = Style<ViewStyle>;

/** wider than MediaQueryMaxWidth.MobileMax (767px), the breakpoint of the web pages too */
export const isWide = () => windowInfo().width > Number.parseInt(MediaQueryMaxWidth.MobileMax);


const kinds: { [kind: string]: Style<TextStyle> } = {
  title: { fontSize: 20, fontWeight: '700', color: col('text') },
  subtitle: { fontSize: 17, fontWeight: '600', color: col('text') },
  body: { fontSize: 15, color: col('text') },
  secondary: { fontSize: 15, color: col('textSecondary') },
  caption: { fontSize: 12, color: col('textTertiary') },
};
/** href: a link (the color of links; on the web an <a href>; onPress, or openLink) */
export const T = (p: { kind?: keyof typeof kinds; style?: Style<TextStyle>; numberOfLines?: number; href?: string; onPress?: () => void; testID?: string; children?: TextChild }) => (
  <Text
    style={{ ...kinds[p.kind || 'body'], ...(p.href ? { color: col('link') } : null), ...p.style }} numberOfLines={p.numberOfLines} testID={p.testID}
    href={webHref(p.href)} onPress={p.onPress ?? (p.href ? () => openLink(p.href!) : undefined)}
  >
    {p.children}
  </Text>
);

type Kind = 'primary' | 'secondary' | 'outline' | 'ghost' | 'destructive';
/**
 * selected: it stays pressed (a toggle: on and off, play and pause); the icon may follow it (`icon={() => (on() ? a : b)}`).
 * href: a link (on the web an <a href>); a press is onPress, or openLink.
 */
export const Button = (p: {
  title: Str; onPress?: () => void; kind?: Kind; size?: 'small' | 'medium' | 'large'; icon?: MaybeSignal<IconName>; loading?: MaybeSignal<boolean>; disabled?: MaybeSignal<boolean>; selected?: MaybeSignal<boolean>;
  href?: string; block?: boolean; style?: Box; testID?: string;
}) => {
  const kind = p.kind || 'secondary';
  const press = p.onPress ?? (p.href ? () => openLink(p.href!) : undefined);
  const off = () => fn(p.disabled, false)() || fn(p.loading, false)();
  const on = fn(p.selected, false);
  const bg = { primary: col('primary'), secondary: col('buttonBg'), outline: 'transparent', ghost: 'transparent', destructive: col('error') }[kind];
  const fg = { primary: col('onPrimary'), secondary: col('buttonText'), outline: col('primary'), ghost: col('primary'), destructive: '#ffffff' }[kind];
  const border = { primary: 'transparent', secondary: col('buttonBorder'), outline: col('primary'), ghost: 'transparent', destructive: 'transparent' }[kind];
  // selected: the colors of the selection (a primary one the other way round)
  const pick = (normal: Color, selected: Color) => (p.selected === undefined ? normal : () => val(on() ? selected : normal));
  const primary = kind === 'primary';
  const small = p.size === 'small';
  return (
    <View
      testID={p.testID} href={webHref(p.href)}
      onPress={() => !off() && press?.()}
      style={{
        flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 10, borderWidth: 1,
        height: small ? 32 : p.size === 'large' ? 50 : 40, paddingHorizontal: small ? 12 : 18,
        backgroundColor: pick(bg, col(primary ? 'bg' : 'selected')), borderColor: pick(border, col('primary')), opacity: () => (off() ? 0.5 : 1),
        ...(p.block ? { alignSelf: 'stretch' } : null), ...p.style,
      }}
    >
      {p.icon && <Icon name={p.icon} size={small ? 16 : 18} color={pick(fg, col('primary'))} />}
      <Text testID={p.testID && `${p.testID}-title`} style={{ fontWeight: '600', fontSize: small ? 14 : p.size === 'large' ? 18 : 16, color: pick(fg, col('primary')) }}>{p.title}</Text>
    </View>
  );
};

/** selected: it stays pressed (a round background), in the color of the selection */
export const IconButton = (p: { name: MaybeSignal<IconName>; onPress?: () => void; size?: number; color?: Color; selected?: MaybeSignal<boolean>; testID?: string }) => {
  const size = (p.size ?? 22) + 16;
  const on = fn(p.selected, false);
  return (
    <View
      testID={p.testID} onPress={p.onPress}
      style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', ...(p.selected === undefined ? null : { backgroundColor: () => (on() ? theme().c.selected : 'transparent') }) }}
    >
      <Icon name={p.name} size={p.size} color={p.selected === undefined ? p.color : () => (on() ? theme().c.primary : val(p.color ?? theme().c.text))} />
    </View>
  );
};

export interface CardProps {
  /** a picture at the top: its url (coverHeight high, default 160), or anything (a Picture, a Carousel) */
  cover?: string | Child;
  coverHeight?: number;
  title?: Str;
  subtitle?: Str;
  /** left of the title: an Avatar or anything; or an icon in a circle */
  avatar?: Child;
  icon?: IconName;
  /** right of the title: a button, a tag, a menu */
  extra?: Child;
  /** at the bottom, on the right, under a line: buttons */
  actions?: Child;
  onPress?: () => void;
  /** of the card; bodyStyle: of what is in it (with a cover, a title or actions) */
  style?: Box;
  bodyStyle?: Box;
  testID?: string;
  children?: Child;
}
/**
 * A box of its own. With only children it is one box with padding; with a cover, a title or actions it has parts:
 * <Card cover={url} title='Lisbon' subtitle='3 days' avatar={<Avatar name='Ada' />} extra={<IconButton … />} actions={<Button … />}>text</Card>
 */
export const Card = (p: CardProps) => {
  const frame: Box = { backgroundColor: col('bgElevated'), borderRadius: 12, borderWidth: 1, borderColor: () => theme().c[theme().mode === 'dark' ? 'bgElevated' : 'separator'] };
  const parts = p.cover !== undefined || p.title !== undefined || p.subtitle !== undefined || p.avatar !== undefined || p.icon !== undefined || p.extra !== undefined || p.actions !== undefined;
  if (!parts) return <View testID={p.testID} onPress={p.onPress} style={{ ...frame, padding: 14, ...p.style }}>{p.children}</View>;
  const id = (part: string) => p.testID && `${p.testID}-${part}`;
  const header = p.title !== undefined || p.subtitle !== undefined || p.avatar !== undefined || p.icon !== undefined || p.extra !== undefined;
  const body = p.children !== undefined && p.children !== null;
  return (
    <View testID={p.testID} onPress={p.onPress} style={{ ...frame, overflow: 'hidden', ...p.style }}>
      {p.cover !== undefined &&
        (typeof p.cover === 'string'
          ? <Image testID={id('cover')} src={p.cover} resizeMode='cover' style={{ width: '100%', height: p.coverHeight ?? 160, backgroundColor: col('separator') }} />
          : <View testID={id('cover')}>{p.cover}</View>)}
      {header && (
        <View testID={id('header')} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingTop: 12, paddingBottom: body ? 8 : 12 }}>
          {p.avatar}
          {p.icon && (
            <View style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: col('primaryBg') }}>
              <Icon name={p.icon} size={20} color={col('primary')} />
            </View>
          )}
          <View style={{ flex: 1, gap: 2 }}>
            {p.title !== undefined && <Text testID={id('title')} numberOfLines={2} style={{ fontSize: 16, fontWeight: '600', color: col('text') }}>{p.title}</Text>}
            {p.subtitle !== undefined && <Text testID={id('subtitle')} numberOfLines={2} style={{ fontSize: 13, color: col('textSecondary') }}>{p.subtitle}</Text>}
          </View>
          {p.extra}
        </View>
      )}
      {body && <View testID={id('body')} style={{ padding: 14, paddingTop: header ? 0 : 14, ...p.bodyStyle }}>{p.children}</View>}
      {p.actions !== undefined && [
        !body && !header ? null : <Line />,
        <View testID={id('actions')} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', flexWrap: 'wrap', gap: 8, paddingHorizontal: 12, paddingVertical: 8 }}>{p.actions}</View>,
      ]}
    </View>
  );
};

/** a state shown as a dot: online (green), busy (red), away (orange), offline (grey) */
export type UserStatus = 'online' | 'busy' | 'away' | 'offline';
const statusColor = (s: UserStatus) => theme().c[s === 'online' ? 'success' : s === 'busy' ? 'error' : s === 'away' ? 'warning' : 'textTertiary'];

export interface BadgeProps {
  /** a number: over max (99) it is "99+"; 0 shows nothing unless showZero */
  count?: MaybeSignal<number>;
  max?: number;
  showZero?: boolean;
  /** a short text instead of a number ("new") */
  text?: Str;
  /** only a dot */
  dot?: MaybeSignal<boolean>;
  /** a dot in the color of a state, with a ring */
  status?: MaybeSignal<UserStatus>;
  /** the background (default the error color) */
  color?: Color;
  /** moves it from the top right corner of what it is on: [right, top] */
  offset?: [number, number];
  /** false hides it (a signal) */
  visible?: MaybeSignal<boolean>;
  style?: Box;
  testID?: string;
  /** what it sits on: the badge goes on its top right corner */
  children?: Child;
}
/**
 * A number, a short text, a dot or a state, by itself or on the top right corner of what is in it:
 * <Badge count={3}><Icon name={icons.bell} /></Badge>   <Badge dot />   <Badge status='online'><Avatar name='Ada' /></Badge>
 */
export const Badge = (p: BadgeProps) => {
  const label = () => {
    if (p.text !== undefined) return val(p.text);
    const n = val(p.count ?? 0);
    const max = p.max ?? 99;
    return n > max ? `${max}+` : String(n);
  };
  const shown = () => {
    if (p.visible !== undefined && !val(p.visible)) return false;
    if (p.status !== undefined || p.text !== undefined || (p.dot !== undefined && val(p.dot))) return true;
    // dot={false}: the count, as without it
    return val(p.count ?? 0) !== 0 || !!p.showZero;
  };
  const round = () => p.status !== undefined || (p.dot !== undefined && val(p.dot));
  const on = !!p.children;
  const [right, top] = p.offset ?? [0, 0];
  const mark = () =>
    shown() ? (
      <View
        testID={p.testID && `${p.testID}-badge`}
        style={{
          ...(round()
            ? { width: p.status !== undefined ? 12 : 8, height: p.status !== undefined ? 12 : 8, borderRadius: 6, borderWidth: p.status !== undefined ? 2 : 0, borderColor: col('bg') }
            : // as wide as its text: an absolute box on a small view may otherwise be narrower than it (and cut it)
              { minWidth: () => Math.max(18, Math.ceil(measureText(label(), '700 11px sans-serif').width) + 12), height: 18, borderRadius: 9, paddingHorizontal: 5 }),
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: () => (p.status !== undefined ? statusColor(val(p.status)) : val(p.color ?? theme().c.error)),
          ...(on ? { position: 'absolute', top: round() ? top : top - 6, right: round() ? right : right - 6 } : null),
          ...(on ? null : p.style),
        }}
      >
        {() => (round() ? null : <Text testID={p.testID && `${p.testID}-text`} style={{ flexShrink: 0, color: '#ffffff', fontSize: 11, fontWeight: '700' }}>{label}</Text>)}
      </View>
    ) : null;
  if (!on) return <>{mark}</>;
  return (
    <View testID={p.testID} style={{ alignSelf: 'flex-start', ...p.style }}>
      {p.children}
      {mark}
    </View>
  );
};

export interface AvatarProps {
  /** the initials are made from it, and the color with color='auto' */
  name?: Str;
  /** a picture (the initials while it loads, and if it fails) */
  src?: MaybeSignal<string | undefined>;
  /** an icon instead of the initials */
  icon?: IconName;
  /** sm 32, md 40 (default), lg 56, xl 72, or a number */
  size?: number | 'sm' | 'md' | 'lg' | 'xl';
  shape?: 'circle' | 'square';
  /** the background: a color, or 'auto' (one of 8 colors chosen by the name) */
  color?: Color | 'auto';
  textColor?: Color;
  /** a dot of a state at the bottom right */
  status?: MaybeSignal<UserStatus>;
  /** a ring of the background color (in a group) */
  ring?: boolean;
  onPress?: () => void;
  style?: Box;
  testID?: string;
}
const avatarSizes = { sm: 32, md: 40, lg: 56, xl: 72 };
const avatarColors = ['#e8590c', '#2f9e44', '#1971c2', '#9c36b5', '#c2255c', '#0c8599', '#f08c00', '#5f3dc4'];
export const avatarSize = (size: AvatarProps['size']) => (typeof size === 'number' ? size : avatarSizes[size ?? 'md']);
const nameColor = (name: string) => {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return avatarColors[h % avatarColors.length];
};

/** A person: a picture, the initials of the name, or an icon; round or square; with a dot of a state. */
export const Avatar = (p: AvatarProps) => {
  const size = avatarSize(p.size);
  const radius = p.shape === 'square' ? size * 0.22 : size / 2;
  const [failed, setFailed] = createSignal(false);
  const initials = () => (val(p.name ?? '') || '?').trim().split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
  const auto = p.color === 'auto';
  const bg = () => (auto ? nameColor(val(p.name ?? '')) : p.color ? val(p.color as Color) : theme().c.primaryBg);
  const fg = () => (p.textColor ? val(p.textColor) : auto ? '#ffffff' : theme().c.primary);
  const picture = () => {
    const src = val(p.src);
    return src && !failed() ? src : '';
  };
  const ring = p.ring ? 2 : 0;
  return (
    <View testID={p.testID} onPress={p.onPress} style={{ width: size + ring * 2, height: size + ring * 2, ...p.style }}>
      <View style={{ width: size + ring * 2, height: size + ring * 2, borderRadius: radius + ring, borderWidth: ring, borderColor: col('bg'), overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: bg }}>
        {p.icon ? <Icon name={p.icon} size={size * 0.55} color={fg} /> : <Text style={{ color: fg, fontSize: size * 0.4, fontWeight: '600' }}>{initials}</Text>}
        {() => (picture() ? <Image src={picture} resizeMode='cover' onError={() => setFailed(true)} style={{ position: 'absolute', left: 0, top: 0, width: size, height: size }} /> : null)}
      </View>
      {p.status !== undefined && (
        <View
          testID={p.testID && `${p.testID}-status`}
          style={{ position: 'absolute', right: ring + (p.shape === 'square' ? -2 : size * 0.02), bottom: ring + (p.shape === 'square' ? -2 : size * 0.02), width: Math.max(10, Math.round(size * 0.26)), height: Math.max(10, Math.round(size * 0.26)), borderRadius: Math.max(10, Math.round(size * 0.26)) / 2, borderWidth: 2, borderColor: col('bg'), backgroundColor: () => statusColor(val(p.status!)) }}
        />
      )}
    </View>
  );
};

/** Avatars over each other; after max of them, "+3". */
export const AvatarGroup = (p: { items: MaybeSignal<readonly AvatarProps[]>; max?: number; size?: AvatarProps['size']; shape?: AvatarProps['shape']; onMore?: () => void; style?: Box; testID?: string }) => {
  const size = avatarSize(p.size);
  const overlap = Math.round(size * 0.3);
  return (
    <View testID={p.testID} style={{ flexDirection: 'row', alignItems: 'center', ...p.style }}>
      {() => {
        const all = val(p.items);
        const max = p.max ?? 4;
        const shown = all.length > max ? all.slice(0, max - 1) : all;
        const more = all.length - shown.length;
        return (
          <>
            {shown.map((a, i) => <Avatar {...a} size={size} shape={p.shape} ring style={{ marginLeft: i ? -overlap : 0 }} />)}
            {more > 0 && (
              <View testID={p.testID && `${p.testID}-more`} onPress={p.onMore} style={{ marginLeft: shown.length ? -overlap : 0 }}>
                <View style={{ width: size + 4, height: size + 4, borderRadius: p.shape === 'square' ? size * 0.22 + 2 : (size + 4) / 2, borderWidth: 2, borderColor: col('bg'), alignItems: 'center', justifyContent: 'center', backgroundColor: col('separator') }}>
                  <Text testID={p.testID && `${p.testID}-more-text`} style={{ color: col('textSecondary'), fontSize: size * 0.34, fontWeight: '600' }}>{`+${more}`}</Text>
                </View>
              </View>
            )}
          </>
        );
      }}
    </View>
  );
};

export const EmptyView = (p: { icon?: IconName; title?: Str; action?: Str; onAction?: () => void }) => (
  <View style={{ alignItems: 'center', justifyContent: 'center', padding: 32, gap: 10 }}>
    <Icon name={p.icon || icons.info} size={42} color={col('textTertiary')} />
    <Text style={{ fontSize: 17, fontWeight: '600', color: col('textSecondary'), textAlign: 'center' }}>{p.title ?? (() => t('ln.empty', 'Nothing here'))}</Text>
    {p.action && <Button title={p.action} kind='primary' size='small' onPress={p.onAction} />}
  </View>
);

/** how many dashes of dash px with gap px between them fit in length px */
export const dashCount = (length: number, dash: number, gap: number) => Math.max(0, Math.floor((length + gap) / (dash + gap)));

/** A thin line across; vertical: as high as the row it is in; dashed: of short dashes. */
export const Line = (p: { vertical?: boolean; dashed?: boolean; color?: Color; thickness?: number; style?: Box; testID?: string }) => {
  const size = p.thickness ?? 1;
  const color = p.color ?? col('separator');
  const v = !!p.vertical;
  const box: Box = v ? { width: size, alignSelf: 'stretch' } : { height: size };
  if (!p.dashed) return <View testID={p.testID} style={{ ...box, backgroundColor: color, ...p.style }} />;
  const [length, setLength] = createSignal(0);
  const dash = 4 + size;
  const gap = 3 + size;
  return (
    <View testID={p.testID} onLayout={(l) => setLength(v ? l.height : l.width)} style={{ ...box, flexDirection: v ? 'column' : 'row', justifyContent: 'space-between', overflow: 'hidden', ...p.style }}>
      {() => Array.from({ length: dashCount(length(), dash, gap) }, () => <View style={{ [v ? 'height' : 'width']: dash, [v ? 'width' : 'height']: size, backgroundColor: color }} />)}
    </View>
  );
};

// a mini program: the header is the row of the capsule (windowInfo().bar), its right side left of the capsule
const bar = () => windowInfo().bar;
export const Header = (p: { title?: Str; onBack?: () => void; left?: Child; right?: Child }) => (
  <View style={{ backgroundColor: col('header'), paddingTop: () => bar()?.top ?? insets().top }}>
    <View style={{ height: () => bar()?.height ?? 48, flexDirection: 'row', alignItems: 'center', paddingLeft: 8, paddingRight: () => (bar() ? bar()!.right + 4 : 8) }}>
      <View style={{ width: () => (bar() ? 'auto' : 80), minWidth: () => (bar() ? 44 : 0), flexDirection: 'row', alignItems: 'center' }}>
        {p.onBack && <IconButton name={icons.chevronLeft} size={24} color={col('headerText')} onPress={p.onBack} testID='header-back' />}
        {p.left}
      </View>
      <Text numberOfLines={1} style={{ flex: 1, textAlign: 'center', fontSize: 17, fontWeight: '600', color: col('headerText') }}>{p.title || ''}</Text>
      <View style={{ width: () => (bar() ? 'auto' : 80), minWidth: () => (bar() ? 44 : 0), flexDirection: 'row', justifyContent: 'flex-end' }}>{p.right}</View>
    </View>
    <Line />
  </View>
);

/** Page: background, header, scrolling body with a centred column on wide windows. */
export const Screen = (p: {
  title?: Str; onBack?: () => void; header?: Child; right?: Child; padded?: boolean; grouped?: boolean; refreshing?: MaybeSignal<boolean>; onRefresh?: () => void; testID?: string; children?: Child;
}) => (
  <View testID={p.testID} style={{ flex: 1, backgroundColor: col(p.grouped ? 'bgSecondary' : 'bg') }}>
    {p.header ?? <Header title={p.title} onBack={p.onBack} right={p.right} />}
    <KeyboardScrollView style={{ flex: 1 }} refreshing={p.refreshing} onRefresh={p.onRefresh}>
      <View style={{ width: '100%', maxWidth: 960, alignSelf: 'center', padding: p.padded ? 16 : 0, paddingBottom: () => (p.padded ? 16 : 0) + insets().bottom + 8 }}>
        {p.children}
      </View>
    </KeyboardScrollView>
  </View>
);

const flat = (child: Child): Child[] => (Array.isArray(child) ? child.flatMap(flat) : child === null || child === undefined || typeof child === 'boolean' ? [] : [child]);

export const Section = (p: { title?: Str; children?: Child }) => (
  <View style={{ marginTop: 18, marginHorizontal: 16 }}>
    {p.title && <Text style={{ fontSize: 13, color: col('textSecondary'), marginLeft: 16, marginBottom: 6 }}>{() => val(p.title!).toUpperCase()}</Text>}
    <View style={{ backgroundColor: col('bgElevated'), borderRadius: 12, overflow: 'hidden' }}>
      {flat(p.children).map((child, i) => [i > 0 && <Line style={{ marginLeft: 16 }} />, child])}
    </View>
  </View>
);

/** href: a link (a list of links: Rows with href in a Section; on the web <a href>); a press is onPress, or openLink */
export const Row = (p: {
  label: Str; value?: Str; icon?: MaybeSignal<IconName>; iconColor?: string; right?: Child; onPress?: () => void; href?: string; chevron?: boolean; destructive?: boolean; testID?: string; children?: Child;
}) => (
  <View
    testID={p.testID} href={webHref(p.href)} onPress={p.onPress ?? (p.href ? () => openLink(p.href!) : undefined)}
    style={{ minHeight: 44, paddingHorizontal: 16, paddingVertical: 8, justifyContent: 'center' }}
  >
    <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 28, gap: 12 }}>
      {p.icon && (
        <View style={{ width: 29, height: 29, borderRadius: 7, alignItems: 'center', justifyContent: 'center', backgroundColor: p.iconColor || col('primary') }}>
          <Icon name={p.icon} size={17} color='#ffffff' />
        </View>
      )}
      <Text numberOfLines={2} style={{ flex: 1, fontSize: 17, color: col(p.destructive ? 'error' : 'text') }}>{p.label}</Text>
      {p.value !== undefined && (
        <Text numberOfLines={1} testID={p.testID && `${p.testID}-value`} style={{ fontSize: 17, color: col('textSecondary') }}>{p.value}</Text>
      )}
      {p.right}
      {(p.chevron ?? ((!!p.onPress || !!p.href) && !p.destructive)) && <Icon name={icons.chevronRight} size={16} color={col('textTertiary')} />}
    </View>
    {p.children}
  </View>
);

export type ErrorText = MaybeSignal<string | null | undefined>;

/** A label above a control, an error or a hint below it. */
export const Field = (p: { label?: Str; error?: ErrorText; hint?: Str; style?: StyleProp<ViewStyle>; testID?: string; children?: Child }) => (
  <View style={[{ gap: 6 }, p.style as Box]}>
    {p.label && <Text style={{ fontSize: 14, fontWeight: '500', color: col('textSecondary') }}>{p.label}</Text>}
    {p.children}
    {() => {
      const error = val(p.error);
      const text = error || val(p.hint);
      return text ? <Text testID={error && p.testID ? `${p.testID}-error` : undefined} style={{ fontSize: 12, color: col(error ? 'error' : 'textTertiary') }}>{text}</Text> : null;
    }}
  </View>
);

const [focusedField, setFocusedField] = createSignal<Handle | null>(null);

/** The frame of an input. */
export const InputBox = (p: { focused?: MaybeSignal<boolean>; error?: ErrorText; disabled?: MaybeSignal<boolean>; onPress?: () => void; style?: Box; testID?: string; children?: Child }) => {
  let own: Handle;
  createEffect(() => {
    if (!val(p.focused)) return;
    setFocusedField(own);
    onCleanup(() => setFocusedField((f) => (f === own ? null : f)));
  });
  return (
    <View
      ref={(h) => (own = h)} testID={p.testID} onPress={p.onPress}
      style={{
        flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 40, borderRadius: 10, borderWidth: 1, paddingHorizontal: 10, backgroundColor: col('inputBg'),
        borderColor: () => theme().c[val(p.error) ? 'error' : val(p.focused) ? 'inputBorderFocus' : 'inputBorder'], opacity: () => (val(p.disabled) ? 0.5 : 1), ...p.style,
      }}
    >
      {p.children}
    </View>
  );
};

/** Scrolls the field that has the focus out from under the keyboard. The space for the keyboard is insets().bottom, below the content. */
export const KeyboardScrollView = (p: ScrollViewProps) => {
  let scroll: Handle;
  let y = 0;
  createEffect(() => {
    const field = focusedField();
    const free = windowInfo().height - insets().bottom;
    if (!field || insets().bottom < 100) return;
    // after the layout with the new inset
    const timer = setTimeout(() => {
      const m = field.measure();
      const below = m.pageY + m.height + 16 - free;
      if (below > 0) scroll.scrollTo({ y: y + below });
    }, 60);
    onCleanup(() => clearTimeout(timer));
  });
  return (
    <ScrollView
      {...p} ref={(h) => ((scroll = h), p.ref?.(h))}
      onScroll={(s) => {
        y = s.y;
        p.onScroll?.(s);
      }}
    />
  );
};

/** How many lines a text takes in a box width px wide, its words wrapped as a text area does: the height of one that grows. */
export const textRows = (text: string, width: number, measure: (s: string) => number) => {
  if (width <= 0) return Math.max(1, text.split('\n').length);
  let rows = 0;
  for (const line of text.split('\n')) {
    rows++;
    let x = 0;
    for (const word of line.match(/\s+|[^\s]+/g) || []) {
      const w = measure(word);
      if (/^\s/.test(word) || x + w <= width) x += w;
      // on a new line; longer than a line: in pieces
      else if (w <= width) (rows++, (x = w));
      else
        for (const ch of word) {
          const c = measure(ch);
          if (x + c > width && x > 0) (rows++, (x = c));
          else x += c;
        }
    }
  }
  return rows;
};

/** a text before or after the input ('https://', 'kg'), or anything (a little menu) */
const affix = (a: string | Child, testID?: string) =>
  typeof a === 'string' ? <Text testID={testID} numberOfLines={1} style={{ fontSize: 15, color: col('textSecondary') }}>{a}</Text> : a;

/**
 * An input with a label, an error or a hint, an icon, a text or anything before (prefix) and after it (suffix, right).
 * multiline: a text area that grows with its text from minRows (default 2) to maxRows (default 8) lines (the height
 * comes from onContentSize of the platform; until then it is estimated with textRows). floating: the label is in the
 * field (where the text goes) while it is empty and has no focus, and moves up onto its border when it has (the
 * placeholder is shown then). showError: false, an error only colors the field (and its label), without its text below it
 * (default true).
 */
export const TextField = (
  p: TextInputProps & {
    label?: Str; floating?: boolean; error?: ErrorText; showError?: MaybeSignal<boolean>; hint?: Str; icon?: IconName; clearable?: boolean; right?: Child; prefix?: string | Child; suffix?: string | Child; minRows?: number; maxRows?: number;
    containerStyle?: StyleProp<ViewStyle>;
  }
) => {
  const { label, floating, error, showError, hint, icon, clearable, right, prefix, suffix, minRows, maxRows, containerStyle, style, ...input } = p;
  const [focused, setFocused] = createSignal(false);
  const own = (style && typeof style === 'object' && !Array.isArray(style) ? style : {}) as Style<TextStyle>;
  const fontSize = typeof own.fontSize === 'number' ? own.fontSize : 16;
  // a text area: as high as its lines (the text is followed also without value, by onChangeText)
  const [text, setText] = createSignal(untrack(() => val(p.value) ?? ''));
  const [width, setWidth] = createSignal(0);
  if (p.multiline && p.value !== undefined) createEffect(() => setText(val(p.value) ?? ''));
  const line = Math.round(fontSize * 1.3);
  const font = `${fontSize}px sans-serif`;
  const measure = (s: string) => measureText(s, font).width;
  const min = Math.max(1, minRows ?? 2);
  const max = Math.max(min, maxRows ?? 8);
  const rows = () => Math.min(max, Math.max(min, textRows(text(), width() - 8, measure)));
  // the height its text needs, from the platform (onContentSize); the estimate of the lines until it has said it
  const [content, setContent] = createSignal(0);
  const height = () => (content() > 0 ? Math.min(max * line + 4, Math.max(min * line + 4, Math.ceil(content()))) : rows() * line + 4);
  // a floating label: k goes from 0 (in the field) to 1 (on the border)
  const floats = !!(floating && label);
  const filled = () => (p.value !== undefined ? !!val(p.value) : !!text());
  const up = () => focused() || filled() || prefix !== undefined;
  const k = floats ? createMotion(untrack(up) ? 1 : 0) : null;
  if (k) createEffect(() => k.to(up() ? 1 : 0, { duration: 160 }));
  const [boxHeight, setBoxHeight] = createSignal(46);
  const mix = (a: number, b: number) => a + (b - a) * k!();
  const small = 12;
  // the border is a view of its own under the label: the border of a view is drawn over its children on macOS and iOS
  const outline = floats && (
    <View
      pointerEvents='none' testID={p.testID && `${p.testID}-box`}
      style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, borderRadius: 10, borderWidth: 1, borderColor: () => theme().c[val(error) ? 'error' : focused() ? 'inputBorderFocus' : 'inputBorder'] }}
    />
  );
  // the height of the label as it is (its line height is the font's: measured), for its middle on the border
  const [labelHeight, setLabelHeight] = createSignal(0);
  const labelTop = () => {
    const h = labelHeight() || mix(fontSize, small) * 1.25;
    return mix(p.multiline ? 8 + (line - h) / 2 : (boxHeight() - h) / 2, 0.5 - h / 2);
  };
  const floatingLabel = floats && (
    <View pointerEvents='none' onLayout={(l) => setBoxHeight(l.height)} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}>
      <View onLayout={(l) => setLabelHeight(l.height)} style={{ position: 'absolute', paddingHorizontal: 4, left: () => mix(7 + (icon ? 26 : 0), 7), top: labelTop }}>
        {/* the border behind the label is hidden by a line of the color of the field: where the border is (its top, 1 high), whatever the font */}
        <View style={{ position: 'absolute', left: 0, right: 0, top: () => -labelTop() - 1.5, height: 4, backgroundColor: col('inputBg'), opacity: () => k!() }} />
        <Text
          testID={p.testID && `${p.testID}-label`} numberOfLines={1}
          style={{ fontSize: () => mix(fontSize, small), color: () => theme().c[val(error) ? 'error' : focused() ? 'inputBorderFocus' : up() ? 'textSecondary' : 'textTertiary'] }}
        >
          {label}
        </Text>
      </View>
    </View>
  );
  return (
    <Field label={floats ? undefined : label} error={() => (val(showError) ?? true ? val(error) : undefined)} hint={hint} style={containerStyle} testID={p.testID}>
      <InputBox
        focused={focused} error={error}
        style={{ ...(p.multiline ? { alignItems: 'flex-start', paddingVertical: 8 } : null), ...(floats ? { minHeight: 46, marginTop: 6, borderWidth: 0, paddingHorizontal: 11 } : null) }}
      >
        {icon && <Icon name={icon} size={18} color={col('textTertiary')} />}
        {prefix !== undefined && affix(prefix, p.testID && `${p.testID}-prefix`)}
        <TextInput
          placeholderColor={col('textTertiary')} {...input} bare
          placeholder={floats ? () => (focused() ? val(input.placeholder ?? '') : '') : input.placeholder}
          onChangeText={(v) => (p.value === undefined && setText(v), p.onChangeText?.(v))}
          onLayout={p.multiline ? (l) => (setWidth(l.width), p.onLayout?.(l)) : p.onLayout}
          onContentSize={p.multiline ? (c) => (setContent(c.height), p.onContentSize?.(c)) : p.onContentSize}
          style={{ flex: 1, fontSize, color: col('inputText'), backgroundColor: col('inputBg'), ...(p.multiline ? { height } : null), ...(style as Style<TextStyle>) }}
          onFocus={() => (setFocused(true), p.onFocus?.())} onBlur={() => (setFocused(false), p.onBlur?.())}
        />
        {clearable && (() => (val(p.value) ? <View testID={p.testID && `${p.testID}-clear`} onPress={() => p.onChangeText?.('')} style={{ padding: 4 }}><Icon name={icons.x} size={16} color={col('textTertiary')} /></View> : null))}
        {suffix !== undefined && affix(suffix, p.testID && `${p.testID}-suffix`)}
        {right}
        {/* after the input: over its background */}
        {outline}
        {floatingLabel}
      </InputBox>
    </Field>
  );
};

/** Pages to swipe, with dots. */
export const Pager = (p: { pages: Child[]; height: number; testID?: string }) => {
  const [page, setPage] = createSignal(0);
  return (
    <View>
      <ScrollView horizontal paging page={page} onPage={setPage} testID={p.testID} style={{ height: p.height }}>
        {p.pages.map((child, i) => <View testID={p.testID && `${p.testID}-page-${i}`} style={{ width: '100%', height: '100%' }}>{child}</View>)}
      </ScrollView>
      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 6, paddingTop: 8 }}>
        {p.pages.map((_, i) => (
          <View testID={p.testID && `${p.testID}-dot-${i}`} onPress={() => setPage(i)} style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: () => theme().c[page() === i ? 'primary' : 'border'] }} />
        ))}
      </View>
    </View>
  );
};

export type { ThemeColors };
