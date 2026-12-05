import { Canvas, MaybeSignal, Style, Text, View, ViewStyle } from 'lupine.native.core';
import { createMemo } from 'lupine.core';
import { theme, val } from '../index';
import { code128 } from './code128';
import { EcLevel, encodeQR } from './encoder';

export { code128, code128Values } from './code128';
export * from './encoder';

const attempt = <T,>(fn: () => T): T | null => {
  try {
    return fn();
  } catch {
    return null;
  }
};

/** Dark on light also on dark pages, as scanners want it. Without a size as wide as its parent. Too long: an empty box. */
export const QRCode = (p: { value: MaybeSignal<string>; size?: number; color?: string; background?: string; ecLevel?: EcLevel; /** quiet zone in modules */ margin?: number; /** 0 to 0.5: round modules */ radius?: number; style?: Style<ViewStyle>; testID?: string }) => {
  const margin = p.margin ?? 4;
  const qr = createMemo(() => attempt(() => encodeQR(val(p.value), { ecLevel: p.ecLevel })));
  return (
    <Canvas
      testID={p.testID} style={{ ...(p.size ? { width: p.size, height: p.size } : { width: '100%', aspectRatio: 1 }), ...p.style }}
      draw={(ctx, { width }) => {
        const q = qr();
        ctx.fillStyle = q ? (p.background ?? '#ffffff') : theme().c.errorBg;
        ctx.fillRect(0, 0, width, width);
        if (!q) return;
        const unit = width / (q.size + margin * 2);
        ctx.fillStyle = p.color ?? '#000000';
        ctx.beginPath();
        for (let y = 0; y < q.size; y++)
          for (let x = 0; x < q.size; x++) {
            if (!q.isDark(x, y)) continue;
            const from = x;
            if (!p.radius) while (q.isDark(x + 1, y)) x++;
            if (p.radius) ctx.roundRect((x + margin) * unit, (y + margin) * unit, unit, unit, unit * p.radius);
            else ctx.rect((from + margin) * unit, (y + margin) * unit, (x + 1 - from) * unit, unit);
          }
        ctx.fill();
      }}
    />
  );
};

/** Code 128. */
export const Barcode = (p: { value: MaybeSignal<string>; height?: number; /** width of the thinnest bar; default: as wide as its parent */ module?: number; color?: string; background?: string; text?: boolean; testID?: string }) => {
  const bars = createMemo(() => attempt(() => code128(val(p.value))));
  const modules = () => (bars() || []).reduce((sum, w) => sum + w, 20);
  return (
    <View testID={p.testID} style={{ backgroundColor: p.background ?? '#ffffff', paddingVertical: 8, ...(p.module ? { alignSelf: 'flex-start' } : null) }}>
      <Canvas
        style={{ height: p.height ?? 64, width: () => (p.module ? modules() * p.module : '100%') }}
        draw={(ctx, { width, height }) => {
          const unit = width / modules();
          let x = 10;
          ctx.fillStyle = bars() ? (p.color ?? '#000000') : theme().c.error;
          bars()?.forEach((w, i) => {
            if (i % 2 === 0) ctx.fillRect(x * unit, 0, w * unit, height);
            x += w;
          });
          if (!bars()) ctx.fillRect(0, height / 2 - 1, width, 2);
        }}
      />
      {p.text !== false && <Text style={{ textAlign: 'center', fontSize: 13, letterSpacing: 2, marginTop: 4, color: p.color ?? '#000000' }}>{() => val(p.value)}</Text>}
    </View>
  );
};
