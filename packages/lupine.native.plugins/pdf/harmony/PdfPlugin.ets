import { common, Want } from '@kit.AbilityKit';
import { fileIo as fs } from '@kit.CoreFileKit';
import { image } from '@kit.ImageKit';
import { pdfService } from '@kit.PDFKit';
import { LupinePlugin } from '../Plugin';

// Pages of PDF files as pictures with PDF Kit (HarmonyOS 5.0, API 12). Files only, no assets; as on Android:
// pages(path) -> "width,height\n..." in points, as shown; render(path, page, width, to) -> a PNG file.

export class PdfPlugin implements LupinePlugin {
  prefix: string = 'pdf.';

  constructor(context: common.UIAbilityContext) {}

  want(want: Want): boolean {
    return false;
  }

  async call(name: string, a: (Object | null)[]): Promise<Object | null> {
    const doc = new pdfService.PdfDocument();
    const loaded = doc.loadDocument(String(a[0] ?? ''));
    if (loaded !== pdfService.ParseResult.PARSE_SUCCESS) throw new Error(`pdf: can't open the file (${loaded})`);
    try {
      if (name === 'pdf.pages') {
        const lines: string[] = [];
        for (let i = 0; i < doc.getPageCount(); i++) lines.push(this.size(doc.getPage(i)).join(','));
        return lines.join('\n');
      }
      if (name === 'pdf.render') {
        const index = Number(a[1]);
        if (!(index >= 0 && index < doc.getPageCount())) throw new Error(`pdf: no page ${index}`);
        const page = doc.getPage(index);
        const size = this.size(page);
        const width = Math.max(1, Math.round(Number(a[2])));
        const height = Math.max(1, Math.round((size[1] * width) / size[0]));
        const matrix = new pdfService.PdfMatrix();
        matrix.x = 0;
        matrix.y = 0;
        matrix.width = width;
        matrix.height = height;
        matrix.rotate = 0;
        const pixels = page.getCustomPagePixelMap(matrix, false, true);
        const png = await image.createImagePacker().packToData(pixels, { format: 'image/png', quality: 100 });
        pixels.release();
        const file = fs.openSync(String(a[3] ?? ''), fs.OpenMode.CREATE | fs.OpenMode.TRUNC | fs.OpenMode.WRITE_ONLY);
        try {
          fs.writeSync(file.fd, png);
        } finally {
          fs.closeSync(file);
        }
        return null;
      }
      throw new Error(`${name} is not available on harmony`);
    } finally {
      doc.releaseDocument();
    }
  }

  // in points, as it is shown (a page may be turned)
  private size(page: pdfService.PdfPage): number[] {
    const r = page.getRotation();
    const turned = r === pdfService.RotationAngle.ANGLE_90 || r === pdfService.RotationAngle.ANGLE_270;
    return turned ? [page.getHeight(), page.getWidth()] : [page.getWidth(), page.getHeight()];
  }
}
