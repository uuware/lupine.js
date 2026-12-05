import { onCleanup, onMount } from 'lupine.core';
import { CssProps } from 'lupine.web';

export type PdfViewerProps = {
  class?: string;
  style?: CssProps;
  src?: string | File;
  width?: string | number;
  height?: string | number;
};

export const PdfViewer = (props: PdfViewerProps) => {
  const { src, width = '100%', height = '600px', style, class: className = 'pdf-viewer' } = props;

  // Resolve the URL
  let resolvedSrc = '';
  if (typeof src === 'string') {
    resolvedSrc = src;
  } else if (src instanceof File) {
    // shown as a pdf whatever type the file says it has: a blob url is of this site, and an html file (picked or
    // downloaded) would run its scripts in the page
    const url = (resolvedSrc = URL.createObjectURL(new Blob([src], { type: 'application/pdf' })));
    onMount(() => onCleanup(() => URL.revokeObjectURL(url)));
  }

  if (!resolvedSrc) {
    return (
      <div
        class={className}
        style={{
          width,
          height,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: '#f5f5f5',
          color: '#666',
          border: '1px dashed #ccc',
          ...(style as any),
        }}
      >
        <span>No PDF Source Provided</span>
      </div>
    );
  }

  return (
    <div class={className} style={{ width, height, ...(style as any) }}>
      <iframe
        src={resolvedSrc}
        width='100%'
        height='100%'
        style={{ border: 'none', display: 'block' }}
        title='PDF Viewer'
      />
    </div>
  );
};
