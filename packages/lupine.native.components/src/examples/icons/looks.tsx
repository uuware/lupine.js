import { Child, createSignal, View } from 'lupine.native.core';
import { col, Icon, IconStack } from '../../index';
import type { IconDef, IconLayer, IconProps } from '../../index';

// The icon picked in the browser and the look picked among the examples of the page: the panel at the top shows the
// icon in that look, and copies its code (the same props, ready to paste).

/** a look: how it shows an icon, and its code for an icon (name: the code of the icon, icons.xxx) */
export interface Look {
  show: (icon: IconDef, extra?: Partial<IconProps>) => Child;
  code: (name: string) => string;
}

export const [pickedIcon, setPickedIcon] = createSignal('');
export const [pickedLook, setPickedLook] = createSignal<Look | null>(null);

/** a color of the theme that knows its code (col('primary') in the code that is copied) */
export const c = (name: Parameters<typeof col>[0]) => Object.assign(col(name), { code: `col('${name}')` });

const literal = (v: unknown): string =>
  typeof v === 'function' && (v as { code?: string }).code
    ? (v as unknown as { code: string }).code
    : Array.isArray(v)
    ? `[${v.map(literal).join(', ')}]`
    : typeof v === 'string'
    ? `'${v}'`
    : String(v);
/** the props as JSX: size='md' fill frameColor={col('success')} */
export const attrs = (props: { [key: string]: unknown }) =>
  Object.entries(props)
    .map(([k, v]) => (v === true ? k : typeof v === 'string' ? `${k}='${v}'` : `${k}={${literal(v)}}`))
    .join(' ');

/** an Icon with these props */
export const iconLook = (props: Partial<IconProps>): Look => ({
  show: (icon, extra) => <Icon name={icon} {...props} {...extra} />,
  code: (name) => `<Icon name={${name}} ${attrs(props as { [key: string]: unknown })} />`,
});

/** an IconStack: the layers with the icon (the layer that the icon goes into: its name is null) */
export const stackLook = (size: IconProps['size'], layers: (Omit<IconLayer, 'name'> & { name: IconDef | null; code?: string })[]): Look => ({
  show: (icon, extra) => <IconStack size={size} testID={extra?.testID} layers={layers.map(({ code: _, ...l }) => ({ ...l, name: l.name ?? icon }) as IconLayer)} />,
  code: (name) => {
    const layer = ({ name: n, code, ...rest }: (typeof layers)[number]) =>
      `{ ${[`name: ${n ? code : name}`, ...Object.entries(rest).map(([k, v]) => `${k}: ${literal(v)}`)].join(', ')} }`;
    return `<IconStack size='${size}' layers={[${layers.map(layer).join(', ')}]} />`;
  },
});

/** an example of a look: press it, and the panel shows the picked icon so */
export const Pick = (p: { look: Look; icon: IconDef; testID?: string; extra?: Partial<IconProps> }) => (
  <View
    testID={p.testID && `look-${p.testID}`} onPress={() => setPickedLook(p.look)}
    style={{ padding: 4, borderRadius: 8, borderWidth: 2, borderColor: () => (pickedLook() === p.look ? col('primary')() : 'transparent') }}
  >
    {p.look.show(p.icon, { ...p.extra, ...(p.testID ? { testID: p.testID } : {}) })}
  </View>
);
