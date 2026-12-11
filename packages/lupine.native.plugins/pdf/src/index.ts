// Pages of PDF files as pictures: PDFKit on Apple, PdfRenderer on Android, PDF Kit on HarmonyOS.
import { native, Platform } from 'lupine.native.core';

export const Pdf = {
  /** nothing of it on Windows and the web */
  available: () => Platform.OS === 'ios' || Platform.OS === 'macos' || Platform.OS === 'android' || Platform.OS === 'harmony',
  /** The size of each page in points (1/72 inch), as it is shown (a page may be rotated). */
  pages: async (path: string): Promise<{ width: number; height: number }[]> =>
    String(await native.call('pdf.pages', path)).split('\n').filter(Boolean).map((line) => {
      const [width, height] = line.split(',').map(Number);
      return { width, height };
    }),
  /** A page (from 0) as a PNG file, width pixels wide. */
  render: (path: string, page: number, width: number, to: string): Promise<void> => native.call('pdf.render', path, page, Math.max(1, Math.round(width)), to),
};
