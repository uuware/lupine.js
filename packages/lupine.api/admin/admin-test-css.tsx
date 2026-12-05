import { createSignal, onMount } from 'lupine.core';
import { bindGlobalStyle, CssProps, getGlobalStylesId, VNode } from 'lupine.web';

export const TestCssSimpleCase = () => {
  const [active, setActive] = createSignal(true);

  const css: CssProps = {
    // Top-level rules apply to the root component container itself
    width: '100%',
    padding: '1rem',

    // 1. Defining namespaced sub-classes in CSS:
    '.&-title': { fontWeight: 'bold', color: 'red' },
    '.&-btn': {
      // Nesting pseudo-classes and combination modifiers (no space after &)
      '&:hover': { background: '#f0f0f0' },
      '&.active': { color: 'var(--primary-accent-color)' },
    },
    '&-sub-content': {
      border: '1px solid blue',
      whiteSpace: 'pre-wrap',
    },
  };

  return (
    // Setting css={css} safely bounds this style scope
    <aside css={css}>
      {/* 2. Applying namespaced classes in JSX */}
      <div class='&-title'>This is a simple CSS test case.</div>
      {/* 3. Class names can change */}
      <button class={() => `&-btn ${active() ? 'active' : ''}`} onClick={() => setActive(!active())}>
        Ready
      </button>
      <div class='&-sub-content'>{`
Sampe Code:
  1, define const cssInner: CssProps = {...};
  2, assign the css to a tag: <div css={cssInner}>...</div>
  All "&" in CSS Selectors or tag's classnames will be replaced with a dynamic unique id (l01 in this case).
        `}</div>{' '}
      {/* classname='g00-sub-content l01-sub-content' */}
    </aside>
  );
};

export const TestCssShareInside = () => {
  const cssInner: CssProps = {
    display: 'flex',
    margin: '16px',
    flexDirection: 'column',
    '.&-content': {
      // -> .l01 .l01-content
      color: 'red', // this will overwrite .g00 .g00-content
      fontWeight: 'bold',
    },
    '&-sub-top': {
      border: '1px solid red',
    },
    '&-sub-title': {
      border: '1px solid green',
    },
    '&-sub': {
      border: '1px solid blue',
    },
    '&-sub-content': {
      border: '1px solid blue',
      whiteSpace: 'pre-wrap',
    },
    '&-list-item': {
      color: 'blue',
    },
  };

  const [listDom, setListDom] = createSignal<any>('');
  const renderList = () => {
    // content that is shown later has the scope of the place where it is shown
    setListDom(
      <>
        <div class='&-list'>
          <div class='&-list-item'>Signal List Item</div>
        </div>
        <div class='&-list'>
          <div class='&-list-item'>Signal List Item</div>
        </div>
      </>
    );
  };

  const SubContent1 = () => {
    return <div class='&-sub-top'>Sub component without css.</div>;
  };

  const SubContent2 = (props: { children: VNode<any> }) => {
    onMount(renderList);
    return (
      <div class='&-sub-top' style={{ color: 'blue' }}>
        <div class='&-sub-title'>Sub component with its own style.</div>
        {listDom}
        {props.children}
      </div>
    );
  };

  return (
    <div css={cssInner}>
      <div class='&-content'>
        Highly recommend this approach which sutes for most cases:
        <br />
        When a component has a few sub components in one method, we can put all styles in one CSS variable, and assign
        the css and the cssId to the top element. Sub components will automatically inherit it in most cases!
      </div>
      <SubContent1 />
      <SubContent2>
        <div class='&-sub'>
          <div class='&-sub-content'>This is content passed to a component as a paramenter.</div>
          <div class='&-sub-content'>{`
Sampe Code:
  1, define const cssInner: CssProps = {...};
  2, assign the css to the top node: <div css={cssInner}>...</div>
  When a component has its own css (with a new css id), then & in class names from this level on is this new css id.
    <div css={cssInner}>
      <div css={cssInnerNew}>
        <div class='&-sub1'>...</div>
      </div>
      <div class='&-sub2'>...</div>
    </div>
  In above sample, "&-sub1" will be replaced with the new css id (cssInnerNew), "&-sub2" with the id of cssInner.
          `}</div>
        </div>
      </SubContent2>
    </div>
  );
};

// if we want to share css cross components, we can use global style
const cssGlobal: CssProps = {
  '.&-top-container': {
    display: 'flex',
    margin: '16px',
    flexDirection: 'column',
    '&.test': {
      color: 'orange',
    },
  },
  '.&-content': {
    // -> .l01 .l01-content
    color: 'red', // this will overwrite .g00 .g00-content
    fontWeight: 'bold',
  },
  '.&-sub-top': {
    border: '1px solid red',
  },
  '.&-sub-title': {
    border: '1px solid green',
  },
  '.&-sub': {
    border: '1px solid blue',
  },
  '.&-sub-content': {
    border: '1px solid blue',
    whiteSpace: 'pre-wrap',
  },
};
export const TestGlobalCss = () => {
  // getGlobalStylesId can only be called in a componet, and it will be only added once to header
  const globalCssId = getGlobalStylesId(cssGlobal); // = 'g00'
  bindGlobalStyle(globalCssId, cssGlobal, false, true);

  const SubContent = (props: { children: VNode<any> }) => {
    return (
      <div class='&-sub-top'>
        {' '}
        {/* classname='g00-sub-top' */}
        <div class='&-sub-title'>This is a sub component.</div> {/* classname='g00-sub-title' */}
        {props.children}
      </div>
    );
  };

  return (
    <div css={globalCssId} class='&-top-container test'>
      <div class='&-content'>Share CSS cross components</div>
      <SubContent>
        <div class='&-sub'>
          {' '}
          {/* classname='g00-sub l01-sub' */}
          <div class='&-sub-content'>This is content passed to a component as a paramenter.</div>{' '}
          {/* classname='g00-sub-content l01-sub-content' */}
          <div class='&-sub-content'>{`
There are to ways to share CSS cross components:
Option 1, Application level: We can define a global application level CSS, and add it to header, then in all componets, we can use the same CSS Selectors to share the styles.
Sample code:
// define the shared CSS in a separete file
export const appSharedCss = {
  '.app-header-title': {
  },
  ...
  '.app-warning-color': {
    color: 'red',
  },
};
// add this in index.tsx
bindAppGlobalStyle('app-shared-css', appSharedCss, false, true); // the forth parameter noTopClassName = true means do not add any prefix to top level selectors.

So now, you can use app-header-title and app-warning-color in any componens.
In this case, all top level CSS Selectors have to be absolute selectors (can't have "&").

Option 2: Share CSS cross some components.
If you only want to share CSS between some components, and those components are defined in the same method, you can use the following approach.
Sample Code:
  1, define the CSS out of the component method, like:
     const cssShared: CssProps = {...};
  2, in top-level component, do this once:
     // getGlobalStylesId can only be called in a componet, and it will be only added once to header
     const globalCssId = getGlobalStylesId(cssShared);
     bindGlobalStyle(globalCssId, cssShared); // the forth parameter noTopClassName = false means globalCssId will be added to top level selectors.
  3, assign the id to the top node. It becomes a class name of the node.
    <div css={globalCssId}>
      ... in sub components
      <div>...</div>
      ...
    </div>

    All "&" in CSS Selectors or tag's classnames will be replaced with the same dynamic unique id (globalCssId in the example).
    
    What's the difference between noTopClassName = true or false?
const sampleCss = {
  '.selector-1': {},
};
    By default noTopClassName is false, and bindGlobalStyle(globalCssId, cssShared) will render as (suppose globalCssId=g00):
  '.g00 .selector-1': {} // that's the reason why css={globalCssId} adds g00 to the top tag's classnames
    In this case, sampleCss can have top level styles that will be applied to the top tag (e.g. color: 'red').

    If noTopClassName=true, bindGlobalStyle(globalCssId, cssShared, false, true) will render as (suppose globalCssId=g00):
  '.selector-1': {}
    In this case, you can't define top level styles in sampleCss!

    Can I use both own css and a global style on one node (tag)?
    Yes: <div css={[globalCssId, cssInner]}>. The classes get both ids, and cssInner overwrites the global styles if there is any conflict.
    `}</div>
        </div>
      </SubContent>
    </div>
  );
};

export const TestCssComponent = () => {
  const css: CssProps = {
    display: 'flex',
    flexDirection: 'column',
    padding: '16px',
    height: '100%',
    overflowY: 'auto',
  };
  return (
    <div css={css}>
      <TestCssSimpleCase />

      <TestCssShareInside />

      <TestGlobalCss />
    </div>
  );
};
