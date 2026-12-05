// pdf.js and pdf-lib from CDNs, checked against their SRI hashes (a changed file on the CDN is refused).
// pdf.js 4.2.67+ fixes CVE-2024-4367 (a PDF could run script through a font); isEvalSupported: false (openPdfJs) keeps
// that path closed even when a page brings its own (older) window.pdfjsLib.
const PDFJS_BASE = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.10.38/';
const PDFJS = { src: PDFJS_BASE + 'pdf.min.mjs', integrity: 'sha384-+0ti2moQlmLN7WZHE2RHIf5lV8hHxhxEalN0il3YZceG26fUPyOkR0hp9daxk1i7' };
const PDFJS_WORKER = PDFJS_BASE + 'pdf.worker.min.mjs';
const PDF_LIB = {
  src: 'https://unpkg.com/pdf-lib@1.17.1/dist/pdf-lib.min.js',
  integrity: 'sha384-weMABwrltA6jWR8DDe9Jp5blk+tZQh7ugpCsF3JwSA53WZM9/14PjS5LAJNHNjAI',
};

const loadScript = (file: { src: string; integrity: string }, module: boolean): Promise<void> =>
  new Promise((resolve, reject) => {
    const script = document.createElement('script');
    // pdf.min.mjs is a module; it sets globalThis.pdfjsLib itself
    if (module) script.type = 'module';
    script.src = file.src;
    script.integrity = file.integrity;
    script.crossOrigin = 'anonymous';
    script.onload = () => resolve();
    script.onerror = () => reject(new Error(`Failed to load ${file.src}`));
    document.head.appendChild(script);
  });

let loading: Promise<void> | undefined;
/** pdf.js (window.pdfjsLib) and pdf-lib (window.PDFLib), once for all editors */
export const loadPdfScripts = (): Promise<void> => {
  loading ??= Promise.all([
    (window as any).pdfjsLib ? undefined : loadScript(PDFJS, true),
    (window as any).PDFLib ? undefined : loadScript(PDF_LIB, false),
  ])
    .then(() => {
      const pdfjsLib = (window as any).pdfjsLib;
      if (!pdfjsLib?.getDocument || !(window as any).PDFLib) throw new Error('pdf.js or pdf-lib did not load');
      if (!pdfjsLib.GlobalWorkerOptions.workerSrc) pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER;
    })
    .catch((e) => {
      loading = undefined; // another try next time
      throw e;
    });
  return loading;
};

/** a PDF opened with pdf.js, without eval (CVE-2024-4367) */
export const openPdfJs = (data: Uint8Array): Promise<any> =>
  (window as any).pdfjsLib.getDocument({ data, isEvalSupported: false }).promise;
