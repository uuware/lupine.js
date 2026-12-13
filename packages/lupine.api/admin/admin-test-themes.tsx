import { createSignal } from 'lupine.core';
import { CssProps, getCurrentTheme } from 'lupine.web';
import { copyText, Icon } from './ui/admin-ui';

/*
The CSS variables of the themes of the site, one column for each theme: a column is drawn in its own theme
(data-theme), so a color is seen on the background it is made for, and the themes side by side. The copy icon after a
name copies var(--name).
*/

const groups: [string, RegExp][] = [
  ['Text and backgrounds', /^--(primary|secondary|theme-name)/],
  ['Messages', /^--(success|info|warning|error|notice)/],
  ['Controls', /^--(input|button)/],
  ['Menus, header, sidebar', /^--(activatable|menu|menubar|sidebar|header|mobile|ss-)/],
  ['Rows, overlays, scrollbar', /^--(row|cover|scrollbar)/],
  ['Fonts', /^--(font|line-height)/],
  ['Sizes and spaces', /^--(space|border-radius)/],
  ['Layers (z-index)', /^--layer/],
];
const groupOf = (name: string) => groups.find(([, re]) => re.test(name))?.[0] ?? 'Other';

type Kind = 'bg' | 'text' | 'border' | 'shadow' | 'gradient' | 'opacity' | 'font' | 'plain';
const kindOf = (name: string, value: string): Kind => {
  if (/gradient/.test(value) || /-button-bg/.test(name)) return 'gradient';
  if (/shadow/.test(name)) return 'shadow';
  if (/-border$|-border-focus$|-border$/.test(name) || /^\d+px (solid|dashed)/.test(value)) return 'border';
  if (/opacity/.test(name)) return 'opacity';
  if (/^--font-(size|family|weight)|^--line-height/.test(name)) return 'font';
  if (/^--(layer|space|border-radius|theme-name|input-height|input-padding|button-height|button-padding)/.test(name))
    return 'plain';
  if (/(-bg|bg-color|-bg-color\d?|-bg-color-\w+|-mask-bg-color)/.test(name) || /^--(scrollbar|cover-bg)/.test(name))
    return 'bg';
  return 'text';
};

/** how a variable looks, drawn with the variable itself (in the theme of its column) */
const Sample = (p: { name: string; kind: Kind }) => {
  const v = `var(${p.name})`;
  switch (p.kind) {
    case 'bg':
      return (
        <span class='&-swatch' style={{ background: v, color: 'var(--primary-color)' }}>
          Aa
        </span>
      );
    case 'gradient':
      return <span class='&-swatch' style={{ background: v }} />;
    case 'text':
      return (
        <span class='&-text' style={{ color: v }}>
          <span class='&-dot' style={{ background: v }} />
          Aa
        </span>
      );
    case 'border':
      return <span class='&-swatch' style={{ border: v }} />;
    case 'shadow':
      return <span class='&-swatch' style={{ boxShadow: v, background: 'var(--primary-bg-color)' }} />;
    case 'opacity':
      return (
        <span class='&-text' style={{ opacity: v }}>
          Aa
        </span>
      );
    case 'font':
      return (
        <span
          class='&-text'
          style={{
            fontSize: p.name.startsWith('--font-size') ? v : undefined,
            fontFamily: p.name === '--font-family-base' ? v : undefined,
          }}
        >
          Aa
        </span>
      );
    default:
      return null;
  }
};

export const TestThemesPage = () => {
  const { themeName, themes } = getCurrentTheme();
  const names = Object.keys(themes);
  // the current theme first
  const columns = [themeName, ...names.filter((n) => n !== themeName)];
  const vars = Array.from(new Set(names.flatMap((n) => Object.keys(themes[n])))).filter((v) => v.startsWith('--'));
  const [query, setQuery] = createSignal('');
  const [colorsOnly, setColorsOnly] = createSignal(true);

  const shown = () => {
    const q = query().trim().toLowerCase();
    return vars.filter((v) => {
      if (
        q &&
        !v.toLowerCase().includes(q) &&
        !columns.some((t) =>
          String(themes[t][v] ?? '')
            .toLowerCase()
            .includes(q)
        )
      )
        return false;
      if (!colorsOnly()) return true;
      const kind = kindOf(v, String(themes[columns[0]][v] ?? ''));
      return kind !== 'plain' && kind !== 'font';
    });
  };

  const css: CssProps = {
    display: 'flex',
    flexDirection: 'column',
    gap: '12px',
    '.&-bar': { display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' },
    '.&-bar .adm-input': { width: '260px' },
    '.&-table': {
      display: 'grid',
      gridTemplateColumns: `minmax(220px, 1.1fr) repeat(${columns.length}, minmax(200px, 1fr))`,
      border: '1px solid var(--adm-line)',
      borderRadius: '10px',
      overflow: 'hidden',
    },
    '.&-head': { fontSize: '12px', fontWeight: '600', padding: '10px 12px', borderBottom: '1px solid var(--adm-line)' },
    '.&-head.theme': {
      background: 'var(--primary-bg-color)',
      color: 'var(--primary-color)',
      display: 'flex',
      gap: '6px',
      alignItems: 'center',
    },
    '.&-group': {
      gridColumn: '1 / -1',
      padding: '14px 12px 6px',
      fontSize: '12px',
      fontWeight: '700',
      letterSpacing: '0.04em',
      textTransform: 'uppercase',
      color: 'var(--adm-muted)',
      borderBottom: '1px solid var(--adm-line)',
    },
    '.&-name': {
      display: 'flex',
      alignItems: 'center',
      gap: '6px',
      padding: '8px 12px',
      fontFamily: 'var(--adm-mono)',
      fontSize: '12.5px',
      borderBottom: '1px solid var(--adm-line)',
      minWidth: '0',
      overflowWrap: 'anywhere',
    },
    '.&-copy': {
      display: 'inline-flex',
      flexShrink: '0',
      padding: '3px',
      borderRadius: '6px',
      cursor: 'pointer',
      color: 'var(--adm-muted)',
      opacity: '0.7',
    },
    '.&-copy:hover': { opacity: '1', color: 'var(--adm-accent)', background: 'var(--adm-hover)' },
    // a column in its own theme
    '.&-cell': {
      display: 'flex',
      alignItems: 'center',
      gap: '10px',
      padding: '8px 12px',
      background: 'var(--primary-bg-color)',
      color: 'var(--primary-color)',
      borderBottom: '1px solid var(--primary-border-color)',
      borderLeft: '1px solid var(--primary-border-color)',
      minWidth: '0',
    },
    '.&-value': {
      fontFamily: 'var(--adm-mono)',
      fontSize: '11.5px',
      opacity: '0.75',
      overflowWrap: 'anywhere',
      minWidth: '0',
    },
    '.&-swatch': {
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: '0',
      width: '44px',
      height: '28px',
      borderRadius: '6px',
      boxSizing: 'border-box',
      fontSize: '12px',
      fontWeight: '600',
      outline: '1px solid color-mix(in srgb, var(--primary-color) 12%, transparent)',
    },
    '.&-text': {
      display: 'inline-flex',
      alignItems: 'center',
      gap: '6px',
      flexShrink: '0',
      width: '44px',
      fontWeight: '600',
      fontSize: '15px',
    },
    '.&-dot': {
      width: '12px',
      height: '12px',
      borderRadius: '50%',
      flexShrink: '0',
      outline: '1px solid color-mix(in srgb, var(--primary-color) 20%, transparent)',
    },
    '.&-empty': { gridColumn: '1 / -1', padding: '20px', textAlign: 'center', color: 'var(--adm-muted)' },
  };

  return (
    <div css={css}>
      <div class='&-bar'>
        <input
          class='adm-input'
          placeholder='Search a variable or a value'
          onInput={(e: any) => setQuery(e.target.value)}
        />
        <label class='adm-check'>
          <input type='checkbox' checked={colorsOnly()} onChange={(e: any) => setColorsOnly(e.target.checked)} />
          Colors only
        </label>
        <span class='adm-muted adm-small'>
          {() => `${shown().length} of ${vars.length} variables, ${columns.length} themes`}
        </span>
      </div>
      <div class='adm-muted adm-small'>
        Every column is drawn in its own theme. The icon after a name copies <span class='adm-mono'>var(--name)</span>,
        ready for a css object: <span class='adm-mono'>{"color: 'var(--primary-color)'"}</span>.
      </div>
      {() => {
        const list = shown();
        let last = '';
        const rows: any[] = [];
        // in the order of the groups, then of the theme
        const ordered = [...groups.map(([g]) => g), 'Other'].flatMap((g) => list.filter((v) => groupOf(v) === g));
        for (const v of ordered) {
          const g = groupOf(v);
          if (g !== last) {
            rows.push(<div class='&-group'>{g}</div>);
            last = g;
          }
          rows.push(
            <div class='&-name'>
              <span>{v}</span>
              <span class='&-copy' title={`Copy var(${v})`} onClick={() => copyText(`var(${v})`)}>
                <Icon name='copy' size={14} />
              </span>
            </div>
          );
          for (const t of columns) {
            const value = String(themes[t][v] ?? '');
            rows.push(
              <div class='&-cell' data-theme={t}>
                <Sample name={v} kind={kindOf(v, value)} />
                <span class='&-value'>{value || '—'}</span>
              </div>
            );
          }
        }
        return (
          <div class='&-table'>
            <div class='&-head'>Variable</div>
            {columns.map((t) => (
              <div class='&-head theme' data-theme={t}>
                {t}
                {t === themeName && <span class='adm-tag'>current</span>}
              </div>
            ))}
            {rows.length ? rows : <div class='&-empty'>Nothing found</div>}
          </div>
        );
      }}
    </div>
  );
};
