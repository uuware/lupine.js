import {
  CssProps,
  getRenderPageProps,
  RefProps,
  HtmlVar,
  EditableLabel,
  ModalWindow,
  NotificationColor,
  NotificationMessage,
  PagingLink,
  FloatWindowCloseProps,
  ActionSheetSelectPromise,
} from 'lupine.components';

export type TokenProps = {
  id?: string;
  token?: string;
  displayToken?: string;
  description: string;
  timestamp?: number;
};

const getTokenData = async (pageIndex = 0, searchText: string = '') => {
  const response = await getRenderPageProps().renderPageFunctions.fetchData('/api/admin/tokens/list', {
    q: searchText,
  });
  const dataResponse = await response.json;
  let pageLimit = 15;
  let tokenList: TokenProps[] = [];
  if (dataResponse && dataResponse.status === 'ok') {
    tokenList = dataResponse.result;
    pageLimit = dataResponse.pageLimit;
    tokenList;
  }

  const itemsCount = tokenList.length;
  let maxPages = Math.floor(itemsCount / pageLimit);
  if (itemsCount % pageLimit !== 0) {
    maxPages++;
  }
  if (pageIndex > maxPages - 1) {
    pageIndex = maxPages - 1;
  }
  const offset = pageIndex * pageLimit;
  return {
    status: 'ok',
    itemsCount,
    pageIndex,
    pageLimit,
    result: tokenList.slice(offset, offset + pageLimit),
  };
};
const generateToken = async () => {
  const response = await getRenderPageProps().renderPageFunctions.fetchData('/api/admin/tokens/generate', {});
  const dataResponse = await response.json;
  if (dataResponse && dataResponse.status === 'ok') {
    NotificationMessage.sendMessage(dataResponse.message || 'Token generated successfully', NotificationColor.Success);
  } else {
    NotificationMessage.sendMessage(dataResponse.message || 'Failed to generate token', NotificationColor.Error);
  }
  return dataResponse.result;
};
const addTokenData = async (item: TokenProps) => {
  const response = await getRenderPageProps().renderPageFunctions.fetchData('/api/admin/tokens/add', { ...item });
  const dataResponse = await response.json;
  if (dataResponse && dataResponse.status === 'ok') {
    NotificationMessage.sendMessage(dataResponse.message || 'Token added successfully', NotificationColor.Success);
  } else {
    NotificationMessage.sendMessage(dataResponse.message || 'Failed to add token', NotificationColor.Error);
  }
  return { ...item };
};

const removeTokenData = async (id: string) => {
  const response = await getRenderPageProps().renderPageFunctions.fetchData('/api/admin/tokens/remove', { id });
  const dataResponse = await response.json;
  if (dataResponse && dataResponse.status === 'ok') {
    NotificationMessage.sendMessage(dataResponse.message || 'Token removed successfully', NotificationColor.Success);
  } else {
    NotificationMessage.sendMessage(dataResponse.message || 'Failed to remove token', NotificationColor.Error);
  }
};
const updateTokenData = async (item: TokenProps) => {
  const response = await getRenderPageProps().renderPageFunctions.fetchData('/api/admin/tokens/update', { ...item });
  const dataResponse = await response.json;
  if (dataResponse && dataResponse.status === 'ok') {
    NotificationMessage.sendMessage(dataResponse.message || 'Token updated successfully', NotificationColor.Success);
  } else {
    NotificationMessage.sendMessage(dataResponse.message || 'Failed to update token', NotificationColor.Error);
  }
  return { ...item };
};

type TokenDataUpdateProps = {
  save?: (isNew: boolean) => Promise<TokenProps | null>;
  cancel?: () => void;
};
// show dialog to edit one item, and call update when save the result
const showTokenEditItem = async (item: TokenProps, update: (item: TokenProps) => void, isNew: boolean) => {
  const handleClicked = async (index: number) => {
    if (index === 1) {
      updateFn.cancel?.();
      modalClose();
    }
    if (index === 0) {
      const newItem = await updateFn.save?.(isNew);
      if (newItem) {
        update(newItem);
        modalClose();
      }
    }
  };
  const updateFn: TokenDataUpdateProps = {};
  const modalClose = await ModalWindow.show({
    title: isNew ? 'Add Token' : 'Edit Token Description',
    buttons: ['Save', 'Cancel'],
    contentMinWidth: '500px',
    handleClicked,
    children: <TokenEditItem item={item} update={updateFn}></TokenEditItem>,
    closeWhenClickOutside: false,
  });
};

// edit one item
export const TokenEditItem = (props: { item: TokenProps; update: TokenDataUpdateProps }) => {
  const ref: RefProps = {};
  const css: CssProps = {
    padding: '10px',
    border: 'solid 1px gray',
    margin: '1px',
    position: 'relative',
    '.lable': {
      width: '90px',
    },
  };
  props.update.save = async (isNew: boolean) => {
    const description = ref.$('input.description').value;
    if (description) {
      const newItem = isNew
        ? await addTokenData({ token: props.item.token, description })
        : await updateTokenData({ id: props.item.id, description });
      if (!newItem) {
        return null;
      }
      props.item.token = newItem.token;
      props.item.description = newItem.description;
      return newItem;
    }
    NotificationMessage.sendMessage('Please input description', NotificationColor.Error);
    return null;
  };
  return (
    <div ref={ref} css={css} class='sample-data'>
      <div class='row-box mt-m'>
        <div class='lable'>Token: </div>
        <input
          type='text'
          class='input-base token w-100p'
          value={props.item.displayToken || '(Please copy the token in the next pop up dialog)'}
          readonly={true}
        />
      </div>
      <div class='row-box'>
        <div class='lable'>Description: </div>
        <input type='text' class='input-base description w-100p' value={props.item.description} />
      </div>
    </div>
  );
};

// show one item
export const TokenShowItem = (props: { item: TokenProps }) => {
  const currentItem: TokenProps = { ...props.item };
  const ref: RefProps = {};
  const css: CssProps = {
    padding: '10px',
    border: 'solid 1px gray',
    margin: '1px',
    position: 'relative',
    '.control-box': {
      display: 'none',
      position: 'absolute',
      right: '10px',
      top: '10px',
    },
    '&:hover .control-box': {
      display: 'block',
    },
    '.lable': {
      width: '85px',
    },
    '.token': {
      lineBreak: 'anywhere',
      wordBreak: 'break-all',
    },
  };

  const saveText = (text: string) => {
    currentItem.description = text;
    updateTokenData(currentItem);
  };

  const renderDescription = () => (
    <EditableLabel text={currentItem.description} save={saveText} type='text' />
  );
  const descriptionDom = new HtmlVar(renderDescription());

  const onEdit = () => {
    showTokenEditItem(
      currentItem,
      (updatedItem) => {
        Object.assign(currentItem, updatedItem);
        descriptionDom.value = renderDescription();
      },
      false
    );
  };

  const onRemove = async () => {
    const index = await ActionSheetSelectPromise({
      title: 'Are you sure you want to delete this token?',
      options: ['OK'],
      cancelButtonText: 'Cancel',
    });
    if (index !== 0) {
      return;
    }
    await removeTokenData(currentItem.id!);
    ref.remove?.();
  };

  return (
    <div ref={ref} css={css} class='sample-data'>
      <div class='control-box'>
        <button class='button-base button-ss' onClick={onEdit}>
          Edit
        </button>
        <button class='button-base button-ss' onClick={onRemove}>
          Delete
        </button>
      </div>
      <div class='row-box'>
        <div class='lable'>Token: </div>
        <div class='token'>{currentItem.displayToken || '••••••••••••••••'}</div>
      </div>
      <div class='row-box'>
        <div class='lable'>Description: </div>
        <div class='flex-1'>{descriptionDom.node}</div>
      </div>
      <div class='row-box'>
        <div class='lable'>Timestamp: </div>
        <div>{new Date(currentItem.timestamp || 0).toLocaleString()}</div>
      </div>
    </div>
  );
};

// show the list
const TokenList = () => {
  let pageIndex = 0;
  let searchText = '';
  const listDom = new HtmlVar('');

  const renderData = (data: Awaited<ReturnType<typeof getTokenData>>) => {
    pageIndex = data.pageIndex;
    listDom.value = (
      <>
        <PagingLink
          itemsCount={data.itemsCount}
          pageIndex={data.pageIndex}
          pageLimit={data.pageLimit}
          onClick={onLinkClick}
          baseLink=''
        />
        {data.result.map((item) => (
          <TokenShowItem item={item} />
        ))}
        <PagingLink
          itemsCount={data.itemsCount}
          pageIndex={data.pageIndex}
          pageLimit={data.pageLimit}
          onClick={onLinkClick}
          baseLink=''
        />
      </>
    );
  };

  const ref: RefProps = {
    onLoad: async () => {
      const data = await getTokenData(0, '');
      renderData(data);
    },
  };

  const onAdd = async () => {
    const newTokenStr = await generateToken();
    showTokenEditItem(
      { token: newTokenStr, description: '' },
      async () => {
        ModalWindow.show({
          title: 'Save your Personal Access Token',
          buttons: ['I have copied it'],
          closeWhenClickOutside: false,
          handleClicked: (index: number, close: FloatWindowCloseProps) => {
            if (index === 0) {
              close();
            }
          },
          children: (
            <div
              style={{ padding: '20px' }}
              onClick={(ev: any) => {
                ev.stopPropagation();
                ev.preventDefault();
              }}
            >
              <div style={{ color: 'red', fontWeight: 'bold', marginBottom: '15px' }}>
                Please copy your token now. You will NOT be able to see it again!
              </div>
              <input
                type='text'
                class='input-base w-100p'
                value={newTokenStr}
                readOnly={true}
              />
            </div>
          ),
        });

        // navigate to last page after add
        const fresh = await getTokenData(0, searchText);
        const lastPage = Math.max(0, Math.floor((fresh.itemsCount - 1) / fresh.pageLimit));
        const lastData = await getTokenData(lastPage, searchText);
        renderData(lastData);
      },
      true
    );
  };

  const onSearch = async () => {
    searchText = (ref.$?.('input.search') as HTMLInputElement)?.value?.trim() ?? '';
    const data = await getTokenData(0, searchText);
    renderData(data);
  };

  const onLinkClick = async (index: number) => {
    const data = await getTokenData(index, searchText);
    renderData(data);
  };

  const css: CssProps = {
    display: 'flex',
    flexDirection: 'column',
    '.label': {
      width: '70px',
    },
  };
  return (
    <div ref={ref} css={css}>
      <div>
        <div class='row-box'>
          <div class='label'>Search: </div>
          <input type='text' class='input-base search' />
          <button class='button-base mr-s' onClick={onSearch}>
            Search
          </button>
          <button class='button-base' onClick={onAdd}>
            Add
          </button>
        </div>
      </div>
      <div class='list'>{listDom.node}</div>
    </div>
  );
};

export const AdminTokensPage = () => {
  return (
    <div>
      <div>
        <div>Tokens management</div>
        <TokenList />
      </div>
    </div>
  );
};
