/** @jsxImportSource lupine.web */
// The style of the selected node. A value is set for a width and the wider ones (mobile first): "All" is every width,
// "≥768" from tablets up … A value that isn't set here shows, grey, the one it takes from a narrower width or from the
// block. Pressed: the style while a button or a link is pressed.

import { createSignal } from 'lupine.web';
import { BREAKPOINTS, Breakpoint } from '../shared/model';
import { ColorInput } from './fields';
import { ds, node, setBp, setStyle } from './store';
import { Group, Row, T } from './ui';

type At = Breakpoint | 'pressed';
const [pressed, setPressed] = createSignal(false);
const at = (): At => (pressed() ? 'pressed' : ds.bp());

export const BP_LABELS: { [b in Breakpoint]: () => string } = {
  base: () => T('全部宽度', 'All widths'),
  mobileAbove: () => T('≥768 平板', '≥768 tablet'),
  tabletAbove: () => T('≥992 电脑', '≥992 laptop'),
  desktopAbove: () => T('≥1400 宽屏', '≥1400 wide'),
};

const ownAt = (id: string, a: At, key: string) => (node(id)?.style as any)?.[a]?.[key];
/** what the node has at this width without its own value: from a narrower width, or from the block */
const inheritedAt = (id: string, a: At, key: string): unknown => {
  const n = node(id);
  if (!n) return undefined;
  const d = ds.schemas()[n.type]?.defaults?.style as any;
  const i = a === 'pressed' ? BREAKPOINTS.indexOf(ds.bp()) + 1 : BREAKPOINTS.indexOf(a);
  for (let j = i - 1; j >= 0; j--) {
    const v = (n.style as any)?.[BREAKPOINTS[j]]?.[key];
    if (v !== undefined && v !== '') return v;
  }
  for (let j = Math.min(i, BREAKPOINTS.length - 1); j >= 0; j--) {
    const v = d?.[BREAKPOINTS[j]]?.[key];
    if (v !== undefined && v !== '') return v;
  }
  return undefined;
};

const NUM = /^-?\d+(\.\d+)?$/;
const parse = (s: string): string | number | undefined => (s.trim() === '' ? undefined : NUM.test(s.trim()) ? Number(s.trim()) : s.trim());

/** a number or a size ('50%', 'auto'); arrow keys step it (shift: by 10) */
const NumInput = (p: { id: string; k: string; placeholder?: string; small?: boolean; list?: string }) => (
  <input
    class={`cms-input${p.small ? ' cms-mini' : ''}`} list={p.list}
    value={() => {
      const v = ownAt(p.id, at(), p.k);
      return v === undefined ? '' : String(v);
    }}
    placeholder={() => {
      const v = inheritedAt(p.id, at(), p.k);
      return v === undefined ? p.placeholder || '' : String(v);
    }}
    onInput={(e: any) => setStyle(p.id, at(), p.k, parse(e.target.value))}
    onKeyDown={(e: any) => {
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
      const now = ownAt(p.id, at(), p.k) ?? inheritedAt(p.id, at(), p.k) ?? 0;
      if (typeof now !== 'number' && !NUM.test(String(now))) return;
      e.preventDefault();
      const step = (e.shiftKey ? 10 : 1) * (e.key === 'ArrowUp' ? 1 : -1);
      setStyle(p.id, at(), p.k, Math.round((Number(now) + step) * 100) / 100);
    }}
  />
);

/** a few choices as buttons; the chosen one again: not set */
const Seg = (p: { id: string; k: string; options: [string, string, string?][] }) => (
  <div class='cms-seg'>
    {p.options.map(([value, label, title]) => (
      <button
        title={title || value}
        class={() => {
          const own = ownAt(p.id, at(), p.k);
          const inh = inheritedAt(p.id, at(), p.k);
          return own === value ? 'on' : own === undefined && inh === value ? 'inh' : '';
        }}
        onClick={() => setStyle(p.id, at(), p.k, ownAt(p.id, at(), p.k) === value ? undefined : value)}
      >
        {label}
      </button>
    ))}
  </div>
);

const Choice = (p: { id: string; k: string; options: [string, string][] }) => (
  <select class='cms-input' value={() => String(ownAt(p.id, at(), p.k) ?? '')} onChange={(e: any) => setStyle(p.id, at(), p.k, e.target.value || undefined)}>
    <option value=''>{() => {
      const v = inheritedAt(p.id, at(), p.k);
      return v === undefined ? '—' : `— (${v})`;
    }}</option>
    {p.options.map(([v, label]) => <option value={v}>{label}</option>)}
  </select>
);

const Color = (p: { id: string; k: string }) => (
  <ColorInput
    value={() => ownAt(p.id, at(), p.k) as string | undefined}
    placeholder={() => inheritedAt(p.id, at(), p.k) as string | undefined}
    onChange={(v) => setStyle(p.id, at(), p.k, v)}
  />
);

/** a row of the panel for one key */
const K = (p: { id: string; k: string; label: string; children: any }) => (
  <Row label={p.label} hint={p.k} set={() => ownAt(p.id, at(), p.k) !== undefined} onClear={() => setStyle(p.id, at(), p.k, undefined)}>
    {p.children}
  </Row>
);

/** small labelled inputs, two in a row */
const Pairs = (p: { id: string; keys: [string, string][]; list?: string }) => (
  <div class='cms-pairs'>
    {p.keys.map(([k, label]) => (
      <label class={() => (ownAt(p.id, at(), k) !== undefined ? 'set' : '')}>
        <span title={k}>{label}</span>
        <NumInput id={p.id} k={k} small list={p.list} />
      </label>
    ))}
  </div>
);

/** margin around, padding inside: a box as in the browsers' tools */
const SpacingBox = (p: { id: string }) => {
  const cell = (k: string, ph: () => string) => (
    <input
      class={() => `cms-input cms-mini${ownAt(p.id, at(), k) !== undefined ? ' set' : ''}`} title={k}
      value={() => String(ownAt(p.id, at(), k) ?? '')}
      placeholder={() => {
        const v = inheritedAt(p.id, at(), k);
        return v === undefined ? ph() : String(v);
      }}
      onInput={(e: any) => setStyle(p.id, at(), k, parse(e.target.value))}
    />
  );
  // what a side has from margin / marginVertical when it has nothing itself
  const from = (all: string, axis: string) => () => {
    for (const k of [axis, all]) {
      const v = ownAt(p.id, at(), k) ?? inheritedAt(p.id, at(), k);
      if (v !== undefined) return String(v);
    }
    return '0';
  };
  return (
    <div class='cms-box-model'>
      <div class='m'>
        <span class='cap'>margin</span>
        <div class='t'>{cell('marginTop', from('margin', 'marginVertical'))}</div>
        <div class='l'>{cell('marginLeft', from('margin', 'marginHorizontal'))}</div>
        <div class='p'>
          <span class='cap'>padding</span>
          <div class='t'>{cell('paddingTop', from('padding', 'paddingVertical'))}</div>
          <div class='l'>{cell('paddingLeft', from('padding', 'paddingHorizontal'))}</div>
          <div class='c'></div>
          <div class='r'>{cell('paddingRight', from('padding', 'paddingHorizontal'))}</div>
          <div class='b'>{cell('paddingBottom', from('padding', 'paddingVertical'))}</div>
        </div>
        <div class='r'>{cell('marginRight', from('margin', 'marginHorizontal'))}</div>
        <div class='b'>{cell('marginBottom', from('margin', 'marginVertical'))}</div>
      </div>
    </div>
  );
};

/** which of these keys the node has at this width (a dot on the group) */
const anyOf = (id: string, keys: string[]) => () => keys.some((k) => ownAt(id, at(), k) !== undefined);

const SIZES = 'cms-size-list';

export const StylePanel = (p: { id: string }) => {
  const id = p.id;
  const n = node(id);
  if (!n) return <div class='cms-empty'>{T('选择页面上的一个元素', 'Select something on the page')}</div>;
  const schema = ds.schemas()[n.type];
  const container = !!schema?.slots.length || n.type === '$ref';
  const pressable = !!schema?.events.includes('press');
  const marks = (b: Breakpoint) => () => !!node(id)?.style?.[b] && Object.keys(node(id)!.style![b]!).length > 0;
  return (
    <div>
      <datalist id={SIZES}>
        {['auto', '100%', '50%', '33.33%', '25%', '0', '8', '16', '24', '32', '48', '64', '120', '240', '320', '480', '640', '960', '1200'].map((v) => <option value={v}></option>)}
      </datalist>
      <div class='cms-bps'>
        <span class='cms-hint' style='width:100%'>{T('修改应用于：', 'Changes apply to:')}</span>
        {BREAKPOINTS.map((b) => (
          <button class={() => `cms-btn small${!pressed() && ds.bp() === b ? ' on' : ''}`} onClick={() => (setPressed(false), setBp(b))}>
            {BP_LABELS[b]}
            <span class={() => (marks(b)() ? 'cms-dot' : '')} style='margin-left:2px'></span>
          </button>
        ))}
        {pressable ? (
          <button class={() => `cms-btn small${pressed() ? ' on' : ''}`} onClick={() => setPressed(!pressed())} title={T('按下时的样式', 'While it is pressed')}>
            {T('按下', 'Pressed')}
          </button>
        ) : null}
      </div>
      {container ? (
        <Group title={T('布局', 'Layout')} open badge={anyOf(id, ['flexDirection', 'justifyContent', 'alignItems', 'flexWrap', 'gap'])}>
          <K id={id} k='flexDirection' label={T('方向', 'Direction')}>
            <Seg id={id} k='flexDirection' options={[['column', '↓ ' + T('竖排', 'Column')], ['row', '→ ' + T('横排', 'Row')]]} />
          </K>
          <K id={id} k='justifyContent' label={T('主轴对齐', 'Justify')}>
            <Choice id={id} k='justifyContent' options={[
              ['flex-start', T('开头', 'Start')], ['center', T('居中', 'Center')], ['flex-end', T('末尾', 'End')],
              ['space-between', T('两端分布', 'Space between')], ['space-around', T('环绕分布', 'Space around')], ['space-evenly', T('平均分布', 'Space evenly')],
            ]} />
          </K>
          <K id={id} k='alignItems' label={T('交叉对齐', 'Align')}>
            <Seg id={id} k='alignItems' options={[['stretch', '⇔', T('拉伸', 'Stretch')], ['flex-start', '⇤', T('开头', 'Start')], ['center', '⇹', T('居中', 'Center')], ['flex-end', '⇥', T('末尾', 'End')]]} />
          </K>
          <K id={id} k='flexWrap' label={T('换行', 'Wrap')}>
            <Seg id={id} k='flexWrap' options={[['nowrap', T('不换行', 'No')], ['wrap', T('换行', 'Wrap')]]} />
          </K>
          <K id={id} k='gap' label={T('间距', 'Gap')}>
            <NumInput id={id} k='gap' placeholder='0' />
          </K>
        </Group>
      ) : null}
      <Group title={T('在父容器中', 'In its container')} badge={anyOf(id, ['flex', 'alignSelf', 'flexShrink'])}>
        <K id={id} k='flex' label={T('占满剩余', 'Fill (flex)')}>
          <NumInput id={id} k='flex' placeholder='0' />
        </K>
        <K id={id} k='alignSelf' label={T('自身对齐', 'Align self')}>
          <Seg id={id} k='alignSelf' options={[['stretch', '⇔', T('拉伸', 'Stretch')], ['flex-start', '⇤', T('开头', 'Start')], ['center', '⇹', T('居中', 'Center')], ['flex-end', '⇥', T('末尾', 'End')]]} />
        </K>
        <K id={id} k='flexShrink' label={T('可压缩', 'Shrink')}>
          <Seg id={id} k='flexShrink' options={[[0 as any, T('否', 'No')], [1 as any, T('是', 'Yes')]]} />
        </K>
      </Group>
      <Group title={T('尺寸', 'Size')} open badge={anyOf(id, ['width', 'height', 'minWidth', 'maxWidth', 'minHeight', 'maxHeight', 'aspectRatio'])}>
        <Pairs id={id} list={SIZES} keys={[['width', T('宽', 'Width')], ['height', T('高', 'Height')], ['minWidth', T('最小宽', 'Min W')], ['minHeight', T('最小高', 'Min H')], ['maxWidth', T('最大宽', 'Max W')], ['maxHeight', T('最大高', 'Max H')], ['aspectRatio', T('宽高比', 'Ratio')]]} />
      </Group>
      <Group title={T('间距', 'Spacing')} open badge={anyOf(id, ['margin', 'padding', 'marginTop', 'marginBottom', 'marginLeft', 'marginRight', 'paddingTop', 'paddingBottom', 'paddingLeft', 'paddingRight', 'paddingHorizontal', 'paddingVertical', 'marginHorizontal', 'marginVertical'])}>
        <SpacingBox id={id} />
        <Pairs id={id} keys={[['padding', T('内边距', 'Padding')], ['margin', T('外边距', 'Margin')], ['paddingHorizontal', T('左右内', 'Pad X')], ['paddingVertical', T('上下内', 'Pad Y')], ['marginHorizontal', T('左右外', 'Mar X')], ['marginVertical', T('上下外', 'Mar Y')]]} />
      </Group>
      <Group title={T('文字', 'Text')} open={schema?.styleKind === 'text'} badge={anyOf(id, ['color', 'fontSize', 'fontWeight', 'lineHeight', 'textAlign', 'letterSpacing', 'fontStyle', 'textDecorationLine', 'fontFamily', 'textGradient'])}>
        {container ? <div class='cms-hint' style='padding:0 10px 4px'>{T('容器里的文字会继承这些设置。', 'The texts inside take these.')}</div> : null}
        <K id={id} k='color' label={T('颜色', 'Color')}><Color id={id} k='color' /></K>
        <Pairs id={id} keys={[['fontSize', T('字号', 'Size')], ['lineHeight', T('行高', 'Line h.')], ['letterSpacing', T('字距', 'Spacing')]]} />
        <K id={id} k='fontWeight' label={T('粗细', 'Weight')}>
          <Choice id={id} k='fontWeight' options={[['300', T('细 300', 'Light 300')], ['normal', T('常规 400', 'Normal 400')], ['500', T('中 500', 'Medium 500')], ['600', T('半粗 600', 'Semibold 600')], ['bold', T('粗 700', 'Bold 700')], ['800', T('特粗 800', 'Heavy 800')]]} />
        </K>
        <K id={id} k='textAlign' label={T('对齐', 'Align')}>
          <Seg id={id} k='textAlign' options={[['left', '⫷', T('左', 'Left')], ['center', '≡', T('中', 'Center')], ['right', '⫸', T('右', 'Right')]]} />
        </K>
        <K id={id} k='fontStyle' label={T('斜体', 'Italic')}>
          <Seg id={id} k='fontStyle' options={[['normal', T('正常', 'Normal')], ['italic', T('斜体', 'Italic')]]} />
        </K>
        <K id={id} k='textDecorationLine' label={T('线', 'Line')}>
          <Seg id={id} k='textDecorationLine' options={[['none', T('无', 'None')], ['underline', T('下划线', 'Under')], ['line-through', T('删除线', 'Through')]]} />
        </K>
        <K id={id} k='fontFamily' label={T('字体', 'Font')}><NumInput id={id} k='fontFamily' placeholder='system' /></K>
        <K id={id} k='textGradient' label={T('渐变文字', 'Gradient')}>
          <NumInput id={id} k='textGradient' placeholder='linear-gradient(90deg, #f60, #fc0)' />
        </K>
      </Group>
      <Group title={T('背景', 'Background')} badge={anyOf(id, ['backgroundColor', 'backgroundImage'])} open={!!n.style}>
        <K id={id} k='backgroundColor' label={T('颜色', 'Color')}><Color id={id} k='backgroundColor' /></K>
        <K id={id} k='backgroundImage' label={T('渐变', 'Gradient')}>
          <NumInput id={id} k='backgroundImage' placeholder='linear-gradient(135deg, #fff, #eef)' list='cms-gradients' />
          <datalist id='cms-gradients'>
            {['linear-gradient(135deg, #1677ff, #69b1ff)', 'linear-gradient(180deg, #ffffff, #f2f4f7)', 'linear-gradient(135deg, #ff7a45, #ffc53d)', 'linear-gradient(135deg, #0f172a, #334155)'].map((v) => <option value={v}></option>)}
          </datalist>
        </K>
      </Group>
      <Group title={T('边框和圆角', 'Border')} badge={anyOf(id, ['borderWidth', 'borderColor', 'borderRadius', 'borderTopWidth', 'borderBottomWidth', 'borderLeftWidth', 'borderRightWidth', 'boxShadow'])}>
        <Pairs id={id} keys={[['borderWidth', T('粗细', 'Width')], ['borderRadius', T('圆角', 'Radius')]]} />
        <K id={id} k='borderColor' label={T('颜色', 'Color')}><Color id={id} k='borderColor' /></K>
        <Pairs id={id} keys={[['borderTopWidth', T('上', 'Top')], ['borderBottomWidth', T('下', 'Bottom')], ['borderLeftWidth', T('左', 'Left')], ['borderRightWidth', T('右', 'Right')]]} />
        <Pairs id={id} keys={[['borderTopLeftRadius', '↖'], ['borderTopRightRadius', '↗'], ['borderBottomLeftRadius', '↙'], ['borderBottomRightRadius', '↘']]} />
        <K id={id} k='boxShadow' label={T('阴影', 'Shadow')}>
          <NumInput id={id} k='boxShadow' placeholder='0 2px 8px rgba(0,0,0,.12)' list='cms-shadows' />
          <datalist id='cms-shadows'>
            {['0 1px 3px rgba(0,0,0,0.12)', '0 2px 8px rgba(0,0,0,0.12)', '0 8px 24px rgba(0,0,0,0.15)', 'none'].map((v) => <option value={v}></option>)}
          </datalist>
        </K>
      </Group>
      <Group title={T('效果', 'Effects')} badge={anyOf(id, ['opacity', 'overflow', 'scale', 'rotate', 'translateX', 'translateY'])}>
        <K id={id} k='overflow' label={T('超出部分', 'Overflow')}>
          <Seg id={id} k='overflow' options={[['visible', T('显示', 'Visible')], ['hidden', T('裁掉', 'Hidden')]]} />
        </K>
        <Pairs id={id} keys={[['opacity', T('不透明度', 'Opacity')], ['scale', T('缩放', 'Scale')], ['rotate', T('旋转°', 'Rotate°')], ['translateX', T('移动 X', 'Move X')], ['translateY', T('移动 Y', 'Move Y')]]} />
      </Group>
      <Group title={T('位置', 'Position')} badge={anyOf(id, ['position', 'top', 'left', 'right', 'bottom', 'zIndex'])}>
        <K id={id} k='position' label={T('定位', 'Position')}>
          <Seg id={id} k='position' options={[['relative', T('正常', 'Normal')], ['absolute', T('绝对', 'Absolute')]]} />
        </K>
        <Pairs id={id} keys={[['top', T('上', 'Top')], ['bottom', T('下', 'Bottom')], ['left', T('左', 'Left')], ['right', T('右', 'Right')], ['zIndex', T('层级', 'Layer')]]} />
      </Group>
      <div class='cms-hint' style='padding:10px'>
        {T('数字是像素；也可以写 50%、auto。颜色可以用主题颜色（$primary），会随深色模式变化。', 'Numbers are pixels; 50% and auto work too. Theme colors ($primary) follow dark mode.')}
      </div>
    </div>
  );
};
