export const pathUtils = {
  join(...parts: string[]): string {
    let joined = parts.filter(Boolean).join('/');
    joined = joined.replace(/\/+/g, '/'); // merge duplicate slashes
    const isAbsolute = parts[0]?.startsWith('/');
    return isAbsolute ? '/' + joined.replace(/^\/+/, '') : joined.replace(/^\/+/, '');
  },

  dirname(p: string): string {
    if (!p) return '.';
    p = p.replace(/\/+$/, '');
    const idx = p.lastIndexOf('/');
    if (idx === -1) return '.';
    if (idx === 0) return '/';
    return p.slice(0, idx);
  },

  /** The name without the folder and without its extension (unlike Node.js), or without `ext` when it is given. */
  basename(p: string, ext?: string): string {
    const base = pathUtils.filename(p);
    if (ext) return base.endsWith(ext) && base !== ext ? base.slice(0, -ext.length) : base;
    const extension = pathUtils.extname(base);
    return extension ? base.slice(0, -extension.length) : base;
  },

  /** The name with its extension, without the folder (Node.js: basename). */
  filename(p: string): string {
    if (!p) return '';
    p = p.replace(/\/+$/, '');
    return p.slice(p.lastIndexOf('/') + 1);
  },

  // .hidden's ext is empty (Node.js behavior)
  extname(p: string): string {
    const base = pathUtils.filename(p);
    const idx = base.lastIndexOf('.');
    return idx > 0 ? base.slice(idx) : '';
  },
};
