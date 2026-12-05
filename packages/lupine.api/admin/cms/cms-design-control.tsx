import { createSignal, onCleanup, onMount } from 'lupine.core';
import { CssProps } from 'lupine.web';
import { ActionSheet, pickColor, Toast } from 'lupine.native.components';
import { getCurrentTheme } from 'lupine.web';
import { DesignStore } from './design-store';
import { LayerTreePanel } from './layer-tree-panel';
import { DesignUtils } from './design-utils';
import { ComponentGroupNames, ComponentRegistry } from './component-registry';
import { cmsGetRegisteredComponents } from './register-page';
import { AdminSelectPage } from '../admin-page-list';
import { AdminSelectMenu } from '../admin-menu-list';
import { AdminSelectImage } from '../admin-images';
import { AdminSelectImageAsset } from '../admin-images-asset';
import { adminFrameHelper } from '../admin-frame-helper';
import { baseUrl } from '../service';
import { ActionMenu } from '../ui/admin-ui';
import { bindAdminUiCss } from '../ui/admin-ui-css';

/** a variable of the themes of the site: var(--name) */
const pickThemeVar = async (value: string, title: string) => {
  const { themeName, themes } = getCurrentTheme();
  const keys = [...new Set(Object.values(themes || {}).flatMap((theme: any) => Object.keys(theme || {})))]
    .filter((key) => key.startsWith('--'))
    .sort();
  const selected = /var\((--[^),\s]+)/.exec(value || '')?.[1];
  return ActionSheet.select({
    title,
    selected: selected && `var(${selected})`,
    options: keys.map((key) => ({
      label: `${key}  ${(themes as any)?.[themeName]?.[key] ?? ''}`,
      value: `var(${key})`,
    })),
  });
};

// The signals remain inside because they might belong strictly to the render cycle.
// State must be within AdminDesignControl to allow multiple instances (tabs) to isolate data.

export const CmsDesignControl = (props: { pageId?: string }) => {
  const store = new DesignStore();
  let activeSidebarTab: 'components' | 'layers' = 'components';
  let currentContextId = '';
  let currentContextName = 'New Page';
  let currentContextPackage = 'default';
  let currentContextRemark = '';
  let currentContextIsComponent = false;
  let currentContextAccesslevel = '0';
  let currentUpdatetime = 0;
  let savedComponents: any[] = [];
  const openedComponentGroups = new Set<string>();

  const handleRegisteredComponentDragStart = (e: any, componentKey: string, label: string) => {
    e.dataTransfer.setData(
      'text/plain',
      JSON.stringify({
        action: 'add-registered-component',
        componentKey,
        label,
      })
    );
  };

  const handleDragStart = (e: any, type: string) => {
    const comp = ComponentRegistry[type];
    const payload = JSON.stringify({
      action: 'add-component',
      type: comp.type,
      defaultProps: comp.defaultProps,
      isContainer: comp.isContainer,
    });
    e.dataTransfer.setData('text/plain', payload);
  };

  const removePinnedComponent = async (pageid: string, e: Event) => {
    e.stopPropagation();
    e.preventDefault();
    try {
      const savedStr = localStorage.getItem('lupine_design_pinned_components');
      let ids: string[] = savedStr ? JSON.parse(savedStr) : [];
      ids = ids.filter((id) => id !== pageid);
      localStorage.setItem('lupine_design_pinned_components', JSON.stringify(ids));
      await fetchSavedComponents();
    } catch (err) {}
  };

  const loadMoreComponents = async () => {
    try {
      const savedStr = localStorage.getItem('lupine_design_pinned_components');
      let ids: string[] = savedStr ? JSON.parse(savedStr) : [];

      await AdminSelectPage({
        isMultiple: true,
        selectedIds: [...ids], // pre-populate currently pinned ones
        isComponentOnly: true,
        handleSelectedIds: async (newIds) => {
          localStorage.setItem('lupine_design_pinned_components', JSON.stringify(newIds));
          await fetchSavedComponents();
        },
      });
    } catch (err) {}
  };

  const renderSavedComponentsContent = () => (
    <>
      {savedComponents.map((saved: any) => (
        <div
          key={saved.name}
          class='tool-item'
          style={{ borderLeft: '3px solid var(--primary-color)', position: 'relative', paddingRight: '24px' }}
          draggable={true}
          onDragStart={(e: any) => {
            e.dataTransfer.setData(
              'text/plain',
              JSON.stringify({
                action: 'add-saved-component',
                pageid: saved.pageid,
                name: saved.name,
              })
            );
          }}
        >
          <span style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {saved.name}
          </span>
          <span
            style={{
              position: 'absolute',
              right: '8px',
              top: '50%',
              transform: 'translateY(-50%)',
              cursor: 'pointer',
              color: '#ff0000',
              fontSize: '14px',
              fontWeight: 'bold',
            }}
            onClick={(e) => removePinnedComponent(saved.pageid, e)}
            title='Remove from sidebar'
          >
            ✕
          </span>
        </div>
      ))}
      {savedComponents.length === 0 && (
        <div style={{ padding: '16px', textAlign: 'center', fontSize: '12px', color: '#aaa' }}>
          No components pinned manually.
        </div>
      )}
      <button class='button-base button-d mt-m' style={{ width: '100%' }} onClick={loadMoreComponents}>
        Load More
      </button>
    </>
  );

  const renderSavedComponents = () => {
    if (activeSidebarTab === 'components') {
      renderSidebarState();
    }
  };

  const fetchSavedComponents = async () => {
    savedComponents = await DesignUtils.getSavedComponents();
    renderSavedComponents();
  };

  const [historyNavDom, setHistoryNavDom] = createSignal<any>(<></>);
  const [propertyPanelDom, setPropertyPanelDom] = createSignal<any>(<></>);
  const [sidebarTabsDom, setSidebarTabsDom] = createSignal<any>(<></>);
  const [sidebarContentDom, setSidebarContentDom] = createSignal<any>(<></>);
  const [headerDom, setHeaderDom] = createSignal<any>('');

  const renderHeader = () => {
    setHeaderDom(
      <div
        class='admin-sub-title'
        style={{ margin: '0', flex: '1', display: 'flex', alignItems: 'center', gap: '16px' }}
      >
        <div>
          <span style={{ fontSize: '12px', color: '#666' }}>ID: </span>
          <span style={{ fontSize: '14px', fontWeight: 'bold' }}>{currentContextId || '(New Page)'}</span>
        </div>
        <div>
          <span style={{ fontSize: '12px', color: '#666' }}>Name: </span>
          <span style={{ fontSize: '14px', fontWeight: 'bold' }}>{currentContextName || '(none)'}</span>
        </div>
        <div>
          <span style={{ fontSize: '12px', color: '#666' }}>Package: </span>
          <span style={{ fontSize: '14px', fontWeight: 'bold' }}>{currentContextPackage || '(none)'}</span>
        </div>
      </div>
    );
  };

  const renderRegisteredComponents = () => {
    const components = cmsGetRegisteredComponents();
    if (components.length === 0) {
      return null;
    }

    return (
      <div class='component-group'>
        <div
          class='sidebar-section-title'
          style={{
            padding: '8px 12px',
            fontSize: '11px',
            fontWeight: 'bold',
            color: '#999',
            backgroundColor: '#f9f9f9',
            textTransform: 'uppercase',
          }}
        >
          Registered Components
        </div>
        {components.map((comp) => (
          <div
            key={comp.key}
            class='tool-item'
            draggable={true}
            onDragStart={(e: any) => handleRegisteredComponentDragStart(e, comp.key, comp.label)}
          >
            {comp.label}
          </div>
        ))}
      </div>
    );
  };

  const renderComponentGroup = (groupName: string) => {
    const components = Object.values(ComponentRegistry).filter(
      (comp) => comp.type !== 'block-page' && comp.type !== 'block-registered-component' && comp.group === groupName
    );
    if (components.length === 0) {
      return null;
    }

    const isOpen = openedComponentGroups.has(groupName);
    return (
      <div class='component-group'>
        <div
          class='sidebar-section-title'
          style={{
            padding: '8px 12px',
            fontSize: '11px',
            fontWeight: 'bold',
            color: '#777',
            backgroundColor: '#f9f9f9',
            textTransform: 'uppercase',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            userSelect: 'none',
            borderBottom: '1px solid #eee',
          }}
          onClick={() => {
            if (isOpen) {
              openedComponentGroups.delete(groupName);
            } else {
              openedComponentGroups.add(groupName);
            }
            renderSidebarState();
          }}
        >
          <span>{groupName}</span>
          <span style={{ fontSize: '12px', color: '#aaa' }}>{isOpen ? '▾' : '▸'}</span>
        </div>
        {isOpen &&
          components.map((comp) => (
            <div class='tool-item' draggable={true} onDragStart={(e: any) => handleDragStart(e, comp.type)}>
              {comp.label}
            </div>
          ))}
      </div>
    );
  };

  const renderSidebarState = () => {
    setSidebarTabsDom(
      <div class='sidebar-tabs'>
        <div
          class={`tab-btn ${activeSidebarTab === 'components' ? 'active' : ''}`}
          onClick={() => {
            activeSidebarTab = 'components';
            renderSidebarState();
          }}
        >
          Components
        </div>
        <div
          class={`tab-btn ${activeSidebarTab === 'layers' ? 'active' : ''}`}
          onClick={() => {
            activeSidebarTab = 'layers';
            renderSidebarState();
          }}
        >
          Layer Tree
        </div>
      </div>
    );

    setSidebarContentDom(
      <>
        {activeSidebarTab === 'components' && (
          <div class='toolbox'>
            {Object.values(ComponentGroupNames).map((groupName) => renderComponentGroup(groupName))}
            {renderRegisteredComponents()}

            <div
              class='sidebar-section-title'
              style={{
                padding: '8px 12px',
                fontSize: '11px',
                fontWeight: 'bold',
                color: '#999',
                backgroundColor: '#f9f9f9',
                textTransform: 'uppercase',
              }}
            >
              My Components
            </div>
            {renderSavedComponentsContent()}
          </div>
        )}

        {activeSidebarTab === 'layers' && (
          <div class='toolbox' style={{ padding: '0' }}>
            <LayerTreePanel store={store} />
          </div>
        )}
      </>
    );
  };

  const renderHistoryNav = () => {
    const canUndo = store.historyIndex > 0;
    const canRedo = store.historyIndex < store.history.length - 1;

    setHistoryNavDom(
      <div
        class='row-box'
        style={{ gap: '4px', marginRight: '16px', borderRight: '1px solid #ddd', paddingRight: '16px' }}
      >
        <button
          style={{
            background: 'transparent',
            border: '1px solid #ccc',
            padding: '4px 8px',
            borderRadius: '4px',
            cursor: canUndo ? 'pointer' : 'not-allowed',
            opacity: canUndo ? 1 : 0.4,
          }}
          onClick={() => {
            if (!canUndo) return;
            store.undo();
            renderPropertyPanel();
          }}
          title='Undo (Ctrl+Z)'
        >
          ↶
        </button>
        <button
          style={{
            background: 'transparent',
            border: '1px solid #ccc',
            padding: '4px 8px',
            borderRadius: '4px',
            cursor: canRedo ? 'pointer' : 'not-allowed',
            opacity: canRedo ? 1 : 0.4,
          }}
          onClick={() => {
            if (!canRedo) return;
            store.redo();
            renderPropertyPanel();
          }}
          title='Redo (Ctrl+Shift+Z)'
        >
          ↷
        </button>
      </div>
    );
  };

  const renderPropertyPanel = () => {
    if (!store.selectedNodeId) {
      setPropertyPanelDom(<div class='p-m text-center color-gray'>Select a component to edit properties</div>);
      return;
    }

    const node = store.findNode(store.tree, store.selectedNodeId);
    if (!node) {
      setPropertyPanelDom(<div class='p-m text-center'>Node not found</div>);
      return;
    }

    const compDef = ComponentRegistry[node.type];
    if (!compDef) {
      setPropertyPanelDom(<div class='p-m'>Unknown component type</div>);
      return;
    }

    const handlePropChange = (key: string, val: any, requiresRender: boolean = false, silentAst: boolean = false) => {
      store.updateNodeProps(node.id, { [key]: val }, silentAst);
      if (requiresRender) {
        renderPropertyPanel();
      }
    };

    setPropertyPanelDom(
      <div class='property-form'>
        <div class='property-header'>
          <strong>{compDef.label}</strong>
          <div class='property-id'>#{node.id}</div>
        </div>
        {['block-page', 'block-grid', 'block-flex'].includes(node.type) && (
          <div
            class='prop-row'
            style={{
              paddingBottom: '16px',
              borderBottom: '1px solid var(--primary-border, #eee)',
              marginBottom: '16px',
            }}
          >
            <label style={{ color: 'var(--primary-color, #1890ff)', fontWeight: 'bold' }}>Component Type</label>
            <div class='prop-control'>
              <select
                class='prop-input'
                value={node.props.componentMode || (node.type === 'block-flex' ? 'flex' : 'grid')}
                onChange={(e: any) => store.setNodeComponentMode(node.id, e.target.value)}
              >
                <option
                  value='grid'
                  selected={(node.props.componentMode || (node.type === 'block-flex' ? 'flex' : 'grid')) === 'grid'}
                >
                  Grid Layout
                </option>
                <option
                  value='flex'
                  selected={(node.props.componentMode || (node.type === 'block-flex' ? 'flex' : 'grid')) === 'flex'}
                >
                  Flex Container
                </option>
                <option
                  value='html'
                  selected={(node.props.componentMode || (node.type === 'block-flex' ? 'flex' : 'grid')) === 'html'}
                >
                  HTML Mode
                </option>
              </select>
            </div>
          </div>
        )}
        {(() => {
          const MediaRanges = [
            { label: '< ExtraSmall (Max 479px)', value: 'ExtraSmallBelow' },
            { label: '< Mobile (Max 767px)', value: 'MobileBelow' },
            { label: '< Tablet (Max 1024px)', value: 'TabletBelow' },
            { label: '< Desktop (Max 1440px)', value: 'DesktopBelow' },
            { label: '> ExtraSmall', value: 'ExtraSmallAbove' },
            { label: '> Mobile', value: 'MobileAbove' },
            { label: '> Tablet', value: 'TabletAbove' },
            { label: '> Desktop', value: 'DesktopAbove' },
            { label: 'Hover State (:hover)', value: '_Hover' },
            { label: 'Active State (:active)', value: '_Active' },
          ];

          const activeMediaRanges = MediaRanges.filter((m) =>
            compDef.propEditors.some(
              (editor: any) => editor.responsive && typeof node.props[editor.key + m.value] !== 'undefined'
            )
          );
          const inactiveMediaRanges = MediaRanges.filter((m) => !activeMediaRanges.includes(m));

          const renderEditorMap = (mediaValue: string) => {
            return compDef.propEditors.map((editor: any) => {
              if (mediaValue !== '' && !editor.responsive) return null;
              if (editor.showIf && !editor.showIf(node.props)) return null;

              const actualKey = editor.key + mediaValue;
              const val = node.props[actualKey] ?? (mediaValue === '' ? compDef.defaultProps?.[actualKey] ?? '' : '');

              let inputEl;
              if (editor.type === 'select' && editor.options) {
                inputEl = (
                  <select
                    class='prop-input'
                    value={val}
                    onChange={(e: any) => {
                      const newVal = e.target.value;
                      handlePropChange(actualKey, newVal, true);
                    }}
                  >
                    {editor.options.map((o: any) => (
                      <option value={o.value} selected={val === o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                );
              } else if (editor.type === 'checkbox') {
                inputEl = (
                  <input
                    type='checkbox'
                    checked={val === true || val === 'true'}
                    onChange={(e: any) => handlePropChange(actualKey, e.target.checked, true)}
                  />
                );
              } else if (editor.type === 'textarea') {
                let isDirty = false;
                inputEl = (
                  <textarea
                    class='prop-input'
                    rows={4}
                    value={val}
                    onInput={(e: any) => {
                      isDirty = true;
                      handlePropChange(actualKey, e.target.value, false, true);
                    }}
                    onBlur={() => {
                      if (isDirty) {
                        isDirty = false;
                        setTimeout(() => {
                          store.commitHistory();
                          store.emit('TREE_UPDATE');
                        }, 150);
                      }
                    }}
                  />
                );
              } else if (editor.type === 'html' || editor.type === 'css' || editor.type === 'script') {
                const openEditor = () => {
                  const latestVal =
                    node.props[actualKey] ?? (mediaValue === '' ? compDef.defaultProps?.[actualKey] ?? '' : '');
                  const handleSave = (updatedSource: string) => {
                    handlePropChange(actualKey, updatedSource, true);
                  };

                  if (editor.type === 'html') {
                    DesignUtils.openHtmlEditor(latestVal, handleSave);
                  } else {
                    DesignUtils.openCssEditor(latestVal, handleSave);
                  }
                };

                let isDirty = false;
                inputEl = (
                  <div style={{ display: 'flex', gap: '4px', width: '100%' }}>
                    <input
                      type='text'
                      class='prop-input'
                      value={val}
                      onInput={(e: any) => {
                        isDirty = true;
                        handlePropChange(actualKey, e.target.value, false, true);
                      }}
                      onBlur={() => {
                        if (isDirty) {
                          isDirty = false;
                          setTimeout(() => {
                            store.commitHistory();
                            store.emit('TREE_UPDATE');
                          }, 150);
                        }
                      }}
                      onKeyDown={(e: any) => e.key === 'Enter' && e.target.blur()}
                      style={{ flex: 1, minWidth: 0 }}
                    />
                    <button
                      class='button-base'
                      onClick={openEditor}
                      style={{ padding: '0 8px', fontSize: '14px', lineHeight: '1' }}
                    >
                      ...
                    </button>
                  </div>
                );
              } else if (editor.type === 'color') {
                const commitColorValue = (result: string) => {
                  handlePropChange(actualKey, result, true);
                  setTimeout(() => {
                    store.commitHistory();
                    store.emit('TREE_UPDATE');
                  }, 150);
                };

                const openColorPicker = async () => {
                  const result = await pickColor({ value: val, title: `Select ${editor.label}` });
                  if (result) {
                    commitColorValue(result);
                  }
                };

                const openThemePicker = async () => {
                  const result = await pickThemeVar(val, `Select Theme for ${editor.label}`);
                  if (result) {
                    commitColorValue(result);
                  }
                };

                let isDirty = false;
                inputEl = (
                  <div style={{ display: 'flex', gap: '4px', width: '100%', alignItems: 'center' }}>
                    <input
                      type='text'
                      class='prop-input'
                      value={val}
                      onInput={(e: any) => {
                        isDirty = true;
                        handlePropChange(actualKey, e.target.value, false, true);
                      }}
                      onBlur={() => {
                        if (isDirty) {
                          isDirty = false;
                          setTimeout(() => {
                            store.commitHistory();
                            store.emit('TREE_UPDATE');
                          }, 150);
                        }
                      }}
                      onKeyDown={(e: any) => e.key === 'Enter' && e.target.blur()}
                      style={{ flex: 1, minWidth: 0 }}
                    />
                    <div
                      style={{
                        width: '28px',
                        height: '24px',
                        backgroundColor: val || 'transparent',
                        borderRadius: '4px',
                        border: '1px solid #dae1e7',
                        cursor: 'pointer',
                        flexShrink: 0,
                        boxShadow: 'inset 0 0 0 1px rgba(0,0,0,0.1)',
                      }}
                      onClick={openColorPicker}
                      title='Pick Color'
                    />
                    <div
                      style={{
                        width: '28px',
                        height: '24px',
                        background:
                          'linear-gradient(135deg, var(--primary-color, #1890ff) 0%, var(--success-color, #52c41a) 35%, var(--warning-color, #faad14) 68%, var(--error-color, #ff4d4f) 100%)',
                        borderRadius: '4px',
                        border: '1px solid #dae1e7',
                        cursor: 'pointer',
                        flexShrink: 0,
                        boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.35), 0 1px 3px rgba(0,0,0,0.18)',
                      }}
                      onClick={openThemePicker}
                      title='Pick Theme Variable'
                    />
                  </div>
                );
              } else if (editor.type === 'menu-select') {
                let isDirty = false;
                const openMenuSelect = async () => {
                  await AdminSelectMenu({
                    isMultiple: false,
                    handleSelectedIds: (ids: string[]) => {
                      if (ids.length > 0) {
                        handlePropChange(actualKey, ids[0], true);
                        setTimeout(() => {
                          store.commitHistory();
                          store.emit('TREE_UPDATE');
                        }, 150);
                      }
                    },
                  });
                };

                inputEl = (
                  <div style={{ display: 'flex', gap: '4px', width: '100%', alignItems: 'center' }}>
                    <input
                      type='text'
                      class='prop-input'
                      value={val}
                      onInput={(e: any) => {
                        isDirty = true;
                        handlePropChange(actualKey, e.target.value, false, true);
                      }}
                      onBlur={() => {
                        if (isDirty) {
                          isDirty = false;
                          setTimeout(() => {
                            store.commitHistory();
                            store.emit('TREE_UPDATE');
                          }, 150);
                        }
                      }}
                      onKeyDown={(e: any) => e.key === 'Enter' && e.target.blur()}
                      style={{ flex: 1, minWidth: 0 }}
                    />
                    <button
                      class='button-base'
                      onClick={openMenuSelect}
                      style={{ padding: '0 8px', fontSize: '14px', lineHeight: '1', height: '28px' }}
                    >
                      ...
                    </button>
                  </div>
                );
              } else if (editor.type === 'image-select') {
                let isDirty = false;
                const openVirtualSelect = async () => {
                  await AdminSelectImage({
                    handleSelectedUrl: (url) => {
                      if (url.startsWith('/api/')) {
                        handlePropChange(actualKey, baseUrl(url), true);
                      } else {
                        handlePropChange(actualKey, baseUrl(`/api/image/${url}`), true);
                      }
                      setTimeout(() => {
                        store.commitHistory();
                        store.emit('TREE_UPDATE');
                      }, 150);
                    },
                  });
                };
                const openAssetSelect = async () => {
                  await AdminSelectImageAsset({
                    handleSelectedUrl: (url) => {
                      handlePropChange(actualKey, url, true);
                      setTimeout(() => {
                        store.commitHistory();
                        store.emit('TREE_UPDATE');
                      }, 150);
                    },
                  });
                };

                inputEl = (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', width: '100%' }}>
                    <input
                      type='text'
                      class='prop-input'
                      value={val}
                      onInput={(e: any) => {
                        isDirty = true;
                        handlePropChange(actualKey, e.target.value, false, true);
                      }}
                      onBlur={() => {
                        if (isDirty) {
                          isDirty = false;
                          setTimeout(() => {
                            store.commitHistory();
                            store.emit('TREE_UPDATE');
                          }, 150);
                        }
                      }}
                      onKeyDown={(e: any) => e.key === 'Enter' && e.target.blur()}
                    />
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button class='button-base' style={{ flex: 1, fontSize: '12px' }} onClick={openVirtualSelect}>
                        Virtual Album
                      </button>
                      <button class='button-base' style={{ flex: 1, fontSize: '12px' }} onClick={openAssetSelect}>
                        Public Asset
                      </button>
                    </div>
                  </div>
                );
              } else if (editor.type === 'carousel-cards') {
                const cards = Array.isArray(val) ? val : [];

                const updateCard = (index: number, newCardData: any) => {
                  const newCards = [...cards];
                  newCards[index] = { ...newCards[index], ...newCardData };
                  handlePropChange(actualKey, newCards, true);
                  setTimeout(() => {
                    store.commitHistory();
                    store.emit('TREE_UPDATE');
                  }, 150);
                };

                const addCard = () => {
                  const newCards = [
                    ...cards,
                    {
                      id: 'c_' + Math.random().toString(36).substring(2, 9),
                      src: '',
                      href: '',
                      target: '_self',
                      description: '',
                    },
                  ];
                  handlePropChange(actualKey, newCards, true);
                  setTimeout(() => {
                    store.commitHistory();
                    store.emit('TREE_UPDATE');
                  }, 150);
                };

                const moveCard = (index: number, direction: number) => {
                  if (index + direction < 0 || index + direction >= cards.length) return;
                  const newCards = [...cards];
                  const temp = newCards[index];
                  newCards[index] = newCards[index + direction];
                  newCards[index + direction] = temp;
                  handlePropChange(actualKey, newCards, true);
                  setTimeout(() => {
                    store.commitHistory();
                    store.emit('TREE_UPDATE');
                  }, 150);
                };

                const deleteCard = (index: number) => {
                  const newCards = [...cards];
                  newCards.splice(index, 1);
                  handlePropChange(actualKey, newCards, true);
                  setTimeout(() => {
                    store.commitHistory();
                    store.emit('TREE_UPDATE');
                  }, 150);
                };

                inputEl = (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', width: '100%' }}>
                    {cards.map((card: any, index: number) => {
                      let isDirtyDesc = false;
                      let isDirtyHref = false;

                      return (
                        <div
                          key={card.id || index}
                          style={{
                            border: '1px solid var(--adm-line)',
                            borderRadius: '6px',
                            padding: '12px',
                            backgroundColor: 'var(--secondary-bg-color)',
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
                            <strong style={{ fontSize: '12px', color: 'var(--primary-color)' }}>
                              Card {index + 1}
                            </strong>
                            <div style={{ display: 'flex', gap: '4px' }}>
                              <button
                                class='button-base'
                                style={{ padding: '2px 6px', fontSize: '12px' }}
                                onClick={() => moveCard(index, -1)}
                                disabled={index === 0}
                              >
                                ↑
                              </button>
                              <button
                                class='button-base'
                                style={{ padding: '2px 6px', fontSize: '12px' }}
                                onClick={() => moveCard(index, 1)}
                                disabled={index === cards.length - 1}
                              >
                                ↓
                              </button>
                              <button
                                class='button-base color-red'
                                style={{
                                  padding: '2px 6px',
                                  fontSize: '12px',
                                  backgroundColor: 'transparent',
                                  border: '1px solid var(--error-color)',
                                }}
                                onClick={() => deleteCard(index)}
                              >
                                ✕
                              </button>
                            </div>
                          </div>

                          <div style={{ marginBottom: '8px' }}>
                            {card.src ? (
                              <img
                                src={card.src}
                                style={{
                                  width: '100%',
                                  height: '80px',
                                  objectFit: 'contain',
                                  backgroundColor: 'var(--primary-bg-color)',
                                  marginBottom: '8px',
                                  borderRadius: '4px',
                                  border: '1px solid var(--adm-line)',
                                }}
                              />
                            ) : (
                              <div
                                style={{
                                  width: '100%',
                                  height: '80px',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  backgroundColor: 'var(--primary-bg-color)',
                                  marginBottom: '8px',
                                  borderRadius: '4px',
                                  color: '#999',
                                  fontSize: '12px',
                                  border: '1px solid var(--adm-line)',
                                }}
                              >
                                No Image
                              </div>
                            )}
                            <div style={{ display: 'flex', gap: '8px' }}>
                              <button
                                class='button-base'
                                style={{ flex: 1, fontSize: '11px' }}
                                onClick={async () => {
                                  await AdminSelectImage({
                                    handleSelectedUrl: (url) => {
                                      const finalUrl = url.startsWith('/api/')
                                        ? baseUrl(url)
                                        : baseUrl(`/api/image/${url}`);
                                      updateCard(index, { src: finalUrl });
                                    },
                                  });
                                }}
                              >
                                Virtual Album
                              </button>
                              <button
                                class='button-base'
                                style={{ flex: 1, fontSize: '11px' }}
                                onClick={async () => {
                                  await AdminSelectImageAsset({
                                    handleSelectedUrl: (url) => {
                                      updateCard(index, { src: url });
                                    },
                                  });
                                }}
                              >
                                Public Asset
                              </button>
                            </div>
                          </div>

                          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', marginBottom: '8px' }}>
                            <label style={{ fontSize: '11px', color: 'var(--primary-color-dim, #666)' }}>
                              Link URL
                            </label>
                            <input
                              type='text'
                              class='prop-input'
                              style={{ fontSize: '12px', padding: '6px' }}
                              value={card.href || ''}
                              onInput={(e: any) => {
                                isDirtyHref = true;
                                const newCards = [...cards];
                                newCards[index].href = e.target.value;
                                handlePropChange(actualKey, newCards, false, true);
                              }}
                              onBlur={() => {
                                if (isDirtyHref) {
                                  isDirtyHref = false;
                                  setTimeout(() => {
                                    store.commitHistory();
                                    store.emit('TREE_UPDATE');
                                  }, 150);
                                }
                              }}
                              onKeyDown={(e: any) => e.key === 'Enter' && e.target.blur()}
                            />
                          </div>

                          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', marginBottom: '8px' }}>
                            <label style={{ fontSize: '11px', color: 'var(--primary-color-dim, #666)' }}>
                              Link Target
                            </label>
                            <select
                              class='prop-input'
                              style={{ fontSize: '12px', padding: '6px' }}
                              value={card.target || '_self'}
                              onChange={(e: any) => updateCard(index, { target: e.target.value })}
                            >
                              <option value='_self'>Same Window</option>
                              <option value='_blank'>New Window</option>
                            </select>
                          </div>

                          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                            <label style={{ fontSize: '11px', color: 'var(--primary-color-dim, #666)' }}>
                              Description (HTML)
                            </label>
                            <textarea
                              class='prop-input'
                              rows={3}
                              style={{ fontSize: '12px', padding: '6px', resize: 'vertical' }}
                              value={card.description || ''}
                              onInput={(e: any) => {
                                isDirtyDesc = true;
                                const newCards = [...cards];
                                newCards[index].description = e.target.value;
                                handlePropChange(actualKey, newCards, false, true);
                              }}
                              onBlur={() => {
                                if (isDirtyDesc) {
                                  isDirtyDesc = false;
                                  setTimeout(() => {
                                    store.commitHistory();
                                    store.emit('TREE_UPDATE');
                                  }, 150);
                                }
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                    <button class='button-base button-d' style={{ padding: '8px', fontSize: '13px' }} onClick={addCard}>
                      + Add Card
                    </button>
                  </div>
                );
              } else if (editor.type === 'popup-list') {
                const items = Array.isArray(val) ? val : [];

                const commitPopupItems = (newItems: any[]) => {
                  handlePropChange(actualKey, newItems, true);
                  setTimeout(() => {
                    store.commitHistory();
                    store.emit('TREE_UPDATE');
                  }, 150);
                };

                const updatePopupItem = (index: number, patch: any, requiresRender: boolean = false) => {
                  const newItems = [...items];
                  newItems[index] = { ...newItems[index], ...patch };
                  handlePropChange(actualKey, newItems, requiresRender, !requiresRender);
                };

                const addPopupItem = () => {
                  commitPopupItems([...items, { text: `Item ${items.length + 1}`, url: '' }]);
                };

                const deletePopupItem = (index: number) => {
                  const newItems = [...items];
                  newItems.splice(index, 1);
                  commitPopupItems(newItems);
                };

                inputEl = (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', width: '100%' }}>
                    {items.map((item: any, index: number) => {
                      let isDirtyText = false;
                      let isDirtyUrl = false;

                      return (
                        <div
                          key={index}
                          style={{
                            border: '1px solid var(--adm-line)',
                            borderRadius: '6px',
                            padding: '10px',
                            backgroundColor: 'var(--secondary-bg-color)',
                          }}
                        >
                          <div
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              marginBottom: '8px',
                              alignItems: 'center',
                            }}
                          >
                            <strong style={{ fontSize: '12px', color: 'var(--primary-color)' }}>
                              Item {index + 1}
                            </strong>
                            <button
                              class='button-base color-red'
                              style={{
                                padding: '2px 6px',
                                fontSize: '12px',
                                backgroundColor: 'transparent',
                                border: '1px solid var(--error-color)',
                              }}
                              onClick={() => deletePopupItem(index)}
                            >
                              ✕
                            </button>
                          </div>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', marginBottom: '8px' }}>
                            <label style={{ fontSize: '11px', color: 'var(--primary-color-dim, #666)' }}>Text</label>
                            <input
                              type='text'
                              class='prop-input'
                              style={{ fontSize: '12px', padding: '6px' }}
                              value={item.text || ''}
                              onInput={(e: any) => {
                                isDirtyText = true;
                                updatePopupItem(index, { text: e.target.value });
                              }}
                              onBlur={() => {
                                if (isDirtyText) {
                                  isDirtyText = false;
                                  setTimeout(() => {
                                    store.commitHistory();
                                    store.emit('TREE_UPDATE');
                                  }, 150);
                                }
                              }}
                              onKeyDown={(e: any) => e.key === 'Enter' && e.target.blur()}
                            />
                          </div>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                            <label style={{ fontSize: '11px', color: 'var(--primary-color-dim, #666)' }}>URL</label>
                            <input
                              type='text'
                              class='prop-input'
                              style={{ fontSize: '12px', padding: '6px' }}
                              value={item.url || ''}
                              onInput={(e: any) => {
                                isDirtyUrl = true;
                                updatePopupItem(index, { url: e.target.value });
                              }}
                              onBlur={() => {
                                if (isDirtyUrl) {
                                  isDirtyUrl = false;
                                  setTimeout(() => {
                                    store.commitHistory();
                                    store.emit('TREE_UPDATE');
                                  }, 150);
                                }
                              }}
                              onKeyDown={(e: any) => e.key === 'Enter' && e.target.blur()}
                            />
                          </div>
                        </div>
                      );
                    })}
                    <button
                      class='button-base button-d'
                      style={{ padding: '8px', fontSize: '13px' }}
                      onClick={addPopupItem}
                    >
                      + Add Item
                    </button>
                  </div>
                );
              } else if (editor.type === 'css-vars') {
                const items = Array.isArray(val) ? val : [];

                const normalizeVarName = (name: string) => {
                  const trimmed = String(name || '').trim();
                  if (!trimmed) return '--variable-name';
                  return trimmed.startsWith('--') ? trimmed : `--${trimmed}`;
                };

                const commitCssVars = (newItems: any[]) => {
                  handlePropChange(actualKey, newItems, true);
                  setTimeout(() => {
                    store.commitHistory();
                    store.emit('TREE_UPDATE');
                  }, 150);
                };

                const commitCssVarValue = (index: number, patch: any) => {
                  const newItems = [...items];
                  newItems[index] = { ...newItems[index], ...patch };
                  commitCssVars(newItems);
                };

                const addCssVar = () => {
                  commitCssVars([...items, { name: '--variable-name', value: '' }]);
                };

                const deleteCssVar = (index: number) => {
                  const newItems = [...items];
                  newItems.splice(index, 1);
                  commitCssVars(newItems);
                };

                inputEl = (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', width: '100%' }}>
                    {items.map((item: any, index: number) => {
                      return (
                        <div
                          key={index}
                          style={{
                            border: '1px solid var(--adm-line)',
                            borderRadius: '6px',
                            padding: '10px',
                            backgroundColor: 'var(--secondary-bg-color)',
                          }}
                        >
                          <div
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              marginBottom: '8px',
                              alignItems: 'center',
                            }}
                          >
                            <strong style={{ fontSize: '12px', color: 'var(--primary-color)' }}>
                              CSS Variable {index + 1}
                            </strong>
                            <button
                              class='button-base color-red'
                              style={{
                                padding: '2px 6px',
                                fontSize: '12px',
                                backgroundColor: 'transparent',
                                border: '1px solid var(--error-color)',
                              }}
                              onClick={() => deleteCssVar(index)}
                            >
                              ✕
                            </button>
                          </div>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', marginBottom: '8px' }}>
                            <label style={{ fontSize: '11px', color: 'var(--primary-color-dim, #666)' }}>
                              Variable Name
                            </label>
                            <input
                              type='text'
                              class='prop-input'
                              style={{ fontSize: '12px', padding: '6px', fontFamily: 'monospace' }}
                              defaultValue={item.name || ''}
                              onBlur={(e: any) => {
                                const normalizedName = normalizeVarName(e.target.value);
                                if (normalizedName !== (item.name || '')) {
                                  e.target.value = normalizedName;
                                  commitCssVarValue(index, { name: normalizedName });
                                }
                              }}
                              onKeyDown={(e: any) => e.key === 'Enter' && e.target.blur()}
                            />
                          </div>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                            <label style={{ fontSize: '11px', color: 'var(--primary-color-dim, #666)' }}>Value</label>
                            <input
                              type='text'
                              class='prop-input'
                              style={{ fontSize: '12px', padding: '6px', fontFamily: 'monospace' }}
                              defaultValue={item.value || ''}
                              onBlur={(e: any) => {
                                const nextValue = e.target.value;
                                if (nextValue !== (item.value || '')) {
                                  commitCssVarValue(index, { value: nextValue });
                                }
                              }}
                              onKeyDown={(e: any) => e.key === 'Enter' && e.target.blur()}
                            />
                          </div>
                        </div>
                      );
                    })}
                    {items.length === 0 && (
                      <div
                        style={{
                          padding: '12px',
                          textAlign: 'center',
                          fontSize: '12px',
                          color: 'var(--secondary-text, #999)',
                          border: '1px dashed var(--primary-border)',
                          borderRadius: '6px',
                        }}
                      >
                        No CSS variables defined.
                      </div>
                    )}
                    <button
                      class='button-base button-d'
                      style={{ padding: '8px', fontSize: '13px' }}
                      onClick={addCssVar}
                    >
                      + Add CSS Variable
                    </button>
                  </div>
                );
              } else if (editor.type === 'chart-data') {
                const sampleDataMap: Record<string, string> = {
                  default: JSON.stringify(
                    {
                      labels: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul'],
                      series: [
                        { name: 'Series 1', data: [31, 40, 28, 51, 42, 109, 100] },
                        { name: 'Series 2', data: [11, 32, 45, 32, 34, 52, 41] },
                      ],
                    },
                    null,
                    2
                  ),
                  gauge: JSON.stringify({ value: 65, min: 0, max: 100 }, null, 2),
                };

                let isDirty = false;
                const loadSampleData = () => {
                  const currentChartType = node.props.chartType || 'pie';
                  const sample = currentChartType === 'gauge' ? sampleDataMap.gauge : sampleDataMap.default;
                  handlePropChange(actualKey, sample, true);
                  setTimeout(() => {
                    store.commitHistory();
                    store.emit('TREE_UPDATE');
                  }, 150);
                };

                inputEl = (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', width: '100%' }}>
                    <textarea
                      class='prop-input'
                      rows={10}
                      style={{ fontSize: '11px', fontFamily: 'monospace', whiteSpace: 'pre', overflow: 'auto' }}
                      onInput={(e: any) => {
                        isDirty = true;
                        handlePropChange(actualKey, e.target.value, false, true);
                      }}
                      onBlur={() => {
                        if (isDirty) {
                          isDirty = false;
                          setTimeout(() => {
                            store.commitHistory();
                            store.emit('TREE_UPDATE');
                          }, 150);
                        }
                      }}
                    >
                      {typeof val === 'string' ? val : JSON.stringify(val, null, 2)}
                    </textarea>
                    <button class='button-base' style={{ fontSize: '12px' }} onClick={loadSampleData}>
                      Load Sample Data
                    </button>
                  </div>
                );
              } else {
                let isDirty = false;
                inputEl = (
                  <input
                    type='text'
                    class='prop-input'
                    value={val}
                    onInput={(e: any) => {
                      isDirty = true;
                      handlePropChange(actualKey, e.target.value, false, true);
                    }}
                    onBlur={() => {
                      if (isDirty) {
                        isDirty = false;
                        setTimeout(() => {
                          store.commitHistory();
                          store.emit('TREE_UPDATE');
                        }, 150);
                      }
                    }}
                    onKeyDown={(e: any) => e.key === 'Enter' && e.target.blur()}
                  />
                );
              }

              return (
                <div class='prop-row'>
                  <label>{editor.label}</label>
                  <div class='prop-control'>{inputEl}</div>
                </div>
              );
            });
          };

          return (
            <div>
              {/* Base Properties */}
              {renderEditorMap('')}

              {/* Active Overrides */}
              {activeMediaRanges.map((m) => (
                <div
                  class='media-group'
                  style={{
                    marginTop: '16px',
                    borderTop: '2px solid var(--primary-border)',
                    paddingTop: '12px',
                    paddingBottom: '4px',
                  }}
                >
                  <div class='row-box' style={{ justifyContent: 'space-between', marginBottom: '12px' }}>
                    <div class='font-bold' style={{ fontSize: '12px', color: 'var(--primary-accent-color, #1890ff)' }}>
                      {m.label} Override
                    </div>
                    <button
                      class='color-red cursor-pointer'
                      style='border:none;background:none;font-size:12px;padding:0;'
                      onClick={() => {
                        const newProps = { ...node.props };
                        compDef.propEditors.forEach((editor: any) => {
                          if (editor.responsive) delete newProps[editor.key + m.value];
                        });
                        node.props = newProps;
                        store.emit('TREE_UPDATE');
                        renderPropertyPanel();
                      }}
                    >
                      ✕ Remove
                    </button>
                  </div>
                  {renderEditorMap(m.value)}
                </div>
              ))}

              {/* Add Override Dropdown */}
              <div
                style={{
                  marginTop: '20px',
                  textAlign: 'center',
                  backgroundColor: 'var(--secondary-bg-color)',
                  padding: '8px',
                  borderRadius: '4px',
                }}
              >
                <ActionMenu
                  label='+ Add Media Override'
                  items={MediaRanges.map((m) => m.label)}
                  onSelect={(label: string) => {
                    const m = MediaRanges.find((x) => x.label === label);
                    if (m) {
                      if (activeMediaRanges.includes(m)) {
                        Toast.error('Same responsive configuration (Query) already exists!');
                        return;
                      }

                      // init first responsive prop to trigger display immediately
                      const firstResp = compDef.propEditors.find((e: any) => e.responsive);
                      if (firstResp) {
                        handlePropChange(firstResp.key + m.value, firstResp.type === 'css-vars' ? [] : '');
                      }
                      renderPropertyPanel();
                    }
                  }}
                />
              </div>
            </div>
          );
        })()}

        {(() => {
          const path = store.getNodePath(node.id);
          let isChildOfGrid = false;
          if (path && path.length > 1) {
            const parent = path[path.length - 2];
            if (parent.type === 'block-grid' || parent.type === 'block-page') {
              isChildOfGrid = true;
            }
          }

          if (node.id === 'root-page' || isChildOfGrid) return null;

          return (
            <button
              class='btn-delete mt-l'
              onClick={async () => {
                const index = await ActionSheet.select({
                  title: 'Delete component?',
                  options: ['OK'],
                  cancelText: 'Cancel',
                });
                if (index !== 0) {
                  return;
                }
                store.removeNode(node.id);
              }}
            >
              Delete Component
            </button>
          );
        })()}
      </div>
    );
  };

  bindAdminUiCss();
  const css: CssProps = {
    display: 'flex',
    flexDirection: 'column',
    height: '100%',
    width: '100%',
    '.admin-design-body': {
      display: 'flex',
      flex: '1',
      overflow: 'hidden',
    },
    '.sidebar': {
      width: '300px',
      display: 'flex',
      flexDirection: 'column',
      borderRight: '1px solid var(--adm-line)',
      backgroundColor: 'var(--secondary-bg-color)',
    },
    '.sidebar-tabs': {
      display: 'flex',
      flexDirection: 'row',
      borderBottom: '1px solid var(--adm-line)',
    },
    '.tab-btn': {
      flex: 1,
      padding: '12px',
      textAlign: 'center',
      cursor: 'pointer',
      fontWeight: 'bold',
      fontSize: '13px',
      backgroundColor: 'var(--secondary-bg-color)',
      color: 'var(--primary-color-dim, #666)',
      borderBottom: '2px solid transparent',
      '&.active': {
        color: 'var(--primary-color, #1890ff)',
        borderBottom: '2px solid var(--primary-color, #1890ff)',
      },
    },
    '.toolbox': {
      flex: '1',
      borderBottom: '1px solid var(--adm-line)',
      overflowY: 'auto',
      padding: '16px',
    },
    '.toolbox-title': {
      fontWeight: 'bold',
      marginBottom: '16px',
      fontSize: '14px',
      textTransform: 'uppercase',
      color: 'var(--primary-color)',
    },
    '.tool-item': {
      padding: '8px 12px',
      border: '1px solid var(--adm-line)',
      borderRadius: '4px',
      marginBottom: '8px',
      backgroundColor: 'var(--primary-bg-color)',
      cursor: 'grab',
      '&:active': {
        cursor: 'grabbing',
      },
    },
    '.properties': {
      flex: '1',
      overflowY: 'auto',
      padding: '16px',
    },
    '.canvas': {
      flex: '1',
      display: 'flex',
      flexDirection: 'column',
      backgroundColor: '#eeeeee',
    },
    '.canvas-header': {
      height: '50px',
      display: 'flex',
      alignItems: 'center',
      padding: '0 16px',
      backgroundColor: 'var(--secondary-bg-color)',
      borderBottom: '1px solid var(--adm-line)',
      justifyContent: 'space-between',
    },
    '.canvas-body': {
      flex: '1',
      padding: '16px',
      overflow: 'auto',
      display: 'flex',
      justifyContent: 'center',
    },
    '.iframe-wrapper': {
      width: '100%',
      // Can be dynamic via state later for media query testing
      maxWidth: '100%',
      height: '100%',
      backgroundColor: 'white',
      boxShadow: '0 4px 6px rgba(0,0,0,0.1)',
      border: '1px solid var(--adm-line)',
      transition: 'width 0.3s ease',
    },
    '.property-form': {
      display: 'flex',
      flexDirection: 'column',
      gap: '12px',
    },
    '.property-header': {
      marginBottom: '8px',
      paddingBottom: '8px',
      borderBottom: '1px solid var(--adm-line)',
      display: 'flex',
      justifyContent: 'space-between',
    },
    '.property-id': {
      fontSize: '11px',
      color: '#888',
    },
    '.prop-row': {
      display: 'flex',
      flexDirection: 'column',
      gap: '4px',
      fontSize: '13px',
    },
    '.prop-input': {
      width: '100%',
      padding: '6px',
      border: '1px solid var(--adm-line)',
      borderRadius: '4px',
    },
    '.btn-delete': {
      backgroundColor: 'var(--error-color, #ff4d4f)',
      color: 'white',
      border: 'none',
      padding: '8px',
      borderRadius: '4px',
      cursor: 'pointer',
    },
  };

  let ifr!: HTMLIFrameElement;
  const [maxWidth, setMaxWidth] = createSignal('100%');
  onMount(() => {
    ifr.onload = () => {
      const cw = ifr.contentWindow as any;
      cw._lj_designStore = store;
      if (typeof cw._lj_designInit === 'function') {
        cw._lj_designInit(store);
      }
    };
    ifr.src = `${adminFrameHelper.getBase()}/cms`;
    store.on('NODE_SELECTED', renderPropertyPanel);
    store.on('HISTORY_CHANGED', renderHistoryNav);
    store.on('COMPONENT_SAVED', fetchSavedComponents);
    // Remove TREE_UPDATE to prevent focus loss during typing
    renderPropertyPanel();
    renderHistoryNav();
    renderSidebarState();
    renderHeader();
    fetchSavedComponents();

    currentContextName = 'New Page';
    currentContextIsComponent = false;
    currentUpdatetime = 0;

    if (props.pageId) {
      fetch(`/api/admin/page/get/${props.pageId}`)
        .then((r) => r.json())
        .then((data) => {
          if (data.status === 'ok' && data.result) {
            // Set the name and component type unconditionally if the page exists in db
            currentContextId = data.result.pageid || '';
            currentContextName = data.result.name || '';
            currentContextPackage = data.result.package || 'default';
            currentContextAccesslevel = data.result.accesslevel || '0';
            currentContextRemark = data.result.remark || '';
            currentContextIsComponent = data.result.is_component === 1;
            currentUpdatetime = data.result.updatetime || 0;
            renderHeader();

            // Then try loading the nodes tree
            if (data.result.json) {
              try {
                const tree = typeof data.result.json === 'string' ? JSON.parse(data.result.json) : data.result.json;
                const computeCss = (n: any) => {
                  if (n.props) {
                    Object.keys(n.props).forEach((k) => {
                      if (n.props[k] === '') {
                        delete n.props[k];
                      }
                    });
                  }
                  DesignUtils.compileResponsiveCssForNode(
                    n,
                    n.type === 'block-flex'
                      ? 'flex'
                      : n.type === 'block-grid' || n.type === 'block-page'
                      ? 'grid'
                      : undefined
                  );
                  if (n.children) {
                    n.children.forEach(computeCss);
                  }
                };
                computeCss(tree);
                store.setTree(tree);
              } catch (e) {
                console.error('Failed to parse page json', e);
              }
            }
          }
        })
        .catch((e) => console.error('Failed to fetch page', e));
    }
  });
  onCleanup(() => {
    store.off('NODE_SELECTED', renderPropertyPanel);
    store.off('HISTORY_CHANGED', renderHistoryNav);
    store.off('COMPONENT_SAVED', fetchSavedComponents);
  });

  return (
    <div css={css} class='adm adm-page'>
      <div
        class='admin-design-header'
        style={{
          display: 'flex',
          alignItems: 'center',
          padding: '8px 16px',
          borderBottom: '1px solid var(--adm-line)',
        }}
      >
        {headerDom}
        <div class='row-box' style={{ gap: '12px' }}>
          {historyNavDom}
          <button
            class='button-base'
            onClick={() => {
              const astClone = JSON.parse(JSON.stringify(store.tree));
              const computeCss = (n: any) => {
                if (n.props) {
                  Object.keys(n.props).forEach((k) => {
                    if (n.props[k] === '') {
                      delete n.props[k];
                    }
                  });
                }
                DesignUtils.compileResponsiveCssForNode(
                  n,
                  n.type === 'block-flex'
                    ? 'flex'
                    : n.type === 'block-grid' || n.type === 'block-page'
                    ? 'grid'
                    : undefined
                );
                if (n.children) {
                  n.children.forEach(computeCss);
                }
              };
              computeCss(astClone);

              DesignUtils.showSaveDialog(
                currentContextId,
                currentContextName,
                currentContextPackage,
                currentContextAccesslevel,
                currentContextRemark,
                currentContextIsComponent,
                currentUpdatetime,
                astClone,
                (
                  newId: string,
                  newName: string,
                  newPackage: string,
                  newAccesslevel: string,
                  newRemark: string,
                  isComponent: boolean,
                  newStamp: number
                ) => {
                  currentContextId = newId;
                  currentContextName = newName;
                  currentContextPackage = newPackage;
                  currentContextAccesslevel = newAccesslevel;
                  currentContextRemark = newRemark;
                  currentContextIsComponent = isComponent;
                  currentUpdatetime = newStamp;
                  renderHeader();
                  if (isComponent) {
                    activeSidebarTab = 'components';
                    renderSidebarState();
                    store.emit('COMPONENT_SAVED');
                  }
                }
              );
            }}
          >
            Save...
          </button>
          <label class='adm-check'>
            <input
              type='checkbox'
              checked={store.isPreviewMode}
              onChange={() => {
                store.isPreviewMode = !store.isPreviewMode;
                store.emit('PREVIEW_TOGGLED');
              }}
            />
            Preview
          </label>
          <ActionMenu
            label='View'
            items={['Desktop', 'Tablet', 'Mobile']}
            onSelect={(device: string) => {
              if (device === 'Desktop') setMaxWidth('100%');
              if (device === 'Tablet') setMaxWidth('768px');
              if (device === 'Mobile') setMaxWidth('375px');
            }}
          />
          <ActionMenu
            label='Page Options'
            items={['Page Properties', 'View JSON']}
            onSelect={(label: string) => {
              if (label === 'Page Properties') {
                store.selectNode('root-page');
              } else if (label === 'View JSON') {
                DesignUtils.showJsonTree(store.tree);
              }
            }}
          />
        </div>
      </div>
      <div class='admin-design-body'>
        <div class='sidebar'>
          {sidebarTabsDom}
          {sidebarContentDom}

          <div class='properties'>
            <div class='toolbox-title'>Properties</div>
            {propertyPanelDom}
          </div>
        </div>
        <div class='canvas'>
          <div class='canvas-body'>
            <div class='iframe-wrapper' style={() => ({ maxWidth: maxWidth() })}>
              <iframe ref={(el) => (ifr = el)} class='w-100p h-100p' style='border:none'></iframe>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
