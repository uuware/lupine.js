const DANGEROUS_URI_SCHEME_RE = /^(?:javascript|vbscript):|^data:\s*(?:text\/html|application\/xhtml\+xml|image\/svg\+xml)/i;

const decodeNumericEntitiesAndStripControl = (input: string): string => {
  return input
    .replace(/&#(\d+);?/g, (_, dec) => String.fromCodePoint(Number(dec) || 0))
    .replace(/&#x([0-9a-f]+);?/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16) || 0))
    .replace(/[\u0000-\u0020]+/g, '')
    .trim();
};

/**
 * Sanitizes uploaded SVG XML/markup to mitigate stored XSS before persisting to disk.
 * Works alongside serving SVGs with restrictive Content-Security-Policy headers.
 */
export const sanitizeSvgContent = (svgContent: string): string => {
  if (!svgContent || typeof svgContent !== 'string') {
    return '';
  }

  let sanitized = svgContent;

  // Strip potentially active/embedded container elements and their bodies
  const dangerousBlockTags = ['script', 'foreignObject', 'iframe', 'object', 'embed', 'applet'];
  for (const tag of dangerousBlockTags) {
    const pairRe = new RegExp(`<${tag}\\b[\\s\\S]*?<\\/${tag}\\s*>`, 'gi');
    const selfCloseRe = new RegExp(`<${tag}\\b[^>]*\\/?>`, 'gi');
    sanitized = sanitized.replace(pairRe, '').replace(selfCloseRe, '');
  }

  // Strip standalone active metadata elements
  sanitized = sanitized.replace(/<(?:meta|base)\b[^>]*\/?>/gi, '');

  // Strip inline DOM event handlers (onload, onerror, onclick, etc.)
  sanitized = sanitized.replace(/\s+on[a-z0-9_:-]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');

  // Strip dangerous schemes inside href / xlink:href / src / action / formaction
  sanitized = sanitized.replace(
    /(\s+(?:xlink:href|href|src|action|formaction)\s*=\s*)(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi,
    (fullMatch, attrPrefix, dqVal, sqVal, uqVal) => {
      const rawVal = dqVal ?? sqVal ?? uqVal ?? '';
      const normalized = decodeNumericEntitiesAndStripControl(rawVal);
      if (DANGEROUS_URI_SCHEME_RE.test(normalized)) {
        return `${attrPrefix}"#"`;
      }
      return fullMatch;
    }
  );

  // Neutralize dangerous CSS expressions/@import inside <style> blocks or style attributes
  sanitized = sanitized
    .replace(/<style\b([^>]*)>([\s\S]*?)<\/style\s*>/gi, (_m, attrs, cssBody) => {
      const safeCss = String(cssBody)
        .replace(/@import\b[^;]*(?:;|$)/gi, '')
        .replace(/expression\s*\(/gi, 'blocked(')
        .replace(/javascript\s*:/gi, 'blocked:');
      return `<style${attrs}>${safeCss}</style>`;
    })
    .replace(/\s+style\s*=\s*(?:"([^"]*)"|'([^']*)')/gi, (fullMatch, dqVal, sqVal) => {
      const val = dqVal ?? sqVal ?? '';
      if (/expression\s*\(|javascript\s*:|@import\b/i.test(decodeNumericEntitiesAndStripControl(val))) {
        return '';
      }
      return fullMatch;
    });

  return sanitized;
};
