import { CssProps } from 'lupine.web';
import { DesignNode, getDesignStore } from './design-store';
import { DesignUtils } from './design-utils';
import { Redesign } from './redesign';

export const BlockCarousel = (props: { node: DesignNode }) => {
  const store = getDesignStore();
  const isPreview = store ? store.isPreviewMode : true;
  const p = props.node.props;

  const css: CssProps = {
    margin: p.margin || '0',
    padding: p.padding || '0',
    minWidth: '0',
    flex: p.flex === '1' ? '1 0 auto' : '0 0 auto',
    width: '100%',
    ...(p._sys_css || {}),
    height: 'auto',
    '.carousel-wrapper': {
      width: '100%',
      height: 'auto',
    },
    '.card-wrapper': {
      boxShadow: p.cardShadow === true ? 'var(--cover-box-shadow-around)' : 'none',
      height: 'auto',
      borderRadius: '8px',
    },
  };

  const cards = Array.isArray(p.cards) ? p.cards : [];

  return (
    <div css={css} class='block-carousel' data-design-id={props.node.id}>
      {cards.length > 0 ? (
        <div class='carousel-wrapper'>
          <Redesign name='Carousel' />
        </div>
      ) : (
        !isPreview && (
          <div
            style={{
              padding: '40px',
              border: '1px dashed #ccc',
              textAlign: 'center',
              color: '#999',
              backgroundColor: 'var(--secondary-bg-color, #f9f9f9)',
            }}
          >
            Empty Carousel. Please add cards from the properties panel.
          </div>
        )
      )}
    </div>
  );
};
