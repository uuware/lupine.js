import { CssProps } from 'lupine.web';
import { DesignNode, getDesignStore } from './design-store';
import { DesignUtils } from './design-utils';
import { Redesign } from './redesign';

export const BlockYoutube = (props: { node: DesignNode }) => {
  const store = getDesignStore();
  const isPreview = store ? store.isPreviewMode : true;
  const p = props.node.props;

  const css: CssProps = {
    margin: p.margin || '0',
    padding: p.padding || '0',
    minWidth: '0',
    flex: p.flex === '1' ? '1 0 auto' : '0 0 auto',
    width: p.width || '100%',
    ...(p._sys_css || {}),
    height: p.height && p.height !== '100%' ? p.height : 'auto',
    '.youtube-wrapper': {
      width: '100%',
      height: p.height && p.height !== '100%' ? '100%' : 'auto',
      // minHeight: !p.height || p.height === 'auto' ? '300px' : undefined,
    },
  };

  return (
    <div css={css} class='block-youtube' data-design-id={props.node.id}>
      {p.url ? (
        isPreview ? (
          <div class='youtube-wrapper'>
            <Redesign name='YouTube' />
          </div>
        ) : (
          <div
            style={{
              padding: '40px',
              border: '1px solid #ddd',
              textAlign: 'center',
              backgroundColor: '#f0f0f0',
              width: '100%',
              minHeight: '200px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <div style={{ fontSize: '24px', color: '#ff0000', marginBottom: '8px' }}>▶ YouTube Video</div>
            <a href={p.url} target='_blank' style={{ color: '#06c', textDecoration: 'none', wordBreak: 'break-all' }}>
              {p.url}
            </a>
          </div>
        )
      ) : (
        !isPreview && (
          <div
            style={{
              padding: '40px',
              border: '1px dashed #ccc',
              textAlign: 'center',
              color: '#999',
              backgroundColor: '#f9f9f9',
              width: '100%',
              minHeight: '200px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            No YouTube URL provided. Please configure it in the properties panel.
          </div>
        )
      )}
    </div>
  );
};
