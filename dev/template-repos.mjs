// node dev/template-repos.mjs: the own files of the repositories of the templates (dev/github/<template>, each a git
// repository of its own, made with git init): package.json, .env-sample, env files, .gitignore, tsconfig.json,
// AI_CONTEXT.md, README.md, LICENSE. Run after dev/cp-temps.js (which copies the app, the server and the skill there).
// The pictures in the README come from dev/screenshots.js; they stay when the README is written again.
import fs from 'node:fs';
import path from 'node:path';

const root = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const common = `${root}/packages/create-lupine/templates/common`;
const version = (p) => `^${JSON.parse(fs.readFileSync(`${root}/packages/${p}/package.json`, 'utf8')).version}`;

const repos = {
  'lupine-template-cv-starter': {
    press: true,
    title: 'A CV written in Markdown: a web site, and an app for iOS, Android, macOS and Windows',
    create: 'my-cv',
    choose: 'cv-starter',
    demo: true,
    more: 'Write your CV in `apps/lupine-template-cv-starter/app/markdown` (`en`, `zh`; the first page is `<lang>/index.md`, its `sidebar` lists the other parts).',
  },
  'lupine-template-doc-starter': {
    press: true,
    title: 'A documentation site from Markdown files: a web site, and an app for iOS, Android, macOS and Windows',
    create: 'my-docs',
    choose: 'doc-starter',
    demo: true,
    more: 'The pages are in `apps/lupine-template-doc-starter/app/markdown`: `index.md` lists the languages, `<lang>/index.md` has the title, the navigation, the sidebar and the home page.',
  },
  'lupine-template-responsive-starter': {
    title: 'An app with tabs or a side menu for the web, iOS, Android, macOS and Windows: notes kept on the device, finance, tools, settings',
    create: 'my-app',
    choose: 'responsive-starter-tabs or responsive-starter-sidemenu',
    demo: true,
    more: 'The app is in `apps/lupine-template-responsive-starter/app/src`; `DEFAULT_LAYOUT` in `app.tsx` chooses tabs or a side menu.',
  },
  'lupine-template-fullstack-starter': {
    title: 'An app with accounts for the web, iOS, Android, macOS and Windows, its API with a database, and an admin site',
    create: 'my-site',
    choose: 'fullstack-starter',
    demo: true,
    mobile: true,
    more: 'Read `apps/lupine-template-fullstack-starter/README.md` for the first start (the keys of `.env`, the tables of the database) and where each part is.',
  },
  'lupine-template-fullstack-note': {
    title: 'An app with sign-in and notes kept on the server for the web, iOS, Android, macOS and Windows: tabs, a side menu, settings, themes, languages, and its API with a database',
    create: 'my-notes',
    choose: 'fullstack-note',
    demo: true,
    mobile: true,
    more: 'Read `apps/lupine-template-fullstack-note/README.md` for the first start (`CRYPTO_KEY` of `.env`; the tables are made when they are first needed) and where each part is.',
  },
  'lupine-template-cms-starter': {
    cms: true,
    title: 'A site made in a designer (lupine.cms), with data and flows, and the same pages as an app for iOS, Android, macOS and Windows',
    create: 'my-site',
    choose: 'cms-starter',
    mobile: true,
    more: 'Read `apps/lupine-template-cms-starter/README.md` for the first start (the keys of `.env`; the starter site is made at the first request) and where each part is; the pages are made at `/admin`, Site › Pages.',
  },
};

// node dev/template-repos.mjs [<repo> ...]: only these (all without one)
const only = process.argv.slice(2);
for (const [name, r] of Object.entries(repos)) {
  if (only.length > 0 && !only.includes(name)) continue;
  const dir = `${root}/dev/github/${name}`;
  if (!fs.existsSync(`${dir}/apps/${name}`)) {
    console.log(`${dir}/apps/${name} is missing: run node dev/cp-temps.js first`);
    continue;
  }
  const github = fs.existsSync(`${dir}/apps/${name}/web/src/${name}`);
  const pkg = {
    name,
    version: '0.0.0',
    private: true,
    workspaces: ['apps/*', 'apps/*/*', 'packages/*'],
    scripts: {
      dev: 'lupine-build --env=.env.development --dev=1 --cmd=start-dev',
      build: 'lupine-build --env=.env.production --dev=0 --obfuscate=0',
      'start-dev': 'node dist/server_root/server/server-loader.js --env=.env.development',
      'start-production': 'node dist/server_root/server/server-loader.js --env=.env.production',
      native: 'lupine-native',
      // the app (as in a project of create-lupine)
      bump: `lupine-native bump --app=${name}`,
      icons: `lupine-native icons --app=${name}`,
      'build-android': `lupine-native android --release --app=${name}`,
      'run-android': `lupine-native android --install --run --app=${name}`,
      'run-ios': `lupine-native ios --install --run --app=${name}`,
      'run-mac': `lupine-native macos --run --app=${name}`,
      'run-exe': `lupine-native windows --run --app=${name}`,
      release: `lupine-build --env=.env.production --dev=0 --obfuscate=0 --release=dist/release/${name}`,
      format: 'prettier --write "**/*.{js,json,css,scss,md,html,yaml,ts,jsx,tsx}"',
      ...(github && { 'cp-docs': `node dev/cp-folder.js dist/server_root/${name}_web/${name} docs` }),
      // the pages of the running site (npm run dev) as files in docs/ for GitHub Pages (lupine.cms)
      ...(r.cms && { 'update-docs': `lupine-cms export --out=docs --base=/${name} --url=https://uuware.github.io` }),
    },
    dependencies: {
      'lupine.api': version('lupine.api'),
      'lupine.core': version('lupine.core'),
      'lupine.web': version('lupine.web'),
      'lupine.web.components': version('lupine.web.components'),
      'lupine.native.core': version('lupine.native.core'),
      'lupine.native.components': version('lupine.native.components'),
      ...(r.press && { 'lupine.press': version('lupine.press') }),
      ...(r.cms && { 'lupine.cms': version('lupine.cms') }),
      'better-sqlite3': '^11.9.1',
    },
    devDependencies: {
      typescript: '^5.7.2',
      '@types/node': '^22.10.5',
      prettier: '^2.7.1',
      ...(r.press && { 'gray-matter': '^4.0.3', marked: '^17.0.1' }),
    },
  };
  fs.writeFileSync(`${dir}/package.json`, JSON.stringify(pkg, null, 2) + '\n');
  // the env files: the sample without secrets (create-lupine fills them in for a new project)
  fs.writeFileSync(`${dir}/.env-sample`, fs.readFileSync(`${common}/_env`, 'utf8').replace(/{APP-NAME}/g, name));
  for (const f of ['.env.development', '.env.production']) fs.copyFileSync(`${common}/${f}`, `${dir}/${f}`);
  // the apps that call the server are built with it: WEB.API_BASE_URL (npm run native -- ... --release --env=.env.mobile)
  fs.copyFileSync(`${common}/.env.mobile`, `${dir}/.env.mobile`);
  fs.writeFileSync(`${dir}/.gitignore`, fs.readFileSync(`${common}/_gitignore`, 'utf8').trimEnd() + '\n\ndev/example.com+4*\n');
  fs.copyFileSync(`${common}/tsconfig.json`, `${dir}/tsconfig.json`);
  if (!fs.existsSync(`${dir}/LICENSE`)) fs.copyFileSync(`${root}/dev/github/lupine-template-cv-starter/LICENSE`, `${dir}/LICENSE`);
  fs.writeFileSync(
    `${dir}/AI_CONTEXT.md`,
    `# AI context

This project is made with [lupine.js](https://github.com/uuware/lupine.js). Before changing code, read the skill \`.agents/skills/lupine-framework/SKILL.md\` and the references it points to (native apps, the web, the API, styles and themes).

- \`apps/${name}/app\`: the app (lupine.native): iOS, Android, macOS, Windows and the web. No DOM there, except in \`*.web.tsx\`.
- \`apps/${name}/web\`: the page of the site (lupine.web), with the app in it.
${fs.existsSync(`${dir}/apps/${name}/api`) ? `- \`apps/${name}/api\`: the server (lupine.api): the routes under /api.` : `- No \`api/\`: the server is the default one of lupine-build (the web files and the pages rendered on the server).`}
`,
  );
  const demo = r.demo ? ` · [Live demo](https://uuware.github.io/${name}/)` : '';
  // the pictures of dev/screenshots.js
  const before = fs.existsSync(`${dir}/README.md`) ? fs.readFileSync(`${dir}/README.md`, 'utf8') : '';
  const pictures = (/<!-- screenshots[^>]*?-->[\s\S]*?<!-- \/screenshots -->/.exec(before) || ['<!-- screenshots -->\n<!-- /screenshots -->'])[0];
  fs.writeFileSync(
    `${dir}/README.md`,
    `# ${name}

${r.title}. Made with [Lupine.js](https://github.com/uuware/lupine.js)${demo}

${pictures}

## A new project from it

\`\`\`bash
npx create-lupine@latest ${r.create}
# choose ${r.choose}
\`\`\`

## Or this repository

\`\`\`bash
npm install
cp .env-sample .env                                   # then fill in the keys (CRYPTO_KEY ...)
npm run dev                                           # the site, http://localhost:11080
npm run native -- macos   --app=${name} --run
npm run native -- ios     --app=${name} --run
npm run native -- android --app=${name} --run
npm run native -- windows --app=${name} --run
npm run native -- test macos --app=${name}            # its tests
${r.mobile ? `npm run native -- android --app=${name} --release --env=.env.mobile   # for the stores: WEB.API_BASE_URL of .env.mobile\n` : ''}\`\`\`

${r.more} The apps for phones and desktops need their tools (Xcode, Android Studio, Visual Studio): \`npx lupine-native doctor\` tells what is missing. See [Getting started](https://uuware.github.io/lupine.js/en/native/started).
${
  github
    ? `
## GitHub Pages

\`npm run build\`, then \`npm run cp-docs\` copies the page to \`docs/\`; in the settings of the repository, Pages from the \`docs\` folder of the branch. In a repository of another name, rename the folder \`apps/${name}/web/src/${name}\` and the paths in its \`index.tsx\`, \`index.html\`, \`404.html\` and in \`lupine.json\`.
`
    : r.cms
    ? `
## GitHub Pages

The pages that visitors see, as files: with \`npm run dev\` running, \`npm run update-docs\` asks the site for its published pages (from the home page in each language, and the pages they link to) and writes them to \`docs/\`; in the settings of the repository, Pages from the \`docs\` folder of the branch. In a repository of another name, change \`--base=/${name}\` of the script. The same is in the admin: Site › Pages › Export as a static site (a zip). Forms and sign-in need the server: on GitHub Pages they show what they showed at the export.
`
    : ''
}
---

Powered by [Lupine.js](https://github.com/uuware/lupine.js). If you find it helpful, a star on [GitHub](https://github.com/uuware/lupine.js) is always appreciated ⭐️
`,
  );
  console.log(`${name}: written${github ? ' (with GitHub Pages)' : ''}`);
}
