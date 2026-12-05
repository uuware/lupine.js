import { _lupineJs } from './lupine-instance';

let bound = false;

/**
 * Links to pages of the site open in the page (initializePage), not by loading it again. One listener on the document
 * does it for all links, also those that come later (rawHtml, innerHTML). Not: target=_blank, download, rel=external,
 * data-bypass, other sites, and clicks with ctrl / cmd / shift (a new tab). #id scrolls to the element.
 */
export function bindLinks(_el?: Element | Document) {
  if (bound || typeof document !== 'object') return;
  bound = true;
  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const link = (e.target as Element | null)?.closest?.('a');
    if (!link) return;
    const href = link.getAttribute('href');
    if (
      !href ||
      href.startsWith('javascript:') ||
      href.startsWith('mailto:') ||
      link.hasAttribute('download') ||
      link.getAttribute('target') === '_blank' ||
      link.getAttribute('rel') === 'external' ||
      link.hasAttribute('data-bypass')
    )
      return;
    if (href.startsWith('#')) {
      e.preventDefault();
      try {
        document.getElementById(decodeURIComponent(href.substring(1)))?.scrollIntoView(true);
      } catch {}
      return;
    }
    let url: URL;
    try {
      url = new URL(link.href, document.baseURI);
    } catch {
      return;
    }
    if (url.origin !== document.location.origin) return;
    e.preventDefault();
    _lupineJs.initializePage(url.href.substring(url.origin.length));
  });
}
