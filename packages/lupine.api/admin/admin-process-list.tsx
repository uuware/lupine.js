import { createSignal, onMount } from 'lupine.core';
import { CssProps, getRenderPageProps } from 'lupine.web';
import { createField } from 'lupine.web';
import { ActionSheet, Toast } from 'lupine.native.components';
import { adminFrameHelper } from './admin-frame-helper';
import { AdminProcessEditPage } from './admin-process-edit';
import { Icon, ActionMenu, Pager, SearchBox, SelectBox, openDialog } from './ui/admin-ui';
import { bindAdminUiCss } from './ui/admin-ui-css';

const tableName = '$__s_process';
const PAGE_LIMIT = 10;

export const getProcessList = async (
  searchValue?: string,
  pg_i?: number,
  pg_limit?: number,
  sortKey?: string
): Promise<{ status: string; message: string; results: any[]; pageIndex: number; count: number }> => {
  const result = await getRenderPageProps().renderPageFunctions.fetchData('/api/admin/process/list', {
    pg_i,
    pg_l: pg_limit,
    searchValue,
    sortKey,
  });
  return result.json;
};

const fetchProcessDelete = async (id: string) => {
  const data = await getRenderPageProps().renderPageFunctions.fetchData(`/api/admin/process/delete/${id}`);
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
    props.onEdit && props.onEdit(props.item.processid);
  };

  const onRemoveLocal = async (ev: MouseEvent) => {
    props.onDelete && props.onDelete(props.item.processid);
  };

  const makeDom = (item: any) => {
    return (
      <>
        <td>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            {!isSelectMode && <input type='checkbox' class='admin-check-box' value={item.processid} />}
            {props.onSelectedId ? (
              <div
                class='a-process-sel-link cursor-pointer underline'
                onClick={() => props.onSelectedId!(item.processid, item.name)}
              >
                {item.processid}
              </div>
            ) : (
              <span style={{ fontWeight: 'bold' }}>{item.processid}</span>
            )}
          </div>
        </td>
        <td class='a-process-lst-row-name'>
          <span style={{ fontWeight: 'bold' }}>{item.name || '-'}</span>
        </td>
        <td>
          <span class='a-process-lst-gray'>{item.package || '-'}</span>
        </td>
        <td>{item.accesslevel}</td>
        {!isSelectMode && <td>{item.remark || '-'}</td>}
        {!isSelectMode && (
          <td>
            {/* item.updatetime is timestamp integer */}
            <span class='a-process-lst-gray'>{item.updatetime ? new Date(item.updatetime).toLocaleString() : '-'}</span>
          </td>
        )}
        {!isSelectMode && (
          <td class='a-process-lst-row-ctl'>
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
  return <tr class={`a-process-lst-row-${props.item.processid}`}>{makeDom(props.item)}</tr>;
};

export interface AdminProcessListPageProps {
  isMultiple?: boolean;
  selectedIds?: string[];
  handleSelectedIds?: (ids: string[]) => void;
  css?: CssProps;
}

export const AdminProcessPage = () => <AdminProcessListPage />;

export const AdminProcessListPage = (props: AdminProcessListPageProps) => {
  const isSelectMode = !!props.handleSelectedIds;
  const itemNameMap: Record<string, string> = {};

  let searchValue: string = '';
  let sortKey = 'updatetime';

  const [hideMore, setHideMore] = createSignal(true);
  let list!: HTMLElement;
  onMount(() => onSearch());

  const onDeleteLocal = async (id: string) => {
    const idx = await ActionSheet.select({
      title: `Are you sure you want to delete process ${id}?`,
      options: ['Confirm'],
      cancelText: 'Cancel',
    });
    if (idx === 0) {
      const result = await fetchProcessDelete(id);
      if (result.status === 'ok') {
        await onSearch(searchValue);
        Toast.success('Deleted: ' + id);
      } else {
        Toast.error(result.message || 'Error deleting');
      }
    }
  };

  const onEditLocal = async (id: string) => {
    await adminFrameHelper.addPanel('Process: ' + id, <AdminProcessEditPage processId={id} />);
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
      <div class='row-box pb-m a-process-sel-box'>
        Selected:
        {props.selectedIds?.filter(Boolean).map((id) => (
          <span class='a-process-sel-tag'>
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

  const onNewProcess = async () => {
    await adminFrameHelper.addPanel('New Process', <AdminProcessEditPage processId='' />);
  };

  const makeList = async () => {
    const pageLimit = Number(getRenderPageProps().query['pg_l'] || '0') || PAGE_LIMIT;
    const result = await getProcessList(searchValue, pageIndex, pageLimit, sortKey);
    if (result.status !== 'ok') {
      Toast.error(result.message || 'Error loading');
      return '';
    }
    pageIndex = result.pageIndex;

    result.results.forEach((u) => (itemNameMap[u.processid] = u.name));

    return (
      <div>
        <Pager
          total={() => result.count}
          limit={() => pageLimit}
          offset={() => pageIndex * pageLimit}
          onChange={(offset) => onPageClick(Math.floor(offset / pageLimit))}
        />
        <table class='main-data-list a-process-lst-main-tbl'>
          <tr>
            <th class='a-process-lst-id'>Process ID</th>
            <th>Name</th>
            <th>Package</th>
            <th>Access Level</th>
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
    '.a-process-lst-row-name': {
      textAlign: 'left',
    },
    '.a-process-lst-row-ctl': {
      cursor: 'pointer',
      width: '70px',
    },
    '.a-process-lst-row-ctl .ctl-box': {
      display: 'flex',
      whiteSpace: 'nowrap',
    },
    '.a-process-lst-header-sort': {
      fontSize: '12px',
    },
    '.a-process-lst-gray': {
      color: 'var(--secondary-color)',
      fontSize: '12px',
    },
    '.a-process-sel-box': {
      display: 'flex',
      alignItems: 'center',
      lineHeight: 2,
      flexWrap: 'wrap',
      gap: '8px',
    },
    '.a-process-sel-tag': {
      padding: '2px 8px',
      borderRadius: '4px',
      backgroundColor: 'var(--secondary-bg-color)',
      position: 'relative',
      fontSize: '12px',
    },
    '.a-process-sel-tag .adm-icon-btn': {
      padding: '0',
      position: 'absolute',
      right: '-5px',
      top: '-4px',
      color: 'red',
      cursor: 'pointer',
      width: '16px',
      height: '16px',
    },
    '.a-process-test-box': {
      maxWidth: '900px',
    },
    '.a-process-test-box textarea': {
      minHeight: '180px',
      fontFamily: 'monospace',
      resize: 'vertical',
    },
    '.a-process-test-result': {
      minHeight: '180px',
      padding: '8px',
      border: 'var(--primary-border)',
      backgroundColor: 'var(--secondary-bg-color)',
      overflow: 'auto',
      whiteSpace: 'pre-wrap',
    },
    ...props.css,
  };

  const onExport = () => {
    setHideMore(!hideMore());
  };

  const onTestProcess = async () => {
    await adminFrameHelper.addPanel('Process Test', <AdminProcessTestPage />);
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
    const url = `/api/admin/process/export?ids=${idsParam}`;
    const a = document.createElement('a');
    a.href = url;
    a.download = '';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  return (
    <div css={css} class={() => `adm adm-page adm-card ${hideMore() ? 'admin-lst-hide-more' : ''}`}>
      <div class='admin-sub-title' style={{ marginBottom: '16px' }}>
        {isSelectMode ? 'Select Process' : 'Process Management'}
      </div>
      <div class='row-box pb-m' style={{ gap: '16px', alignItems: 'center' }}>
        <SearchBox onSearch={onSearch} />
        <div class='a-process-lst-header-sort' style={{ display: 'flex', alignItems: 'center' }}>
          Sort By: &nbsp;
          <SelectBox
            options={['Updated Time', 'Process ID']}
            value='Updated Time'
            onChange={(text: string) => {
              if (text === 'Updated Time') {
                sortKey = 'updatetime';
              } else if (text === 'Process ID') {
                sortKey = 'processid';
              }
              onSearch(searchValue);
            }}
          />
        </div>
        {!isSelectMode && (
          <button onClick={onNewProcess} class='button-base'>
            New Process
          </button>
        )}
        {!isSelectMode && (
          <ActionMenu
            label='More...'
            items={['Export', 'Test']}
            onSelect={(text: string) => {
              if (text === 'Export') {
                onExport();
              } else if (text === 'Test') {
                onTestProcess();
              }
            }}
          />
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

export const AdminProcessTestPage = ({ processId: defaultProcessId = '' }: { processId?: string }) => {
  const id = createField(defaultProcessId);
  const body = createField('{\n  "processmode": "3"\n}');
  const [resultDom, setResultDom] = createSignal<any>(<pre class='a-process-test-result'></pre>);

  const css: CssProps = {
    display: 'flex',
    flexDirection: 'column',
    padding: '0 8px',
    '.a-process-test-box': {
      maxWidth: '900px',
    },
    '.a-process-test-row': {
      display: 'flex',
      alignItems: 'center',
      gap: '8px',
      marginBottom: '12px',
    },
    '.a-process-test-label': {
      width: '120px',
      fontWeight: 'bold',
    },
    '.a-process-test-body': {
      minHeight: '180px',
      fontFamily: 'monospace',
      resize: 'vertical',
    },
    '.a-process-test-result': {
      minHeight: '180px',
      padding: '8px',
      border: 'var(--primary-border)',
      backgroundColor: 'var(--secondary-bg-color)',
      overflow: 'auto',
      whiteSpace: 'pre-wrap',
    },
  };

  const onSelectProcess = async () => {
    const currentId = id().trim();
    await AdminSelectProcess({
      isMultiple: false,
      selectedIds: currentId ? [currentId] : [],
      handleSelectedIds: (ids: string[]) => {
        id.set(ids[0] || '');
      },
    });
  };

  const onEditProcess = async () => {
    const processId = id().trim();
    if (!processId) {
      Toast.warning('Please input process id.');
      return;
    }
    await adminFrameHelper.addPanel('Process: ' + processId, <AdminProcessEditPage processId={processId} />);
  };

  const onRunProcess = async () => {
    const processId = id().trim();
    const bodyText = body().trim();

    if (!processId) {
      Toast.warning('Please input process id.');
      return;
    }

    let postBody: Record<string, any> = {};
    if (bodyText) {
      try {
        const parsed = JSON.parse(bodyText);
        if (!parsed || Array.isArray(parsed) || typeof parsed !== 'object') {
          Toast.warning('Post body must be a JSON object.');
          return;
        }
        postBody = parsed;
      } catch (e: any) {
        Toast.error('Invalid JSON: ' + (e?.message || e));
        return;
      }
    }

    setResultDom(<pre class='a-process-test-result'>Running...</pre>);
    const response = await getRenderPageProps().renderPageFunctions.fetchData(
      `/api/admin/process/run/${encodeURIComponent(processId)}`,
      postBody
    );
    const result = response?.json ?? { text: response?.text ?? '' };
    setResultDom(<pre class='a-process-test-result'>{JSON.stringify(result, null, 2)}</pre>);
  };

  return (
    <div css={css}>
      <div class='admin-sub-title' style={{ marginBottom: '16px' }}>
        Process Test
      </div>
      <div class='a-process-test-box'>
        <div class='a-process-test-row'>
          <label class='a-process-test-label'>Process ID:</label>
          <input class='input-base flex-1' type='text' {...id.input} />
          <button class='button-base' onClick={onSelectProcess}>
            Select
          </button>
          <button class='button-base' onClick={onEditProcess}>
            Edit
          </button>
        </div>
        <div class='mb-m'>
          <label class='a-process-test-label'>Post Body JSON:</label>
          <textarea class='input-base w-100p a-process-test-body' {...body.input}></textarea>
        </div>
        <div class='row-box pb-m'>
          <button class='button-base' onClick={onRunProcess}>
            Run
          </button>
        </div>
        <div class='mb-m'>Result:</div>
        {resultDom}
      </div>
    </div>
  );
};

export interface AdminSelectProcessProps {
  isMultiple?: boolean;
  selectedIds?: string[];
  handleSelectedIds: (ids: string[]) => void;
}

export const AdminSelectProcess = async (props: AdminSelectProcessProps) => {
  const handleSelectedIds = async (ids: string[]) => {
    closeFn();
    props.handleSelectedIds(ids);
  };
  const content = (
    <AdminProcessListPage
      isMultiple={props.isMultiple}
      selectedIds={props.selectedIds}
      handleSelectedIds={handleSelectedIds}
      css={{ padding: '0 8px 8px 8px' }}
    />
  );

  const closeFn = await openDialog({ title: 'Select Process', width: '960px', content: () => content });
};
