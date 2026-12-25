const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { parseProps, formatAndroidName } = require('./install');

describe('install android device name', () => {
  it('parses getprop output including CRLF line endings', () => {
    const props = parseProps('[ro.product.brand]: [HUAWEI]\r\n[ro.config.marketing_name]: [nova 7 5G]\r\n[ro.product.model]: [JEF-AN00]\r\n');
    assert.equal(props['ro.product.brand'], 'HUAWEI');
    assert.equal(props['ro.config.marketing_name'], 'nova 7 5G');
    assert.equal(props['ro.product.model'], 'JEF-AN00');
  });

  it('formats Huawei brand, marketing name, and model', () => {
    const name = formatAndroidName(
      { 'ro.product.brand': 'HUAWEI', 'ro.product.manufacturer': 'HUAWEI', 'ro.config.marketing_name': 'nova 7 5G', 'ro.product.model': 'JEF-AN00' },
      'JEF-AN00',
      'JEF AN00',
    );
    assert.equal(name, 'HUAWEI nova 7 5G (JEF-AN00)');
  });

  it('does not repeat brand when marketing name already includes it', () => {
    const name = formatAndroidName(
      { 'ro.product.brand': 'Redmi', 'ro.product.manufacturer': 'Xiaomi', 'ro.product.odm.marketname': 'Redmi Note 15', 'ro.product.model': '25080RABDG' },
      '',
      '25080RABDG',
    );
    assert.equal(name, 'Redmi Note 15 (25080RABDG)');
  });

  it('uses global device_name when no marketing prop is set', () => {
    const name = formatAndroidName(
      { 'ro.product.brand': 'samsung', 'ro.product.manufacturer': 'samsung', 'ro.product.model': 'SM-S9210' },
      'Galaxy S24',
      'SM S9210',
    );
    assert.equal(name, 'samsung Galaxy S24 (SM-S9210)');
  });

  it('prefers capitalized manufacturer when same as brand and avoids duplicate model', () => {
    const name = formatAndroidName(
      { 'ro.product.brand': 'google', 'ro.product.manufacturer': 'Google', 'ro.product.model': 'Pixel 8' },
      'null',
      'Pixel 8',
    );
    assert.equal(name, 'Google Pixel 8');
  });
});
