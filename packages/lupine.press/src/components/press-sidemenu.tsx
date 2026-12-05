import { createSignal, onMount } from 'lupine.core';
import { CssProps } from 'lupine.web';
import { pressLoad, pressProcessUrl } from '../services/press-load';

export const PressSidemenu = (props: { sidebar: any[] }) => {
  const [current, setCurrent] = createSignal('');
  const items = new Map<string, HTMLElement>();
  const css: CssProps = {
    width: '100%',
    padding: '0 8px 8px',
    height: 'max-content',
    // overflowY: 'auto',
    '.&-item': {
      marginBottom: '0.5rem',
      display: 'block',
      color: 'var(--text-color)',
      textDecoration: 'none',
      '&:hover': {
        color: 'var(--primary-accent-color)',
      },
      transition: 'color 0.2s',
    },
    '.&-item.active': {
      color: 'var(--primary-accent-color)',
      fontWeight: 'bold',
    },
    '.&-group-title': {
      fontWeight: 'bold',
      marginTop: '0.5rem',
      marginBottom: '0.5rem',
      fontSize: '15px',
      // color: 'var(--secondary-color)',
      '&.group-level-0': {
        marginTop: '1.5rem',
        fontSize: '19px',
      },
      '&.group-level-1': {
        marginTop: '0.75rem',
        fontSize: '17px',
      },
    },
  };

  const isActive = (link: string) => !!link && current().endsWith(link);
  const highlight = (link: string) => {
    setCurrent(link);
    items.forEach((el, itemLink) => isActive(itemLink) && el.scrollIntoView({ behavior: 'smooth', block: 'nearest' }));
  };
  onMount(() => highlight(window.location.href));

  // Expecting props.sidebar to be already flattened by parent
  const flatList = props.sidebar || [];
  const basePadding = 1; // rem

  return (
    <aside css={css}>
      {flatList.map((item, index) => {
        const style = { paddingLeft: `${item.level * basePadding}rem` };

        if (item.type === 'group') {
          return (
            <div class={'&-group-title' + (' group-level-' + item.level)} style={style} key={index}>
              {item.text}
            </div>
          );
        } else {
          const target = pressProcessUrl(item.link);
          return (
            <a
              ref={(el) => items.set(target, el)}
              class={() => `&-item ${isActive(target) ? 'active' : ''}`}
              style={style}
              href='javascript:void(0)'
              onClick={() => {
                highlight(target);
                pressLoad(target);
                return false;
              }}
              key={index}
            >
              {item.text}
            </a>
          );
        }
      })}
    </aside>
  );
};
