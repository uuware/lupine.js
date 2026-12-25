// Providers of payments (Stripe, Alipay, WeChat Pay) and RevenueCat: what they send to the provider, and the calls
// back (signatures, amounts, the result) through the routes, with keys made here and a local stand-in of each API.
import test from 'node:test';
import assert from 'node:assert';
import crypto from 'crypto';
import http from 'http';
import { asyncLocalStorage } from 'lupine.api';
import { cmsTestSite } from './testing';
import { CmsApi } from './index';
import { createPayment, getPayment } from './payments';
import { stripeForm, stripeSignatureOk, useStripePayments } from './pay-stripe';
import { alipaySignText, useAlipayPayments } from './pay-alipay';
import { useWechatPayments, wechatAuthorization } from './pay-wechat';
import { memberIdOf, rolesOfEvent, useRevenueCat } from './revenuecat';
import { createMember, memberById } from './members';

const router = new CmsApi({ langs: ['en'], backups: false }).getRouter();

/** a request to /api/cms<url>; the body as it came (a Buffer) */
const call = async (method: string, url: string, body: string | Buffer = '', headers: Record<string, string> = {}) => {
  const [pathname, query = ''] = url.split('?');
  const raw = Buffer.isBuffer(body) ? body : Buffer.from(body);
  const req: any = {
    method,
    url,
    headers: { host: 'shop.example.com', 'x-forwarded-proto': 'https', ...headers },
    socket: { remoteAddress: '127.0.0.1' },
    locals: { urlWithoutQuery: pathname, query: new URLSearchParams(query), body: raw, json: () => (raw.length ? JSON.parse(raw.toString()) : null) },
  };
  const out: { status: number; text: string } = { status: 0, text: '' };
  const res: any = {
    headersSent: false,
    writableEnded: false,
    destroyed: false,
    setHeader() {},
    getHeader() {},
    writeHead(status: number) {
      out.status = status;
      this.headersSent = true;
    },
    end(b?: unknown) {
      out.text = b ? String(b) : '';
      this.writableEnded = true;
    },
  };
  await asyncLocalStorage.run({ uuid: 't', appName: 'pay-test', lang: 'en', hostPath: {} as any, locals: req.locals, req }, () => router.handleRequest(pathname, req, res));
  return out;
};

/** a local stand-in of a provider's API: what it was sent, and what it answers */
const standIn = async (answer: (req: http.IncomingMessage, body: string) => { status?: number; json: unknown }) => {
  const seen: { url: string; headers: http.IncomingHttpHeaders; body: string }[] = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      seen.push({ url: req.url || '', headers: req.headers, body });
      const a = answer(req, body);
      res.writeHead(a.status || 200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(a.json));
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  return { seen, url: `http://127.0.0.1:${(server.address() as any).port}`, close: () => server.close() };
};

const keyPair = () => crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
/** a payment started in a request (the provider is told the site's address, the payer's address and browser) */
const startIn = <T>(fn: () => Promise<T>, ua = 'Mozilla/5.0 (Macintosh)') =>
  asyncLocalStorage.run({ uuid: 't', appName: 'pay-test', lang: 'en', hostPath: {} as any, locals: {} as any, req: { headers: { host: 'shop.example.com', 'x-forwarded-proto': 'https', 'user-agent': ua, 'x-real-ip': '203.0.113.9' }, socket: { remoteAddress: '127.0.0.1' } } as any }, fn);

test('payments: Stripe, Alipay and WeChat Pay', async (t) => {
  const site = await cmsTestSite({ lupineCms: 1, site: { langs: ['en'] } } as any);
  const env = { ...process.env };
  t.after(() => {
    site.close();
    for (const k of ['CMS_PAYMENT', 'STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET', 'ALIPAY_APP_ID', 'ALIPAY_PRIVATE_KEY', 'ALIPAY_PUBLIC_KEY', 'WECHAT_PAY_MCH_ID', 'WECHAT_PAY_APP_ID', 'WECHAT_PAY_KEY', 'WECHAT_PAY_SERIAL', 'WECHAT_PAY_API_V3_KEY', 'WECHAT_PAY_PUBLIC_KEY', 'WECHAT_PAY_PUBLIC_KEY_ID', 'REVENUECAT_WEBHOOK_AUTH']) {
      if (env[k] === undefined) delete process.env[k];
      else process.env[k] = env[k];
    }
  });
  process.env.CMS_PAYMENT = 'stripe,alipay,wechat';

  await t.test('Stripe Checkout: the session, the signed webhook, the amount', async () => {
    assert.strictEqual(stripeForm({ a: { 0: { b: 1, c: 'x y' } }, d: undefined }).toString(), 'a%5B0%5D%5Bb%5D=1&a%5B0%5D%5Bc%5D=x+y');
    const api = await standIn(() => ({ json: { id: 'cs_test_1', url: 'https://checkout.stripe.com/c/pay/cs_test_1' } }));
    t.after(api.close);
    process.env.STRIPE_SECRET_KEY = 'sk_test_x';
    process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test';
    useStripePayments({ api: api.url });
    const p = await startIn(() => createPayment({ amount: 12.5, currency: 'usd', title: 'Order A1', back: '/o/A1' }));
    assert.deepStrictEqual([p.provider, p.url, p.provider_ref], ['stripe', 'https://checkout.stripe.com/c/pay/cs_test_1', 'cs_test_1']);
    const sent = new URLSearchParams(api.seen[0].body);
    assert.strictEqual(api.seen[0].headers.authorization, 'Bearer sk_test_x');
    assert.deepStrictEqual(
      [sent.get('mode'), sent.get('client_reference_id'), sent.get('line_items[0][price_data][unit_amount]'), sent.get('line_items[0][price_data][currency]'), sent.get('success_url')],
      ['payment', p.token, '1250', 'usd', 'https://shop.example.com/o/A1'],
    );
    // the webhook: signed with the secret, within 5 minutes
    const event = (type: string, extra: object = {}) => JSON.stringify({ type, data: { object: { id: 'cs_test_1', client_reference_id: p.token, payment_status: 'paid', payment_intent: 'pi_1', amount_total: 1250, currency: 'usd', ...extra } } });
    const sign = (body: string, at = Math.floor(Date.now() / 1000), secret = 'whsec_test') => `t=${at},v1=${crypto.createHmac('sha256', secret).update(`${at}.${body}`).digest('hex')}`;
    assert.ok(stripeSignatureOk('{}', sign('{}'), 'whsec_test'));
    assert.ok(!stripeSignatureOk('{}', sign('{}', Math.floor(Date.now() / 1000) - 600), 'whsec_test'), 'too old');
    let body = event('checkout.session.completed');
    assert.strictEqual((await call('POST', '/pay/notify/stripe', body, { 'stripe-signature': sign(body, undefined, 'whsec_other') })).status, 400);
    // another amount than the payment's: refused, still pending
    body = event('checkout.session.completed', { amount_total: 1 });
    assert.strictEqual((await call('POST', '/pay/notify/stripe', body, { 'stripe-signature': sign(body) })).status, 400);
    assert.strictEqual((await getPayment(p.token))!.status, 'pending');
    // other events are answered (Stripe would send them again) and change nothing
    body = JSON.stringify({ type: 'charge.updated', data: { object: {} } });
    assert.strictEqual((await call('POST', '/pay/notify/stripe', body, { 'stripe-signature': sign(body) })).status, 200);
    body = event('checkout.session.completed');
    assert.strictEqual((await call('POST', '/pay/notify/stripe', body, { 'stripe-signature': sign(body) })).status, 200);
    const paid = (await getPayment(p.token))!;
    assert.deepStrictEqual([paid.status, paid.provider_ref], ['paid', 'pi_1']);
    // three digits after the point: Stripe counts 10.25 KWD as 10250
    const kwd = await startIn(() => createPayment({ amount: 10.25, currency: 'KWD', provider: 'stripe' }));
    assert.strictEqual(new URLSearchParams(api.seen[1].body).get('line_items[0][price_data][unit_amount]'), '10250');
    body = JSON.stringify({ type: 'checkout.session.completed', data: { object: { client_reference_id: kwd.token, payment_status: 'paid', amount_total: 10250, currency: 'kwd' } } });
    assert.strictEqual((await call('POST', '/pay/notify/stripe', body, { 'stripe-signature': sign(body) })).status, 200);
    assert.strictEqual((await getPayment(kwd.token))!.status, 'paid');
    // a currency without cents
    const yen = await startIn(() => createPayment({ amount: 500, currency: 'JPY', provider: 'stripe' }));
    assert.strictEqual(new URLSearchParams(api.seen[2].body).get('line_items[0][price_data][unit_amount]'), '500');
    body = JSON.stringify({ type: 'checkout.session.completed', data: { object: { client_reference_id: yen.token, payment_status: 'paid', amount_total: 500, currency: 'jpy' } } });
    assert.strictEqual((await call('POST', '/pay/notify/stripe', body, { 'stripe-signature': sign(body) })).status, 200);
    assert.strictEqual((await getPayment(yen.token))!.status, 'paid');
  });

  await t.test('Alipay: the signed address, the signed call back', async () => {
    const app = keyPair();
    const ali = keyPair();
    process.env.ALIPAY_APP_ID = '2021000000000001';
    // the bare base64 of the key tool, and PEM
    process.env.ALIPAY_PRIVATE_KEY = app.privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64');
    process.env.ALIPAY_PUBLIC_KEY = ali.publicKey.export({ type: 'spki', format: 'pem' }).toString();
    useAlipayPayments();
    await assert.rejects(createPayment({ amount: 1, currency: 'USD', provider: 'alipay' }), /CNY/);
    const p = await startIn(() => createPayment({ amount: 88.8, title: '订单 A2', back: '/o/A2', provider: 'alipay' }), 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)');
    const u = new URL(p.url);
    assert.strictEqual(u.origin + u.pathname, 'https://openapi.alipay.com/gateway.do');
    const params = Object.fromEntries(u.searchParams);
    assert.strictEqual(params.method, 'alipay.trade.wap.pay', 'a phone: wap pay');
    assert.strictEqual(params.notify_url, 'https://shop.example.com/api/cms/pay/notify/alipay');
    assert.deepStrictEqual(JSON.parse(params.biz_content).total_amount, '88.80');
    assert.ok(crypto.verify('RSA-SHA256', Buffer.from(alipaySignText(params, false)), app.publicKey, Buffer.from(params.sign, 'base64')), 'signed with the app key');
    // the call back, signed by Alipay
    const notice = (o: Record<string, string>) => {
      const f: Record<string, string> = { app_id: '2021000000000001', out_trade_no: p.token, trade_no: '2026122122001', total_amount: '88.80', trade_status: 'TRADE_SUCCESS', sign_type: 'RSA2', ...o };
      f.sign = crypto.sign('RSA-SHA256', Buffer.from(alipaySignText(f)), ali.privateKey).toString('base64');
      return new URLSearchParams(f).toString();
    };
    const forged = new URLSearchParams(notice({})).toString().replace('total_amount=88.80', 'total_amount=0.01');
    assert.strictEqual((await call('POST', '/pay/notify/alipay', forged)).status, 400);
    assert.strictEqual((await call('POST', '/pay/notify/alipay', notice({ trade_status: 'WAIT_BUYER_PAY' }))).text, 'success');
    assert.strictEqual((await getPayment(p.token))!.status, 'pending');
    const r = await call('POST', '/pay/notify/alipay', notice({}));
    assert.deepStrictEqual([r.status, r.text], [200, 'success']);
    assert.deepStrictEqual([(await getPayment(p.token))!.status, (await getPayment(p.token))!.provider_ref], ['paid', '2026122122001']);
  });

  await t.test('WeChat Pay v3: the signed request, the code to scan, the encrypted call back', async () => {
    const mch = keyPair();
    const wx = keyPair();
    const v3 = 'abcdefghijklmnopqrstuvwxyz012345';
    process.env.WECHAT_PAY_MCH_ID = '1900000001';
    process.env.WECHAT_PAY_APP_ID = 'wx0000000000000001';
    process.env.WECHAT_PAY_KEY = mch.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
    process.env.WECHAT_PAY_SERIAL = '5157F09EFDC096DE15EBE81A47057A7232F1B8E1';
    process.env.WECHAT_PAY_API_V3_KEY = v3;
    process.env.WECHAT_PAY_PUBLIC_KEY = wx.publicKey.export({ type: 'spki', format: 'pem' }).toString();
    process.env.WECHAT_PAY_PUBLIC_KEY_ID = 'PUB_KEY_ID_0001';
    const api = await standIn((req) => (req.url!.endsWith('/native') ? { json: { code_url: 'weixin://wxpay/bizpayurl?pr=abc123' } } : { json: { h5_url: 'https://wx.tenpay.com/cgi-bin/mmpayweb-bin/checkmweb?prepay_id=wx1' } }));
    t.after(api.close);
    useWechatPayments({ api: api.url });
    // a computer: the code to scan, shown by the server
    const p = await startIn(() => createPayment({ amount: 9.9, title: 'Order A3', back: '/o/A3', provider: 'wechat' }));
    assert.strictEqual(p.url, `/api/cms/pay/qr?t=${p.token}`);
    const sent = api.seen[0];
    const body = JSON.parse(sent.body);
    assert.deepStrictEqual([body.mchid, body.appid, body.out_trade_no, body.amount], ['1900000001', 'wx0000000000000001', p.token, { total: 990, currency: 'CNY' }]);
    // the Authorization header is signed with the merchant key
    const m = /mchid="(\d+)",nonce_str="(\w+)",signature="([^"]+)",timestamp="(\d+)",serial_no="(\w+)"/.exec(String(sent.headers.authorization));
    assert.ok(m, String(sent.headers.authorization));
    assert.ok(crypto.verify('RSA-SHA256', Buffer.from(`POST\n/v3/pay/transactions/native\n${m![4]}\n${m![2]}\n${sent.body}\n`), mch.publicKey, Buffer.from(m![3], 'base64')));
    assert.strictEqual(wechatAuthorization({ method: 'GET', path: '/x', body: '', mchId: '1', serial: 'S', key: mch.privateKey, time: 1, nonce: 'n' }).startsWith('WECHATPAY2-SHA256-RSA2048 mchid="1",nonce_str="n",signature="'), true);
    const qr = await call('GET', `/pay/qr?t=${p.token}`);
    assert.strictEqual(qr.status, 200);
    assert.match(qr.text, /<svg[\s\S]*<path d="M/);
    assert.match(qr.text, /CNY 9\.90/);
    // a phone browser: to WeChat, back to the site after
    const h = await startIn(() => createPayment({ amount: 1, back: '/o/A4', provider: 'wechat' }), 'Mozilla/5.0 (Linux; Android 14) Mobile');
    assert.ok(api.seen[1].url.endsWith('/h5'));
    assert.strictEqual(JSON.parse(api.seen[1].body).scene_info.payer_client_ip, '203.0.113.9');
    assert.strictEqual(h.url, 'https://wx.tenpay.com/cgi-bin/mmpayweb-bin/checkmweb?prepay_id=wx1&redirect_url=https%3A%2F%2Fshop.example.com%2Fo%2FA4');

    // the call back: the resource encrypted with the API v3 key, the call signed by WeChat Pay
    const callBack = (resource: object, o: { key?: crypto.KeyObject; time?: number } = {}) => {
      const nonce = 'abcdefghijkl';
      const cipher = crypto.createCipheriv('aes-256-gcm', Buffer.from(v3), Buffer.from(nonce));
      cipher.setAAD(Buffer.from('transaction'));
      const data = Buffer.concat([cipher.update(JSON.stringify(resource)), cipher.final(), cipher.getAuthTag()]);
      const text = JSON.stringify({ id: 'EV-1', event_type: 'TRANSACTION.SUCCESS', resource_type: 'encrypt-resource', resource: { algorithm: 'AEAD_AES_256_GCM', ciphertext: data.toString('base64'), nonce, associated_data: 'transaction' } });
      const time = String(o.time ?? Math.floor(Date.now() / 1000));
      const signature = crypto.sign('RSA-SHA256', Buffer.from(`${time}\n${nonce}x\n${text}\n`), o.key || wx.privateKey).toString('base64');
      return { text, headers: { 'wechatpay-timestamp': time, 'wechatpay-nonce': nonce + 'x', 'wechatpay-signature': signature, 'wechatpay-serial': 'PUB_KEY_ID_0001' } };
    };
    const paid = { appid: 'wx0000000000000001', mchid: '1900000001', out_trade_no: p.token, transaction_id: '4200000001', trade_state: 'SUCCESS', amount: { total: 990, currency: 'CNY' } };
    let c = callBack(paid, { key: mch.privateKey });
    assert.strictEqual((await call('POST', '/pay/notify/wechat', c.text, c.headers)).status, 400, 'not signed by WeChat Pay');
    c = callBack({ ...paid, amount: { total: 1, currency: 'CNY' } });
    assert.strictEqual((await call('POST', '/pay/notify/wechat', c.text, c.headers)).status, 400, 'another amount');
    assert.deepStrictEqual(JSON.parse((await call('GET', `/pay/status?t=${p.token}`)).text).status, 'pending');
    c = callBack(paid);
    const r = await call('POST', '/pay/notify/wechat', c.text, c.headers);
    assert.deepStrictEqual([r.status, JSON.parse(r.text).code], [200, 'SUCCESS']);
    const st = JSON.parse((await call('GET', `/pay/status?t=${p.token}`)).text);
    assert.deepStrictEqual([st.status, st.back], ['paid', '/o/A3']);
    assert.strictEqual((await getPayment(p.token))!.provider_ref, '4200000001');
    // a provider not in CMS_PAYMENT
    process.env.CMS_PAYMENT = 'stripe';
    assert.strictEqual((await call('POST', '/pay/notify/wechat', c.text, c.headers)).status, 404);
    process.env.CMS_PAYMENT = 'stripe,alipay,wechat';
  });

  await t.test('RevenueCat: roles of members from purchases in the apps', async () => {
    assert.strictEqual(memberIdOf(['$RCAnonymousID:abc', 'm12']), 12);
    assert.deepStrictEqual(rolesOfEvent({ type: 'INITIAL_PURCHASE', entitlement_ids: ['pro', 'admin'] }), { add: ['pro'], remove: [] }, 'never admin by itself');
    assert.deepStrictEqual(rolesOfEvent({ type: 'CANCELLATION', entitlement_ids: ['pro'] }), { add: [], remove: [] }, 'still paid until it ends');
    assert.deepStrictEqual(rolesOfEvent({ type: 'CANCELLATION', cancel_reason: 'CUSTOMER_SUPPORT', entitlement_ids: ['pro'] }), { add: [], remove: ['pro'] }, 'a refund');
    process.env.REVENUECAT_WEBHOOK_AUTH = 'Bearer rc-secret';
    const seen: string[] = [];
    useRevenueCat({ roles: { premium: 'vip' }, onEvent: (e) => void seen.push(e.type) });
    const id = await createMember({ email: 'rc@example.com', name: 'Rc', password: '' });
    const send = (event: object, auth = 'Bearer rc-secret') => call('POST', '/hook/revenuecat', JSON.stringify({ api_version: '1.0', event }), { authorization: auth });
    assert.strictEqual((await send({ type: 'INITIAL_PURCHASE', app_user_id: `m${id}` }, 'Bearer nope')).status, 401);
    let r = await send({ type: 'INITIAL_PURCHASE', app_user_id: `m${id}`, entitlement_ids: ['premium', 'pro'] });
    assert.deepStrictEqual(JSON.parse(r.text).roles, ['member', 'vip', 'pro']);
    r = await send({ type: 'EXPIRATION', app_user_id: `m${id}`, entitlement_ids: ['premium'] });
    assert.deepStrictEqual((await memberById(id))!.roles, ['member', 'pro']);
    // someone who is no member: answered, nothing changes
    r = await send({ type: 'RENEWAL', app_user_id: '$RCAnonymousID:x', entitlement_ids: ['pro'] });
    assert.deepStrictEqual([r.status, JSON.parse(r.text).member], [200, null]);
    // moved to another member
    const id2 = await createMember({ email: 'rc2@example.com', name: 'Rc2', password: '' });
    await send({ type: 'TRANSFER', transferred_from: [`m${id}`], transferred_to: [`m${id2}`], entitlement_ids: ['pro'] });
    assert.deepStrictEqual([(await memberById(id))!.roles, (await memberById(id2))!.roles], [['member'], ['member', 'pro']]);
    assert.deepStrictEqual(seen, ['INITIAL_PURCHASE', 'EXPIRATION', 'RENEWAL', 'TRANSFER']);
    // a purchase of the sandbox gives nothing on a live site
    r = await send({ type: 'INITIAL_PURCHASE', app_user_id: `m${id}`, entitlement_ids: ['premium'], environment: 'SANDBOX' });
    assert.strictEqual(JSON.parse(r.text).ignored, 'sandbox');
    assert.deepStrictEqual((await memberById(id))!.roles, ['member']);
    // moved without a word of the entitlements: the roles that purchases give here
    await send({ type: 'INITIAL_PURCHASE', app_user_id: `m${id}`, entitlement_ids: ['premium'] });
    await send({ type: 'TRANSFER', transferred_from: [`m${id}`], transferred_to: [`m${id2}`] });
    assert.deepStrictEqual([(await memberById(id))!.roles, (await memberById(id2))!.roles], [['member'], ['member', 'pro', 'vip']]);
  });
});
