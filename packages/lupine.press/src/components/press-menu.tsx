import { onCleanup, onMount, sanitizeSvgContent } from 'lupine.core';
import { CssProps } from 'lupine.web';

export type PressMenuItem = { text: string; indent?: number; bold?: boolean; disabled?: boolean };

/** an svg of the site (as imported: markup, or a data: url of it) */
export const PressSvg = ({ svg, class: className }: { svg: string; class?: string }) => {
  let content = svg || '';
  if (content.startsWith('data:image/svg+xml,'))
    content = decodeURIComponent(content.slice('data:image/svg+xml,'.length));
  else if (content.includes('%') && content.includes('<svg')) content = decodeURIComponent(content);
  return (
    <span class={['press-svg', className || ''].join(' ')} dangerouslySetInnerHTML={sanitizeSvgContent(content)}></span>
  );
};

const css: CssProps = {
  position: 'relative',
  display: 'inline-flex',
  '.press-menu-button': {
    display: 'flex',
    alignItems: 'center',
    gap: '4px',
    padding: '4px 6px',
    border: 'none',
    background: 'none',
    color: 'inherit',
    font: 'inherit',
    cursor: 'pointer',
  },
  '.press-svg': { display: 'inline-flex', width: '20px', height: '20px' },
  '.press-svg svg': { width: '100%', height: '100%' },
  '.press-menu-list': {
    display: 'none',
    position: 'absolute',
    top: '100%',
    zIndex: 'var(--layer-menu)',
    minWidth: '160px',
    width: 'max-content',
    maxWidth: '80vw',
    overflowY: 'auto',
    padding: '4px 0',
    borderRadius: '8px',
    border: '1px solid var(--press-border-color)',
    backgroundColor: 'var(--primary-bg-color)',
    boxShadow: '0 4px 16px rgba(0, 0, 0, 0.15)',
  },
  '&.open .press-menu-list': { display: 'block' },
  '&.left .press-menu-list': { left: '0' },
  '&.right .press-menu-list': { right: '0' },
  '.press-menu-item': {
    display: 'block',
    width: '100%',
    padding: '6px 14px',
    border: 'none',
    background: 'none',
    color: 'inherit',
    font: 'inherit',
    textAlign: 'left',
    cursor: 'pointer',
    whiteSpace: 'nowrap',
  },
  '.press-menu-item:hover': { color: 'var(--press-brand-color)' },
  '.press-menu-item.bold': { fontWeight: 'bold' },
  '.press-menu-item.selected': { color: 'var(--press-brand-color)' },
  '.press-menu-item:disabled': { cursor: 'default', color: 'inherit', opacity: '0.7' },
};

/** A button that opens a list (the language, the theme, the pages and the headings on a phone): onSelect gets the item. */
export const PressMenu = (props: {
  items: PressMenuItem[];
  onSelect: (item: PressMenuItem, index: number) => void;
  /** svg markup of the button */
  icon?: string;
  label?: string;
  title?: string;
  /** the item shown as chosen */
  selected?: string;
  align?: 'left' | 'right';
  maxHeight?: string;
  className?: string;
}) => {
  let root: HTMLElement | undefined;
  const close = () => root?.classList.remove('open');
  onMount(() => {
    const outside = (e: Event) => root && !root.contains(e.target as Node) && close();
    const key = (e: KeyboardEvent) => e.key === 'Escape' && close();
    document.addEventListener('click', outside);
    document.addEventListener('keydown', key);
    onCleanup(() => {
      document.removeEventListener('click', outside);
      document.removeEventListener('keydown', key);
    });
  });
  return (
    <div
      ref={(el: HTMLElement) => (root = el)}
      css={css}
      class={['press-menu', props.align || 'right', props.className || ''].join(' ')}
    >
      <button
        type='button'
        class='press-menu-button'
        title={props.title || props.label || ''}
        onClick={() => root?.classList.toggle('open')}
      >
        {props.icon && <PressSvg svg={props.icon} />}
        {props.label && <span>{props.label}</span>}
      </button>
      <div class='press-menu-list' style={{ maxHeight: props.maxHeight || '60vh' }}>
        {props.items.map((item, index) => (
          <button
            type='button'
            class={['press-menu-item', item.bold ? 'bold' : '', item.text === props.selected ? 'selected' : ''].join(
              ' '
            )}
            style={{ paddingLeft: `${14 + (item.indent || 0) * 12}px` }}
            disabled={item.disabled || false}
            onClick={() => {
              close();
              props.onSelect(item, index);
            }}
          >
            {item.text}
          </button>
        ))}
      </div>
    </div>
  );
};
