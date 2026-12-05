import { createSignal, onMount } from 'lupine.core';
import { CssProps } from 'lupine.web';
import type { Example } from 'lupine.native.components/examples';
import { HEditor } from './h-editor';

const defaultHtml = `
  <h2>Welcome to HEditor!</h2>
  <p>This is a <strong>rich text</strong> editing component powered by <em>Lupine.js</em>.</p>
  <ul>
    <li>Try typing some text</li>
    <li>Use toolbar to format content</li>
    <li>Insert links or images</li>
  </ul>
`;

const HEditorDemoPage = () => {
  let edt: HEditor | undefined;

  let container!: HTMLElement;
  onMount(() => {
    edt = HEditor.getEditor(container as any, defaultHtml);
  });

  const css: CssProps = {
    display: 'flex',
    flexDirection: 'column',
    height: '600px', // Set an explicit height for the editor container area
    padding: '16px',
    boxSizing: 'border-box',
    '.h-editor-demo-header': {
      display: 'flex',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingBottom: '16px',
    },
    '.a-vw-edt-body': {
      flex: 1, // Take up remaining space
      border: '1px solid var(--primary-border, #eee)',
      borderRadius: '8px',
      overflow: 'hidden',
    },
    // The editor container needs width and height 100% to fill the flex container
    '.edit-view-box': {
      width: '100%',
      height: '100%',
    },
  };

  // the HTML of the editor, under it
  const [output, setOutput] = createSignal('');
  const handleGetHtml = () => setOutput(edt ? edt.getHtml() : "Editor hasn't initialized yet.");

  return (
    <div css={css}>
      <div class='h-editor-demo-header'>
        <h3>HTML Editor</h3>
        <button class='button-base' onClick={handleGetHtml}>
          Get HTML
        </button>
      </div>
      <div class='a-vw-edt-body'>
        {/* The container element for HEditor */}
        <div class='edit-view-box' ref={(el) => (container = el)}></div>
      </div>
      {() =>
        output() && (
          <pre style={{ padding: '12px', whiteSpace: 'pre-wrap', maxHeight: '300px', overflowY: 'auto', backgroundColor: 'var(--secondary-bg-color, #f5f5f5)' }}>
            {output()}
          </pre>
        )
      }
    </div>
  );
};

export const hEditorExample: Example = {
  id: 'h-editor',
  title: 'HEditor (rich text)',
  render: () => <HEditorDemoPage />,
  code: `import { HEditor } from 'lupine.web.components';

let container!: HTMLElement;
onMount(() => {
  const editor = HEditor.getEditor(container, '<p>Hello</p>');
  // editor.getHtml()
});
<div style={{ height: '400px' }} ref={(el) => (container = el)}></div>`,
};
