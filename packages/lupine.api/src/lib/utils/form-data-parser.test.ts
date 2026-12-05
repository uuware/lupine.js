import test from 'node:test';
import assert from 'node:assert';
import { parseFormData } from './form-data-parser';
import { IncomingMessage } from 'http';

test('Native Multipart/Form-Data Parser', async (t) => {
  await t.test('Successfully unpacks fields and nested Buffer binary blobs', async () => {
    const boundary = '----WebKitFormBoundary7MA4YWxkTrZu0gW';
    const bodyString = 
      `--${boundary}\r\n` +
      `Content-Disposition: form-data; name="username"\r\n\r\n` +
      `john_doe\r\n` +
      `--${boundary}\r\n` +
      `Content-Disposition: form-data; name="profile_pic"; filename="avatar.png"\r\n` +
      `Content-Type: image/png\r\n\r\n` +
      `[binary_png_data_mock]\r\n` +
      `--${boundary}--`;

    const bodyBuffer = Buffer.from(bodyString, 'utf8');

    // Mock an IncomingMessage locally
    const req = {
      headers: {
        'content-type': `multipart/form-data; boundary=${boundary}`,
      },
    } as unknown as IncomingMessage;

    const result = await parseFormData(req, bodyBuffer);

    // Validate textual fields
    assert.strictEqual(result.fields['username'], 'john_doe');
    
    // Validate file payloads
    assert.ok(result.files['profile_pic']);
    assert.strictEqual(result.files['profile_pic'].filename, 'avatar.png');
    assert.strictEqual(result.files['profile_pic'].mimeType, 'image/png');
    assert.strictEqual(result.files['profile_pic'].data.toString('utf8'), '[binary_png_data_mock]');
  });

  await t.test('Rejects gracefully on invalid content types', async () => {
    const req = { headers: { 'content-type': 'application/json' } } as unknown as IncomingMessage;
    await assert.rejects(parseFormData(req, Buffer.alloc(0)), /Content-Type is not multipart/);
  });

  await t.test('Parses multipart payloads with LF (\\n) line endings and unquoted filenames', async () => {
    const boundary = 'LFBoundary123';
    // Payloads with LF only
    const bodyString =
      `--${boundary}\n` +
      `Content-Disposition: form-data; name="title"\n\n` +
      `LF Title Value\n` +
      `--${boundary}\n` +
      `Content-Disposition: form-data; name="doc"; filename=unquoted_document.pdf\n` +
      `Content-Type: application/pdf\n\n` +
      `%PDF-1.4 mock content\n` +
      `--${boundary}--`;

    const req = {
      headers: {
        'content-type': `multipart/form-data; boundary=${boundary}`,
      },
    } as unknown as IncomingMessage;

    const result = await parseFormData(req, Buffer.from(bodyString, 'utf8'));
    assert.strictEqual(result.fields['title'], 'LF Title Value');
    assert.ok(result.files['doc'], 'unquoted filename must be parsed as a file');
    assert.strictEqual(result.files['doc'].filename, 'unquoted_document.pdf');
    assert.strictEqual(result.files['doc'].mimeType, 'application/pdf');
    assert.strictEqual(result.files['doc'].data.toString('utf8'), '%PDF-1.4 mock content');
  });

  await t.test('Skips prototype-polluting field and file names (__proto__, constructor, prototype)', async () => {
    const boundary = 'ProtoBoundary';
    const bodyString =
      `--${boundary}\r\n` +
      `Content-Disposition: form-data; name="__proto__"\r\n\r\n` +
      `evil\r\n` +
      `--${boundary}\r\n` +
      `Content-Disposition: form-data; name="constructor"; filename="a.png"\r\n` +
      `Content-Type: image/png\r\n\r\n` +
      `bytes\r\n` +
      `--${boundary}\r\n` +
      `Content-Disposition: form-data; name="safe"\r\n\r\n` +
      `ok\r\n` +
      `--${boundary}--`;

    const req = {
      headers: {
        'content-type': `multipart/form-data; boundary=${boundary}`,
      },
    } as unknown as IncomingMessage;

    const result = await parseFormData(req, Buffer.from(bodyString, 'utf8'));
    assert.strictEqual(Object.prototype.hasOwnProperty.call(result.fields, '__proto__'), false);
    assert.strictEqual(Object.prototype.hasOwnProperty.call(result.files, 'constructor'), false);
    assert.strictEqual(result.fields['safe'], 'ok');
    assert.strictEqual(({} as any).polluted, undefined);
  });
  await t.test('Part headers: read in linear time, parameters by name, the first empty line, empty file inputs', async () => {
    const boundary = 'HeadBoundary';
    const req = { headers: { 'content-type': `multipart/form-data; boundary=${boundary}` } } as unknown as IncomingMessage;
    const part = (head: string, data: string, nl = '\r\n') => `--${boundary}${nl}${head}${nl}${nl}${data}${nl}`;

    // a header line made to backtrack: many "Content-Disposition:" and no name="
    const slow = 'Content-Disposition: form-data' + ' Content-Disposition:'.repeat(700) + ' x'.repeat(500);
    const started = Date.now();
    const many = Array.from({ length: 300 }, () => part(slow, 'v')).join('') + `--${boundary}--`;
    const r1 = await parseFormData(req, Buffer.from(many));
    assert.deepStrictEqual(r1.fields, {});
    assert.ok(Date.now() - started < 1000, `took ${Date.now() - started} ms`);

    // a name or a value that contains "filename=" is not a file; the parameter names are what count
    const r2 = await parseFormData(
      req,
      Buffer.from(
        part('Content-Disposition: form-data; name="filename=x.png"', 'one') +
          part('Content-Disposition: form-data; name="note"; x="filename=y.png"', 'two') +
          part('Content-Disposition: form-data; filename="a.txt"; name="file"\r\nContent-Type: text/plain', 'three') +
          `--${boundary}--`
      )
    );
    assert.deepStrictEqual(r2.fields, { 'filename=x.png': 'one', note: 'two' });
    assert.strictEqual(r2.files.file.filename, 'a.txt');
    assert.strictEqual(r2.files.file.data.toString(), 'three');

    // LF headers and data that contains \r\n\r\n: the head ends at the first empty line
    const r3 = await parseFormData(
      req,
      Buffer.from(part('Content-Disposition: form-data; name="t"', 'a\r\n\r\nb', '\n') + `--${boundary}--`)
    );
    assert.strictEqual(r3.fields.t, 'a\r\n\r\nb');

    // a file input without a file is skipped (it was an octet-stream file named "")
    const r4 = await parseFormData(
      req,
      Buffer.from(
        part('Content-Disposition: form-data; name="pic"; filename=""\r\nContent-Type: application/octet-stream', '') +
          part('Content-Disposition: form-data; name="k"', 'v') +
          `--${boundary}--`
      )
    );
    assert.deepStrictEqual(r4.files, {});
    assert.strictEqual(r4.fields.k, 'v');

    // a head without an end in its first 16 KB is not a form's
    const long = part('Content-Disposition: form-data; name="x"; ' + 'a'.repeat(20000), 'v').replace('\r\n\r\n', ' ');
    await assert.rejects(parseFormData(req, Buffer.from(long + `--${boundary}--`)), /Part headers exceed/);
  });
});
