import { camelToHyphens } from '../camel-to-hyphens';

// CSS in JS of lupine.web, the css prop: { color: 'red', '&:hover': { ... }, '.title': { ... }, '@media ...': { ... } }
// becomes css text for the class of an element. lupine.web and the html hosts of the renderer use it.

export type CssProps = {
  [key: string]: string | number | null | undefined | CssProps;
};

const sanitizeCssText = (cssText: string): string => {
  return cssText.replace(/<\/style/gi, '\\3c /style');
};

/**
 * A value that stays one value: not `red; position: fixed` or `red} body{...`, which would add rules (from data). In
 * quotes and brackets ; { } are part of it (url(data:image/png;base64,...), content: ";").
 */
const oneValue = (value: string): boolean => {
  if (!/[;{}"'(\\]|\/\*/.test(value)) return true;
  let quote = '';
  let depth = 0;
  for (let i = 0; i < value.length; i++) {
    const ch = value[i];
    if (ch === '\\') {
      if (++i >= value.length) return false;
    } else if (quote) {
      if (ch === quote) quote = '';
      else if (ch === '\n') return false;
    } else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '(') depth++;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    else if (ch === '{' || ch === '}' || (ch === ';' && !depth)) return false;
    else if (ch === '/' && value[i + 1] === '*') {
      i = value.indexOf('*/', i + 2) + 1;
      if (!i) return false;
    }
  }
  return !quote && !depth;
};
/** `name:value;`, or '' and a warning when it isn't one declaration */
export const cssDeclaration = (name: string, value: string | number | boolean): string => {
  const text = String(value).replace(/[;\s]+$/, '');
  if (/^[\w-]+$/.test(name) && oneValue(text)) return `${name}:${text};`;
  console.warn(`Not a value of css, left out: ${name.slice(0, 40)}: ${text.slice(0, 80)}`);
  return '';
};

const wrapCss = (className: string, cssText: string, mediaQuery?: string) => {
  // if (!className) {
  //   console.warn(`No class name is provided for ${cssText}`);
  // }
  let cssTextWrap = className ? `${className}{${cssText}}` : cssText;
  if (mediaQuery) {
    cssTextWrap = `${mediaQuery}{${cssTextWrap}}`;
  }
  return cssTextWrap;
};

const processStyleValue = (style: CssProps) => {
  return Object.keys(style)
    .map((key) => key.trim())
    .map((key) => {
      const noOutput =
        style[key] === null ||
        typeof style[key] === 'undefined' ||
        style[key] === '' ||
        typeof style[key] === 'object';
      return noOutput ? '' : cssDeclaration(camelToHyphens(key), style[key] as string);
    })
    .join('');
};

const updateOneBlock = (css: string[], cssTemp: string[], className: string, mediaQuery?: string) => {
  if (cssTemp.length > 0) {
    const cssText = wrapCss(className, cssTemp.join(''), mediaQuery);
    css.push(cssText);
    cssTemp.length = 0;
  }
};

const processStyleSub = (
  topUniqueClassName: string,
  classSelector: string,
  style: CssProps,
  mediaQuery?: string
): string[] => {
  const outClassName = classSelector
    .split(',')
    .map((key0) => key0.trim())
    .map((key0) => {
      return (key0.startsWith('&') ? `${classSelector}${key0.substring(1)}` : key0).replace(/&/g, topUniqueClassName);
    })
    .join(',');
  const css: string[] = [];
  const cssTemp: string[] = [];
  for (let i in style) {
    const value = style[i];
    if (value === null || typeof value !== 'object') {
      if (value !== '' && value !== null && typeof value !== 'undefined') {
        if (!classSelector) {
          console.warn(`No className is defined for: ${camelToHyphens(i)}:${value};`);
        }
        cssTemp.push(cssDeclaration(camelToHyphens(i.trim()), value));
      }
    } else {
      updateOneBlock(css, cssTemp, outClassName, mediaQuery);

      if (i.startsWith('@keyframes')) {
        const cssText = Object.keys(value)
          .map((stageKey) => stageKey + '{' + processStyleValue(value[stageKey] as CssProps) + '}')
          .join('');
        css.push(`${i}{${cssText}}`);
      } else if (i.startsWith('@media')) {
        const ret = processStyleSub(topUniqueClassName, classSelector, value, i);
        css.push(...ret);
      } else {
        // '&:hover, &.open': {
        //     '>.d1, .d2': {...},
        // }, ==>
        // &:hover >.d1, &:hover >.d2, &.open >.d1, &.open .d2

        // '.aa': {
        //     '&:hover': {...},
        //     '.bb': {...},
        // }, ==>
        // .aa:hover, .aa .bb
        const newClassSelector = !classSelector
          ? i
          : classSelector
            .split(',')
            .map((key0) => key0.trim())
            .map((key0) => {
              return i
                .split(',')
                .map((key) => key.trim())
                .map((key) => {
                  // not needed to "+" as them share same parents?
                  // return key.split('+').map(key2 => key2.startsWith('&') ? key0 + key2.substring(1) : key0 + ' ' + key2).join('+');
                  // return key.startsWith('&') ? key0 + key.substring(1) : key0 + ' ' + key;
                  const newKey = key.startsWith('&') ? key0 + key.substring(1) : key0 + ' ' + key;
                  return newKey.replace(/&/g, topUniqueClassName);
                })
                .join(',');
            })
            .join(',');
        const ret = processStyleSub(topUniqueClassName, newClassSelector, value, mediaQuery);
        css.push(...ret);
      }
    }
  }
  updateOneBlock(css, cssTemp, outClassName, mediaQuery);
  return css;
};
// topUniqueClassName is used to replace '&' in className, and '.' + topUniqueClassName is used as selector in styles ".xxx {}"
export const processStyle = (topUniqueClassName: string, style: CssProps, noTopClassName = false): string[] => {
  return processStyleSub(topUniqueClassName, !noTopClassName && topUniqueClassName ? `.${topUniqueClassName}` : '', style).map(sanitizeCssText);
};
