import { iconData, IconDef } from 'lupine.core';

const Svg = 'svg' as any;
const Path = 'path' as any;

/**
 * An icon of lupine.core/icons (24 x 24, strokes), or the app's own ({ name: path data }), the same as in native apps:
 *   import * as icons from 'lupine.core/icons';   <Icon name={icons.close} onClick={...} />
 * 1em and the color of the text by default, as a font icon was. A page has only the icons that it uses.
 */
export const Icon = ({ name, size, fill, class: className, style, ...rest }: { name: IconDef; size?: number | string; fill?: boolean; class?: string | (() => string); style?: any; [prop: string]: any }) => {
  const s = size === undefined ? '1em' : typeof size === 'number' ? `${size}px` : size;
  const cls = typeof className === 'function' ? () => `ln-icon ${className()}` : className ? `ln-icon ${className}` : 'ln-icon';
  return (
    <Svg
      class={cls}
      width={s}
      height={s}
      viewBox='0 0 24 24'
      fill={fill ? 'currentColor' : 'none'}
      stroke='currentColor'
      stroke-width='2'
      stroke-linecap='round'
      stroke-linejoin='round'
      aria-hidden={rest.title ? undefined : 'true'}
      style={{ verticalAlign: '-0.125em', flexShrink: 0, ...style }}
      {...rest}
    >
      <Path d={iconData(name)} />
    </Svg>
  );
};
