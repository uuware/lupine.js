/**
 * const domUniqueId = uniqueIdGenerator('lj');
 * domUniqueId(); // lj00, lj01, ... (the seconds since the first id, then a counter)
 * @returns a function that makes ids that are unique in this process
 */
export function uniqueIdGenerator(preKey: string) {
  let count = 0;
  let baseTime = 0;
  let lastKey = '';
  return function (reset = false): string {
    if (reset) {
      count = 0;
      baseTime = 0;
      lastKey = '';
      return '';
    }
    // for test to mock Date.now()
    if (baseTime === 0) {
      baseTime = Math.floor(Date.now() / 1000);
    }
    const key = Math.max(0, Math.floor(Date.now() / 1000 - baseTime)).toString(36);
    if (key !== lastKey) {
      count = 0;
      lastKey = key;
    } else {
      count++;
    }
    return `${preKey}${lastKey}${count.toString(36)}`;
  };
}
