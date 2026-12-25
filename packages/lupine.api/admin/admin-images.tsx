import { createSignal, pathUtils, onMount, uploadFile } from 'lupine.core';
import { CssProps, getRenderPageProps } from 'lupine.web';
import { ActionSheet, Toast } from 'lupine.native.components';
import { createField } from 'lupine.web';
import { baseUrl } from './service';
import { CollapsibleHint, confirmSheet, Icon, Meter, openDialog, promptSheet } from './ui/admin-ui';
import { bindAdminUiCss } from './ui/admin-ui-css';
export const isSafeFilename = (s: string): boolean => /^(?!\.)(?!.*\.\.)[A-Za-z0-9_\-#.]+$/.test(s);

// NOTE: Keep this SQL in sync whenever install.sqlite.sql / install.mysql.sql is updated.
const VIRTUAL_ALBUMS_TABLE_SQL = `-- SQLite (replace $__ with your table prefix, or run in DB > Run SQL)
CREATE TABLE IF NOT EXISTS $__image_folder (
  id INTEGER NOT NULL DEFAULT '0',
  folder_id VARCHAR(10) NOT NULL DEFAULT '',
  display_name VARCHAR(50) NOT NULL DEFAULT '',
  parent_full_path VARCHAR(255) NOT NULL DEFAULT '',
  full_path VARCHAR(255) NOT NULL DEFAULT '',
  PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS $__image (
  id INTEGER NOT NULL DEFAULT '0',
  file_id VARCHAR(20) NOT NULL DEFAULT '',
  display_name VARCHAR(50) NOT NULL DEFAULT '',
  parent_full_path VARCHAR(255) NOT NULL DEFAULT '',
  version INTEGER NOT NULL DEFAULT '0',
  updatetime INTEGER NOT NULL DEFAULT '0',
  PRIMARY KEY (id)
);

-- MySQL / MariaDB
CREATE TABLE IF NOT EXISTS $__image_folder (
  id INTEGER NOT NULL AUTO_INCREMENT,
  folder_id VARCHAR(10) NOT NULL DEFAULT '',
  display_name VARCHAR(50) NOT NULL DEFAULT '',
  parent_full_path VARCHAR(255) NOT NULL DEFAULT '',
  full_path VARCHAR(255) NOT NULL DEFAULT '',
  PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS $__image (
  id INTEGER NOT NULL AUTO_INCREMENT,
  file_id VARCHAR(20) NOT NULL DEFAULT '',
  display_name VARCHAR(50) NOT NULL DEFAULT '',
  parent_full_path VARCHAR(255) NOT NULL DEFAULT '',
  version INTEGER NOT NULL DEFAULT 0,
  updatetime BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (id)
);`;

const fetchImages = async (folder: string) => {
  const result = await getRenderPageProps().renderPageFunctions.fetchData(
    '/api/admin/image/list?p=' + encodeURIComponent(folder)
  );
  return result.json;
};
const createSubdir = async (currentDir: string, newDir: string) => {
  const result = await getRenderPageProps().renderPageFunctions.fetchData(
    '/api/admin/image/new-dir?p=' + encodeURIComponent(currentDir) + '&f=' + encodeURIComponent(newDir),
    {}
  );
  return result.json;
};
const delDir = async (currentDir: string) => {
  const result = await getRenderPageProps().renderPageFunctions.fetchData(
    '/api/admin/image/del-dir?p=' + encodeURIComponent(currentDir),
    {}
  );
  return result.json;
};
const delImg = async (file_id: string) => {
  const result = await getRenderPageProps().renderPageFunctions.fetchData(
    '/api/admin/image/delete?f=' + encodeURIComponent(file_id),
    {}
  );
  return result.json;
};
const renameFile = async (file_id: string, newName: string) => {
  const result = await getRenderPageProps().renderPageFunctions.fetchData(
    '/api/admin/image/rename?f=' + encodeURIComponent(file_id) + '&n=' + encodeURIComponent(newName),
    {}
  );
  return result.json;
};
const renameDir = async (currentDir: string, newName: string) => {
  const result = await getRenderPageProps().renderPageFunctions.fetchData(
    '/api/admin/image/rn-dir?p=' + encodeURIComponent(currentDir) + '&n=' + encodeURIComponent(newName),
    {}
  );
  return result.json;
};

interface RecordFolderType {
  id: number;
  folder_id: string;
  display_name: string;
  parent_full_path: string;
}
interface RecordImageType {
  id: number;
  file_id: string;
  display_name: string;
  parent_full_path: string;
  version: number;
}
type SubDir = [text: string, path: string];

export type AdminImagesPageProps = {
  isEdit?: boolean;
  handleSelectedUrl?: (url: string) => void;
  css?: CssProps;
};
export const AdminImagesPage = (props: AdminImagesPageProps) => {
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
    localStorage.setItem('img.path', path);
    let result = await fetchImages(path);
    if (!result.result || result.status !== 'ok') {
      Toast.error(result.message);
      result = await fetchImages('/');
      if (!result.result) return;
    }

    const dirs = result.result.path.split('/').filter(Boolean);
    const subDirs: SubDir[] = [
      ['', ''],
      ['/', '/'],
    ];
    let dir = '/';
    let dirDisplay = '/';
    for (let one of dirs) {
      dir = pathUtils.join(dir, one);
      dirDisplay = pathUtils.join(dirDisplay, result.result.folderIdMap[one]);
      subDirs.push([dirDisplay, dir]);
    }

    currentPath = result.result.path;
    setCurrentDirDom(dirDisplay);
    let upDirDisplay = dirDisplay.slice(0, dirDisplay.lastIndexOf('/'));
    if (!upDirDisplay) {
      upDirDisplay = '/';
    }
    let upCurrentPath = currentPath.slice(0, currentPath.lastIndexOf('/'));
    if (!upCurrentPath) {
      upCurrentPath = '/';
    }
    for (let one of result.result.upFolders) {
      const oneDisplay = pathUtils.join(upDirDisplay, one.display_name);
      if (oneDisplay !== dirDisplay) {
        subDirs.push([oneDisplay, pathUtils.join(upCurrentPath, one.folder_id)]);
      }
    }

    for (let one of result.result.folders) {
      subDirs.push(['-> ' + pathUtils.join(dirDisplay, one.display_name), pathUtils.join(currentPath, one.folder_id)]);
    }

    setSubDirs(subDirs);

    imageList = result.result.images;
    showImageList(imageList);
  };
  const onClickImg = (file_id: string, version?: number) => {
    if (props.handleSelectedUrl) {
      props.handleSelectedUrl(`${file_id}?v=${version}`);
    } else {
      window.open(baseUrl(`/api/image/${file_id}?v=${version}`));
    }
  };
  const onDelImg = async (display_name: string, file_id: string) => {
    void ActionSheet.select({ title: `Delete Image ${display_name}?`, options: ['OK'], cancelText: 'Cancel' }).then(
      async (index: number) => {
        if (index < 0) return;
        if (index === 0) {
          const result = await delImg(file_id);
          const ok = result.status === 'ok';
          (ok ? Toast.success : Toast.error)(result.message);
          ok && (await showList(currentPath));
        }
      }
    );
  };
  const onRenameImg = async (display_name: string, file_id: string) => {
    const inputValue = await promptSheet(`New file name (without extension)`);
    if (inputValue) {
      if (!isSafeFilename(inputValue)) {
        Toast.error('Invalid file name');
        return;
      }
      const result = await renameFile(file_id, inputValue);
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
    if (currentPath.split('/').length > 4) {
      Toast.error('Directory too deep to create subdirectories');
      return;
    }

    const inputDir = await promptSheet(`Create subdirectory under [${currentDirDom()}]?\nEnter Subdirectory Name:`);
    if (inputDir) {
      if (!isSafeFilename(inputDir)) {
        Toast.error('Directory name cannot contain / or \\');
        return;
      }
      if (inputDir.length > 40 || currentPath.length + inputDir.length > 250) {
        Toast.error('Name limit is 40, total path limit is 250');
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
      Toast.error('Current directory contains files');
      return;
    }

    if (
      !(await confirmSheet(
        `Delete directory ${currentDirDom()}?\nCannot delete if directory contains non-image files.`
      ))
    )
      return;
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
      result.status === 'ok' && (await showList(currentPath));
    }
  };
  const onUploadFile = async () => {
    if (!currentPath || currentPath === '/') {
      Toast.error('Cannot upload to root directory');
      return;
    }
    if (!fileDom.files || fileDom.files.length !== 1) {
      Toast.error('Select an image file first');
      return;
    }
    const ext = fileDom.files[0].name.toLowerCase().split('.').pop();
    if (!ext || !['png', 'jpg', 'jpeg', 'webp', 'gif', 'avif', 'svg', 'tiff', 'ico', 'bmp'].includes(ext)) {
      Toast.error('Select a valid image file type.');
      return;
    }
    if (fileDom.files[0].size > 1024 * 1024 * 10) {
      Toast.error('Image size should be less than 10MB');
      return;
    }

    const newName = rename();
    if (!newName && !isSafeFilename(fileDom.files[0].name.replace(/\s+/g, '_'))) {
      Toast.error('Filename cannot contain / or \\');
      return;
    }
    if (newName && !isSafeFilename(newName)) {
      Toast.error('New filename cannot contain / or \\');
      return;
    }
    const finalName = newName || fileDom.files[0].name.replace(/\s+/g, '_');
    if (finalName.length > 40 || currentPath.length + finalName.length > 250) {
      Toast.error('Name limit is 40, total path limit is 250');
      return;
    }

    if (!(await confirmSheet(`Upload Image to ${currentDirDom()}?`))) return;
    setProgress(0);
    const resultImg = await uploadFile(
      fileDom.files![0],
      '/api/admin/image/upload?p=' +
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

  const showImageList = (files: RecordImageType[]) => {
    if (showType === 'files') {
      setImageListDom(
        <table class='main-data-list a-img-list file'>
          {files.map((one) => {
            return (
              <tr>
                <td>
                  <div class='row-box'>
                    <div class='a-img-txt pr-m' onClick={() => onClickImg(one.file_id, one.version)}>
                      {one.display_name}
                    </div>
                    <div class='a-img-rename' onClick={() => onRenameImg(one.display_name, one.file_id)}>
                      <Icon name='edit' size={14} />
                    </div>
                    <div class='a-img-del' onClick={() => onDelImg(one.display_name, one.file_id)}>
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

    const renderOne = (one: RecordImageType) => {
      return (
        <div class='a-img-cell'>
          <img
            class='a-img-pic'
            onClick={() => onClickImg(one.file_id, one.version)}
            src={baseUrl(`/api/image/${one.file_id}?v=${one.version}`)}
          />
          <div class='a-img-txt' onClick={() => onClickImg(one.file_id, one.version)}>
            {one.display_name}
          </div>
          <div class='a-img-rename img' onClick={() => onRenameImg(one.display_name, one.file_id)}>
            <Icon name='edit' size={14} />
          </div>
          <div class='a-img-del img' onClick={() => onDelImg(one.display_name, one.file_id)}>
            <Icon name='trash' size={14} />
          </div>
        </div>
      );
    };
    setImageListDom(<div class='a-img-list img'>{files.map(renderOne)}</div>);
  };

  let fileDom!: HTMLInputElement;
  const [progress, setProgress] = createSignal(-1);
  const rename = createField('');
  const [subDirList, setSubDirs] = createSignal<SubDir[]>([]);
  let overwrite = '0';
  let currentPath = '/';
  let showType: 'files' | 'images' = 'images';
  let imageList: RecordImageType[] = [];
  const [currentDirDom, setCurrentDirDom] = createSignal<any>(currentPath);
  const [imageListDom, setImageListDom] = createSignal<any>('');
  onMount(() => {
    const lastPath = localStorage.getItem('img.path') || currentPath;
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
              <input
                class='input-base input-s mr-l'
                type='text'
                placeholder='(No extension needed)'
                {...rename.input}
              />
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
            <div class='current-dir'>{currentDirDom}</div>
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

      <div class='a-img-show-box pt-m'>{imageListDom}</div>
      {!props.handleSelectedUrl && (
        <CollapsibleHint
          title='Tables required ($__image_folder, $__image)'
          text='Virtual Albums requires the $__image_folder and $__image tables. Create them using the SQL below (replace $__ with your table prefix, or run in DB > Run SQL), or use the DB > Create Tables page to create all missing tables from install.<db>.sql.'
          sql={VIRTUAL_ALBUMS_TABLE_SQL}
        />
      )}
    </div>
  );
};

export interface AdminSelectImageProps {
  handleSelectedUrl: (url: string) => void;
}
export const AdminSelectImage = async (props: AdminSelectImageProps) => {
  let closeFn = () => {};
  const handleSelectedUrl = async (url: string) => {
    closeFn();
    props.handleSelectedUrl(url);
  };
  const content = (
    <AdminImagesPage isEdit={true} handleSelectedUrl={handleSelectedUrl} css={{ padding: '0 8px 8px 8px' }} />
  );

  closeFn = await openDialog({ title: 'Select Virtual Album Image', width: '960px', content: () => content });
};
