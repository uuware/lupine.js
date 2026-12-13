import { createSignal, onMount } from 'lupine.core';
import { CssProps, getRenderPageProps, PageProps } from 'lupine.web';
import { ActionSheet, Toast } from 'lupine.native.components';
import { adminFrameHelper } from './admin-frame-helper';
import { AdminMenuEditPage } from './admin-menu-edit';
import { baseUrl } from './service/fetch-data';
import { Icon, Pager, SearchBox, SelectBox, openDialog } from './ui/admin-ui';
import { bindAdminUiCss } from './ui/admin-ui-css';

const tableName = '$__s_menu';
const PAGE_LIMIT = 10;

export const getMenuList = async (
  searchValue?: string,
  pg_i?: number,
  pg_limit?: number,
  sortKey?: string
): Promise<{ status: string; message: string; results: any[]; pageIndex: number; count: number }> => {
  const result = await getRenderPageProps().renderPageFunctions.fetchData('/api/admin/menu/list', {
    pg_i,
    pg_l: pg_limit,
    searchValue,
    sortKey,
  });
  return result.json;
};

const fetchTableDelete = async (tableName: string, id: string) => {
  const data = await getRenderPageProps().renderPageFunctions.fetchData(
    `/api/admin/menu/delete/${encodeURIComponent(id)}`,
    {}
  );
  return data.json;
};

const ContentOneRow = (props: {
  item: any;
  onSelectedId?: (id: string, name: string) => void;
  onDelete?: (id: string) => void;
  onEdit?: (id: string) => void;
}) => {
  const isSelectMode = !!props.onSelectedId;

  const onEditLocal = async (ev: any) => {
    props.onEdit && props.onEdit(props.item.menuid);
  };

  const onRemoveLocal = async (ev: MouseEvent) => {
    props.onDelete && props.onDelete(props.item.menuid);
  };

  const makeDom = (item: any) => {
    return (
      <>
        <td>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            {!isSelectMode && <input type='checkbox' class='admin-check-box' value={item.menuid} />}
            {props.onSelectedId ? (
              <div
                class='a-menu-sel-link cursor-pointer underline'
                onClick={() => props.onSelectedId!(item.menuid, item.name)}
              >
                {item.menuid}
              </div>
            ) : (
              item.menuid
            )}
          </div>
        </td>
        <td class='a-menu-lst-row-name'>
          <span style={{ fontWeight: 'bold' }}>{item.name || '(No Name)'}</span>
        </td>
        <td>
          <span class='a-menu-lst-gray'>{item.package || '-'}</span>
        </td>
        {!isSelectMode && <td>{item.remark || '-'}</td>}
        {!isSelectMode && (
          <td>
            <span class='a-menu-lst-gray'>{item.updatetime ? new Date(item.updatetime).toLocaleString() : '-'}</span>
          </td>
        )}
        {!isSelectMode && (
          <td class='a-menu-lst-row-ctl'>
            <div class='ctl-box'>
              <span class='adm-icon-btn mr-m' onClick={onEditLocal} title='Edit'>
                <Icon name='edit' size={16} />
              </span>
              <span class='adm-icon-btn color-red' onClick={onRemoveLocal} title='Delete'>
                <Icon name='close' size={16} />
              </span>
            </div>
          </td>
        )}
      </>
    );
  };
  return <tr class={`a-menu-lst-row-${props.item.menuid}`}>{makeDom(props.item)}</tr>;
};

export const AdminMenuSinglePage = async (props: PageProps) => {
  return <AdminMenuPage />;
};

export const AdminMenuPage = () => <AdminMenuListPage />;

export interface AdminMenuListPageProps {
  isMultiple?: boolean;
  selectedIds?: string[];
  handleSelectedIds?: (ids: string[]) => void;
  css?: CssProps;
}

export const AdminMenuListPage = (props: AdminMenuListPageProps) => {
  const isSelectMode = !!props.handleSelectedIds;
  const itemNameMap: Record<string, string> = {};

  let searchValue: string = '';
  let sortKey = 'updatetime';

  const [hideMore, setHideMore] = createSignal(true);
  let list!: HTMLElement;
  onMount(() => onSearch());

  const onDeleteLocal = async (id: string) => {
    const idx = await ActionSheet.select({
      title: `Are you sure you want to delete menu "${id}"?`,
      options: ['Confirm'],
      cancelText: 'Cancel',
    });
    if (idx === 0) {
      const result = await fetchTableDelete(tableName, id);
      if (result.status === 'ok') {
        await onSearch(searchValue);
        Toast.success('Deleted: ' + id);
      } else {
        Toast.error(result.message || 'Error deleting');
      }
    }
  };

  const onEditLocal = async (id: string) => {
    await adminFrameHelper.addPanel('Menu: ' + id, <AdminMenuEditPage menuId={id} />);
  };

  const onSelectedId = (id: string, name: string) => {
    itemNameMap[id] = name;
    if (props.isMultiple) {
      if (props.selectedIds && !props.selectedIds.includes(id)) {
        props.selectedIds.push(id);
        setSelectedDom(makeSelectedList());
      }
    } else {
      props.handleSelectedIds && props.handleSelectedIds([id]);
    }
  };

  const onSelectedMultiIds = () => {
    const ids = (props.selectedIds || []).filter((id) => !!id);
    props.handleSelectedIds && props.handleSelectedIds(ids);
  };

  const onUnSelectedId = (id: string) => {
    if (props.selectedIds) {
      props.selectedIds.splice(props.selectedIds.indexOf(id), 1);
      setSelectedDom(makeSelectedList());
    }
  };

  const makeSelectedList = () => {
    return (
      <div class='row-box pb-m a-menu-sel-box'>
        Selected:
        {props.selectedIds?.filter(Boolean).map((id) => (
          <span class='a-menu-sel-tag'>
            {id + ': ' + (itemNameMap[id] || id)}
            <span class='adm-icon-btn' onClick={() => onUnSelectedId(id)}>
              <Icon name='close' size={16} />
            </span>
          </span>
        ))}
        <button class='button-base button-s ml-m' onClick={onSelectedMultiIds}>
          Confirm
        </button>
      </div>
    );
  };

  const onSearch = async (search?: string) => {
    searchValue = (search || '').trim();
    setListDom(await makeList());
  };

  let pageIndex = 0;
  const onPageClick = async (index: number) => {
    pageIndex = index;
    setListDom(await makeList());
  };

  const onNewMenu = async () => {
    await adminFrameHelper.addPanel('Menu: new', <AdminMenuEditPage menuId='' />);
  };

  const makeList = async () => {
    const pageLimit = Number(getRenderPageProps().query['pg_l'] || '0') || PAGE_LIMIT;
    const result = await getMenuList(searchValue, pageIndex, pageLimit, sortKey);
    if (result.status !== 'ok') {
      Toast.error(result.message || 'Error loading');
      return '';
    }
    pageIndex = result.pageIndex;
    result.results.forEach((u) => (itemNameMap[u.menuid] = u.name));

    return (
      <div>
        <Pager
          total={() => result.count}
          limit={() => pageLimit}
          offset={() => pageIndex * pageLimit}
          onChange={(offset) => onPageClick(Math.floor(offset / pageLimit))}
        />
        <table class='main-data-list a-menu-lst-main-tbl'>
          <tr>
            <th class='a-menu-lst-id'>ID</th>
            <th>Name</th>
            <th>Package</th>
            {!isSelectMode && <th>Remark</th>}
            {!isSelectMode && <th>Update Time</th>}
            {!isSelectMode && <th>Action</th>}
          </tr>
          {result.results.map((item) => (
            <ContentOneRow
              item={item}
              onSelectedId={isSelectMode ? onSelectedId : undefined}
              onDelete={isSelectMode ? undefined : onDeleteLocal}
              onEdit={isSelectMode ? undefined : onEditLocal}
            />
          ))}
        </table>
        <Pager
          total={() => result.count}
          limit={() => pageLimit}
          offset={() => pageIndex * pageLimit}
          onChange={(offset) => onPageClick(Math.floor(offset / pageLimit))}
        />
      </div>
    );
  };

  const [listDom, setListDom] = createSignal<any>('');
  const [selectedDom, setSelectedDom] = createSignal<any>(makeSelectedList());

  bindAdminUiCss();
  const css: CssProps = {
    display: 'flex',
    flexDirection: 'column',
    '&.admin-lst-hide-more .admin-control-box, &.admin-lst-hide-more .admin-check-box': {
      display: 'none',
    },
    '.admin-sub-title': {
      marginBottom: '16px',
    },
    '.admin-search-box, .admin-control-box': {
      gap: '16px',
      alignItems: 'center',
    },
    '.a-menu-lst-row-name': {
      textAlign: 'left',
    },
    '.a-menu-lst-row-ctl': {
      cursor: 'pointer',
      width: '70px',
    },
    '.a-menu-lst-row-ctl .ctl-box': {
      display: 'flex',
      whiteSpace: 'nowrap',
    },
    '.a-menu-lst-header-sort': {
      fontSize: '12px',
    },
    '.a-menu-lst-gray': {
      color: 'var(--secondary-color)',
      fontSize: '12px',
    },
    '.a-menu-sel-box': {
      display: 'flex',
      alignItems: 'center',
      lineHeight: 2,
      flexWrap: 'wrap',
      gap: '8px',
    },
    '.a-menu-sel-tag': {
      padding: '2px 8px',
      borderRadius: '4px',
      backgroundColor: 'var(--secondary-bg-color)',
      position: 'relative',
      fontSize: '12px',
    },
    '.a-menu-sel-tag .adm-icon-btn': {
      padding: '0',
      position: 'absolute',
      right: '-5px',
      top: '-4px',
      color: 'red',
      cursor: 'pointer',
      width: '16px',
      height: '16px',
    },
    ...props.css,
  };

  const onMore = () => {
    setHideMore(!hideMore());
  };

  const onExportSelected = () => {
    const checkboxes = list.querySelectorAll<HTMLInputElement>('.admin-check-box');
    const ids = Array.from(checkboxes)
      .filter((cb) => cb.checked)
      .map((cb) => cb.value);
    if (ids.length === 0) {
      Toast.warning('Please select items to export.');
      return;
    }
    const idsParam = encodeURIComponent(ids.join(','));
    const url = baseUrl(`/api/admin/menu/export?ids=${idsParam}`);
    const a = document.createElement('a');
    a.href = url;
    a.download = '';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  return (
    <div css={css} class={() => `adm adm-page adm-card ${hideMore() ? 'admin-lst-hide-more' : ''}`}>
      <div class='admin-sub-title'>{isSelectMode ? 'Select Menu' : 'Menu Management'}</div>
      <div class='row-box pb-m admin-search-box'>
        <SearchBox onSearch={onSearch} />
        <div class='a-menu-lst-header-sort' style={{ display: 'flex', alignItems: 'center' }}>
          Sort By: &nbsp;
          <SelectBox
            options={['Updated Time', 'Name', 'ID']}
            value='Updated Time'
            onChange={(text: string) => {
              if (text === 'Updated Time') {
                sortKey = 'updatetime';
              } else if (text === 'Name') {
                sortKey = 'name';
              } else if (text === 'ID') {
                sortKey = 'menuid';
              }
              onSearch(searchValue);
            }}
          />
        </div>
        {!isSelectMode && (
          <button onClick={onNewMenu} class='button-base'>
            New Menu
          </button>
        )}
        {!isSelectMode && (
          <button onClick={onMore} class='button-base'>
            More...
          </button>
        )}
      </div>
      <div class='row-box pb-m admin-control-box'>
        {!isSelectMode && (
          <button onClick={onExportSelected} class='button-base'>
            Export Selected
          </button>
        )}
      </div>
      {props.isMultiple && selectedDom}
      <div class='list' ref={(el) => (list = el)}>
        {listDom}
      </div>
    </div>
  );
};

export interface AdminSelectMenuProps {
  isMultiple?: boolean;
  selectedIds?: string[];
  handleSelectedIds: (ids: string[]) => void;
}

export const AdminSelectMenu = async (props: AdminSelectMenuProps) => {
  const handleSelectedIds = async (ids: string[]) => {
    closeFn();
    props.handleSelectedIds(ids);
  };
  const content = (
    <AdminMenuListPage
      isMultiple={props.isMultiple}
      selectedIds={props.selectedIds}
      handleSelectedIds={handleSelectedIds}
      css={{ padding: '0 8px 8px 8px' }}
    />
  );

  const closeFn = await openDialog({ title: 'Select Menu', width: '960px', content: () => content });
};
