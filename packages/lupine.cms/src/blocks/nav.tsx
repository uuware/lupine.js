// Blocks to show more in less space: tabs, an accordion, a carousel (the menus are in menus.tsx). In the designer's
// canvas, tabs and slides show the part that has the selection and accordions are open, so that everything in them can
// be edited.

import { createSignal, Handle, media, onCleanup, ScrollView, Text, View } from 'lupine.native.core';
import { Carousel, col, Collapse, Icon, showPopover, theme, webHref } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';
import type { CmsNode, Value } from '../shared/model';
import { allIds } from '../shared/tree';
import { resolveText } from '../shared/values';
import type { BlockArgs } from '../render/args';
import { editSelection, scopeOf, shownDoc } from '../render/context';
import { navigator, pathIn } from '../render/nav';
import { colorValue } from '../render/style';
import { defineBlock, FieldDef } from './registry';
import { L } from '../shared/i18n';
import { iconOf, num, slotOrDrop } from './common';


/** where a view is in the window */
const rectOf = (h: Handle) => {
  const m = h.measure();
  return { x: m.pageX, y: m.pageY, width: m.width, height: m.height };
};

/** the part (of the children) that has a selected node: -1 none */
const selectedIn = (parts: CmsNode[]): number => {
  const sel = editSelection();
  if (!sel.length) return -1;
  return parts.findIndex((p) => {
    const ids = allIds(p);
    return sel.some((id) => ids.has(id));
  });
};

/** the text of a prop of a child node (the title of a tab) */
const textOf = (b: BlockArgs, node: CmsNode, name: string, fallback: Value) => resolveText((node.props?.[name] ?? fallback) as Value, scopeOf(b.ctx));

// ---- tabs

/** the title of a tab or an item whose node has an anchor (its testID): `<anchor>:tab`, `<anchor>:head` (tests press it) */
const headId = (n: CmsNode, part: string) => (typeof n.props?.anchor === 'string' && n.props.anchor ? `${n.props.anchor}:${part}` : undefined);

defineBlock({
  type: 'Tabs',
  label: L('blocks.tabs', 'Tabs'),
  category: 'navigation',
  icon: icons.panelTop,
  fields: [{ name: 'look', type: 'select', label: L('blocks.look', 'Look'), default: 'line', options: [{ value: 'line', label: L('blocks.aLineUnder', 'A line under') }, { value: 'pill', label: L('blocks.pills', 'Pills') }] }],
  slots: [{ name: 'default', accepts: ['TabPane'] }],
  defaults: {
    slots: {
      default: [
        { type: 'TabPane', props: { title: L('blocks.first', 'First') }, slots: { default: [] } },
        { type: 'TabPane', props: { title: L('blocks.second', 'Second') }, slots: { default: [] } },
      ],
    },
  },
  render: (b) => {
    const panes = b.node.slots?.default || [];
    const [own, setOwn] = createSignal(0);
    const active = () => {
      const i = b.ctx.editing ? selectedIn(panes) : -1;
      return i >= 0 ? i : Math.min(own(), Math.max(0, panes.length - 1));
    };
    const pill = b.get('look') === 'pill';
    const parts = b.items();
    return (
      <View testID={b.testID} style={{ gap: 12, ...b.view }}>
        <ScrollView horizontal showsIndicator={false} style={{ flexGrow: 0, flexShrink: 0 }}>
          <View style={{ flexDirection: 'row', gap: pill ? 6 : 4, ...(pill ? null : { borderBottomWidth: 1, borderColor: col('separator') }) }}>
            {panes.map((pn, i) => {
              const on = () => active() === i;
              return (
                <View
                  testID={b.ctx.editing ? `n:${pn.id}` : headId(pn, 'tab')} onPress={b.ctx.editing ? undefined : () => setOwn(i)}
                  style={pill
                    ? { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 18, backgroundColor: () => (on() ? theme().c.primary : theme().c.bgSecondary) }
                    : { paddingHorizontal: 14, paddingVertical: 10, marginBottom: -1, borderBottomWidth: 2, borderColor: () => (on() ? theme().c.primary : 'transparent') }}
                >
                  <Text style={{ ...b.textStyle, fontSize: 15, fontWeight: '600', color: () => (on() ? (pill ? theme().c.onPrimary : theme().c.primary) : theme().c.textSecondary) } as any}>
                    {textOf(b, pn, 'title', L('blocks.tab', 'Tab'))}
                  </Text>
                </View>
              );
            })}
          </View>
        </ScrollView>
        {parts.map((part, i) => <View style={{ display: () => (active() === i ? 'flex' : 'none') }}>{part}</View>)}
      </View>
    );
  },
});

defineBlock({
  type: 'TabPane',
  label: L('blocks.tab2', 'Tab'),
  category: 'navigation',
  icon: icons.square,
  hidden: true,
  parents: ['Tabs'],
  primary: 'title',
  fields: [{ name: 'title', type: 'text', label: L('blocks.title', 'Title'), default: L('blocks.tab', 'Tab') }],
  slots: ['default'],
  render: (b) => <View testID={b.testID} style={{ gap: 12, ...b.view }}>{slotOrDrop(b)}</View>,
});

// ---- accordion

defineBlock({
  type: 'Accordion',
  label: L('blocks.accordion', 'Accordion'),
  category: 'navigation',
  icon: icons.list,
  fields: [
    { name: 'multiple', type: 'switch', label: L('blocks.severalOpenAtOnce', 'Several open at once'), default: false },
    { name: 'firstOpen', type: 'switch', label: L('blocks.theFirstIsOpen', 'The first is open'), default: true },
  ],
  slots: [{ name: 'default', accepts: ['AccordionItem'] }],
  defaults: {
    slots: {
      // (the nodes inside get ids when the block is put on a page)
      default: [
        { type: 'AccordionItem', props: { title: L('blocks.aQuestion', 'A question') }, slots: { default: [{ type: 'Text', props: { text: L('blocks.theAnswer', 'The answer.') } } as any] } },
        { type: 'AccordionItem', props: { title: L('blocks.anotherQuestion', 'Another question') }, slots: { default: [{ type: 'Text', props: { text: L('blocks.itsAnswer', 'Its answer.') } } as any] } },
      ],
    },
  },
  render: (b) => {
    const list = b.node.slots?.default || [];
    const [open, setOpen] = createSignal<number[]>(b.get('firstOpen') === false ? [] : [0]);
    const multiple = b.get('multiple') === true;
    const toggle = (i: number) => setOpen(open().includes(i) ? open().filter((x) => x !== i) : multiple ? [...open(), i] : [i]);
    const parts = b.items();
    return (
      <View testID={b.testID} style={{ borderRadius: 12, borderWidth: 1, borderColor: col('separator'), overflow: 'hidden', backgroundColor: col('bgElevated'), ...b.view }}>
        {list.map((it, i) => {
          // the canvas: all open (everything can be edited)
          const on = () => b.ctx.editing || open().includes(i);
          return (
            <View style={i > 0 ? { borderTopWidth: 1, borderColor: col('separator') } : undefined}>
              <View
                testID={b.ctx.editing ? `n:${it.id}` : headId(it, 'head')} onPress={b.ctx.editing ? undefined : () => toggle(i)}
                style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16 }}
              >
                <Text style={{ ...b.textStyle, flex: 1, fontSize: 16, fontWeight: '500', color: () => (on() ? theme().c.primary : theme().c.text) } as any}>{textOf(b, it, 'title', '')}</Text>
                <View transition={200} style={{ rotate: () => (on() ? 180 : 0) }}><Icon name={icons.chevronDown} size={18} color={col('textTertiary')} /></View>
              </View>
              {b.ctx.editing ? <View style={{ paddingHorizontal: 16, paddingBottom: 16 }}>{parts[i]}</View> : <Collapse open={on}><View style={{ paddingHorizontal: 16, paddingBottom: 16 }}>{parts[i]}</View></Collapse>}
            </View>
          );
        })}
      </View>
    );
  },
});

defineBlock({
  type: 'AccordionItem',
  label: L('blocks.accordionItem', 'Accordion item'),
  category: 'navigation',
  icon: icons.square,
  hidden: true,
  parents: ['Accordion'],
  primary: 'title',
  fields: [{ name: 'title', type: 'text', label: L('blocks.title', 'Title'), default: L('blocks.aQuestion', 'A question') }],
  slots: ['default'],
  render: (b) => <View testID={b.testID} style={{ gap: 8, ...b.view }}>{slotOrDrop(b)}</View>,
});

// ---- carousel

defineBlock({
  type: 'Carousel',
  label: L('blocks.carousel', 'Carousel'),
  category: 'media',
  icon: icons.image,
  fields: [
    { name: 'ratio', type: 'number', label: L('blocks.widthHeight', 'Width / height'), default: 2.4, step: 0.1, hint: L('blocks.n24AWide', '2.4: a wide banner; 1.78: 16:9') },
    { name: 'autoplay', type: 'switch', label: L('blocks.goesOnByItself', 'Goes on by itself'), default: true },
    { name: 'interval', type: 'number', label: L('blocks.secondsOnEach', 'Seconds on each'), default: 5, min: 1 },
    { name: 'dots', type: 'switch', label: L('blocks.dots', 'Dots'), default: true },
    { name: 'arrows', type: 'switch', label: L('blocks.arrows', 'Arrows'), default: true },
  ],
  slots: [{ name: 'default', label: L('blocks.slides', 'Slides') }],
  defaults: {
    slots: {
      default: [
        { type: 'Box', style: { base: { flex: 1, backgroundColor: '#1d4ed8', alignItems: 'center', justifyContent: 'center' } }, slots: { default: [{ type: 'Heading', props: { text: L('blocks.firstSlide', 'First slide'), level: 2 }, style: { base: { color: '#ffffff' } } } as any] } },
        { type: 'Box', style: { base: { flex: 1, backgroundColor: '#7c3aed', alignItems: 'center', justifyContent: 'center' } }, slots: { default: [{ type: 'Heading', props: { text: L('blocks.secondSlide', 'Second slide'), level: 2 }, style: { base: { color: '#ffffff' } } } as any] } },
      ],
    },
  },
  render: (b) => {
    const slides = b.node.slots?.default || [];
    const ratio = num(b.get('ratio'), 2.4);
    const parts = b.items();
    if (b.ctx.editing) {
      // the slide with the selection, else the first; dots to see how many there are
      const shown = () => Math.max(0, selectedIn(slides));
      return (
        <View testID={b.testID} style={{ width: '100%', aspectRatio: ratio, borderRadius: 12, overflow: 'hidden', ...b.view }}>
          {parts.length ? parts.map((part, i) => <View style={{ flex: 1, display: () => (shown() === i ? 'flex' : 'none') }}>{part}</View>) : slotOrDrop(b, 'default', '+ slide')}
          <View style={{ position: 'absolute', left: 0, right: 0, bottom: 6, flexDirection: 'row', justifyContent: 'center', gap: 6 }}>
            {slides.map((_, i) => <View style={{ height: 7, borderRadius: 4, width: () => (shown() === i ? 18 : 7), backgroundColor: () => (shown() === i ? '#ffffff' : 'rgba(255,255,255,0.5)') }} />)}
          </View>
        </View>
      );
    }
    return (
      <Carousel
        testID={b.testID} slides={parts.map((part) => <View style={{ flex: 1 }}>{part}</View>)} aspectRatio={ratio}
        autoplay={b.get('autoplay') !== false} interval={num(b.get('interval'), 5) * 1000} dots={b.get('dots') !== false} arrows={b.get('arrows') !== false}
        style={b.view as any}
      />
    );
  },
});

// A key of the keyboard (on the web, and the desktops that have one): its actions, while the page is shown. Nothing to
// see (in the designer a small label). Not while a field is being typed in, nor with Ctrl, Alt or ⌘.
defineBlock({
  type: 'Shortcut',
  label: L('blocks.shortcut', 'Key of the keyboard'),
  category: 'navigation',
  icon: icons.keyboard ?? icons.command ?? icons.link,
  fields: [
    {
      name: 'key', type: 'plain', label: L('blocks.key', 'Key'), default: 'ArrowRight',
      hint: L('blocks.keyHint', 'ArrowLeft, ArrowRight, ArrowUp, ArrowDown, Enter, Escape, a letter (j, k), / …'),
    },
  ],
  events: ['press'],
  render: (b) => {
    if (b.ctx.editing)
      return (
        <View testID={b.testID} style={{ alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 4, borderWidth: 1, borderColor: col('separator'), ...b.view }}>
          <Text style={{ fontSize: 11, color: col('textTertiary') }}>{() => `⌨ ${String(b.get('key') || '')}`}</Text>
        </View>
      );
    const run = b.on('press');
    // the browser's document (no DOM types here: lupine.native)
    const doc = (globalThis as any).document;
    if (!run || !doc?.addEventListener) return null;
    const key = (e: any) => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.defaultPrevented || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName || '') || e.target?.isContentEditable) return;
      if (String(e.key) !== String(b.get('key') || '')) return;
      // only the page on top (pages under it stay mounted in an app)
      if (b.ctx.pageId && shownDoc() && shownDoc() !== b.ctx.pageId) return;
      e.preventDefault?.();
      run();
    };
    doc.addEventListener('keydown', key);
    onCleanup(() => doc.removeEventListener('keydown', key));
    return null;
  },
});
