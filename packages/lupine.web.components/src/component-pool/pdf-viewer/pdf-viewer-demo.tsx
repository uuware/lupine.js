import { createSignal } from 'lupine.core';
import type { Example } from 'lupine.native.components/examples';
import { PdfViewer } from './pdf-viewer';

const PdfViewerDemoPage = () => {
  const [file, setFile] = createSignal<File | null>(null);
  const choose = (e: any) => {
    const f: File | undefined = e.target.files?.[0];
    if (f && f.type === 'application/pdf') setFile(f);
  };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', padding: '8px 0' }}>
      <label style={{ alignSelf: 'flex-start', padding: '8px 16px', background: 'var(--primary-accent-color, #0a74c9)', color: '#fff', borderRadius: '6px', cursor: 'pointer' }}>
        Open a PDF
        <input type='file' accept='application/pdf' onChange={choose} style={{ display: 'none' }} data-testid='pdf-viewer-file' />
      </label>
      <div style={{ border: '1px solid var(--primary-border, #ddd)', borderRadius: '6px', overflow: 'hidden' }}>
        {() => {
          const f = file();
          return f ? (
            <PdfViewer src={f} width='100%' height='600px' />
          ) : (
            <div style={{ height: '200px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#999' }}>No PDF chosen yet.</div>
          );
        }}
      </div>
    </div>
  );
};

export const pdfViewerExample: Example = {
  id: 'pdf-viewer',
  title: 'PdfViewer',
  render: () => <PdfViewerDemoPage />,
  code: `import { PdfViewer } from 'lupine.web.components';

// a URL
<PdfViewer src='/files/sample.pdf' height='600px' />
// or a File (an <input type='file'>)
<PdfViewer src={file} width='100%' height='600px' />`,
};
