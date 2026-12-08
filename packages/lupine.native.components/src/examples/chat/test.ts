import { Platform } from 'lupine.native.core';
import { act, check, click, exists, openGroup, shot, showDemo, sleep, text, type, until } from '../tester';

export const testChat = async () => {
  await openGroup('chat');

  // ---- messages
  await showDemo('chat-messages');
  check('ChatList: the name over the first of a group', exists('msgs-msg-3-name'));
  check('ChatList: none over the next one', exists('msgs-msg-4-name'), false);
  check('ChatList: the time under the last of a group', exists('msgs-msg-5-meta') && !exists('msgs-msg-4-meta'));
  check('ChatBubble: read', exists('msgs-msg-2-status'));
  await shot('chat-messages');
  await click('msgs-msg-7-retry');
  check('ChatBubble: sent again', await until(() => !exists('msgs-msg-7-retry') && exists('msgs-msg-7-status'), 2000), true);
  await type('msgs-input-input', 'Hello there');
  await click('msgs-input-send', 200);
  check('PromptInput: sent', text('msgs-msg-100-text'), 'Hello there');
  check('PromptInput: empty again', text('msgs-input-input'), '');
  check('TypingDots, then the answer', await until(() => exists('msgs-typing'), 2000) && (await until(() => exists('msgs-msg-101'), 3000)), true);
  await shot('chat-answer');
  // real keys through the shell (macOS, Windows): Shift+Enter is a new line, Enter sends
  if (Platform.OS === 'macos' || Platform.OS === 'windows') {
    await type('msgs-input-input', 'one');
    act('msgs-input-input', 'key', '13,s');
    await sleep(300);
    await type('msgs-input-input', 'two');
    check('PromptInput: Shift+Enter, a new line', text('msgs-input-input'), 'one\ntwo');
    act('msgs-input-input', 'key', '13,');
    check('PromptInput: Enter sends', await until(() => text('msgs-msg-102-text') === 'one\ntwo', 1500) || text('msgs-msg-102-text'));
    check('PromptInput: empty after Enter', text('msgs-input-input'), '');
  }

  // ---- an assistant
  await showDemo('chat-ai');
  check('Suggestions', exists('ai-sugg-0'));
  await shot('chat-ai-empty', 200);
  await click('ai-sugg-0', 300);
  check('Thinking', exists('ai-think-1'));
  check('PromptInput: stop while busy', exists('ai-input-stop'));
  check('ToolCall: done', await until(() => exists('ai-tool-1-done'), 6000), true);
  check('StreamingMarkdown: the whole answer', await until(() => exists('ai-text-1-3') && exists('ai-input-send'), 8000), true);
  check('Thinking: how long', text('ai-think-1-title'), (s: string) => /^Thought for \d+ s$/.test(s));
  await click('ai-tool-1-toggle', 400);
  check('ToolCall: the arguments', text('ai-tool-1-args'), (s: string) => s.includes('"city": "Auckland"'));
  await shot('chat-ai');
  await type('ai-input-input', 'show me code');
  await click('ai-input-send', 200);
  await click('ai-input-stop', 300);
  check('PromptInput: stopped', exists('ai-input-send') && !exists('ai-text-2-1'));

  // ---- the pieces
  await showDemo('chat-parts');
  await click('parts-think-toggle', 400);
  check('Thinking: unfolded', exists('parts-think-text-0'));
  await click('parts-replay', 100);
  await sleep(1500);
  check('StreamingMarkdown: replayed', exists('parts-md-3'));
  await shot('chat-parts');
};
