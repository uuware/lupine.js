import test from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeAttr } from './html/html-props';

test('addresses in attributes: no scripts, no pages made of data', () => {
  const kept = (name: string, value: string) => sanitizeAttr(name, value) === value;
  for (const [name, value] of [
    ['href', '/a?b=1'], ['href', 'mailto:a@example.com'], ['href', 'javascript:void(0)'], ['src', 'data:image/png;base64,AA=='],
    ['src', 'data:image/svg+xml,%3Csvg/%3E'], ['src', 'data:audio/mpeg;base64,AA=='], ['poster', 'data:image/svg+xml;base64,AA=='], ['title', 'javascript:x'],
  ]) assert.ok(kept(name, value), `${name} ${value}`);
  for (const [name, value] of [
    ['href', 'java\tscript:alert(1)'], ['HREF', ' JavaScript:alert(1)'], ['href', 'data:text/html,<script>x</script>'], ['href', 'data:image/svg+xml,<svg onload="x"/>'],
    ['data', 'data:image/svg+xml,<svg/>'], ['data', 'javascript:x'], ['src', 'data:text/html,x'], ['src', 'data:text/xml,x'], ['src', 'data:application/xhtml+xml,x'],
    ['src', 'data:,x'], ['xlink:href', 'data:image/svg+xml,x'], ['ping', 'javascript:x'], ['formaction', 'vbscript:x'],
  ]) assert.ok(!kept(name, value), `${name} ${value}`);
});
