import { onCleanup, onMount } from 'lupine.core';
import { CssProps } from 'lupine.web';
import type { Example } from 'lupine.native.components/examples';
import { PEditor } from './p-editor';
import { PEditorOptions } from './p-editor-types';

export const PEditorDemoPage = (props: { args?: PEditorOptions }) => {
  let container!: HTMLElement;
  onMount(() => {
    const editor = new PEditor(container, props.args || {});
    onCleanup(() => editor.destroy());
  });

  const css: CssProps = {
    display: 'flex',
    flexDirection: 'column',
    height: 'calc(100vh - 100px)',
    padding: '0',
    boxSizing: 'border-box',
    '.pe-demo-box': {
      width: '100%',
      height: '100%',
    },
  };

  return (
    <div css={css} class='p-editor-demo-container'>
      <div class='pe-demo-box' ref={(el) => (container = el)}></div>
    </div>
  );
};

export const pEditorExample: Example = {
  id: 'p-editor',
  title: 'PEditor (PDF)',
  render: () => <PEditorDemoPage />,
  code: `import { PEditor } from 'lupine.web.components';

onMount(() => {
  const editor = new PEditor(container, {
    // optionally pre-load a PDF:
    // pdfUrl: '/path/to/my.pdf'
  });
  onCleanup(() => editor.destroy());
});
`,
};
