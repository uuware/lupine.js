// The second step of a sign-in: a member who has it on (an authenticator app) is asked for the code, whichever way they
// signed in, until it is right or they stop.
import { MessageBox } from 'lupine.native.components';
import { cmsText } from '../shared/i18n';
import type { DataAnswer } from './client';
import { cmsMember } from './client';

/**
 * answer: of the sign-in; again: sends it once more with the code (a password, a reset). A sign-in without a password
 * (Apple, a phone …) gave a ticket (answer.step) for the code instead. Other answers come back as they are.
 */
export const secondStepOf = async (answer: DataAnswer, lang: string, again?: (code: string) => Promise<DataAnswer>): Promise<DataAnswer> => {
  while (answer.code === 'two_step' || answer.code === 'wrong_code') {
    const step = typeof answer.step === 'string' ? answer.step : '';
    if (!step && !again) break;
    const code = await MessageBox.prompt({
      title: cmsText('account.twoStepTitle', 'Two-step sign-in', lang),
      message: answer.code === 'wrong_code' ? cmsText('account.twoStepWrong', 'The code is wrong. Try again.', lang) : cmsText('account.twoStepAsk', 'The code of the authenticator app, or a backup code', lang),
      required: true,
      maxLength: 12,
    });
    if (!code) break;
    answer = step ? await cmsMember('two-step', { step, code: code.trim() }) : await again!(code.trim());
  }
  return answer;
};
