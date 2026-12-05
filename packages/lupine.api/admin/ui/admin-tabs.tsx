import { createMemo, createSignal } from 'lupine.core';
import { bindGlobalStyle, CssProps, For, Show, VNode } from 'lupine.web';

type Tab = { title: string; setTitle: (title: string) => void; text: () => string; page: VNode<any>; menuId: string };

const css: CssProps = {
  display: 'flex',
  flexDirection: 'column',
  height: '100%',
  minHeight: '0',
  '> .adm-tabs-bar': {
    display: 'flex',
    gap: '4px',
    flexShrink: '0',
    padding: '8px 12px 0',
    overflowX: 'auto',
    scrollbarWidth: 'thin',
    '> .tab': {
      display: 'flex',
      alignItems: 'center',
      gap: '4px',
      padding: '4px 6px 4px 12px',
      borderRadius: '8px',
      cursor: 'pointer',
      whiteSpace: 'nowrap',
      fontSize: '13px',
      color: 'var(--adm-muted)',
      border: '1px solid transparent',
    },
    '> .tab:hover': { backgroundColor: 'var(--adm-hover)' },
    '> .tab.active': {
      color: 'var(--primary-color)',
      backgroundColor: 'var(--primary-bg-color)',
      border: '1px solid var(--adm-line)',
    },
    '> .tab > .x': { width: '18px', lineHeight: '18px', textAlign: 'center', borderRadius: '50%', fontSize: '15px' },
    '> .tab > .x:hover': { color: '#fff', backgroundColor: 'var(--error-color)' },
  },
  '> .adm-tabs-pages': { flex: '1', minHeight: '0', position: 'relative' },
  '> .adm-tabs-pages > .page': { display: 'none', position: 'absolute', inset: '0', overflow: 'auto', padding: '12px' },
  '> .adm-tabs-pages > .page.active': { display: 'block' },
};

export type AdminTabsHook = {
  updateTitle?: (index: number, title: string) => void;
  updateIndex?: (index: number) => void;
  newPage?: (title: string, page: VNode<any>, index?: number) => Promise<void>;
  removePage?: (index: number) => void;
  /** set from outside: called when the active tab changes */
  indexChanged?: (index: number) => void;
  getIndex?: () => number;
  getCount?: () => number;
  findAndActivate?: (title: string) => boolean;
  /** set while the code of a menu item runs: the tab that it opens belongs to the item */
  openingMenuId?: string;
};

/** The open pages of the admin, controlled with the hook (all pages stay alive). */
export const AdminTabs = (props: { hook: AdminTabsHook; onActive: (menuId: string) => void; fallback?: any }) => {
  bindGlobalStyle('adm-tabs', css);
  const { hook } = props;
  const [tabs, setTabs] = createSignal<Tab[]>([]);
  const [active, setActive] = createSignal<Tab | null>(null);
  const empty = createMemo(() => !tabs().length);

  let bar: HTMLElement | undefined;

  const activate = (tab: Tab | null) => {
    setActive(tab);
    props.onActive(tab?.menuId || '');
    setTimeout(() => bar?.querySelector('.tab.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }), 50);
    if (tab) hook.indexChanged?.(tabs().indexOf(tab));
  };
  const close = (tab: Tab) => {
    const index = tabs().indexOf(tab);
    const rest = tabs().filter((t) => t !== tab);
    setTabs(rest);
    if (active() === tab) activate(rest[Math.min(index, rest.length - 1)] || null);
  };
  const at = (index: number) => (index === -1 ? active() : tabs()[index]);

  hook.getCount = () => tabs().length;
  hook.getIndex = () => tabs().indexOf(active()!);
  hook.updateIndex = (index) => tabs()[index] && activate(tabs()[index]);
  hook.removePage = (index) => tabs()[index] && close(tabs()[index]);
  hook.updateTitle = (index, title) => at(index)?.setTitle(title);
  hook.findAndActivate = (title) => {
    const found = tabs().find((t) => t.text() === title);
    if (found) activate(found);
    return !!found;
  };
  hook.newPage = async (title, page, index) => {
    const [text, setTitle] = createSignal(title);
    const tab: Tab = { title, text, setTitle, page, menuId: hook.openingMenuId || '' };
    const list = [...tabs()];
    list.splice(typeof index === 'number' && index >= 0 ? index : list.length, 0, tab);
    setTabs(list);
    activate(tab);
    // the content is in the page
    await new Promise((resolve) => setTimeout(resolve, 0));
  };

  return (
    <div class='adm-tabs'>
      <div ref={(el: any) => (bar = el)} class='adm-tabs-bar'>
        <For each={tabs}>
          {(tab) => (
            <div
              class={() => 'tab' + (active() === tab ? ' active' : '')}
              onClick={() => activate(tab)}
              onMouseDown={(e: MouseEvent) => e.button === 1 && close(tab)}
            >
              <span>{tab.text}</span>
              <span
                class='x'
                title='Close'
                onClick={(e: Event) => {
                  e.stopPropagation();
                  close(tab);
                }}
              >
                ×
              </span>
            </div>
          )}
        </For>
      </div>
      <div class='adm-tabs-pages'>
        <For each={tabs}>
          {(tab) => <div class={() => 'page' + (active() === tab ? ' active' : '')}>{tab.page}</div>}
        </For>
        <Show when={empty}>
          <div class='page active'>{props.fallback}</div>
        </Show>
      </div>
    </div>
  );
};
