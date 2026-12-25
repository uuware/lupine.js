// Levels as short texts, and other small numbers.

const digits = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/** Whole numbers from 0 to 63 (bigger ones up to 2 ** 30 are longer), the same number many times is written once: for boards, moves, shares. */
export const packNumbers = (list: readonly number[]): string => {
  let out = '';
  // up to 47 is one digit; above it 48 to 62 says how many digits of a larger number follow; 63: the last one again, n times
  const put = (n: number): string => {
    if (n < 48) return digits[n];
    let rest = '';
    for (let v = n; v > 0; v = Math.floor(v / 64)) rest = digits[v % 64] + rest;
    return digits[47 + rest.length] + rest;
  };
  for (let i = 0; i < list.length; ) {
    if (!Number.isInteger(list[i]) || list[i] < 0) throw new Error(`packNumbers: ${list[i]}`);
    let n = 1;
    while (i + n < list.length && list[i + n] === list[i]) n++;
    const one = put(list[i]);
    const again = one + digits[63] + put(n - 1);
    out += again.length < one.length * n ? again : one.repeat(n);
    i += n;
  }
  return out;
};
export const unpackNumbers = (text: string): number[] => {
  const out: number[] = [];
  let i = 0;
  const digit = () => {
    const d = digits.indexOf(text[i++] ?? '?');
    if (d < 0) throw new Error('unpackNumbers: not a packed list');
    return d;
  };
  const get = (first = digit()): number => {
    if (first < 48) return first;
    if (first === 63) throw new Error('unpackNumbers: not a packed list');
    let v = 0;
    for (let k = first - 47; k > 0; k--) v = v * 64 + digit();
    return v;
  };
  while (i < text.length) {
    const first = digit();
    if (first !== 63) out.push(get(first));
    else {
      if (!out.length) throw new Error('unpackNumbers: not a packed list');
      const n = get();
      if (out.length + n > 1000000) throw new Error('unpackNumbers: too long');
      const last = out[out.length - 1];
      for (let k = 0; k < n; k++) out.push(last);
    }
  }
  return out;
};
