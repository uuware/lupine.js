// lupine.web.components/demo: the examples of the components that are only for web pages, as a group of the example
// browser of lupine.native.components, and a page with all of them (those of lupine.native.components too):
//   pageRouter.use('/admin/demo', DemoPage);
// Only a page that imports this has the examples in its bundle.
import 'lupine.native.core/web';
import * as icons from 'lupine.core/icons';
import { ExampleBrowser, exampleGroups } from 'lupine.native.components/examples';
import type { ExampleGroup } from 'lupine.native.components/examples';
import { hEditorExample } from './component-pool/h-editor/h-editor-demo';
import { iEditorExample } from './component-pool/i-editor/i-editor-demo';
import { pEditorExample } from './component-pool/p-editor/p-editor-demo';
import { pdfViewerExample } from './component-pool/pdf-viewer/pdf-viewer-demo';

/** The editors and the PDF viewer: a group for ExampleBrowser. */
export const webExamples: ExampleGroup = {
  id: 'web',
  name: 'Web pages only',
  icon: icons.code,
  color: '#6e56cf',
  examples: [hEditorExample, iEditorExample, pEditorExample, pdfViewerExample],
};

/** A page with all the examples (lupine.native.components and these) in the whole window. Other groups:
 *  <ExampleBrowser groups={[...exampleGroups, webExamples, mine]} /> */
export const DemoPage = () => (
  <div style='position: fixed; inset: 0; display: flex; flex-direction: column'>
    <ExampleBrowser groups={[...exampleGroups, webExamples]} />
  </div>
);
