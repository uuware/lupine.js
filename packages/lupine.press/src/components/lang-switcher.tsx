import { initializePage } from 'lupine.web';
import { PressMenu } from './press-menu';
import langIcon from '../styles/lang.svg';
import { getPressSubDir } from '../services';

export const LangSwitcher = (props: { className?: string; currentLang: string; langs: any[] }) => {
  const langs = props.langs || [];
  const currentLabel = langs.find((l) => l.id === props.currentLang)?.text || 'Language';

  const handleSelected = (text: string) => {
    const lang = langs.find((l) => l.text === text);
    if (lang && lang.id !== props.currentLang) {
      let newPath = window.location.pathname;
      const subDir = getPressSubDir();
      if (subDir && newPath.startsWith(subDir)) {
        newPath = newPath.substring(subDir.length);
      }

      const langIds = langs.map((l) => l.id).join('|');
      const langRegex = new RegExp(`^/(${langIds})(\\/|$)`);
      if (langRegex.test(newPath)) {
        newPath = newPath.replace(langRegex, `/${lang.id}$2`);
      } else {
        newPath = `/${lang.id}${newPath === '/' ? '/' : newPath}`;
      }
      newPath = `${subDir}${newPath}`;
      initializePage(newPath);
    }
  };

  return (
    <div class={['lang-switcher', props.className].join(' ')}>
      <PressMenu
        items={langs.map((l) => ({ text: l.text }))}
        selected={currentLabel}
        title={currentLabel}
        icon={langIcon}
        onSelect={(item) => handleSelected(item.text)}
        align='right'
      />
    </div>
  );
};
