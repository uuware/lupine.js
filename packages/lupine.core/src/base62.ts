export class Base62 {
  private static ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
  private static BASE = 62;
  /** num: a whole number from 0 to Number.MAX_SAFE_INTEGER */
  static toString(num: number) {
    if (!Number.isSafeInteger(num) || num < 0) throw new RangeError(`Base62: not a whole number from 0: ${num}`);
    if (num === 0) return Base62.ALPHABET[0];

    let result = '';
    while (num > 0) {
      const rem = num % Base62.BASE;
      result = Base62.ALPHABET[rem] + result;
      num = Math.floor(num / Base62.BASE);
    }
    return result;
  }

  /** NaN for a character that isn't of base 62 */
  static fromString(str: string) {
    let result = 0;
    for (let i = 0; i < str.length; i++) {
      const digit = Base62.ALPHABET.indexOf(str[i]);
      if (digit < 0) return NaN;
      result = result * Base62.BASE + digit;
    }
    return result;
  }
}
