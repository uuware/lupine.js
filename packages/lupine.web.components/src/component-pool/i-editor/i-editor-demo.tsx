import { onMount } from 'lupine.core';
import { CssProps } from 'lupine.web';
import type { Example } from 'lupine.native.components/examples';
import { IEditor } from './i-editor';

export const IEditorDemoPage = (props: { css?: CssProps }) => {
  let container!: HTMLElement;
  onMount(() => {
    IEditor.getEditor(container);
  });

  const css: CssProps = {
    display: 'flex',
    flexDirection: 'column',
    height: '600px',
    padding: '16px',
    boxSizing: 'border-box',
    '.i-editor-demo-header': {
      display: 'flex',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingBottom: '12px',
    },
    '.i-editor-demo-desc': {
      fontSize: '12px',
      color: 'var(--secondary-color, #888)',
      marginLeft: '8px',
    },
    '.i-edt-body': {
      flex: 1,
      border: '1px solid var(--primary-border, #444)',
      borderRadius: '8px',
      overflow: 'hidden',
    },
    '.i-edit-view-box': {
      width: '100%',
      height: '100%',
    },
    ...props.css,
  };

  return (
    <div css={css}>
      <div class='i-editor-demo-header'>
        <h3 style={{ margin: 0 }}>Image Editor</h3>
        <span class='i-editor-demo-desc'>
          Upload an image or start with a blank canvas. Use the toolbar to draw, crop, rotate, add text, add stickers,
          and more.
        </span>
      </div>
      <div class='i-edt-body'>
        <div class='i-edit-view-box' ref={(el) => (container = el)}></div>
      </div>
    </div>
  );
};

export const iEditorExample: Example = {
  id: 'i-editor',
  title: 'IEditor (images)',
  render: () => <IEditorDemoPage />,
  code: `import { IEditor } from 'lupine.web.components';

let container!: HTMLElement;
onMount(() => IEditor.getEditor(container));
<div style={{ height: '600px' }} ref={(el) => (container = el)}></div>`,
};
