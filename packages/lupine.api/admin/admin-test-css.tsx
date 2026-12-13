import { createSignal } from 'lupine.core';
import { bindAppGlobalStyle, bindGlobalStyle, CssProps, getGlobalStylesId, MediaQueryRange } from 'lupine.web';
import { copyText, Icon } from './ui/admin-ui';

/*
Where the styles of a page go: the typical cases, each with what it is for, the result and its code (to copy). The
demos run the code that is shown (names are given a demo- prefix here only, to keep them apart from the admin's own).
*/

// ---------------------------------------------------------------- 1. the styles of one component
const OwnCss = () => {
  const css: CssProps = {
    padding: '12px 14px',
    borderRadius: '10px',
    border: '1px solid var(--primary-border-color)',
    '.&-title': { fontWeight: '600', marginBottom: '4px' },
    '.&-text': { color: 'var(--secondary-color)', fontSize: '13px' },
    '&:hover': { borderColor: 'var(--primary-accent-color)' },
  };
  return (
    <div css={css}>
      <div class='&-title'>A card</div>
      <div class='&-text'>Its styles are its own: &-title can't clash with another component's.</div>
    </div>
  );
};
const ownCode = `const Note = () => {
  const css: CssProps = {
    padding: '12px 14px',
    borderRadius: '10px',
    border: '1px solid var(--primary-border-color)',
    '.&-title': { fontWeight: '600', marginBottom: '4px' },
    '.&-text': { color: 'var(--secondary-color)', fontSize: '13px' },
    '&:hover': { borderColor: 'var(--primary-accent-color)' },
  };
  return (
    <div css={css}>
      <div class='&-title'>A card</div>
      <div class='&-text'>...</div>
    </div>
  );
};`;

// ---------------------------------------------------------------- 2. parts of a component share its styles
const Avatar = (p: { name: string }) => <span class='&-avatar'>{p.name[0]}</span>;
const Person = (p: { name: string; role: string }) => (
  <div class='&-person'>
    <Avatar name={p.name} />
    <div>
      <div class='&-name'>{p.name}</div>
      <div class='&-role'>{p.role}</div>
    </div>
  </div>
);
const Team = () => {
  const css: CssProps = {
    display: 'flex',
    gap: '16px',
    flexWrap: 'wrap',
    '.&-person': { display: 'flex', gap: '10px', alignItems: 'center' },
    '.&-avatar': {
      width: '34px',
      height: '34px',
      borderRadius: '50%',
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      background: 'var(--primary-accent-color)',
      color: '#fff',
      fontWeight: '600',
    },
    '.&-name': { fontWeight: '600' },
    '.&-role': { fontSize: '12px', color: 'var(--secondary-color)' },
  };
  return (
    <div css={css}>
      <Person name='Ada' role='Design' />
      <Person name='Lin' role='Server' />
    </div>
  );
};
const partsCode = `// Avatar and Person have no css: their & is the one of the nearest css above them (Team's)
const Avatar = (p: { name: string }) => <span class='&-avatar'>{p.name[0]}</span>;
const Person = (p: { name: string; role: string }) => (
  <div class='&-person'>
    <Avatar name={p.name} />
    <div>
      <div class='&-name'>{p.name}</div>
      <div class='&-role'>{p.role}</div>
    </div>
  </div>
);
const Team = () => {
  const css: CssProps = {
    display: 'flex', gap: '16px',
    '.&-person': { display: 'flex', gap: '10px', alignItems: 'center' },
    '.&-avatar': { width: '34px', height: '34px', borderRadius: '50%', background: 'var(--primary-accent-color)', color: '#fff' },
    '.&-name': { fontWeight: '600' },
    '.&-role': { fontSize: '12px', color: 'var(--secondary-color)' },
  };
  return (
    <div css={css}>
      <Person name='Ada' role='Design' />
      <Person name='Lin' role='Server' />
    </div>
  );
};`;

// ---------------------------------------------------------------- 3. a component shown many times
const tagCss: CssProps = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: '4px',
  padding: '2px 10px',
  borderRadius: '12px',
  fontSize: '12px',
  background: 'color-mix(in srgb, var(--primary-accent-color) 14%, transparent)',
  color: 'var(--primary-accent-color)',
  '.&-x': { cursor: 'pointer', opacity: '0.6' },
};
const Tag = (p: { text: string; css?: CssProps }) => {
  const id = getGlobalStylesId(tagCss);
  bindGlobalStyle(id, tagCss);
  return (
    <span css={p.css ? [id, p.css] : id}>
      {p.text}
      <span class='&-x'>×</span>
    </span>
  );
};
const Tags = () => (
  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
    {['css', 'html', 'signals', 'ssr', 'themes', 'native'].map((t) => (
      <Tag text={t} />
    ))}
    <Tag
      text='this one is red'
      css={{ color: 'var(--error-color)', background: 'color-mix(in srgb, var(--error-color) 14%, transparent)' }}
    />
  </div>
);
const tagCode = `// one style sheet for all the tags (with css={...} each tag would have its own)
const tagCss: CssProps = {
  display: 'inline-flex', padding: '2px 10px', borderRadius: '12px', fontSize: '12px',
  background: 'color-mix(in srgb, var(--primary-accent-color) 14%, transparent)',
  color: 'var(--primary-accent-color)',
  '.&-x': { cursor: 'pointer', opacity: '0.6' },
};
export const Tag = (p: { text: string; css?: CssProps }) => {
  const id = getGlobalStylesId(tagCss);
  bindGlobalStyle(id, tagCss);
  // css: styles of this one tag, which win
  return (
    <span css={p.css ? [id, p.css] : id}>
      {p.text}
      <span class='&-x'>×</span>
    </span>
  );
};

<Tag text='css' />
<Tag text='this one is red' css={{ color: 'var(--error-color)' }} />`;

// ---------------------------------------------------------------- 4. classes of the whole app
// at the top of a module (or in index.tsx): once for the app, also when the server renders the page
bindAppGlobalStyle(
  'demo-app-css',
  {
    '.demo-muted': { color: 'var(--secondary-color)', fontSize: '13px' },
    '.demo-badge': {
      display: 'inline-block',
      padding: '0 8px',
      borderRadius: '8px',
      fontSize: '12px',
      lineHeight: '20px',
      background: 'var(--success-color)',
      color: '#fff',
    },
    '.demo-row': { display: 'flex', gap: '8px', alignItems: 'center' },
  },
  false,
  true
);
const AppClasses = () => (
  <div class='demo-row'>
    <span class='demo-badge'>new</span>
    <span class='demo-muted'>The same class names on every page, without an import.</span>
  </div>
);
const appCode = `// app-css.ts, imported once by index.tsx: at the top of the module, not in a component
bindAppGlobalStyle(
  'app-css',
  {
    '.app-muted': { color: 'var(--secondary-color)', fontSize: '13px' },
    '.app-badge': { padding: '0 8px', borderRadius: '8px', background: 'var(--success-color)', color: '#fff' },
    '.app-row': { display: 'flex', gap: '8px', alignItems: 'center' },
  },
  false,
  true // no class above them: plain .app-muted (top level selectors can't have &)
);

// any page
<div class='app-row'>
  <span class='app-badge'>new</span>
  <span class='app-muted'>...</span>
</div>`;

// ---------------------------------------------------------------- 5. the colors of the theme
const ThemeColors = () => {
  const css: CssProps = {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
    gap: '8px',
    '.&-box': { padding: '10px 12px', borderRadius: '8px', fontSize: '13px' },
    '.&-page': {
      background: 'var(--primary-bg-color)',
      color: 'var(--primary-color)',
      border: '1px solid var(--primary-border-color)',
    },
    '.&-panel': { background: 'var(--secondary-bg-color)', color: 'var(--secondary-color)' },
    '.&-accent': { background: 'var(--primary-accent-color)', color: '#fff' },
    '.&-error': { color: 'var(--error-color)', border: '1px solid var(--error-color)' },
  };
  return (
    <div css={css}>
      <div class='&-box &-page'>--primary-bg-color</div>
      <div class='&-box &-panel'>--secondary-bg-color</div>
      <div class='&-box &-accent'>--primary-accent-color</div>
      <div class='&-box &-error'>--error-color</div>
    </div>
  );
};
const themeCode = `// colors from the theme: they follow light and dark (and every theme of the site) without a change
const css: CssProps = {
  '.&-page': { background: 'var(--primary-bg-color)', color: 'var(--primary-color)', border: '1px solid var(--primary-border-color)' },
  '.&-panel': { background: 'var(--secondary-bg-color)', color: 'var(--secondary-color)' },
  '.&-accent': { background: 'var(--primary-accent-color)', color: '#fff' },
  '.&-error': { color: 'var(--error-color)', border: '1px solid var(--error-color)' },
};
// all the variables: Test > Test Themes (the copy icon after a name)`;

// ---------------------------------------------------------------- 6. styles that change
const Changing = () => {
  const [on, setOn] = createSignal(false);
  const [size, setSize] = createSignal(14);
  const css: CssProps = {
    display: 'flex',
    gap: '12px',
    alignItems: 'center',
    flexWrap: 'wrap',
    '.&-switch': {
      padding: '4px 12px',
      borderRadius: '14px',
      cursor: 'pointer',
      border: '1px solid var(--primary-border-color)',
      userSelect: 'none',
    },
    '.&-switch.on': {
      background: 'var(--primary-accent-color)',
      borderColor: 'var(--primary-accent-color)',
      color: '#fff',
    },
  };
  return (
    <div css={css}>
      <span class={() => (on() ? '&-switch on' : '&-switch')} onClick={() => setOn(!on())}>
        {() => (on() ? 'On' : 'Off')}
      </span>
      <input
        type='range'
        min='10'
        max='28'
        value={String(size())}
        onInput={(e: any) => setSize(Number(e.target.value))}
      />
      <span style={() => ({ fontSize: size() + 'px' })}>{() => `${size()}px`}</span>
    </div>
  );
};
const changingCode = `// css is made once: a style that changes is a class (class={() => ...}) or a style (style={() => ...})
const [on, setOn] = createSignal(false);
const [size, setSize] = createSignal(14);
const css: CssProps = {
  '.&-switch': { padding: '4px 12px', borderRadius: '14px', border: '1px solid var(--primary-border-color)' },
  '.&-switch.on': { background: 'var(--primary-accent-color)', color: '#fff' },
};
<div css={css}>
  <span class={() => (on() ? '&-switch on' : '&-switch')} onClick={() => setOn(!on())}>...</span>
  <span style={() => ({ fontSize: size() + 'px' })}>...</span>
</div>`;

// ---------------------------------------------------------------- 7. wide and narrow
const Responsive = () => {
  const css: CssProps = {
    display: 'flex',
    gap: '10px',
    '.&-side': {
      width: '140px',
      flexShrink: '0',
      padding: '10px',
      borderRadius: '8px',
      background: 'var(--secondary-bg-color)',
    },
    '.&-main': { flex: '1', padding: '10px', borderRadius: '8px', border: '1px dashed var(--primary-border-color)' },
    [MediaQueryRange.TabletBelow]: {
      flexDirection: 'column',
      '.&-side': { width: 'auto' },
    },
  };
  return (
    <div css={css}>
      <div class='&-side'>Side</div>
      <div class='&-main'>Main: narrow the window below 992px and Side goes on top.</div>
    </div>
  );
};
const responsiveCode = `// @media in the css object: the same breakpoints as the native apps (media())
const css: CssProps = {
  display: 'flex',
  '.&-side': { width: '140px' },
  '.&-main': { flex: '1' },
  [MediaQueryRange.TabletBelow]: {  // @media only screen and (max-width: 991px)
    flexDirection: 'column',
    '.&-side': { width: 'auto' },
  },
};`;

// ---------------------------------------------------------------- the page
const cases: { id: string; title: string; when: string; Demo: () => any; code: string }[] = [
  {
    id: 'own',
    title: '1. The styles of one component',
    when: 'Most components: the css prop, with & for class names of its own.',
    Demo: OwnCss,
    code: ownCode,
  },
  {
    id: 'parts',
    title: '2. Parts of a component share its styles',
    when: 'A component made of small functions (in one file): one css at the top, & in the parts.',
    Demo: Team,
    code: partsCode,
  },
  {
    id: 'many',
    title: '3. A component shown many times',
    when: 'Items of lists, tags, cells: one style sheet for all of them (bindGlobalStyle), and styles of one passed in.',
    Demo: Tags,
    code: tagCode,
  },
  {
    id: 'app',
    title: '4. Classes of the whole app',
    when: 'A few class names used on many pages (layout helpers, text styles): bindAppGlobalStyle once.',
    Demo: AppClasses,
    code: appCode,
  },
  {
    id: 'theme',
    title: '5. The colors of the theme',
    when: 'Every color: a CSS variable of the theme, never a fixed color (light and dark).',
    Demo: ThemeColors,
    code: themeCode,
  },
  {
    id: 'changing',
    title: '6. Styles that change',
    when: 'A state (selected, open, a size): class={() => ...} or style={() => ...}.',
    Demo: Changing,
    code: changingCode,
  },
  {
    id: 'responsive',
    title: '7. Wide and narrow',
    when: 'Another layout for phones or tablets: MediaQueryRange in the css object.',
    Demo: Responsive,
    code: responsiveCode,
  },
];

const guide: [string, string, string][] = [
  ['One component', 'css={...} and &-name', '1'],
  ['Its parts (functions in the same file)', 'no css of their own: & of the parent', '2'],
  ['Shown many times', 'getGlobalStylesId + bindGlobalStyle', '3'],
  ['The whole app', 'bindAppGlobalStyle at the top of a module', '4'],
  ['Colors', 'var(--primary-color) ... of the theme', '5'],
  ['Changes with a signal', 'class={() => ...}, style={() => ...}', '6'],
  ['Phones and tablets', '[MediaQueryRange.MobileBelow]: {...}', '7'],
];

export const TestCssComponent = () => {
  const css: CssProps = {
    display: 'flex',
    flexDirection: 'column',
    gap: '16px',
    maxWidth: '1400px',
    '.&-guide': { borderCollapse: 'collapse', fontSize: '13px' },
    '.&-guide td': { padding: '7px 10px', borderBottom: '1px solid var(--adm-line)', verticalAlign: 'top' },
    '.&-guide td:first-child': { fontWeight: '600', whiteSpace: 'nowrap' },
    '.&-guide .adm-mono': { fontSize: '12.5px' },
    '.&-guide a': { color: 'var(--adm-link)', cursor: 'pointer' },
    '.&-case': { display: 'flex', flexDirection: 'column', gap: '10px', scrollMarginTop: '12px' },
    '.&-when': { color: 'var(--adm-muted)', margin: '0' },
    // the result and its code side by side, one above the other when narrow
    '.&-body': {
      display: 'grid',
      gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1.25fr)',
      gap: '12px',
      alignItems: 'start',
    },
    [MediaQueryRange.TabletBelow]: { '.&-body': { gridTemplateColumns: 'minmax(0, 1fr)' } },
    '.&-demo': {
      padding: '16px',
      borderRadius: '10px',
      border: '1px dashed var(--adm-line)',
      background: 'var(--primary-bg-color)',
    },
    '.&-code': { position: 'relative' },
    '.&-code pre': {
      margin: '0',
      padding: '12px 14px',
      borderRadius: '10px',
      overflow: 'auto',
      background: 'var(--adm-back)',
      border: '1px solid var(--adm-line)',
      font: '12px/1.5 var(--adm-mono)',
      whiteSpace: 'pre',
    },
    '.&-copy': {
      position: 'absolute',
      top: '8px',
      right: '8px',
      display: 'inline-flex',
      gap: '4px',
      alignItems: 'center',
      padding: '3px 8px',
      borderRadius: '6px',
      fontSize: '12px',
      cursor: 'pointer',
      color: 'var(--adm-muted)',
      background: 'var(--primary-bg-color)',
      border: '1px solid var(--adm-line)',
    },
    '.&-copy:hover': { color: 'var(--adm-accent)' },
    '.&-imports': { fontSize: '12px' },
  };
  const scrollTo = (id: string) =>
    document.getElementById(`css-case-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  return (
    <div css={css}>
      <section class='adm-card'>
        <div class='adm-card-head'>
          <h2 class='adm-card-title'>Where do the styles go?</h2>
        </div>
        <table class='&-guide'>
          {guide.map(([what, how, n]) => (
            <tr>
              <td>{what}</td>
              <td class='adm-mono'>{how}</td>
              <td>
                <a onClick={() => scrollTo(cases[Number(n) - 1].id)}>{`example ${n}`}</a>
              </td>
            </tr>
          ))}
        </table>
        <p class='adm-muted adm-small &-imports'>
          All from lupine.web:{' '}
          <span class='adm-mono'>
            import {'{'} bindAppGlobalStyle, bindGlobalStyle, CssProps, getGlobalStylesId, MediaQueryRange {'}'} from
            'lupine.web';
          </span>
        </p>
      </section>
      {cases.map((c) => (
        <section class='adm-card &-case' id={`css-case-${c.id}`}>
          <h2 class='adm-card-title'>{c.title}</h2>
          <p class='&-when'>{c.when}</p>
          <div class='&-body'>
            <div class='&-demo'>
              <c.Demo />
            </div>
            <div class='&-code'>
              <pre>{c.code}</pre>
              <span class='&-copy' title='Copy the code' onClick={() => copyText(c.code)}>
                <Icon name='copy' size={13} />
                Copy
              </span>
            </div>
          </div>
        </section>
      ))}
    </div>
  );
};
