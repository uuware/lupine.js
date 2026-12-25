/** @jsxImportSource lupine.native.core */
// Blocks of the native apps: PackPreview (a switch and the preview code of the app: with it the app takes the previews
// of its pack, released in App packs of the designer as previews; off: the release again). Nothing on the web (pages
// there are always the published ones); the designer's canvas shows how it looks.

import { Child, createSignal, Platform, Switch, Text, untrack, View } from 'lupine.native.core';
import { Button, col, TextField } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';
import { defineBlock } from './registry';
import { cmsText, L } from '../shared/i18n';
import { packPreview, setPackPreview } from '../render/pack-update';
import type { BlockArgs } from '../render/args';

/** the codes of the site: 6 to 20 letters and digits (4 digits: set before 1.2) */
const CODE = /^(\d{4}|[A-Za-z0-9]{6,20})$/;
const say = (b: BlockArgs, key: string, english: string, params?: { [name: string]: unknown }) => cmsText(key, english, b.ctx.lang, params);

defineBlock({
  type: 'PackPreview',
  label: L('blocks.packPreview', 'Preview of the content'),
  category: 'form',
  icon: icons.eye,
  fields: [
    { name: 'title', type: 'text', label: L('blocks.title', 'Title'), default: '' },
    { name: 'hint', type: 'text', label: L('blocks.packPreviewHint', 'Hint'), default: '' },
  ],
  defaults: { style: { base: { paddingVertical: 12, paddingHorizontal: 16, gap: 8 } } },
  render: (b) => <PackPreviewView b={b} />,
});

const PackPreviewView = (p: { b: BlockArgs }): Child => {
  const b = p.b;
  const editing = !!b.ctx.editing;
  if (Platform.OS === 'web' && !editing) return null;
  const t = b.testID || 'pack-preview';
  const first = untrack(packPreview);
  const [on, setOn] = createSignal(!!first.code);
  const [code, setCode] = createSignal(first.code);
  const [busy, setBusy] = createSignal(false);
  const apply = async (c: string) => {
    if (editing) return;
    setBusy(true);
    try {
      await setPackPreview(c);
    } finally {
      setBusy(false);
    }
  };
  const status = () => {
    const s = packPreview();
    if (!on()) return say(b, 'pack.previewOff', 'Off: the released content.');
    if (!s.code) return say(b, 'pack.previewEnter', 'Enter the code from the site, then Apply.');
    if (busy()) return say(b, 'pack.previewAsking', 'Asking the server…');
    if (s.ok === false) return say(b, 'pack.previewWrong', 'The code is not right.');
    if (s.version) return say(b, 'pack.previewOn', 'Preview {version} in use.', { version: s.version });
    if (s.ok) return say(b, 'pack.previewNone', 'The code is right: no preview now.');
    return '';
  };
  return (
    <View style={b.style} testID={t}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 16, color: col('text') }}>{() => String(b.get('title') || '') || say(b, 'pack.previewTitle', 'Preview of new content')}</Text>
          <Text style={{ fontSize: 12, color: col('textTertiary') }}>
            {() => String(b.get('hint') || '') || say(b, 'pack.previewHint', 'For testers: content not released yet, with the code from the site.')}
          </Text>
        </View>
        <Switch
          value={on}
          testID={`${t}-switch`}
          onValueChange={(v) => {
            setOn(v);
            if (!v) void apply('');
            else if (CODE.test(code())) void apply(code());
          }}
        />
      </View>
      {() =>
        on() ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <TextField
              value={code}
              onChangeText={(v: string) => setCode(v.replace(/[^A-Za-z0-9]/g, '').slice(0, 20))}
              maxLength={20}
              placeholder={say(b, 'pack.previewCode', 'Code')}
              containerStyle={{ flex: 1 }}
              testID={`${t}-code`}
            />
            <Button title={say(b, 'pack.previewApply', 'Apply')} disabled={() => busy() || !CODE.test(code())} onPress={() => void apply(code())} testID={`${t}-apply`} />
          </View>
        ) : null
      }
      <Text style={{ fontSize: 13, color: col('textSecondary') }} testID={`${t}-status`}>
        {status}
      </Text>
    </View>
  );
};
