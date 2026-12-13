import { createSignal, View } from 'lupine.native.core';
import * as icons from 'lupine.core/icons';
import { col, FileTypeIcon, fileTypeOf, IconTile, Marker, MarkerStatus, T } from '../../index';
import type { Example } from '../types';

const row = { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 14 } as const;
const names = ['report.pdf', 'notes.docx', 'budget.xlsx', 'slides.pptx', 'photo.jpg', 'design.fig', 'movie.mp4', 'song.mp3', 'backup.zip', 'app.tsx', 'data.json', 'readme.md', 'setup.exe', 'unknown.xyz'];

const FileTypes = () => (
  <>
    <T kind='caption'>soft (default): the extension on a band</T>
    <View style={row}>
      {names.map((n, i) => (
        <View style={{ alignItems: 'center', gap: 4 }}>
          <FileTypeIcon testID={`ft-${i}`} name={n} />
          <T kind='caption' style={{ fontSize: 10 }}>{fileTypeOf(n).kind}</T>
        </View>
      ))}
    </View>
    <T kind='caption'>solid, outline, mono</T>
    <View style={row}>
      {['report.pdf', 'budget.xlsx', 'app.ts', 'song.mp3'].map((n) => <FileTypeIcon name={n} variant='solid' />)}
      {['report.pdf', 'budget.xlsx', 'app.ts', 'song.mp3'].map((n) => <FileTypeIcon name={n} variant='outline' />)}
      {['report.pdf', 'budget.xlsx'].map((n) => <FileTypeIcon name={n} variant='mono' />)}
    </View>
    <T kind='caption'>sizes; label=false: the icon of its kind; a MIME type, an address, a folder</T>
    <View style={row}>
      <FileTypeIcon name='a.pdf' size='small' />
      <FileTypeIcon name='a.pdf' size='medium' />
      <FileTypeIcon name='a.pdf' size='large' />
      <FileTypeIcon name='a.pdf' size='xlarge' />
      <FileTypeIcon testID='ft-glyph' name='photo.png' size='large' label={false} />
      <FileTypeIcon name='video/mp4' size='large' label={false} variant='solid' />
      <FileTypeIcon testID='ft-url' name='https://example.com/files/sheet.csv?download=1' size='large' />
      <FileTypeIcon name='projects/' size='large' />
    </View>
  </>
);

const Tiles = () => (
  <>
    <T kind='caption'>soft (default), solid, outline, gradient</T>
    <View style={row}>
      <IconTile testID='tile-soft' icon={icons.rocket} />
      <IconTile icon={icons.shield} tone='success' variant='solid' />
      <IconTile icon={icons.bell} tone='warning' variant='outline' />
      <IconTile icon={icons.zap} tone='#7048e8' variant='gradient' />
      <IconTile icon={icons.heart} tone='error' />
    </View>
    <T kind='caption'>sizes and shapes</T>
    <View style={row}>
      <IconTile icon={icons.star} size='small' />
      <IconTile icon={icons.star} size='medium' shape='circle' tone='info' />
      <IconTile icon={icons.star} size='large' shape='square' tone='success' variant='solid' />
      <IconTile testID='tile-xl' icon={icons.star} size='xlarge' variant='gradient' tone='#e8590c' />
    </View>
    <T kind='caption'>in a row of a list</T>
    {[
      { icon: icons.creditCard, tone: 'primary', title: 'Payments', text: '3 new this week' },
      { icon: icons.users, tone: 'success', title: 'Team', text: '12 people' },
      { icon: icons.triangleAlert, tone: 'warning', title: 'Alerts', text: '2 need a look' },
    ].map((r) => (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 }}>
        <IconTile icon={r.icon} tone={r.tone} size='small' />
        <View style={{ flex: 1 }}>
          <T>{r.title}</T>
          <T kind='caption'>{r.text}</T>
        </View>
      </View>
    ))}
  </>
);

const Markers = () => {
  const [step, setStep] = createSignal<MarkerStatus>('running');
  return (
    <>
      <Marker kind='divider' text='Run started' meta='10:42' />
      <Marker testID='mk-1' status='success' text='Read 3 files' meta='0.4 s' />
      <Marker status='info' text='Plan: change the date picker' />
      <Marker testID='mk-step' status={step} text={() => (step() === 'running' ? 'Running the tests…' : step() === 'success' ? 'Tests passed' : 'Tests failed')} meta='12 s' onPress={() => setStep(step() === 'running' ? 'success' : step() === 'success' ? 'error' : 'running')} />
      <Marker status='warning' text='2 warnings of the linter' />
      <Marker status='pending' text='Deploy (waiting)' />
      <Marker icon={icons.gitBranch} text='On the branch feature/date' />
      <Marker kind='divider' status='success' text='Done' />
      <Marker kind='divider' text='Yesterday' style={{ marginTop: 8 }} />
      <T kind='caption' style={{ color: col('textTertiary') }}>Press the line of the tests: running, passed, failed.</T>
    </>
  );
};

export const displayFiles: Example[] = [
  {
    id: 'filetype', title: 'FileTypeIcon, fileTypeOf', render: FileTypes,
    test: async (t) => {
      t.check('fileTypeOf: pdf', fileTypeOf('report.PDF').kind, 'pdf');
      t.check('fileTypeOf: brand color of ts', fileTypeOf('a/b/app.ts').color, '#3178c6');
      t.check('fileTypeOf: an address', fileTypeOf('https://x.org/a/sheet.csv?x=1#y').ext, 'csv');
      t.check('fileTypeOf: a MIME type', fileTypeOf('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').kind, 'spreadsheet');
      t.check('fileTypeOf: image/png', fileTypeOf('image/png').ext, 'png');
      t.check('fileTypeOf: a folder', fileTypeOf('projects/').kind, 'folder');
      t.check('fileTypeOf: unknown', fileTypeOf('x.qqq').kind, 'other');
      t.check('FileTypeIcon: the extension', t.text('ft-0-ext'), 'PDF');
      t.check('FileTypeIcon: 4 letters at most', t.text('ft-1-ext'), 'DOCX');
      t.check('FileTypeIcon: of an address', t.text('ft-url-ext'), 'CSV');
      t.check('FileTypeIcon: label=false has none', t.exists('ft-glyph-ext'), false);
      t.check('FileTypeIcon: 36 high', Math.round(Number(t.act('ft-0', 'height'))), 36);
      await t.shot('display-filetype');
    },
  },
  {
    id: 'icontile', title: 'IconTile', render: Tiles,
    test: async (t) => {
      t.check('IconTile: 44', Math.round(Number(t.act('tile-soft', 'width'))), 44);
      t.check('IconTile: xlarge 72', Math.round(Number(t.act('tile-xl', 'height'))), 72);
      await t.shot('display-icontile');
    },
  },
  {
    id: 'marker', title: 'Marker (log lines, labeled divider)', render: Markers,
    test: async (t) => {
      t.check('Marker: text', t.text('mk-1-text'), 'Read 3 files');
      t.check('Marker: meta', t.text('mk-1-meta'), '0.4 s');
      t.check('Marker: running', t.text('mk-step-text'), 'Running the tests…');
      await t.click('mk-step', 150);
      t.check('Marker: a status signal', t.text('mk-step-text'), 'Tests passed');
      await t.shot('display-marker');
      await t.click('mk-step', 100);
      await t.click('mk-step', 100);
    },
  },
];
