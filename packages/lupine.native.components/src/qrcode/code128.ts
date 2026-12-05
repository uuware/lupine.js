// Code 128: the widths of bars and spaces, sets B (text) and C (pairs of digits).

const patterns =
  '212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 114131 311141 411131 211412 211214 211232 2331112'.split(
    ' '
  );
const [toC, toB, startB, startC, stop] = [99, 100, 104, 105, 106];

/** The code numbers with start, check sum and stop. Only characters from 32 to 126. */
export const code128Values = (text: string): number[] => {
  if (!/^[\x20-\x7e]+$/.test(text)) throw new RangeError('Code 128: characters from space to ~ only');
  const values: number[] = [];
  let c = false;
  for (let i = 0; i < text.length; ) {
    const digits = /^\d*/.exec(text.slice(i))![0].length;
    // set C is worth it for 4 digits, or 2 if there is nothing else
    const wantC: boolean = c ? digits >= 2 : digits >= 4 || (digits === text.length && digits === 2);
    if (!values.length) values.push(wantC ? startC : startB);
    else if (wantC !== c) values.push(wantC ? toC : toB);
    c = wantC;
    values.push(c ? Number(text.slice(i, i + 2)) : text.charCodeAt(i) - 32);
    i += c ? 2 : 1;
  }
  const sum = values.reduce((total, v, i) => total + v * Math.max(1, i), 0);
  return [...values, sum % 103, stop];
};

/** bar, space, bar ... in modules */
export const code128 = (text: string): number[] => code128Values(text).flatMap((v) => [...patterns[v]].map(Number));
