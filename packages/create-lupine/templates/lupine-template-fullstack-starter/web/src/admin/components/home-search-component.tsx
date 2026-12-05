import { createSignal, CssProps, onMount } from 'lupine.web';
import { adminFrameHelper } from 'lupine.api/admin';
import { AdminItemEditPage } from '../pages/admin-item-edit';
import { Toast } from 'lupine.native.components';
import { StoryListComponent } from './story-list';
import { StoryCardShortProps } from './story-props';
// the sample stories of the app
import { stories } from '../../../../app/src/shell/stories';

// A real site gets them from its API: fetchData('/api/stories')
export const getMusicList = async (management: boolean) => {
  return {
    count: stories.length,
    management,
    results: stories.map(
      (s) =>
        ({
          id: s.id,
          title: s.title,
          cover_file: s.cover,
          author: s.author,
          view_count: s.views,
          download_count: 0,
          collect_count: s.favorites,
          start_time_seconds: new Date().getTime() / 1000,
        } as StoryCardShortProps)
    ),
  };
};

export type SearchMusicProps = {
  management: boolean;
};
export const HomeSearchComponent = (props: SearchMusicProps) => {
  const css: CssProps = {
    display: 'flex',
    // paddingTop: '4px',
    // paddingRight: '8px',
    flexDirection: 'column',
    alignItems: 'center',
    width: '100%',
    '.search-result-box': {
      width: '100%',
    },
    '.navigation-bar-box': {
      width: '100%',
      height: '20px',
      position: 'relative',
      marginBottom: '16px',
      // textAlign: 'center',
    },
    '.navigation-bar': {
      position: 'absolute',
      top: '0',
      left: '0',
      width: '100%',
      display: 'flex',
      whiteSpace: 'nowrap',
      overflowX: 'auto',
      scrollbarWidth: 'none',
      // justifyContent: 'center',
      // textAlign: 'left',
    },
    // '.navigation-bar:has(scrollbar), .navigation-bar::-webkit-scrollbar': {
    //   justifyContent: 'flex-start',
    // },
    '.navigation-item': {
      padding: '6px 10px',
      borderRadius: '12px',
      cursor: 'pointer',
      '&:hover': {
        backgroundColor: '#f0f0f0',
      },
    },
    '.navigation-item.active': {
      backgroundColor: '#f0f0f0',
      fontWeight: 600,
    },
  };

  const [dom, setDom] = createSignal<any>('');
  onMount(() => onSearch());
  const onSearch = async () => {
    const result = await getMusicList(props.management);
    setDom(
      <div>
        {result.count > 0 ? (
          <StoryListComponent items={result.results} count={result.count} management={props.management} />
        ) : (
          'no result'
        )}
      </div>
    );
  };
  const onAdd = () => {
    adminFrameHelper.addPanel('New', <AdminItemEditPage id='new' />);
  };
  return (
    <div css={css} class='search-music-box'>
      <div className='row-box search-box m-auto p-m w-100p'>
        <input class='input-base txt-search flex-1' type='text' placeholder='Please input keywords' />
        <button class='button-base btn-search' onClick={onSearch}>
          Search
        </button>
        {props.management && (
          <button class='button-base btn-add ml-m' onClick={onAdd}>
            Add
          </button>
        )}
      </div>
      <div class='navigation-bar-box mt-m'>
        <div class='navigation-bar'>
          <div class='navigation-item active'>All</div>
          <div class='navigation-item'>Chinese</div>
          <div class='navigation-item'>Europe</div>
          <div class='navigation-item'>Asia</div>
          <div class='navigation-item'>Dimension</div>
          <div class='navigation-item'>Ancient</div>
          <div class='navigation-item'>Simple</div>
        </div>
      </div>
      <div class='search-result-box'>{dom}</div>
    </div>
  );
};
