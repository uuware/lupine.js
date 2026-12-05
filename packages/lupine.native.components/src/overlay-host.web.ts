// A page of lupine.web without an OverlayHost (Toast, ActionSheet, MessageBox in a page of a site): one of its own over
// the page, made the first time something opens. (Web builds take name.web.ts first.)
import { runApp } from 'lupine.native.core/web';

let made = false;
export const autoHost = (host: () => any) => {
  if (made || typeof document !== 'object' || !document.body) return;
  made = true;
  const box = document.createElement('div');
  box.className = 'ln-overlays';
  box.style.cssText = 'position:fixed;inset:0;z-index:2147483000;pointer-events:none';
  document.body.appendChild(box);
  runApp(host, box);
};
