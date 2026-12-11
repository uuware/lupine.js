import { common, Want } from '@kit.AbilityKit';
import { Pay } from '@cashier_alipay/cashiersdk';
import { LupinePlugin } from '../Plugin';

// Alipay for HarmonyOS (ohpm @cashier_alipay/cashiersdk): Alipay when it is installed, else its web page.
// pay(order, scheme: iOS) -> JSON { resultStatus, result, memo }, as on Android.

class Result {
  resultStatus: string = '';
  result: string = '';
  memo: string = '';
}

export class AlipayPlugin implements LupinePlugin {
  prefix: string = 'alipay.';

  constructor(context: common.UIAbilityContext) {}

  want(want: Want): boolean {
    return false;
  }

  async call(name: string, a: (Object | null)[]): Promise<Object | null> {
    if (name !== 'alipay.pay') throw new Error(`${name} is not available on harmony`);
    const answer = await new Pay().pay(String(a[0] ?? ''), true);
    const r = new Result();
    r.resultStatus = answer.get('resultStatus') ?? '';
    r.result = answer.get('result') ?? '';
    r.memo = answer.get('memo') ?? '';
    return JSON.stringify(r);
  }
}
