import { CssProps, getCurrentTheme, updateTheme } from 'lupine.web';
import { PressMenu, PressSvg } from './press-menu';
import { LangSwitcher } from './lang-switcher';
import githubIcon from '../styles/github.svg';
import themeIcon from '../styles/theme.svg';
import { pressProcessUrl } from '../services';

export type PageHeaderProps = {
  title: string;
  nav: any[];
  langs: any[];
  currentLang: string;
  github?: {
    url: string;
    title: string;
  };
};
export const PageHeader = (props: PageHeaderProps) => {
  const css: CssProps = {
    width: '100%',
    display: 'flex',
    alignItems: 'center',
    padding: '0.75rem 2rem',
    justifyContent: 'space-between',
    '.press-navbar-left': {
      display: 'flex',
      alignItems: 'center',
      '.title': {
        fontWeight: 'bold',
        fontSize: '1.2rem',
        marginRight: '1rem',
      },
      '.nav': {
        display: 'flex',
        gap: '1rem',
      },
    },
    '.press-navbar-right': {
      display: 'flex',
      alignItems: 'center',
      gap: '1.25rem',
      '.navbar-item': {
        display: 'flex',
        alignItems: 'center',
        textDecoration: 'none',
        transition: 'color 0.2s',
        '&:hover': { color: 'var(--press-brand-color)' },
      },
    },
  };
  return (
    <header css={css} class='press-navbar'>
      <div class='press-navbar-left'>
        <div class='title'>
          <a href={pressProcessUrl('/' + props.currentLang)}>{props.title}</a>
        </div>
        <nav class='nav'>
          {props.nav.map((item: any) => (
            <a href={pressProcessUrl(item.link)} target={item.target}>
              {item.text}
            </a>
          ))}
        </nav>
      </div>
      <div class='press-navbar-right'>
        {props.langs.length > 1 && (
          <LangSwitcher className='navbar-item' currentLang={props.currentLang} langs={props.langs || []} />
        )}
        <PressMenu
          className='navbar-item'
          title='Theme'
          icon={themeIcon}
          items={Object.keys(getCurrentTheme().themes).map((name) => ({ text: name }))}
          selected={getCurrentTheme().themeName}
          onSelect={(item) => updateTheme(item.text)}
        />
        {props.github && props.github.url && (
          <a
            href={props.github.url}
            target='_blank'
            rel='noopener noreferrer'
            class='navbar-item'
            title={props.github.title}
          >
            <PressSvg svg={githubIcon} />
          </a>
        )}
      </div>
    </header>
  );
};
