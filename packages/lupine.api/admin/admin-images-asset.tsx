import { createSignal, pathUtils, onMount, uploadFile } from 'lupine.core';
import { CssProps, getRenderPageProps } from 'lupine.web';
import { ActionSheet, Toast } from 'lupine.native.components';
import { createField } from 'lupine.web';
import { confirmSheet, Icon, Meter, openDialog, promptSheet } from './ui/admin-ui';
import { bindAdminUiCss } from './ui/admin-ui-css';
export const isSafeFilename = (s: string): boolean => /^(?!\.)(?!.*\.\.)[A-Za-z0-9_\-#.]+$/.test(s);

const fetchImages = async (folder: string) => {
  const result = await getRenderPageProps().renderPageFunctions.fetchData(
    '/api/admin/image-asset/list?p=' + encodeURIComponent(folder)
  );
  return result.json;
};
const createSubdir = async (currentDir: string, newDir: string) => {
  const result = await getRenderPageProps().renderPageFunctions.fetchData(
    '/api/admin/image-asset/new-dir?p=' + encodeURIComponent(currentDir) + '&f=' + encodeURIComponent(newDir),
    {}
  );
  return result.json;
};
const delDir = async (currentDir: string) => {
  const result = await getRenderPageProps().renderPageFunctions.fetchData(
    '/api/admin/image-asset/del-dir?p=' + encodeURIComponent(currentDir),
    {}
  );
  return result.json;
};
const renameFile = async (currentDir: string, filename: string, newName: string) => {
  const result = await getRenderPageProps().renderPageFunctions.fetchData(
    '/api/admin/image-asset/rename?p=' +
      encodeURIComponent(currentDir) +
      '&f=' +
      encodeURIComponent(filename) +
      '&n=' +
      encodeURIComponent(newName),
    {}
  );
  return result.json;
};
const renameDir = async (currentDir: string, newName: string) => {
  const result = await getRenderPageProps().renderPageFunctions.fetchData(
    '/api/admin/image-asset/rn-dir?p=' + encodeURIComponent(currentDir) + '&n=' + encodeURIComponent(newName),
    {}
  );
  return result.json;
};

type SubDir = [text: string, path: string];

export type AdminImagesAssetPageProps = {
  isEdit?: boolean;
  handleSelectedUrl?: (url: string) => void;
  css?: CssProps;
};
export const AdminImagesAssetPage = (props: AdminImagesAssetPageProps) => {
  bindAdminUiCss();
  const css: CssProps = {
    '.a-img-upload-box, .a-img-ctl-box': {
      border: '1px solid var(--adm-line)',
      borderRadius: '8px',
      padding: '8px',
    },
    '.a-img-rename, .a-img-del': {
      borderRadius: '4px',
      backgroundColor: 'var(--primary-bg-color)',
    },
    '.a-img-cell': {
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      position: 'relative',
      border: '1px solid var(--adm-line)',
      borderRadius: '10px',
      padding: '8px',
      overflowWrap: 'anywhere',
    },
    '.a-img-pic': {
      width: '100%',
      height: '100px',
      objectFit: 'contain',
      cursor: 'pointer',
    },
    '.a-img-txt': {
      fontSize: '11px',
      cursor: 'pointer',
      textDecoration: 'underline',
    },
    '.a-img-list.img': {
      display: 'grid',
      gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))',
      gap: '10px',
    },
    '.current-dir': {
      color: 'var(--adm-link)',
    },
    '.a-img-rename': {
      width: '16px',
      cursor: 'pointer',
    },
    '.a-img-rename.img': {
      position: 'absolute',
      right: '30px',
    },
    '.a-img-del': {
      width: '16px',
      cursor: 'pointer',
      color: 'red',
    },
    '.a-img-del.img': {
      position: 'absolute',
      right: '8px',
    },
    '.a-img-sub-dirs': {
      maxWidth: '300px',
    },
    ...props.css,
  };

  const showList = async (path: string) => {
    localStorage.setItem('img-a.path', path);
    const result = await fetchImages(path);
    if (!result.result?.files || !result.result.subDirs) {
      return;
    }

    currentPath = result.result.path;
    setCurrentDir(result.result.path);
    imageList = result.result.files;
    showImageList(imageList);

    const dirs = result.result.path.split('/').filter(Boolean);
    const subDirs: SubDir[] = [
      ['-', ''],
      ['/', '/'],
    ];
    let dir = '/';
    for (let one of dirs) {
      dir = pathUtils.join(dir, one);
      subDirs.push([dir, dir]);
    }

    let upCurrentPath = currentPath.slice(0, currentPath.lastIndexOf('/'));
    if (!upCurrentPath) {
      upCurrentPath = '/';
    }
    for (let one of result.result.upFolders) {
      if (one !== dir) {
        subDirs.push([one, one]);
      }
    }

    for (let one of result.result.subDirs) {
      subDirs.push(['-> ' + one, one]);
    }
    setSubDirs(subDirs);
  };
  const onClickImg = (url: string) => {
    if (props.handleSelectedUrl) {
      props.handleSelectedUrl(url);
    } else {
      window.open(url);
    }
  };
  const onDelImg = async (filename: string) => {
    void ActionSheet.select({ title: `Delete Image ${filename}?`, options: ['OK'], cancelText: 'Cancel' }).then(
      async (index: number) => {
        if (index < 0) return;
        if (index === 0) {
          const result = await getRenderPageProps().renderPageFunctions.fetchData(
            '/api/admin/image-asset/delete?p=' + encodeURIComponent(currentPath) + '&f=' + encodeURIComponent(filename),
            {}
          );
          const ok = result.json.status === 'ok';
          (ok ? Toast.success : Toast.error)(result.json.message);
          ok && (await showList(currentPath));
        }
      }
    );
  };
  const onRenameImg = async (filename: string) => {
    const inputValue = await promptSheet(`New file name (letters, numbers and [-,_] only. no extension)`);
    if (inputValue) {
      if (!isSafeFilename(inputValue)) {
        Toast.error('Invalid filename');
        return;
      }
      const result = await renameFile(currentPath, filename, inputValue);
      (result.status === 'ok' ? Toast.success : Toast.error)(result.message);
      result.status === 'ok' && (await showList(currentPath));
    }
  };

  const onSelSubDirs = async (e: any) => {
    if (e.target.value) await showList(e.target.value);
  };
  const onLayout = (layout: 'Image List' | 'File List') => {
    showType = layout === 'File List' ? 'files' : 'images';
    showImageList(imageList);
  };
  const onOverwrite = (overwriteValue: 'Prompt' | 'Overwrite') => {
    overwrite = overwriteValue === 'Prompt' ? '0' : '1';
  };
  const onCreateDir = async () => {
    const inputDir = await promptSheet(
      `Create subdirectory in [${currentPath}]?\nEnter Directory Name (letters, numbers, underscores, dashes):`
    );
    if (inputDir) {
      if (!isSafeFilename(inputDir)) {
        Toast.error('Invalid directory name');
        return;
      }
      const result = await createSubdir(currentPath, inputDir);
      (result.status === 'ok' ? Toast.success : Toast.error)(result.message);
      result.status === 'ok' && (await showList(currentPath));
    }

    // FloatWindow.show({
    //   title: 'Create Subdirectory',
    //   buttons: ['OK', 'Cancel'],
    //   contentMinWidth: '300px',
    //   handleClicked: (index: number, close) => {
    //     close();
    //   },
    //   children: content,
    // });
  };
  const onRemoveDir = async () => {
    if (!currentPath || currentPath === '/') {
      Toast.error('Cannot remove root directory');
      return;
    }
    if (imageList.length > 0) {
      Toast.error('Directory is not empty');
      return;
    }

    if (!(await confirmSheet(`Delete directory ${currentPath}?\nCannot delete if directory contains files.`))) return;
    const result = await delDir(currentPath);
    const ok = result.status === 'ok';
    (ok ? Toast.success : Toast.error)(result.message);

    if (result.status === 'ok') {
      const upDir = currentPath.substring(0, currentPath.lastIndexOf('/'));
      await showList(upDir);
    }
  };
  const onRenameDir = async () => {
    const inputValue = await promptSheet(`New directory name:`);
    if (inputValue) {
      if (!isSafeFilename(inputValue)) {
        Toast.error('Invalid directory name');
        return;
      }
      const result = await renameDir(currentPath, inputValue);
      (result.status === 'ok' ? Toast.success : Toast.error)(result.message);
      if (result.status === 'ok') {
        const upDir = currentPath.substring(0, currentPath.lastIndexOf('/'));
        await showList(upDir);
      }
    }
  };
  const onUploadFile = async () => {
    if (!fileDom.files || fileDom.files.length !== 1) {
      Toast.error('Please select an image file first');
      return;
    }
    const ext = fileDom.files[0].name.toLowerCase().split('.').pop();
    if (!ext || !['png', 'jpg', 'jpeg', 'webp', 'gif', 'avif', 'svg', 'tiff', 'ico', 'bmp'].includes(ext)) {
      Toast.error('Please select a valid image type');
      return;
    }
    if (fileDom.files[0].size > 1024 * 1024 * 10) {
      Toast.error('Image size should be < 10MB');
      return;
    }

    const newName = rename();
    if (!newName && !isSafeFilename(fileDom.files[0].name.replace(/\s+/g, '_'))) {
      Toast.error('Filename invalid');
      return;
    }
    if (newName && !isSafeFilename(newName)) {
      Toast.error('New filename invalid');
      return;
    }

    if (!(await confirmSheet(`Upload Image to ${currentPath}?`))) return;
    setProgress(0);
    const resultImg = await uploadFile(
      fileDom.files![0],
      '/api/admin/image-asset/upload?p=' +
        encodeURIComponent(currentPath) +
        '&f=' +
        encodeURIComponent(fileDom.files![0].name) +
        '&n=' +
        encodeURIComponent(newName) +
        '&force=' +
        overwrite,
      { onProgress: (p) => setProgress(Math.round(p * 100)) }
    );
    setProgress(-1);
    if (resultImg !== true) {
      Toast.error(resultImg?.message || 'Error uploading file.');
      return;
    }
    Toast.success('Upload complete.');
    await showList(currentPath);
  };

  const showImageList = (files: string[]) => {
    if (showType === 'files') {
      setDomImageList(
        <table class='main-data-list a-img-list file'>
          {files.map((one) => {
            return (
              <tr>
                <td>
                  <div class='row-box'>
                    <div class='a-img-txt pr-m' onClick={() => onClickImg(currentPath + '/' + one)}>
                      {one}
                    </div>
                    <div class='a-img-rename' onClick={() => onRenameImg(one)}>
                      <Icon name='edit' size={14} />
                    </div>
                    <div class='a-img-del' onClick={() => onDelImg(one)}>
                      <Icon name='trash' size={14} />
                    </div>
                  </div>
                </td>
              </tr>
            );
          })}
        </table>
      );
      return;
    }

    const renderOne = (one: string) => {
      return (
        <div class='a-img-cell'>
          <img class='a-img-pic' onClick={() => onClickImg(currentPath + '/' + one)} src={currentPath + '/' + one} />
          <div class='a-img-txt' onClick={() => onClickImg(currentPath + '/' + one)}>
            {one}
          </div>
          <div class='a-img-rename img' onClick={() => onRenameImg(one)}>
            <Icon name='edit' size={14} />
          </div>
          <div class='a-img-del img' onClick={() => onDelImg(one)}>
            <Icon name='trash' size={14} />
          </div>
        </div>
      );
    };
    setDomImageList(<div class='a-img-list img'>{files.map(renderOne)}</div>);
  };

  let fileDom!: HTMLInputElement;
  const [progress, setProgress] = createSignal(-1);
  const rename = createField('');
  const [subDirList, setSubDirs] = createSignal<SubDir[]>([]);
  let overwrite = '0';
  let currentPath = '/assets';
  let showType: 'files' | 'images' = 'images';
  let imageList: string[] = [];
  const [currentDir, setCurrentDir] = createSignal<any>('/');
  const [domImageList, setDomImageList] = createSignal<any>('');
  onMount(() => {
    const lastPath = localStorage.getItem('img-a.path') || '/assets';
    showList(lastPath);
  });
  return (
    <div css={css} class='adm adm-page adm-card'>
      {() => progress() >= 0 && <Meter percent={progress()} />}
      {props.isEdit && (
        <div class='a-img-upload-box mb-m'>
          <div class='row-box pb-m'>
            <label class='a-img-label'>Upload:</label>
            <input
              ref={(el) => (fileDom = el)}
              type='file'
              accept='.jpg, .jpeg, .png, .webp, .gif, .avif, .svg, .tiff, .ico, .bmp'
            />
          </div>
          <div class='row-box pb-m'>
            <div class='row-box flex-1'>
              <label class='a-img-label'>Rename:</label>
              <input class='input-base input-s mr-l' type='text' placeholder='Letters and digits' {...rename.input} />
              <select class='input-base input-s' onChange={(e: any) => onOverwrite(e.target.value)}>
                {['Prompt', 'Overwrite'].map((v) => (
                  <option value={v} selected={v === 'Prompt'}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <div class='row-box'>
              <button class='base-button button-m' onClick={onUploadFile}>
                Upload
              </button>
            </div>
          </div>
        </div>
      )}
      <div class='a-img-ctl-box mb-m'>
        <div class='row-box pb-m'>
          <div class='row-box mr-ll flex-1'>
            <label class='a-img-label'>Select Dir:</label>
            <select class='a-img-sub-dirs' onChange={onSelSubDirs}>
              {() => subDirList().map(([text, value]) => <option value={value}>{text}</option>)}
            </select>
          </div>

          {props.isEdit && (
            <div class='row-box'>
              <button class='base-button button-m mr-m' onClick={onCreateDir}>
                New Dir
              </button>
              <button class='base-button button-m mr-m' onClick={onRenameDir}>
                Rename
              </button>
              <button class='base-button button-m color-red' onClick={onRemoveDir}>
                Delete
              </button>
            </div>
          )}
        </div>

        <div class='row-box pb-m'>
          <div class='row-box flex-1'>
            <label class='a-img-label'>Current Dir:</label>
            <div class='current-dir'>{currentDir}</div>
          </div>
          <select class='input-base input-s' onChange={(e: any) => onLayout(e.target.value)}>
            {['Image List', 'File List'].map((v) => (
              <option value={v} selected={v === 'Image List'}>
                {v}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div class='a-img-show-box pt-m'>{domImageList}</div>
    </div>
  );
};

export interface AdminSelectImageAssetProps {
  handleSelectedUrl: (url: string) => void;
}
export const AdminSelectImageAsset = async (props: AdminSelectImageAssetProps) => {
  let closeFn = () => {};
  const handleSelectedUrl = async (url: string) => {
    closeFn();
    props.handleSelectedUrl(url);
  };
  const content = (
    <AdminImagesAssetPage isEdit={true} handleSelectedUrl={handleSelectedUrl} css={{ padding: '0 8px 8px 8px' }} />
  );

  closeFn = await openDialog({ title: 'Select Public Asset', width: '960px', content: () => content });
};
