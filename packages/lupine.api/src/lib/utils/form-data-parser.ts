import { IncomingMessage } from 'http';
import { looksLikeFile } from './file-type';

export type FormDataFile = {
  filename: string;
  mimeType: string;
  data: Buffer;
};

export type ParsedFormData = {
  fields: Record<string, string>;
  files: Record<string, FormDataFile>;
};

export type FormDataParseOptions = {
  /** Maximum allowed size per individual file in bytes (default: 10 MB) */
  maxFileSize?: number;
  /** Maximum allowed total body size in bytes (default: 50 MB) */
  maxBodySize?: number;
  /** Optional MIME type allowlist. If set, files with other types are rejected. */
  allowedMimeTypes?: string[];
  /** Whether to allow all MIME types (default: false, uses a safe built-in allowlist) */
  allowAllMimeTypes?: boolean;
  /** the content must be of the type that the browser says (its first bytes; types that aren't known are refused) */
  checkContent?: boolean;
};

const DEFAULT_MAX_FILE_SIZE = 10 * 1024 * 1024; // 10 MB
const DEFAULT_MAX_BODY_SIZE = 50 * 1024 * 1024; // 50 MB
const DEFAULT_ALLOWED_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
  'image/bmp',
  'application/pdf',
  'text/plain',
  'text/csv',
  'application/json',
  'application/zip',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/msword',
  'application/vnd.ms-excel',
];

// the headers of one part (Content-Disposition, Content-Type) are short; a longer head is not a form's
const MAX_PART_HEADER = 16 * 1024;

// the header lines of a part, by lowercase name
const parsePartHeaders = (head: string): Record<string, string> => {
  const headers: Record<string, string> = {};
  for (const line of head.split(/\r?\n/)) {
    const colon = line.indexOf(':');
    if (colon > 0) headers[line.substring(0, colon).trim().toLowerCase()] = line.substring(colon + 1).trim();
  }
  return headers;
};

// the parameters of a Content-Disposition: form-data; name="a"; filename="b.png" (browsers write " as %22).
// Each try starts at a ';' and stops before the next one: linear in the length of the header
const dispositionParams = (value: string): Record<string, string> => {
  const params: Record<string, string> = {};
  for (const m of value.matchAll(/;\s*([\w!#$%&'*+.^`|~-]+)\s*=\s*(?:"([^"]*)"|([^;]*))/g)) {
    params[m[1].toLowerCase()] = m[2] !== undefined ? m[2] : m[3].trim();
  }
  return params;
};

// where the head of a part ends: the first empty line, \r\n\r\n or \n\n
const findHeaderEnd = (part: Buffer): { end: number; delim: number } | undefined => {
  const head = part.subarray(0, MAX_PART_HEADER + 4);
  const crlf = head.indexOf('\r\n\r\n');
  const lf = head.indexOf('\n\n');
  if (lf !== -1 && (crlf === -1 || lf < crlf)) return { end: lf, delim: 2 };
  if (crlf !== -1) return { end: crlf, delim: 4 };
  return undefined;
};

const findNextBoundary = (buf: Buffer, boundaryBuf: Buffer, fromOffset: number): number => {
  let pos = fromOffset;
  while (pos < buf.length) {
    const idx = buf.indexOf(boundaryBuf, pos);
    if (idx === -1) return -1;
    // Standard multipart boundaries appear at index 0 or immediately after LF (\n or \r\n)
    if (idx === 0 || buf[idx - 1] === 0x0a) {
      return idx;
    }
    pos = idx + 1;
  }
  return -1;
};

/**
 * Sanitizes a filename to prevent path traversal and injection attacks.
 * - Strips directory components (path separators)
 * - Removes null bytes
 * - Removes ".." sequences
 * - Truncates to a safe length
 * - Falls back to "upload" if the result is empty
 */
const sanitizeFilename = (filename: string): string => {
  let safe = filename
    .replace(/\0/g, '') // null bytes
    .replace(/[\\/]+/g, '_') // path separators → underscore
    .replace(/\.\./g, '_') // parent dir traversal
    .replace(/[<>:"|?*]/g, '_') // reserved chars on Windows
    .trim()
    .slice(0, 255); // max filename length

  if (!safe || safe === '.' || safe === '..') {
    safe = 'upload';
  }
  return safe;
};

export const parseFormData = (
  req: IncomingMessage,
  bodyBuffer: Buffer,
  options: FormDataParseOptions = {}
): Promise<ParsedFormData> => {
  return new Promise((resolve, reject) => {
    try {
      const maxFileSize = options.maxFileSize ?? DEFAULT_MAX_FILE_SIZE;
      const maxBodySize = options.maxBodySize ?? DEFAULT_MAX_BODY_SIZE;
      const allowAllMimeTypes = options.allowAllMimeTypes ?? false;
      const allowedMimeTypes = options.allowedMimeTypes ?? DEFAULT_ALLOWED_MIME_TYPES;

      // Reject oversized bodies to prevent OOM/DoS
      if (bodyBuffer.length > maxBodySize) {
        return reject(new Error(`Request body exceeds maximum size of ${maxBodySize} bytes`));
      }

      const contentType = req.headers['content-type'];
      if (!contentType || !contentType.includes('multipart/form-data')) {
        return reject(new Error('Content-Type is not multipart/form-data'));
      }

      const match = contentType.match(/boundary=(?:"([^"]+)"|([^;]+))/i);
      if (!match) {
        return reject(new Error('No boundary found in content-type'));
      }
      const boundary = match[1] || match[2];
      const boundaryBuffer = Buffer.from('--' + boundary);

      const result: ParsedFormData = { fields: {}, files: {} };
      let offset = 0;

      while (offset < bodyBuffer.length) {
        const boundaryIdx = findNextBoundary(bodyBuffer, boundaryBuffer, offset);
        if (boundaryIdx === -1) break;

        // Find the next boundary to determine the chunk
        const nextBoundaryIdx = findNextBoundary(bodyBuffer, boundaryBuffer, boundaryIdx + boundaryBuffer.length);
        if (nextBoundaryIdx === -1) break; // Reached concluding boundary '--boundary--'

        // Extract the part handling both CRLF and LF delimiters cleanly
        let partStartIdx = boundaryIdx + boundaryBuffer.length;
        if (bodyBuffer[partStartIdx] === 0x0d && bodyBuffer[partStartIdx + 1] === 0x0a) {
          partStartIdx += 2;
        } else if (bodyBuffer[partStartIdx] === 0x0a) {
          partStartIdx += 1;
        }

        let partEndIdx = nextBoundaryIdx;
        if (partEndIdx >= 2 && bodyBuffer[partEndIdx - 2] === 0x0d && bodyBuffer[partEndIdx - 1] === 0x0a) {
          partEndIdx -= 2;
        } else if (partEndIdx >= 1 && bodyBuffer[partEndIdx - 1] === 0x0a) {
          partEndIdx -= 1;
        }

        const partBuffer = bodyBuffer.subarray(partStartIdx, partEndIdx);

        // Find where the empty line splits Headers vs Content (\r\n\r\n or \n\n)
        const headerEnd = findHeaderEnd(partBuffer);
        if (!headerEnd && partBuffer.length > MAX_PART_HEADER) {
          return reject(new Error(`Part headers exceed ${MAX_PART_HEADER} bytes`));
        }

        if (headerEnd) {
          const headers = parsePartHeaders(partBuffer.subarray(0, headerEnd.end).toString('utf8'));
          const dataBuffer = partBuffer.subarray(headerEnd.end + headerEnd.delim);

          // Parse Headers: Content-Disposition: form-data; name="..."[; filename="..."]
          const disposition = headers['content-disposition'];
          const params = disposition !== undefined ? dispositionParams(disposition) : undefined;
          if (params && params.name !== undefined) {
            const name = params.name;
            if (!name || name === '__proto__' || name === 'constructor' || name === 'prototype') {
              offset = nextBoundaryIdx;
              continue;
            }

            // a file input without a file: filename="" and no data
            if (params.filename === '' && dataBuffer.length === 0) {
              offset = nextBoundaryIdx;
              continue;
            }
            // Support both filename="foo.png" and unquoted filename=foo.png
            if (params.filename !== undefined) {
              const rawFilename = params.filename;
              const mimeType = (headers['content-type'] || 'application/octet-stream').trim();

              // Enforce per-file size limit
              if (dataBuffer.length > maxFileSize) {
                return reject(new Error(`File "${rawFilename}" exceeds maximum size of ${maxFileSize} bytes`));
              }

              // Enforce MIME type allowlist (unless explicitly disabled)
              if (!allowAllMimeTypes && !allowedMimeTypes.includes(mimeType.toLowerCase())) {
                return reject(new Error(`File type "${mimeType}" is not allowed`));
              }

              if (options.checkContent && looksLikeFile(mimeType, dataBuffer) !== true) {
                return reject(new Error(`File "${sanitizeFilename(rawFilename)}" is not of the type ${mimeType}`));
              }

              // Sanitize filename to prevent path traversal and injection
              const safeFilename = sanitizeFilename(rawFilename);

              result.files[name] = { filename: safeFilename, mimeType, data: dataBuffer };
            } else {
              result.fields[name] = dataBuffer.toString('utf8');
            }
          }
        }
        offset = nextBoundaryIdx;
      }
      resolve(result);
    } catch (err) {
      reject(err);
    }
  });
};
