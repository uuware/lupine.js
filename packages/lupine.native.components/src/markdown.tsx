import { Child, Image, MaybeSignal, openURL, ScrollView, Style, Text, TextChild, TextStyle, View, ViewStyle } from 'lupine.native.core';
import { createMemo, createSignal } from 'lupine.core';
import { CheckMark, col, theme, val } from './index';
import { Block, parseHtml, parseMarkdown, Span } from './markdown-parser';

export { parseHtml, parseMarkdown } from './markdown-parser';

export interface RichTextProps {
  fontSize?: number;
  /** default: openURL */
  onLink?: (url: string) => void;
  /** the address of a picture in the text */
  image?: (src: string) => string;
  style?: Style<ViewStyle>;
  testID?: string;
}

const sizes = [0, 1.7, 1.4, 1.2, 1.07, 1, 0.93];

const Blocks = (p: RichTextProps & { blocks: () => Block[] }) => {
  const size = p.fontSize ?? 16;
  const open = (url: string) => (p.onLink ? p.onLink(url) : openURL(url).catch(() => {}));
  const text = (spans: Span[], style: Style<TextStyle>): Child => (
    <Text selectable style={{ fontSize: size, lineHeight: Math.round(size * 1.55), color: col('text'), ...style }}>
      {spans.map((s): TextChild => {
        const look: Style<TextStyle> = {
          ...(s.bold ? { fontWeight: '700' } : null), ...(s.italic ? { fontStyle: 'italic' } : null), ...(s.link ? { color: col('link') } : null),
          ...(s.code ? { fontSize: Math.round(size * 0.9), backgroundColor: () => theme().c.hover } : null), ...(s.strike ? { textDecorationLine: 'line-through' } : s.underline || s.link ? { textDecorationLine: 'underline' } : null),
        };
        return <Text style={look} onPress={s.link ? () => open(s.link!) : undefined}>{s.text}</Text>;
      })}
    </Text>
  );
  const render = (b: Block): Child => {
    switch (b.type) {
      case 'heading': {
        const fontSize = Math.round(size * sizes[b.level]);
        return text(b.spans.map((s) => ({ ...s, bold: true })), { fontSize, lineHeight: Math.round(fontSize * 1.3), fontWeight: '700', marginTop: b.level < 3 ? 8 : 2 });
      }
      case 'paragraph':
        return text(b.spans, {});
      case 'rule':
        return <View style={{ height: 1, marginVertical: 8, backgroundColor: col('separator') }} />;
      case 'code':
        return (
          <View style={{ borderRadius: 8, backgroundColor: col('hover'), overflow: 'hidden' }}>
            <ScrollView horizontal>
              <View style={{ padding: 12 }}>
                <Text selectable style={{ fontFamily: 'monospace', fontSize: Math.round(size * 0.85), lineHeight: Math.round(size * 1.35), color: col('text') }}>{b.text}</Text>
              </View>
            </ScrollView>
          </View>
        );
      case 'quote':
        return (
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <View style={{ width: 4, borderRadius: 2, backgroundColor: col('border') }} />
            <View style={{ flex: 1, gap: 8, opacity: 0.75 }}>{b.blocks.map(render)}</View>
          </View>
        );
      case 'list':
        return (
          <View style={{ gap: 4 }}>
            {b.items.map((item, i) => (
              <View style={{ flexDirection: 'row' }}>
                <View style={{ width: b.start === null ? 24 : 30, minHeight: Math.round(size * 1.55), paddingLeft: 6, justifyContent: 'center', alignSelf: 'flex-start' }}>
                  {item.checked !== undefined ? (
                    <View style={{ scale: 0.8, marginLeft: -6 }}><CheckMark state={() => (item.checked ? 'on' : 'off')} /></View>
                  ) : b.start === null ? (
                    <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: col('textSecondary') }} />
                  ) : (
                    <Text style={{ fontSize: size, color: col('textSecondary') }}>{`${b.start + i}.`}</Text>
                  )}
                </View>
                <View style={{ flex: 1, gap: 4 }}>{item.blocks.map(render)}</View>
              </View>
            ))}
          </View>
        );
      case 'image':
        return <Picture src={p.image ? p.image(b.src) : b.src} alt={b.alt} onPress={b.link ? () => open(b.link!) : undefined} />;
      case 'table':
        return (
          <View style={{ borderRadius: 8, borderWidth: 1, borderColor: col('separator'), overflow: 'hidden' }}>
            {b.rows.map((row, r) => (
              <View style={{ flexDirection: 'row', backgroundColor: col(r === 0 ? 'hover' : r % 2 ? 'bgElevated' : 'rowAlt') }}>
                {row.map((spans, i) => (
                  <View style={{ width: `${100 / row.length}%`, paddingHorizontal: 10, paddingVertical: 6 }}>
                    {text(r === 0 ? spans.map((s) => ({ ...s, bold: true })) : spans, { fontSize: Math.round(size * 0.9), lineHeight: Math.round(size * 1.4), fontWeight: r === 0 ? '700' : 'normal', textAlign: b.align[i] })}
                  </View>
                ))}
              </View>
            ))}
          </View>
        );
    }
  };
  return <View testID={p.testID} style={{ gap: 10, ...p.style }}>{() => p.blocks().map(render)}</View>;
};

const Picture = (p: { src: string; alt: string; onPress?: () => void }) => {
  const [ratio, setRatio] = createSignal(0);
  const [failed, setFailed] = createSignal(false);
  const [width, setWidth] = createSignal(0);
  return (
    <View>
      {() =>
        failed() ? (
          <Text style={{ fontSize: 14, color: col('textTertiary') }}>{p.alt || p.src}</Text>
        ) : (
          <Image
            src={p.src} resizeMode='contain' onPress={p.onPress} onError={() => setFailed(true)} onLoad={(l) => (setRatio(l.width / l.height), setWidth(l.width))}
            style={{ width: () => (width() ? width() : '100%'), maxWidth: '100%', aspectRatio: () => ratio() || 2, borderRadius: 8 }}
          />
        )
      }
    </View>
  );
};

/** Headings, lists, tasks, bold, italic, links, code, pictures, quotes, tables. */
export const Markdown = (p: RichTextProps & { text: MaybeSignal<string> }) => <Blocks {...p} blocks={createMemo(() => parseMarkdown(val(p.text)))} />;
/** The same from HTML: what texts consist of; styles and scripts are ignored. */
export const Html = (p: RichTextProps & { html: MaybeSignal<string> }) => <Blocks {...p} blocks={createMemo(() => parseHtml(val(p.html)))} />;
