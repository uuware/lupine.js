import {
  Child,
  Handle,
  Icon as PathIcon,
  insets,
  MaybeSignal,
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
import { Accessor, createEffect, createSignal, MediaQueryMaxWidth, onCleanup } from 'lupine.core';
import { t } from './i18n';
import { iconPath, IconName } from './icons';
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

export const Icon = (p: { name: MaybeSignal<IconName>; size?: number; color?: Color; fill?: MaybeSignal<boolean>; style?: Box }) => (
  <PathIcon path={() => iconPath(val(p.name))} fill={p.fill} style={{ width: p.size ?? 22, height: p.size ?? 22, color: p.color ?? col('text'), ...p.style }} />
);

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

export const Card = (p: { onPress?: () => void; style?: Box; testID?: string; children?: Child }) => (
  <View
    testID={p.testID}
    onPress={p.onPress}
    style={{ backgroundColor: col('bgElevated'), borderRadius: 12, padding: 14, borderWidth: 1, borderColor: () => theme().c[theme().mode === 'dark' ? 'bgElevated' : 'separator'], ...p.style }}
  >
    {p.children}
  </View>
);

export const Badge = (p: { count: MaybeSignal<number>; style?: Box }) => (
  <View style={{ minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 5, alignItems: 'center', justifyContent: 'center', backgroundColor: col('error'), ...p.style }}>
    <Text style={{ color: '#ffffff', fontSize: 11, fontWeight: '700' }}>{() => (val(p.count) > 99 ? '99+' : String(val(p.count)))}</Text>
  </View>
);

export const Avatar = (p: { name: Str; size?: number }) => {
  const size = p.size ?? 40;
  const initials = () => (val(p.name) || '?').trim().split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: col('primaryBg') }}>
      <Text style={{ color: col('primary'), fontSize: size * 0.4, fontWeight: '600' }}>{initials}</Text>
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

export const Line = (p: { style?: Box }) => <View style={{ height: 1, backgroundColor: col('separator'), ...p.style }} />;

export const Header = (p: { title?: Str; onBack?: () => void; left?: Child; right?: Child }) => (
  <View style={{ backgroundColor: col('header'), paddingTop: () => insets().top }}>
    <View style={{ height: 48, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8 }}>
      <View style={{ width: 80, flexDirection: 'row', alignItems: 'center' }}>
        {p.onBack && <IconButton name={icons.back} size={24} color={col('headerText')} onPress={p.onBack} testID='header-back' />}
        {p.left}
      </View>
      <Text numberOfLines={1} style={{ flex: 1, textAlign: 'center', fontSize: 17, fontWeight: '600', color: col('headerText') }}>{p.title || ''}</Text>
      <View style={{ width: 80, flexDirection: 'row', justifyContent: 'flex-end' }}>{p.right}</View>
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

export const TextField = (
  p: TextInputProps & { label?: Str; error?: ErrorText; hint?: Str; icon?: IconName; clearable?: boolean; right?: Child; containerStyle?: StyleProp<ViewStyle> }
) => {
  const { label, error, hint, icon, clearable, right, containerStyle, style, ...input } = p;
  const [focused, setFocused] = createSignal(false);
  return (
    <Field label={label} error={error} hint={hint} style={containerStyle} testID={p.testID}>
      <InputBox focused={focused} error={error}>
        {icon && <Icon name={icon} size={18} color={col('textTertiary')} />}
        <TextInput
          placeholderColor={col('textTertiary')} {...input} bare style={{ flex: 1, fontSize: 16, color: col('inputText'), backgroundColor: col('inputBg'), ...(style as Style<TextStyle>) }}
          onFocus={() => (setFocused(true), p.onFocus?.())} onBlur={() => (setFocused(false), p.onBlur?.())}
        />
        {clearable && (() => (val(p.value) ? <View testID={p.testID && `${p.testID}-clear`} onPress={() => p.onChangeText?.('')} style={{ padding: 4 }}><Icon name={icons.close} size={16} color={col('textTertiary')} /></View> : null))}
        {right}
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
