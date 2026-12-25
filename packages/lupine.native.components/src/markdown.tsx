import { Child, Image, MaybeSignal, openURL, Style, Text, TextChild, TextStyle, View, ViewStyle } from 'lupine.native.core';
import { createMemo, createSignal } from 'lupine.core';
import { CheckMark, col, theme, val } from './index';
import { CodeBlock } from './code-block';
import { Block, parseHtml, parseMarkdown, Span } from './markdown-parser';

export { parseHtml, parseMarkdown } from './markdown-parser';

export interface RichTextProps {
  fontSize?: number;
  /** default: openURL (http(s), mailto, tel, sms and the schemes of allowLinkSchemes) */
  onLink?: (url: string) => void;
  /** the address of a picture in the text */
  image?: (src: string) => string;
  style?: Style<ViewStyle>;
  testID?: string;
}

const sizes = [0, 1.7, 1.4, 1.2, 1.07, 1, 0.93];

const Blocks = (p: RichTextProps & { blocks: () => Block[] }) => {
  const size = p.fontSize ?? 16;
  const open = (url: string) => (p.onLink ? p.onLink(url) : openURL(url, { content: true }).catch(() => {}));
  const words = (spans: Span[], style: Style<TextStyle>): Child => (
    <Text selectable style={{ fontSize: size, lineHeight: Math.round(size * 1.55), color: col('text'), ...style }}>
      {spans.map((s): TextChild => {
        const look: Style<TextStyle> = {
          ...(s.bold ? { fontWeight: '700' } : null), ...(s.italic ? { fontStyle: 'italic' } : null), ...(s.link ? { color: col('link') } : null),
          ...(s.code ? { fontSize: Math.round(size * 0.9), backgroundColor: () => theme().c.hover } : null), ...(s.strike ? { textDecorationLine: 'line-through' } : s.underline || s.link ? { textDecorationLine: 'underline' } : null),
          ...(s.small ? { fontSize: Math.round(size * 0.8), color: col('textSecondary') } : null),
        };
        return <Text style={look} onPress={s.link ? () => open(s.link!) : undefined}>{s.text}</Text>;
      })}
    </Text>
  );
  // a text with pictures: line by line (<br>), each line a row of its pictures and words that wraps
  const text = (spans: Span[], style: Style<TextStyle>): Child => {
    if (!spans.some((s) => s.image)) return words(spans, style);
    const lines: Span[][] = [[]];
    for (const s of spans) {
      if (s.image) lines[lines.length - 1].push(s);
      else
        s.text.split('\n').forEach((t, i) => {
          if (i) lines.push([]);
          if (t) lines[lines.length - 1].push({ ...s, text: t });
        });
    }
    const justify = style.textAlign === 'center' ? 'center' : style.textAlign === 'right' ? 'flex-end' : 'flex-start';
    return (
      <View style={{ gap: 4 }}>
        {lines
          .filter((l) => l.some((s) => s.image || s.text.trim()))
          .map((l) => {
            if (!l.some((s) => s.image)) return words(l, style);
            const parts: Child[] = [];
            let run: Span[] = [];
            const flush = () => (run.some((s) => s.text.trim()) && parts.push(words(run, style)), (run = []));
            for (const s of l) {
              if (!s.image) run.push(s);
              else {
                flush();
                parts.push(<Picture src={p.image ? p.image(s.image.src) : s.image.src} alt={s.image.alt} width={s.image.width} onPress={s.link ? () => open(s.link!) : undefined} />);
              }
            }
            flush();
            return <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: justify, gap: 8 }}>{parts}</View>;
          })}
      </View>
    );
  };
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
        return <CodeBlock code={b.text} language={b.language} fontSize={Math.round(size * 0.85)} />;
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
        return <Picture src={p.image ? p.image(b.src) : b.src} alt={b.alt} width={b.width} onPress={b.link ? () => open(b.link!) : undefined} />;
      case 'table':
        return (
          <View style={{ borderRadius: 8, borderWidth: 1, borderColor: col('separator'), overflow: 'hidden' }}>
            {b.rows.map((row, r) => {
              const head = r === 0 && b.head !== false;
              return (
              <View style={{ flexDirection: 'row', backgroundColor: col(head ? 'hover' : r % 2 ? 'bgElevated' : 'rowAlt') }}>
                {row.map((spans, i) => (
                  <View style={{ width: `${100 / row.length}%`, paddingHorizontal: 10, paddingVertical: 6 }}>
                    {text(head ? spans.map((s) => ({ ...s, bold: true })) : spans, { fontSize: Math.round(size * 0.9), lineHeight: Math.round(size * 1.4), fontWeight: head ? '700' : 'normal', textAlign: b.align[i] })}
                  </View>
                ))}
              </View>
              );
            })}
          </View>
        );
    }
  };
  return <View testID={p.testID} style={{ gap: 10, ...p.style }}>{() => p.blocks().map(render)}</View>;
};

// width: of the text (width="200" of HTML), at most the width of the text; none: the picture's own
const Picture = (p: { src: string; alt: string; width?: number | string; onPress?: () => void }) => {
  const [ratio, setRatio] = createSignal(0);
  const [failed, setFailed] = createSignal(false);
  const [width, setWidth] = createSignal(0);
  const wanted = p.width as number | `${number}%` | undefined;
  // at most as wide as where it is (a column of a table, a line); a percent is of where it is
  return (
    <View style={typeof wanted === 'string' ? { width: wanted } : { maxWidth: '100%', flexShrink: 1 }}>
      {() =>
        failed() ? (
          <Text style={{ fontSize: 14, color: col('textTertiary') }}>{p.alt || p.src}</Text>
        ) : (
          <Image
            src={p.src} resizeMode='contain' onPress={p.onPress} onError={() => setFailed(true)} onLoad={(l) => (setRatio(l.width / l.height), setWidth(l.width))}
            style={{ width: () => (typeof wanted === 'string' ? '100%' : wanted ?? (width() ? width() : '100%')), maxWidth: '100%', aspectRatio: () => ratio() || 2, borderRadius: 8 }}
          />
        )
      }
    </View>
  );
};

/** Headings, lists, tasks, bold, italic, links, code, pictures (with their width), quotes, tables, and the HTML of texts in it (<img>, <table>, <sub>, <br> …). */
export const Markdown = (p: RichTextProps & { text: MaybeSignal<string> }) => <Blocks {...p} blocks={createMemo(() => parseMarkdown(val(p.text)))} />;
/** The same from HTML: what texts consist of; styles and scripts are ignored. */
export const Html = (p: RichTextProps & { html: MaybeSignal<string> }) => <Blocks {...p} blocks={createMemo(() => parseHtml(val(p.html)))} />;
