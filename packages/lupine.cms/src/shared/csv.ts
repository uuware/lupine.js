/**
 * CSV of the records of a collection (export and import in the data screen): RFC 4180 (quotes, "" inside, CRLF),
 * a BOM so that spreadsheets read UTF-8; cells that a spreadsheet would run as a formula (=, +, -, @ first) get a '
 * in front, taken away again on import.
 */
import type { CollectionField, RecordErrors } from './collections';
import { isObject } from './model';
import { cmsLanguages, cmsText } from './i18n';

/** a row of an import that failed */
export interface ImportLine {
  /** the line of the file (1 is the header) */
  line: number;
  id?: number;
  errors?: RecordErrors;
  message?: string;
}
/** what an import did (or would do: only checked) */
export interface ImportResult {
  rows: number;
  created: number;
  updated: number;
  failed: number;
  /** the first 100 that failed */
  lines: ImportLine[];
  /** columns that are no field (left out) */
  ignored: string[];
  /** written, or only checked */
  written: boolean;
}

// (also after spaces and line breaks: a sheet trims them)
const FORMULA = /^[\s\ufeff]*[=+\-@]|^[\t\r]/;

const quote = (s: string) => (/[",\r\n]/.test(s) || /^\s|\s$/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

/** rows to a CSV text (with a BOM) */
export const toCsv = (rows: string[][]) => '\uFEFF' + rows.map((r) => r.map(quote).join(',')).join('\r\n') + '\r\n';

/** a CSV text to rows (a BOM, quotes, CRLF or LF; tabs instead of commas when the first line has tabs and no commas) */
export const parseCsv = (text: string): string[][] => {
  const s = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const first = s.slice(0, s.search(/\r?\n|$/));
  const sep = first.includes('\t') && !first.includes(',') ? '\t' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  let i = 0;
  const endCell = () => (row.push(cell), (cell = ''));
  const endRow = () => {
    endCell();
    if (!(row.length === 1 && row[0] === '')) rows.push(row);
    row = [];
  };
  while (i < s.length) {
    const c = s[i];
    if (quoted) {
      if (c === '"') {
        if (s[i + 1] === '"') {
          cell += '"';
          i += 2;
          continue;
        }
        quoted = false;
      } else cell += c;
      i++;
      continue;
    }
    if (c === '"' && cell === '') quoted = true;
    else if (c === sep) endCell();
    else if (c === '\r' && s[i + 1] === '\n') {
      endRow();
      i++;
    } else if (c === '\n' || c === '\r') endRow();
    else cell += c;
    i++;
  }
  if (cell !== '' || row.length) endRow();
  return rows;
};

/** a value of a record in a cell */
export const cellOf = (f: CollectionField | undefined, v: unknown): string => {
  if (v === undefined || v === null) return '';
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (typeof v === 'number') return String(v);
  // an expanded reference: its id
  if (f?.type === 'ref' && isObject(v)) return String((v as { id?: unknown }).id ?? '');
  // tags: words with commas (a sheet shows them as they are)
  const s = f?.type === 'tags' && Array.isArray(v) ? v.map(String).join(', ') : typeof v === 'object' ? JSON.stringify(v) : String(v);
  return FORMULA.test(s) ? `'${s}` : s;
};

const YES = new Set(['true', '1', 'yes', 'y', 'x', '✓']);
const NO = new Set(['false', '0', 'no', 'n', '-']);
/** yes or no, also in the languages of the CMS (the translations of Yes and No) */
const yesNo = (k: string) => (YES.has(k) || cmsLanguages().some((l) => cmsText('site.yes', 'Yes', l).toLowerCase() === k) ? true : NO.has(k) || cmsLanguages().some((l) => cmsText('site.no', 'No', l).toLowerCase() === k) ? false : undefined);

/** a cell to the value of a field ('' is none; what doesn't fit is given as it is, so that its check tells) */
export const valueOf = (f: CollectionField, cell: string): unknown => {
  const s = cell[0] === "'" && FORMULA.test(cell.slice(1)) ? cell.slice(1) : cell;
  if (s.trim() === '') return null;
  switch (f.type) {
    case 'tags':
      // 'js, web' or ["js","web"]
      if (s.trim().startsWith('[')) {
        try {
          return JSON.parse(s);
        } catch {
          return s;
        }
      }
      return s;
    case 'int':
    case 'number':
    case 'ref': {
      const n = Number(s.trim().replace(/,/g, ''));
      return Number.isFinite(n) ? n : s;
    }
    case 'bool': {
      const k = s.trim().toLowerCase();
      return yesNo(k) ?? s;
    }
    case 'i18n':
    case 'json': {
      const t = s.trim();
      if (f.type === 'json' || t.startsWith('{')) {
        try {
          return JSON.parse(t);
        } catch {
          return s;
        }
      }
      return s;
    }
    default:
      return s;
  }
};
