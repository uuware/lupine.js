/** @jsxImportSource lupine.web */
// The style of the selected node. A value is set for a width and the wider ones (mobile first): "All" is every width,
// "≥768" from tablets up … A value that isn't set here shows, grey, the one it takes from a narrower width or from the
// block. Pressed: the style while a button or a link is pressed.

import { createSignal } from 'lupine.web';
import { BREAKPOINTS, Breakpoint } from '../shared/model';
import { ColorInput } from './fields';
import { ds, node, setBp, setStyle } from './store';
import { SwatchSelect } from './fields';
import { Group, Row, T } from './ui';

type At = Breakpoint | 'pressed';
const [pressed, setPressed] = createSignal(false);
const at = (): At => (pressed() ? 'pressed' : ds.bp());

export const BP_LABELS: { [b in Breakpoint]: () => string } = {
  base: () => T('style.allWidths', 'All widths'),
  mobileAbove: () => T('style.n768Tablet', '≥768 tablet'),
  tabletAbove: () => T('style.n992Laptop', '≥992 laptop'),
  desktopAbove: () => T('style.n1400Wide', '≥1400 wide'),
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
  if (!n) return <div class='cms-empty'>{T('style.selectSomethingOnThe', 'Select something on the page')}</div>;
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
        <span class='cms-hint' style='width:100%'>{T('style.changesApplyTo', 'Changes apply to:')}</span>
        {BREAKPOINTS.map((b) => (
          <button class={() => `cms-btn small${!pressed() && ds.bp() === b ? ' on' : ''}`} onClick={() => (setPressed(false), setBp(b))}>
            {BP_LABELS[b]}
            <span class={() => (marks(b)() ? 'cms-dot' : '')} style='margin-left:2px'></span>
          </button>
        ))}
        {pressable ? (
          <button class={() => `cms-btn small${pressed() ? ' on' : ''}`} onClick={() => setPressed(!pressed())} title={T('style.whileItIsPressed', 'While it is pressed')}>
            {T('style.pressed', 'Pressed')}
          </button>
        ) : null}
      </div>
      {container ? (
        <Group title={T('style.layout', 'Layout')} open badge={anyOf(id, ['flexDirection', 'justifyContent', 'alignItems', 'flexWrap', 'gap'])}>
          <K id={id} k='flexDirection' label={T('style.direction', 'Direction')}>
            <Seg id={id} k='flexDirection' options={[['column', '↓ ' + T('style.vertical', 'Vertical')], ['row', '→ ' + T('style.horizontal', 'Horizontal')]]} />
          </K>
          <K id={id} k='justifyContent' label={T('style.justify', 'Justify')}>
            <Choice id={id} k='justifyContent' options={[
              ['flex-start', T('style.start', 'Start')], ['center', T('style.center', 'Center')], ['flex-end', T('style.end', 'End')],
              ['space-between', T('style.spaceBetween', 'Space between')], ['space-around', T('style.spaceAround', 'Space around')], ['space-evenly', T('style.spaceEvenly', 'Space evenly')],
            ]} />
          </K>
          <K id={id} k='alignItems' label={T('style.alignItems', 'Align items')}>
            <Seg id={id} k='alignItems' options={[['stretch', '⇔', T('style.stretch', 'Stretch')], ['flex-start', '⇤', T('style.start', 'Start')], ['center', '⇹', T('style.center', 'Center')], ['flex-end', '⇥', T('style.end', 'End')]]} />
          </K>
          <K id={id} k='flexWrap' label={T('style.wrap', 'Wrap')}>
            <Seg id={id} k='flexWrap' options={[['nowrap', T('style.noWrap', 'No wrap')], ['wrap', T('style.wrap', 'Wrap')]]} />
          </K>
          <K id={id} k='gap' label={T('style.gap', 'Gap')}>
            <NumInput id={id} k='gap' placeholder='0' />
          </K>
        </Group>
      ) : null}
      <Group title={T('style.inItsContainer', 'In its container')} badge={anyOf(id, ['flex', 'alignSelf', 'flexShrink'])}>
        <K id={id} k='flex' label={T('style.fillFlex', 'Fill (flex)')}>
          <NumInput id={id} k='flex' placeholder='0' />
        </K>
        <K id={id} k='alignSelf' label={T('style.alignSelf', 'Align self')}>
          <Seg id={id} k='alignSelf' options={[['stretch', '⇔', T('style.stretch', 'Stretch')], ['flex-start', '⇤', T('style.start', 'Start')], ['center', '⇹', T('style.center', 'Center')], ['flex-end', '⇥', T('style.end', 'End')]]} />
        </K>
        <K id={id} k='flexShrink' label={T('style.shrink', 'Shrink')}>
          <Seg id={id} k='flexShrink' options={[[0 as any, T('style.no', 'No')], [1 as any, T('style.yes', 'Yes')]]} />
        </K>
      </Group>
      <Group title={T('style.size', 'Size')} open badge={anyOf(id, ['width', 'height', 'minWidth', 'maxWidth', 'minHeight', 'maxHeight', 'aspectRatio'])}>
        <Pairs id={id} list={SIZES} keys={[['width', T('style.width', 'Width')], ['height', T('style.height', 'Height')], ['minWidth', T('style.minW', 'Min W')], ['minHeight', T('style.minH', 'Min H')], ['maxWidth', T('style.maxW', 'Max W')], ['maxHeight', T('style.maxH', 'Max H')], ['aspectRatio', T('style.ratio', 'Ratio')]]} />
      </Group>
      <Group title={T('style.spacing', 'Spacing')} open badge={anyOf(id, ['margin', 'padding', 'marginTop', 'marginBottom', 'marginLeft', 'marginRight', 'paddingTop', 'paddingBottom', 'paddingLeft', 'paddingRight', 'paddingHorizontal', 'paddingVertical', 'marginHorizontal', 'marginVertical'])}>
        <SpacingBox id={id} />
        <Pairs id={id} keys={[['padding', T('style.padding', 'Padding')], ['margin', T('style.margin', 'Margin')], ['paddingHorizontal', T('style.padX', 'Pad X')], ['paddingVertical', T('style.padY', 'Pad Y')], ['marginHorizontal', T('style.marX', 'Mar X')], ['marginVertical', T('style.marY', 'Mar Y')]]} />
      </Group>
      <Group title={T('style.text', 'Text')} open={schema?.styleKind === 'text'} badge={anyOf(id, ['color', 'fontSize', 'fontWeight', 'lineHeight', 'textAlign', 'letterSpacing', 'fontStyle', 'textDecorationLine', 'fontFamily', 'textGradient'])}>
        {container ? <div class='cms-hint' style='padding:0 10px 4px'>{T('style.theTextsInsideTake', 'The texts inside take these.')}</div> : null}
        <K id={id} k='color' label={T('style.color', 'Color')}><Color id={id} k='color' /></K>
        <Pairs id={id} keys={[['fontSize', T('style.fontSize', 'Font size')], ['lineHeight', T('style.lineH', 'Line h.')], ['letterSpacing', T('style.letterSpacing', 'Letter spacing')]]} />
        <K id={id} k='fontWeight' label={T('style.weight', 'Weight')}>
          <Choice id={id} k='fontWeight' options={[['300', T('style.light300', 'Light 300')], ['normal', T('style.normal400', 'Normal 400')], ['500', T('style.medium500', 'Medium 500')], ['600', T('style.semibold600', 'Semibold 600')], ['bold', T('style.bold700', 'Bold 700')], ['800', T('style.heavy800', 'Heavy 800')]]} />
        </K>
        <K id={id} k='textAlign' label={T('style.align', 'Align')}>
          <Seg id={id} k='textAlign' options={[['left', '⫷', T('style.left', 'Left')], ['center', '≡', T('style.center', 'Center')], ['right', '⫸', T('style.right', 'Right')]]} />
        </K>
        <K id={id} k='fontStyle' label={T('style.italic', 'Italic')}>
          <Seg id={id} k='fontStyle' options={[['normal', T('style.normal', 'Normal')], ['italic', T('style.italic', 'Italic')]]} />
        </K>
        <K id={id} k='textDecorationLine' label={T('style.decoration', 'Decoration')}>
          <Seg id={id} k='textDecorationLine' options={[['none', T('style.none', 'None')], ['underline', T('style.under', 'Under')], ['line-through', T('style.through', 'Through')]]} />
        </K>
        <K id={id} k='fontFamily' label={T('style.font', 'Font')}><NumInput id={id} k='fontFamily' placeholder='system' /></K>
        <K id={id} k='textGradient' label={T('style.gradient', 'Gradient')}>
          <NumInput id={id} k='textGradient' placeholder='linear-gradient(90deg, #f60, #fc0)' />
        </K>
      </Group>
      <Group title={T('style.background', 'Background')} badge={anyOf(id, ['swatch', 'backgroundColor', 'backgroundImage'])} open={!!n.style}>
        <K id={id} k='swatch' label={T('style.swatch', 'Swatch')}>
          <SwatchSelect value={() => String(ownAt(id, 'base', 'swatch') ?? '')} onChange={(v) => setStyle(id, 'base', 'swatch', v || undefined)} />
          <div class='cms-hint'>{T('style.swatchHint', 'A background of the site with its text: what is inside takes its colors')}</div>
        </K>
        <K id={id} k='backgroundColor' label={T('style.color', 'Color')}><Color id={id} k='backgroundColor' /></K>
        <K id={id} k='backgroundImage' label={T('style.gradient', 'Gradient')}>
          <NumInput id={id} k='backgroundImage' placeholder='linear-gradient(135deg, #fff, #eef)' list='cms-gradients' />
          <datalist id='cms-gradients'>
            {['linear-gradient(135deg, #1677ff, #69b1ff)', 'linear-gradient(180deg, #ffffff, #f2f4f7)', 'linear-gradient(135deg, #ff7a45, #ffc53d)', 'linear-gradient(135deg, #0f172a, #334155)'].map((v) => <option value={v}></option>)}
          </datalist>
        </K>
      </Group>
      <Group title={T('style.border', 'Border')} badge={anyOf(id, ['borderWidth', 'borderColor', 'borderRadius', 'borderTopWidth', 'borderBottomWidth', 'borderLeftWidth', 'borderRightWidth', 'boxShadow'])}>
        <Pairs id={id} keys={[['borderWidth', T('style.thickness', 'Thickness')], ['borderRadius', T('style.radius', 'Radius')]]} />
        <K id={id} k='borderColor' label={T('style.color', 'Color')}><Color id={id} k='borderColor' /></K>
        <Pairs id={id} keys={[['borderTopWidth', T('style.top', 'Top')], ['borderBottomWidth', T('style.bottom', 'Bottom')], ['borderLeftWidth', T('style.left', 'Left')], ['borderRightWidth', T('style.right', 'Right')]]} />
        <Pairs id={id} keys={[['borderTopLeftRadius', '↖'], ['borderTopRightRadius', '↗'], ['borderBottomLeftRadius', '↙'], ['borderBottomRightRadius', '↘']]} />
        <K id={id} k='boxShadow' label={T('style.shadow', 'Shadow')}>
          <NumInput id={id} k='boxShadow' placeholder='0 2px 8px rgba(0,0,0,.12)' list='cms-shadows' />
          <datalist id='cms-shadows'>
            {['0 1px 3px rgba(0,0,0,0.12)', '0 2px 8px rgba(0,0,0,0.12)', '0 8px 24px rgba(0,0,0,0.15)', 'none'].map((v) => <option value={v}></option>)}
          </datalist>
        </K>
      </Group>
      <Group title={T('style.effects', 'Effects')} badge={anyOf(id, ['opacity', 'overflow', 'scale', 'rotate', 'translateX', 'translateY'])}>
        <K id={id} k='overflow' label={T('style.overflow', 'Overflow')}>
          <Seg id={id} k='overflow' options={[['visible', T('style.visible', 'Visible')], ['hidden', T('style.hidden', 'Hidden')]]} />
        </K>
        <Pairs id={id} keys={[['opacity', T('style.opacity', 'Opacity')], ['scale', T('style.scale', 'Scale')], ['rotate', T('style.rotate', 'Rotate°')], ['translateX', T('style.moveX', 'Move X')], ['translateY', T('style.moveY', 'Move Y')]]} />
      </Group>
      <Group title={T('style.position', 'Position')} badge={anyOf(id, ['position', 'top', 'left', 'right', 'bottom', 'zIndex'])}>
        <K id={id} k='position' label={T('style.position', 'Position')}>
          <Seg id={id} k='position' options={[['relative', T('style.normal', 'Normal')], ['absolute', T('style.absolute', 'Absolute')]]} />
        </K>
        <Pairs id={id} keys={[['top', T('style.top', 'Top')], ['bottom', T('style.bottom', 'Bottom')], ['left', T('style.left', 'Left')], ['right', T('style.right', 'Right')], ['zIndex', T('style.layer', 'Layer')]]} />
      </Group>
      <div class='cms-hint' style='padding:10px'>
        {T('style.numbersArePixels50', 'Numbers are pixels; 50% and auto work too. Theme colors ($primary) follow dark mode.')}
      </div>
    </div>
  );
};
