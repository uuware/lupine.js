import { uniqueIdGenerator } from '../lib/unique-id';
import { camelToHyphens } from './camel-to-hyphens';

export const domUniqueId = uniqueIdGenerator('l'); // l means label

const htmlAttrEscapes: Record<string, string> = {
  '&': '&amp;',
  '"': '&quot;',
  "'": '&#39;',
  '<': '&lt;',
  '>': '&gt;',
};

const escapeAttr = (val: any) => {
  if (typeof val === 'string') {
    return val.replace(/[&"'<>]/g, (ch) => htmlAttrEscapes[ch]);
  }
  return val;
};

const SAFE_ATTR_NAME_RE = /^[a-zA-Z_:][a-zA-Z0-9_.:-]*$/;
const URL_ATTRS = new Set(['href', 'src', 'action', 'formaction', 'xlinkhref', 'xlink:href']);
const SAFE_JS_NOOP_RE = /^javascript:void\((?:0)?\);?$/i;

export const isEventProp = (propName: string): boolean => {
  return /^on(?:[A-Z]|focusin|focusout)/.test(propName);
};

export const sanitizeUrlAttr = (val: any): string | any => {
  if (typeof val !== 'string') return val;
  const normalized = val.replace(/[\u0000-\u0020]+/g, '').toLowerCase();
  if (normalized.startsWith('javascript:') && !SAFE_JS_NOOP_RE.test(normalized)) {
    return '#';
  }
  if (
    normalized.startsWith('vbscript:') ||
    normalized.startsWith('data:text/html') ||
    normalized.startsWith('data:application/xhtml+xml')
  ) {
    return '#';
  }
  return val;
};

export const genUniqueId = (props: any) => {
  // if id is assigned manually
  if (props['ref'] && props['ref'].id) {
    props._id = props['ref'].id;
  }
  if (!props._id) {
    props._id = domUniqueId();
  }
  return props._id;
};
// data-refid will be assigned with a ref.id
export const renderAttribute = (
  type: any,
  props: any,
  jsxNodes: any,
  uniqueClassName?: string,
  referToCssId?: string,
) => {
  const html = [];
  // data-refid is used for nested components like this:
  //    <div class='class-name' ref={ref} ...>...
  //      <div data-refid={ref}>
  // then data-refid can be located:
  //   ref.$(`.class-name[data-refid=${ref.id}]`)
  // if (props['data-refid'] && props['data-refid'].id) {
  //   props['data-refid'] = props['data-refid'].id;
  // }
  for (let i in props) {
    if (i === 'ref') {
      if (props[i]) {
        if (!props[i].id) {
          props[i].id = genUniqueId(props);
        }
        // used in callUnload
        html.push('data-ref');
      }
    } else if (!['children', 'key', '_result', '_html', '_id'].includes(i)) {
      //, "_lb"
      // , "value", "checked"
      // style is a  string, in-line style
      if (i === 'style') {
        if (typeof props[i] === 'object') {
          let attrs = '';
          for (let j in props[i]) {
            attrs += `${camelToHyphens(j)}:${escapeAttr(props[i][j])};`;
          }
          if (attrs) {
            html.push(`${i}="${attrs}"`);
          }
        } else if (props[i]) {
          html.push(`${i}="${escapeAttr(props[i])}"`);
        }
      } else if (i === 'css') {
        // css is a <style> tag, and is the first element in html
        genUniqueId(props);
        // props._lb = props._id;
      } else if (isEventProp(i) && (typeof props[i] === 'function' || typeof props[i] === 'undefined')) {
        genUniqueId(props);
      } else if (i === 'defaultChecked') {
        if (props[i] === true || props[i] === 'checked') {
          html.push(`checked="true"`);
        }
      } else if (i === 'readonly' || i === 'readOnly' || i === 'disabled' || i === 'selected' || i === 'checked') {
        if (props[i] !== undefined && props[i] !== false && props[i] !== 'false') {
          html.push(`${i.toLowerCase()}="${escapeAttr(props[i])}"`);
        }
      } else if (i === 'class') {
        let classNameList = String(props[i] || '').split(' ').filter((item: string) => item && item !== '');
        if (referToCssId && uniqueClassName && referToCssId !== uniqueClassName) {
          // &xx -> bindId + xx and uniqueClassName + xx
          classNameList = classNameList.flatMap((item: string) => {
            if (item.includes('&')) {
              return [item.replace(/&/g, referToCssId), item.replace(/&/g, uniqueClassName)];
            }
            return [item];
          });
        } else if (referToCssId) {
          classNameList = classNameList.map((item: string) => item.replace(/&/g, referToCssId));
        } else if (uniqueClassName) {
          classNameList = classNameList.map((item: string) => item.replace(/&/g, uniqueClassName));
        }

        // must be after all replacements (& -> l00 and g00)
        if ((props['css'] || props['ref']) && !classNameList.includes(props._id)) {
          // add as the first
          classNameList.unshift(props._id);
        }
        html.push(`class="${escapeAttr(classNameList.join(' '))}"`);
      } else if (i !== 'dangerouslySetInnerHTML') {
        const attrName = i === 'htmlFor' ? 'for' : i;
        if (SAFE_ATTR_NAME_RE.test(attrName)) {
          const val = URL_ATTRS.has(attrName.toLowerCase()) ? sanitizeUrlAttr(props[i]) : props[i];
          html.push(`${attrName}="${escapeAttr(val)}"`);
        }
      }
    }
  }
  if (props._id) {
    // tag id will be after all attributes
    html.push(props._id);
  }
  return html.join(' ');
};
