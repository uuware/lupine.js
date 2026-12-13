import { createSignal, onMount, createEffect } from 'lupine.core';
import { CssProps, getRenderPageProps } from 'lupine.web';
import { createDragUtil } from 'lupine.web.components';
import { createField } from 'lupine.web';
import { ActionSheet, Toast } from 'lupine.native.components';
import { getAccessLabel, getAccessLevelOptions } from './admin-props';
import { Icon, buttonDialog } from './ui/admin-ui';
import { bindAdminUiCss } from './ui/admin-ui-css';

// Menu item data structure: [level, nav, access, link, text]
interface MenuItem {
  id: number; // unique client-side id for rendering
  level: number;
  nav: string; // 0=same window, 1=new window
  access: string;
  link: string;
  text: string;
  expanded: boolean;
}

let _nextId = 1;
const createMenuItem = (
  level: number,
  nav: string,
  access: string,
  link: string,
  text: string,
  expanded = false
): MenuItem => ({
  id: _nextId++,
  level,
  nav,
  access,
  link,
  text,
  expanded,
});

// Single menu item card component
const MenuItemCard = (props: {
  item: MenuItem;
  itemIndex: number;
  onToggle: () => void;
  onDelete: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onIndent: () => void;
  onOutdent: () => void;
  onDragStart: (e: any) => void;
}) => {
  const { item } = props;
  const text = createField(item.text);
  const link = createField(item.link);
  const nav = createField(item.nav);
  const access = createField(item.access);
  createEffect(() => {
    Object.assign(item, { text: text(), link: link(), nav: nav(), access: access() });
  });

  return (
    <div
      class='menu-item-card'
      style={{ marginLeft: `${item.level * 40}px` }}
      data-index={props.itemIndex}
      data-item-id={item.id}
    >
      <div class='menu-item-header'>
        <div
          class='menu-item-drag'
          onMouseDown={(e: any) => {
            e.stopPropagation();
            props.onDragStart(e);
          }}
          onTouchStart={(e: any) => {
            e.stopPropagation();
            props.onDragStart(e);
          }}
        >
          <span class='adm-icon-btn'>
            <Icon name='grip' size={16} />
          </span>
        </div>
        <div class='menu-item-title-bar' onClick={props.onToggle}>
          <span class='menu-item-title'>{() => text() || '(untitled)'}</span>
          <div class='menu-item-badges'>
            <span class={() => `menu-item-access-badge access-${access()}`}>{() => getAccessLabel(access())}</span>
            <span class='menu-item-link-badge' title={link} style={() => ({ display: link() ? '' : 'none' })}>
              {link}
            </span>
          </div>
        </div>
        <div class='menu-item-header-actions'>
          <span class='adm-icon-btn' onClick={props.onMoveUp} title='Move Up'>
            <Icon name='arrow-up' size={16} />
          </span>
          <span class='adm-icon-btn' onClick={props.onMoveDown} title='Move Down'>
            <Icon name='arrow-down' size={16} />
          </span>
          <span class='adm-icon-btn' onClick={props.onOutdent} title='Outdent'>
            <Icon name='arrow-left' size={16} />
          </span>
          <span class='adm-icon-btn' onClick={props.onIndent} title='Indent'>
            <Icon name='arrow-right' size={16} />
          </span>
          <span class='adm-icon-btn color-red' onClick={props.onDelete} title='Delete'>
            <Icon name='close' size={16} />
          </span>
        </div>
        <div class='menu-item-toggle' onClick={props.onToggle}>
          <span class='adm-icon-btn'>
            <Icon name={item.expanded ? 'chevron-up' : 'chevron-down'} size={16} />
          </span>
        </div>
      </div>

      {item.expanded && (
        <div class='menu-item-body'>
          <div class='menu-item-field-row'>
            <div class='menu-item-field'>
              <label>Title</label>
              <input type='text' class='input-base' {...text.input} />
            </div>
            <div class='menu-item-field'>
              <label>Link / URL</label>
              <input type='text' class='input-base' {...link.input} />
            </div>
          </div>
          <div class='menu-item-field-row'>
            <div class='menu-item-field'>
              <label>Target</label>
              <select class='input-base' {...nav.input}>
                <option value='0'>Same Window</option>
                <option value='1'>New Window</option>
              </select>
            </div>
            <div class='menu-item-field'>
              <label>Access Level</label>
              <select class='input-base' {...access.input}>
                {getAccessLevelOptions(item.access).map((al) => (
                  <option value={al.value} selected={al.selected}>
                    {al.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export const AdminMenuEditPage = ({ menuId }: { menuId: string }) => {
  let savedMenuId = menuId || '';
  let savedName = '';
  let savedRemark = '';
  let savedPackage = '';
  let savedAccesslevel = '0';
  let savedUpdatetime: number = 0;
  let items: MenuItem[] = [];

  const [itemsDom, setItemsDom] = createSignal<any>('');
  const [titleDom, setTitleDom] = createSignal<any>('');

  const renderHeader = () => {
    const css: CssProps = {
      display: 'flex',
      alignItems: 'center',
      gap: '16px',
      '.hdr-label': {
        fontSize: '12px',
        color: '#666',
      },
      '.hdr-value': {
        fontSize: '14px',
        fontWeight: 'bold',
      },
    };
    setTitleDom(
      <div css={css}>
        <div>
          <span class='hdr-label'>Id: </span>
          <span class='hdr-value'>{savedMenuId || '(New Menu)'}</span>
        </div>
        <div>
          <span class='hdr-label'>Name: </span>
          <span class='hdr-value'>{savedName || '(none)'}</span>
        </div>
        <div>
          <span class='hdr-label'>Package: </span>
          <span class='hdr-value'>{savedPackage || '(none)'}</span>
        </div>
        <div>
          <span class='hdr-label'>Access Level: </span>
          <span class='hdr-value'>{getAccessLabel(savedAccesslevel)}</span>
        </div>
      </div>
    );
  };

  // ── Helpers ──
  const renderItems = () => {
    setItemsDom(
      <div class='menu-items-list'>
        {items.length === 0 && <div class='menu-items-empty'>No menu items yet. Click "Add Item" to get started.</div>}
        {items.map((item, index) => (
          <MenuItemCard
            item={item}
            itemIndex={index}
            onToggle={() => {
              item.expanded = !item.expanded;
              renderItems();
            }}
            onDelete={() => doDelete(index)}
            onMoveUp={() => doMoveUp(index)}
            onMoveDown={() => doMoveDown(index)}
            onIndent={() => doIndent(index)}
            onOutdent={() => doOutdent(index)}
            onDragStart={(e: any) => {
              dragUtil.onMouseDown ? dragUtil.onMouseDown(e) : dragUtil.onTouchStart(e);
            }}
          />
        ))}
      </div>
    );
  };

  const getItemGroup = (index: number): { start: number; end: number } => {
    // Returns the range [start, end) of the item and all its children
    const level = items[index].level;
    let end = index + 1;
    while (end < items.length && items[end].level > level) {
      end++;
    }
    return { start: index, end };
  };

  // ── Item operations ──
  const doDelete = async (index: number) => {
    const group = getItemGroup(index);
    const count = group.end - group.start;
    const msg = count > 1 ? `Delete this item and ${count - 1} sub-item(s)?` : 'Delete this item?';
    await ActionSheet.select({ title: msg, options: ['Remove'], cancelText: 'Cancel' }).then(
      async (btnIndex: number) => {
        if (btnIndex < 0) return;
        if (btnIndex === 0) {
          items.splice(group.start, count);
          renderItems();
        }
      }
    );
  };

  const doMoveUp = (index: number) => {
    if (index <= 0) return;
    const level = items[index].level;
    // Find previous sibling (same level)
    let prevSiblingIndex = -1;
    for (let i = index - 1; i >= 0; i--) {
      if (items[i].level < level) break;
      if (items[i].level === level) {
        prevSiblingIndex = i;
        break;
      }
    }
    if (prevSiblingIndex < 0) return;

    const group = getItemGroup(index);
    const prevGroup = getItemGroup(prevSiblingIndex);
    // Extract current group
    const currentChunk = items.splice(group.start, group.end - group.start);
    // Insert before previous group
    items.splice(prevGroup.start, 0, ...currentChunk);
    renderItems();
  };

  const doMoveDown = (index: number) => {
    const level = items[index].level;
    const group = getItemGroup(index);
    // Find next sibling (same level)
    let nextSiblingIndex = -1;
    for (let i = group.end; i < items.length; i++) {
      if (items[i].level < level) break;
      if (items[i].level === level) {
        nextSiblingIndex = i;
        break;
      }
    }
    if (nextSiblingIndex < 0) return;

    const nextGroup = getItemGroup(nextSiblingIndex);
    // Extract next group
    const nextChunk = items.splice(nextGroup.start, nextGroup.end - nextGroup.start);
    // Insert before current group
    items.splice(group.start, 0, ...nextChunk);
    renderItems();
  };

  const doIndent = (index: number) => {
    // Cannot indent if no previous sibling to become parent
    if (index <= 0) return;
    const prevLevel = items[index - 1].level;
    const currentLevel = items[index].level;
    if (currentLevel > prevLevel) return; // already a child of previous

    const group = getItemGroup(index);
    for (let i = group.start; i < group.end; i++) {
      items[i].level++;
    }
    renderItems();
  };

  const doOutdent = (index: number) => {
    const currentLevel = items[index].level;
    if (currentLevel <= 0) return;

    const group = getItemGroup(index);
    for (let i = group.start; i < group.end; i++) {
      items[i].level--;
    }
    renderItems();
  };

  const doAddItem = () => {
    items.push(createMenuItem(0, '0', '0', '', 'New Item', true));
    renderItems();
  };

  // ── Load data ──
  const doLoad = (result: any) => {
    savedMenuId = result.menuid || '';
    savedName = result.name || '';
    savedRemark = result.remark || '';
    savedPackage = result.package || '';
    savedAccesslevel = result.accesslevel || '0';
    savedUpdatetime = result.updatetime || 0;

    items = [];
    if (Array.isArray(result.items)) {
      for (const arr of result.items) {
        // arr = [level, nav, access, link, text]
        items.push(
          createMenuItem(
            Number(arr[0]) || 0,
            String(arr[1] || '0'),
            String(arr[2] || '0'),
            String(arr[3] || ''),
            String(arr[4] || ''),
            false
          )
        );
      }
    }
    renderHeader();
    renderItems();
  };

  // ── Save ──
  const doSave = async () => {
    let id = savedMenuId || '';
    let name = savedName || '';
    let remark = savedRemark || '';
    let pkg = savedPackage || '';
    let accesslevel = savedAccesslevel || '0';

    void buttonDialog({
      title: 'Save Menu',
      buttons: ['Cancel', 'Save'],
      width: '400px',
      handleClicked: async (index: number, close: any) => {
        if (index === 1) {
          id = id.trim().toLowerCase();

          const regex = /^[a-z0-9_\-#]+$/;
          if (!id || !regex.test(id)) {
            Toast.warning('Menu ID can only contain lowercase letters, numbers, and underscores.');
            return;
          }

          const menuItems = items.map((item) => [item.level, item.nav, item.access, item.link, item.text]);

          const isRenamed = savedMenuId && id !== savedMenuId;
          const isNew = !savedMenuId;

          const executeSave = async (overwrite: boolean) => {
            const post: any = {
              menuid: id,
              name,
              remark,
              package: pkg,
              accesslevel,
              json: menuItems,
              checkExists: !overwrite,
              idReadonly: false,
            };

            if (!isNew && !isRenamed) {
              // Saving to the same ID — pass originalUpdatetime for conflict check
              post.originalUpdatetime = savedUpdatetime;
              post.idReadonly = true;
            }

            const data = await getRenderPageProps().renderPageFunctions.fetchData('/api/admin/menu/save', post);
            const json = data.json;

            if (json && json.status === 'ok') {
              savedMenuId = id;
              savedName = name;
              savedRemark = remark;
              savedPackage = pkg;
              savedAccesslevel = accesslevel;
              savedUpdatetime = json.newUpdatetime;
              renderHeader();
              Toast.success('Menu saved.');
              close();
            } else if (json && json.status === 'ID_EXISTS') {
              const idx = await ActionSheet.select({
                title: `Menu ID "${id}" already exists.\n\nDo you want to overwrite it?`,
                options: ['Overwrite'],
                cancelText: 'Cancel',
              });
              if (idx === 0) {
                executeSave(true);
              }
            } else if (json && json.status === 'MODIFIED_BY_OTHER') {
              const idx = await ActionSheet.select({
                title: `${json.message}\n\nDo you want to overwrite anyway?`,
                options: ['Force Overwrite'],
                cancelText: 'Cancel',
              });
              if (idx === 0) {
                executeSave(true);
              }
            } else {
              Toast.error(`Error: ${json?.message || 'Unknown error'}`);
              close();
            }
          };

          executeSave(false);
          return;
        }
        close();
      },
      children: (
        <div style={{ padding: '20px' }}>
          <label style={{ display: 'block', marginBottom: '8px', fontSize: '13px', fontWeight: 'bold' }}>
            Menu ID:
          </label>
          <input
            type='text'
            value={id}
            onInput={(e: any) => (id = e.target.value)}
            class='input-base'
            style={{ width: '100%', marginBottom: '16px', padding: '8px' }}
          />
          <label style={{ display: 'block', marginBottom: '8px', fontSize: '13px', fontWeight: 'bold' }}>Name:</label>
          <input
            type='text'
            value={name}
            onInput={(e: any) => (name = e.target.value)}
            class='input-base'
            style={{ width: '100%', marginBottom: '16px', padding: '8px' }}
          />
          <label style={{ display: 'block', marginBottom: '8px', fontSize: '13px', fontWeight: 'bold' }}>
            Package:
          </label>
          <input
            type='text'
            value={pkg}
            onInput={(e: any) => (pkg = e.target.value)}
            class='input-base'
            style={{ width: '100%', marginBottom: '16px', padding: '8px' }}
          />
          <label style={{ display: 'block', marginBottom: '8px', fontSize: '13px', fontWeight: 'bold' }}>
            Access Level:
          </label>
          <select
            value={accesslevel}
            onChange={(e: any) => (accesslevel = e.target.value)}
            class='input-base'
            style={{ width: '100%', marginBottom: '16px', padding: '8px' }}
          >
            {getAccessLevelOptions(accesslevel).map((al) => (
              <option value={al.value} selected={al.selected}>
                {al.label}
              </option>
            ))}
          </select>
          <label style={{ display: 'block', marginBottom: '8px', fontSize: '13px', fontWeight: 'bold' }}>Remark:</label>
          <input
            type='text'
            value={remark}
            onInput={(e: any) => (remark = e.target.value)}
            class='input-base'
            style={{ width: '100%', marginBottom: '16px', padding: '8px' }}
          />
        </div>
      ),
    });
  };

  // ── Delete menu ──
  const doDeleteMenu = async () => {
    if (!savedMenuId) {
      Toast.warning('This menu has not been saved yet.');
      return;
    }
    const idx = await ActionSheet.select({
      title: `Are you sure you want to delete menu "${savedMenuId}"?`,
      options: ['Delete'],
      cancelText: 'Cancel',
    });
    if (idx === 0) {
      await getRenderPageProps().renderPageFunctions.fetchData(
        `/api/admin/menu/delete/${encodeURIComponent(savedMenuId)}`,
        {}
      );
      savedMenuId = '';
      savedName = '';
      savedRemark = '';
      savedPackage = '';
      savedAccesslevel = '0';
      savedUpdatetime = 0;
      items = [];
      renderHeader();
      renderItems();
      Toast.success('Menu deleted.');
    }
  };

  // ── Clear all items ──
  const doClearAll = async () => {
    if (items.length === 0) return;
    const idx = await ActionSheet.select({
      title: 'Clear all menu items? This cannot be undone.',
      options: ['Clear All'],
      cancelText: 'Cancel',
    });
    if (idx !== 0) return;
    items = [];
    renderItems();
  };

  // ── Drag to reorder ──
  const dragUtil = createDragUtil();
  dragUtil.setOnMoveCallback((clientX, clientY, movedX, movedY) => {
    const dragDom = dragUtil.getDraggingDom();
    if (!dragDom) return;
    if (!dragDom.classList.contains('menu-item-drag')) return;

    const card = dragDom.closest('.menu-item-card') as HTMLDivElement;
    if (!card) return;

    // Visual feedback
    card.style.opacity = '0.85';
    card.style.boxShadow = '0 8px 20px rgba(0,0,0,0.15)';
    card.style.outline = '2px solid var(--primary-accent-color, #1890ff)';
    card.style.zIndex = '100';
    card.style.position = 'relative';

    const container = page.querySelector('.menu-items-list') as HTMLDivElement;
    if (!container) return;

    const cards = page.querySelectorAll<HTMLDivElement>('.menu-item-card');
    if (cards.length <= 1) return;
    const rect = container.getBoundingClientRect();
    const relativeY = clientY - rect.top + container.scrollTop;

    let targetIndex = -1;
    for (let i = 0; i < cards.length; i++) {
      const cardTop = cards[i].offsetTop;
      const cardBottom = cardTop + cards[i].offsetHeight;
      if (relativeY >= cardTop && relativeY <= cardBottom) {
        targetIndex = i;
        break;
      }
    }

    if (targetIndex >= 0) {
      const targetCard = cards[targetIndex];
      if (card !== targetCard) {
        let currentIdx = -1;
        for (let i = 0; i < cards.length; i++) {
          if (cards[i] === card) {
            currentIdx = i;
            break;
          }
        }
        if (currentIdx >= 0) {
          if (currentIdx < targetIndex) {
            targetCard.parentNode?.insertBefore(card, targetCard.nextSibling);
          } else {
            targetCard.parentNode?.insertBefore(card, targetCard);
          }
        }
      }
    }
  });

  dragUtil.setOnMoveEndCallback(() => {
    const dragDom = dragUtil.getDraggingDom();
    if (!dragDom) return;
    if (!dragDom.classList.contains('menu-item-drag')) return;

    const card = dragDom.closest('.menu-item-card') as HTMLDivElement;
    if (card) {
      card.style.opacity = '1';
      card.style.boxShadow = '';
      card.style.outline = '';
      card.style.zIndex = '';
      card.style.position = '';
    }

    // Read new order from DOM
    const container = page.querySelector('.menu-items-list') as HTMLDivElement;
    if (!container) return;
    const cards = page.querySelectorAll<HTMLDivElement>('.menu-item-card');
    const newOrder: number[] = [];
    cards.forEach((c) => newOrder.push(parseInt(c.getAttribute('data-index') || '-1')));

    // Rebuild items array in new order
    const reordered: MenuItem[] = [];
    for (const idx of newOrder) {
      if (idx >= 0 && idx < items.length) {
        reordered.push(items[idx]);
      }
    }
    if (reordered.length === items.length) {
      items = reordered;
      renderItems();
    }
  });

  // ── Init ──
  let page!: HTMLElement;
  onMount(async () => {
    if (menuId) {
      const response = await getRenderPageProps().renderPageFunctions.fetchData(`/api/admin/menu/get/${menuId}`);
      if (response.json?.result) {
        doLoad(response.json.result);
      }
    } else {
      renderHeader();
      renderItems();
    }
  });

  bindAdminUiCss();
  const css: CssProps = {
    height: '100%',
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden',

    '.menu-edit-header': {
      padding: '8px 12px',
      display: 'flex',
      alignItems: 'center',
      gap: '8px',
      // borderBottom: '1px solid var(--adm-line)',
      flexShrink: '0',
    },

    '.menu-edit-body': {
      flex: '1',
      overflow: 'auto',
      padding: '12px',
      backgroundColor: 'var(--secondary-bg-color)',
      border: '1px solid var(--adm-line)',
    },

    // ── Item card styles ──
    '.menu-items-list': {
      display: 'flex',
      flexDirection: 'column',
      gap: '4px',
    },
    '.menu-items-empty': {
      padding: '40px 20px',
      textAlign: 'center',
      color: 'var(--secondary-color)',
      fontSize: '14px',
      border: '2px dashed var(--secondary-border-color, #ddd)',
      borderRadius: '8px',
    },

    '.menu-item-card': {
      border: '1px solid var(--adm-line)',
      borderRadius: '6px',
      backgroundColor: 'var(--primary-bg-color)',
      transition: 'box-shadow 0.15s ease',
    },
    '.menu-item-card:hover': {
      boxShadow: '0 1px 4px rgba(0,0,0,0.08)',
    },

    '.menu-item-header': {
      display: 'flex',
      alignItems: 'center',
      padding: '6px 10px',
      cursor: 'pointer',
      gap: '8px',
      userSelect: 'none',
      backgroundColor: 'var(--secondary-bg-color)',
      borderRadius: '6px',
    },
    '.menu-item-header:hover': {
      backgroundColor: 'var(--hover-bg-color, var(--secondary-bg-color))',
    },

    '.menu-item-drag': {
      cursor: 'grab',
      color: 'var(--secondary-color)',
      fontSize: '16px',
      flexShrink: '0',
    },
    '.menu-item-title-bar': {
      flex: '1',
      display: 'flex',
      alignItems: 'center',
      gap: '8px',
      overflow: 'hidden',
      flexWrap: 'wrap',
    },
    '.menu-item-title': {
      fontWeight: '600',
      fontSize: '13px',
      whiteSpace: 'nowrap',
      overflow: 'hidden',
      textOverflow: 'ellipsis',
    },
    '.menu-item-badges': {
      display: 'flex',
      gap: '6px',
      alignItems: 'center',
      flexShrink: '0',
    },
    '.menu-item-access-badge': {
      fontSize: '11px',
      padding: '1px 6px',
      borderRadius: '3px',
      fontWeight: '500',
      whiteSpace: 'nowrap',
    },
    '.menu-item-access-badge.access-0': {
      backgroundColor: '#e8f5e9',
      color: '#2e7d32',
    },
    '.menu-item-access-badge.access-2': {
      backgroundColor: '#e3f2fd',
      color: '#1565c0',
    },
    '.menu-item-access-badge.access-3': {
      backgroundColor: '#fff3e0',
      color: '#e65100',
    },
    '.menu-item-access-badge.access-9': {
      backgroundColor: '#fce4ec',
      color: '#c62828',
    },
    '.menu-item-link-badge': {
      fontSize: '11px',
      color: 'var(--secondary-color)',
      maxWidth: '200px',
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap',
    },
    '.menu-item-toggle': {
      flexShrink: '0',
      fontSize: '14px',
      color: 'var(--secondary-color)',
    },

    '.menu-item-body': {
      padding: '10px 12px',
      borderTop: '1px solid var(--adm-line)',
      display: 'flex',
      flexDirection: 'column',
      gap: '8px',
    },
    '.menu-item-field': {
      display: 'flex',
      flexDirection: 'column',
      gap: '3px',
      flex: '1',
      label: {
        fontSize: '12px',
        fontWeight: '500',
        color: 'var(--secondary-color)',
      },
    },
    '.menu-item-field-row': {
      display: 'flex',
      gap: '12px',
    },
    '.menu-item-header-actions': {
      display: 'flex',
      gap: '4px',
      alignItems: 'center',
      flexShrink: '0',
      '.adm-icon-btn': {
        cursor: 'pointer',
        fontSize: '16px',
        padding: '2px',
        borderRadius: '3px',
        opacity: '0.6',
        transition: 'opacity 0.15s ease',
      },
      '.adm-icon-btn:hover': {
        opacity: '1',
      },
    },

    '.menu-edit-add-btn': {
      marginTop: '12px',
      display: 'flex',
      justifyContent: 'center',
    },
  };

  return (
    <div
      css={css}
      class='adm adm-page'
      ref={(el) => (page = el)}
      onMouseMove={dragUtil.onMouseMove}
      onMouseUp={dragUtil.onMouseUp}
      onTouchMove={dragUtil.onTouchMove}
      onTouchEnd={dragUtil.onTouchEnd}
    >
      <div class='menu-edit-header'>
        <div class='admin-sub-title' style={{ margin: '0', flex: '1' }}>
          {titleDom}
        </div>
        <button onClick={doSave} class='button-base'>
          Save
        </button>
        <button onClick={doClearAll} class='button-base'>
          Clear All
        </button>
        {savedMenuId && (
          <button onClick={doDeleteMenu} class='button-base red'>
            Delete
          </button>
        )}
      </div>
      <div class='menu-edit-body'>
        {itemsDom}
        <div class='menu-edit-add-btn'>
          <button onClick={doAddItem} class='button-base'>
            + Add Menu Item
          </button>
        </div>
      </div>
    </div>
  );
};
