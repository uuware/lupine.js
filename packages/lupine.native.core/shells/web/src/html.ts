import { addView } from './dom-host';

// Html (src/html.ts): html as it is in a box of the page (an ad, a widget of another site). Its scripts run as scripts
// added to a page do: a script made by innerHTML doesn't, a new element with the same attributes and text does.
export const addHtml = () =>
  addView('html.view', () => {
    const el = document.createElement('div');
    let shown: string | undefined;
    return {
      el,
      setProp: (name, value) => {
        if (name !== 'markup') return;
        const html = String(value ?? '');
        if (html === shown) return;
        shown = html;
        el.innerHTML = html;
        for (const old of Array.from(el.querySelectorAll('script'))) {
          const s = document.createElement('script');
          for (const a of Array.from(old.attributes)) s.setAttribute(a.name, a.value);
          s.text = old.text;
          old.replaceWith(s);
        }
      },
    };
  });
