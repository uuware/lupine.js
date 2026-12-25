#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import { execSync } from 'node:child_process';

/** optional: a package that may not be on npm yet (its fallback then, instead of an error) */
function getLatestVersion(pkgName, fallback, retries = 2, optional = false) {
  for (let i = 0; i <= retries; i++) {
    try {
      const version = execSync(`npm view ${pkgName} version`, {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
        timeout: 10000,
      }).trim();
      return version ? `^${version}` : fallback;
    } catch (e) {
      if (i === retries) {
        if (optional) return fallback;
        throw new Error(`\x1b[31m✖ Failed to fetch latest version for ${pkgName} from npm registry after ${retries} retries. Please check your network connection.\x1b[0m`);
      }
    }
  }
  return fallback;
}

function generateRandomString(length) {
  // 64 letters that mean nothing to a shell, docker compose or dotenv (no $ & # !), each as likely as the others
  return crypto.randomBytes(length).toString('base64url').slice(0, length);
}

function generateLayeredPasswordHash(password) {
  const saltHex = crypto.randomBytes(16).toString('hex');
  const keyHex = crypto
    .scryptSync(password, Buffer.from(saltHex, 'hex'), 32, {
      N: 16384,
      r: 8,
      p: 1,
      maxmem: 64 * 1024 * 1024,
    })
    .toString('hex');
  const verifierHex = crypto.createHash('sha256').update(keyHex).digest('hex');
  return `scrypt2$${saltHex}$${verifierHex}`;
}

const red = (str) => `\x1b[31m${str}\x1b[0m`;
const green = (str) => `\x1b[32m${str}\x1b[0m`;
const bold = (str) => `\x1b[1m${str}\x1b[0m`;

const argv = process.argv.slice(2).reduce(
  (acc, arg) => {
    if (arg.startsWith('--template=')) {
      acc.template = arg.split('=')[1];
    } else if (arg.startsWith('--')) {
      acc[arg.slice(2)] = true;
    } else {
      acc._.push(arg);
    }
    return acc;
  },
  { _: [] }
);
// Handle -t alias manually if needed, or just support --template
// The original code supported `argv.t`
const args = process.argv.slice(2);
for (let i = 0; i < args.length; i++) {
  if (args[i] === '-t' && args[i + 1]) {
    argv.template = args[i + 1];
  }
}
const cwd = process.cwd();

// Every template is an app for the web, iOS, Android, macOS and Windows (lupine.native, in app/), with a site and
// a server (web/, api/: lupine.web, lupine.api).
const TEMPLATES = [
  {
    name: 'doc-starter',
    dir: 'lupine-template-doc-starter',
    display: 'Documentation Starter (Markdown, sidebar, languages)',
    itemType: 'frontend',
    color: green,
    needsPress: true,
  },
  {
    name: 'cv-starter',
    dir: 'lupine-template-cv-starter',
    display: 'CV Starter (Markdown, languages)',
    itemType: 'frontend',
    color: green,
    needsPress: true,
  },
  {
    name: 'responsive-starter-tabs',
    dir: 'lupine-template-responsive-starter',
    layout: 'tabs',
    display: 'App Starter with tabs (notes on the device, finance, tools, settings)',
    itemType: 'frontend',
    color: green,
  },
  {
    name: 'responsive-starter-sidemenu',
    dir: 'lupine-template-responsive-starter',
    layout: 'sidemenu',
    display: 'App Starter with a side menu (notes on the device, finance, tools, settings)',
    itemType: 'frontend',
    color: green,
  },
  {
    name: 'fullstack-note',
    dir: 'lupine-template-fullstack-note',
    display: 'Full-stack Notes (the app with sign-in and notes on the server: tabs, side menu, settings)',
    itemType: 'frontend',
    color: green,
  },
  {
    name: 'fullstack-starter',
    dir: 'lupine-template-fullstack-starter',
    display: 'Full-stack Starter (the app with accounts and an API, an admin site, a database)',
    itemType: 'frontend',
    color: green,
  },
  {
    name: 'cms-starter',
    dir: 'lupine-template-cms-starter',
    display: 'CMS Starter (a site made in a designer, with data and flows; the same pages as an app)',
    itemType: 'frontend',
    color: green,
    needsCms: true,
  },
];

const templatesRoot = () => path.resolve(fileURLToPath(import.meta.url), '../templates');

/** apps/<appName> from the template: names, the page for GitHub Pages, the id of the app. */
function scaffoldApp(root, appName, templateObj) {
  const templateDir = path.join(templatesRoot(), templateObj.dir);
  const appsDir = path.join(root, 'apps');
  if (!fs.existsSync(appsDir)) {
    fs.mkdirSync(appsDir);
  }

  const targetAppDir = path.join(appsDir, appName);

  function replaceStr(filepath, fromToArr) {
    let content = fs.readFileSync(filepath, 'utf-8');
    for (const { from, to } of fromToArr) {
      content = content.replace(new RegExp(from, 'g'), to);
    }
    fs.writeFileSync(filepath, content);
  }

  copyDir(templateDir, targetAppDir);
  // if templateDir\web\src\appName exists, rename it to github-pj-name
  const githubName = path.join(targetAppDir, `web/src/${templateObj?.dir}`);
  if (templateObj?.dir && fs.existsSync(githubName)) {
    fs.renameSync(githubName, path.join(targetAppDir, 'web/src/github-pj-name'));
    replaceStr(path.join(targetAppDir, 'web/src/github-pj-name/index.tsx'), [
      { from: `/${templateObj?.dir}`, to: '/github-pj-name' },
      { from: `${templateObj?.dir}/`, to: 'github-pj-name/' },
    ]);
    replaceStr(path.join(targetAppDir, 'web/src/github-pj-name/index.html'), [
      { from: `/${templateObj?.dir}`, to: '/github-pj-name' },
      { from: `${templateObj?.dir}/`, to: 'github-pj-name/' },
      // the web analytics of the template's own demo page
      { from: '\\s*<!-- (?:Remove )?Cloudflare Web Analytics[\\s\\S]*?<!-- End Cloudflare Web Analytics -->', to: '' },
    ]);
    replaceStr(path.join(targetAppDir, 'web/src/github-pj-name/404.html'), [
      { from: `/${templateObj?.dir}`, to: '/github-pj-name' },
      { from: `${templateObj?.dir}/`, to: 'github-pj-name/' },
    ]);
    replaceStr(path.join(targetAppDir, 'lupine.json'), [
      { from: `/${templateObj?.dir}`, to: '/github-pj-name' },
      { from: `${templateObj?.dir}/`, to: 'github-pj-name/' },
    ]);
  }

  // the statistics of the template's own page never go into a project (its visitors are not ours to count)
  const statistics = path.join(targetAppDir, 'web/src/github-pj-name/index.html');
  if (fs.existsSync(statistics) && fs.readFileSync(statistics, 'utf-8').includes('cloudflareinsights')) throw new Error(`The template still has the web analytics of its own page: ${statistics}`);

  if (templateObj?.layout) {
    const frameFile = path.join(targetAppDir, 'app/src/app.tsx');
    if (fs.existsSync(frameFile)) {
      let content = fs.readFileSync(frameFile, 'utf-8');
      content = content.replace(/const DEFAULT_LAYOUT = '.*';/, `const DEFAULT_LAYOUT = '${templateObj.layout}';`);
      fs.writeFileSync(frameFile, content);
    }
  }

  changePkgName(path.join(targetAppDir, 'lupine.json'), appName);
  changePkgName(path.join(targetAppDir, 'api', 'package.json'), appName + '-api');
  changePkgName(path.join(targetAppDir, 'web', 'package.json'), appName + '-web');
  // the app (lupine.native): its package, the name of the app and its id (com.example.myproject: change it to yours)
  const appPkgPath = path.join(targetAppDir, 'app', 'package.json');
  if (fs.existsSync(appPkgPath)) {
    const appPkg = JSON.parse(fs.readFileSync(appPkgPath, 'utf-8'));
    appPkg.name = appName + '-app';
    if (appPkg.lupineNative) {
      appPkg.lupineNative.name = appName.split(/[^a-zA-Z0-9]+/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join('') || 'App';
      appPkg.lupineNative.id = `com.example.${appName.toLowerCase().replace(/[^a-z0-9]/g, '') || 'app'}`;
    }
    fs.writeFileSync(appPkgPath, JSON.stringify(appPkg, null, 2) + '\n');
  }
  // the name of the template in its README and in the code (commands, env keys, host names): the name of the project.
  // The links to the template's repository and demo stay; its page for GitHub Pages is web/src/github-pj-name.
  if (templateObj?.dir) {
    const dir = templateObj.dir;
    const rename = (file) => {
      const content = fs.readFileSync(file, 'utf-8');
      const renamed = content
        .replace(new RegExp(`web/src/${dir}`, 'g'), 'web/src/github-pj-name')
        .replace(new RegExp(`(?<!uuware/|github\\.io/)${dir}`, 'g'), appName);
      if (renamed !== content) fs.writeFileSync(file, renamed);
    };
    const walk = (folder) => {
      if (!fs.existsSync(folder)) return;
      for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
        const file = path.join(folder, entry.name);
        if (entry.isDirectory()) {
          if (entry.name !== 'node_modules' && entry.name !== 'markdown-built' && entry.name !== 'github-pj-name') walk(file);
        } else if (/\.(ts|tsx)$/.test(entry.name)) rename(file);
      }
    };
    const readme = path.join(targetAppDir, 'README.md');
    if (fs.existsSync(readme)) {
      // the pictures of the template (dev/screenshots.js) aren't in the package
      fs.writeFileSync(readme, fs.readFileSync(readme, 'utf-8').replace(/<!-- screenshots[^>]*?-->[\s\S]*?<!-- \/screenshots -->\n*/, ''));
      rename(readme);
    }
    ['app/src', 'web/src', 'api/src'].forEach((folder) => walk(path.join(targetAppDir, folder)));
  }

  return targetAppDir;
}

/** The scripts of an app: npm run <prefix>run-android ... (clickable in the NPM scripts of the editor). */
function appScripts(appName, prefix = '') {
  const app = `--app=${appName}`;
  return {
    ...(prefix ? { [`${prefix}build`]: `lupine-build --env=.env.production --dev=0 --obfuscate=0 --apps=${appName}` } : {}),
    [`${prefix}bump`]: `lupine-native bump ${app}`,
    [`${prefix}icons`]: `lupine-native icons ${app}`,
    [`${prefix}build-android`]: `lupine-native android --release ${app}`,
    [`${prefix}run-android`]: `lupine-native android --install --run ${app}`,
    [`${prefix}run-ios`]: `lupine-native ios --install --run ${app}`,
    // Xcode and Android Studio; the App Store (--team=<Apple team> or LUPINE_TEAM; the API key for uploads in dist/cert)
    [`${prefix}open-ios`]: `lupine-native ios --open --release --device ${app}`,
    [`${prefix}build-ios`]: `lupine-native ios --ipa --release --device ${app}`,
    [`${prefix}upload-ios`]: `lupine-native ios --upload ${app}`,
    [`${prefix}open-android`]: `lupine-native android --open --release ${app}`,
    [`${prefix}run-mac`]: `lupine-native macos --run ${app}`,
    [`${prefix}run-exe`]: `lupine-native windows --run ${app}`,
  };
}

/** The template of --template=, otherwise asked. */
async function chooseTemplate(template) {
  if (!template || !TEMPLATES.find((t) => t.name === template)) {
    if (template && !TEMPLATES.find((t) => t.name === template)) {
      console.log(`"${template}" isn't a valid template. Please choose from below:`);
    } else {
      console.log('Select a template:');
    }

    TEMPLATES.forEach((t, i) => {
      console.log(`  ${t.color(i + 1 + '. ' + (t.display || t.name))}`);
    });

    const templateIdx = await prompt(`Select a template (${green('1-' + TEMPLATES.length)}): `);
    const selected = TEMPLATES[parseInt(templateIdx) - 1];
    if (!selected) {
      throw new Error(red('✖ Invalid template selected'));
    }
    template = selected.name;
  }
  return TEMPLATES.find((t) => t.name === template);
}


/**
 * --add-app [name] [--template=...]: one more app in the project of this folder (apps/<name>, its scripts with the
 * prefix "<name>:"). .env isn't changed (it has your comments and settings): what to add there is printed.
 */
async function addApp(name, template, versions) {
  const pkgPath = path.join(cwd, 'package.json');
  const pkg = fs.existsSync(pkgPath) ? JSON.parse(fs.readFileSync(pkgPath, 'utf-8')) : null;
  const isProject = pkg && fs.existsSync(path.join(cwd, 'apps')) && fs.existsSync(path.join(cwd, '.env')) && pkg.dependencies?.['lupine.api'];
  if (!isProject) {
    console.log(red('✖ Run it in the folder of a lupine project (package.json with lupine.api, apps/, .env).'));
    return;
  }
  const valid = (n) => /^[a-z0-9][a-z0-9-]*$/.test(n) && !fs.existsSync(path.join(cwd, 'apps', n));
  while (!name || !valid(name)) {
    if (name) console.log(red(`✖ "${name}": lowercase letters, digits and -, and not a folder in apps/ yet.`));
    name = await prompt('Name of the app (the folder in apps/): ');
  }
  const templateObj = await chooseTemplate(template);
  console.log(`\nAdding apps/${name} (${templateObj.name})...`);
  const appDir = scaffoldApp(cwd, name, templateObj);

  // package.json: the scripts of the app ("<name>:run-android" ...), the packages of the template; nothing is replaced
  pkg.scripts = pkg.scripts || {};
  const scripts = appScripts(name, `${name}:`);
  if (fs.existsSync(path.join(appDir, 'web/src/github-pj-name'))) {
    scripts[`${name}:cp-docs`] = `node dev/cp-folder.js dist/server_root/${name}_web/github-pj-name docs`;
  }
  // lupine.cms: the published pages of the running site (npm run dev) as files in docs/ for GitHub Pages
  if (templateObj.needsCms) scripts[`${name}:update-docs`] = `lupine-cms export --out=docs --base=/${path.basename(cwd)}`;
  for (const [k, v] of Object.entries(scripts)) if (!pkg.scripts[k]) pkg.scripts[k] = v;
  // the driver of SQLite (lupine.api doesn't bring it), unless the project has another database
  if (!['better-sqlite3', 'mysql2', 'mssql', 'oracledb', 'pg'].some((d) => pkg.dependencies[d])) pkg.dependencies['better-sqlite3'] = '^11.9.1';
  if (templateObj.needsPress) {
    pkg.dependencies['lupine.press'] = pkg.dependencies['lupine.press'] || versions['lupine.press'];
    pkg.devDependencies = pkg.devDependencies || {};
    pkg.devDependencies['gray-matter'] = pkg.devDependencies['gray-matter'] || '^4.0.3';
    pkg.devDependencies['marked'] = pkg.devDependencies['marked'] || '^17.0.1';
  }
  if (templateObj.needsCms) pkg.dependencies['lupine.cms'] = pkg.dependencies['lupine.cms'] || versions['lupine.cms'];
  fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n');

  const apps = (fs.readFileSync(path.join(cwd, '.env'), 'utf-8').match(/^APPS=(.*)$/m)?.[1] || '').trim();
  console.log(green(`\n✔ apps/${name}, and its scripts in package.json (npm run ${name}:run-mac ...)`));
  console.log(`\nNext, by hand:\n`);
  console.log(`  1. .env: add the app to APPS, and the domain the server knows it by (more than one: comma separated):`);
  console.log(bold(`       APPS=${apps ? apps + ',' : ''}${name}`));
  console.log(bold(`       DOMAINS:${name}=${name}.localhost`));
  console.log(`     (${name}.localhost: in the browser on this computer; add the real domain for the server.`);
  console.log(`      With SSL for this domain: SSL_KEY_PATH:${name}=... and SSL_CRT_PATH:${name}=...)`);
  console.log(`  2. npm install`);
  console.log(`  3. npm run dev, then http://${name}.localhost:<HTTP_PORT of .env>`);
  console.log(`  4. the id of the app (com.example...): apps/${name}/app/package.json, lupineNative.id`);
  console.log(``);
}

async function init() {
  console.log('Fetching latest versions...');
  const versions = {
    'lupine.api': getLatestVersion('lupine.api', '^1.3.8'),
    'lupine.web': getLatestVersion('lupine.web', '^1.3.6'),
    'lupine.core': getLatestVersion('lupine.core', '^1.1.7'),
    'lupine.web.components': getLatestVersion('lupine.web.components', '^1.3.4'),
    'lupine.native.core': getLatestVersion('lupine.native.core', '^1.1.11'),
    'lupine.native.components': getLatestVersion('lupine.native.components', '^1.1.9'),
    'lupine.native.plugins': getLatestVersion('lupine.native.plugins', '^1.0.4'),
    'lupine.press': getLatestVersion('lupine.press', '^1.3.4'),
    'lupine.cms': getLatestVersion('lupine.cms', '^1.2.0', 2, true),
  };

  if (argv['update-version']) {
    const targetPkgPath = path.join(cwd, 'package.json');
    if (!fs.existsSync(targetPkgPath)) {
      console.log(red('✖ No package.json found in current directory.'));
      return;
    }

    let pkg;
    try {
      pkg = JSON.parse(fs.readFileSync(targetPkgPath, 'utf-8'));
    } catch (e) {
      console.log(red('✖ Failed to parse package.json.'));
      return;
    }

    let updated = false;
    ['dependencies', 'devDependencies', 'peerDependencies'].forEach(depType => {
      if (pkg[depType]) {
        for (const [name, latestVer] of Object.entries(versions)) {
          if (pkg[depType][name]) {
            if (pkg[depType][name] !== latestVer) {
              console.log(`${green('Upgrading')} ${name}: ${pkg[depType][name]} -> ${latestVer}`);
              pkg[depType][name] = latestVer;
              updated = true;
            } else {
              console.log(`${name} is already at latest version (${latestVer}).`);
            }
          }
        }
      }
    });

    if (updated) {
      fs.writeFileSync(targetPkgPath, JSON.stringify(pkg, null, 2) + '\n');
      console.log(green('\n✔ package.json updated successfully. Please run "npm install" to apply changes.'));
    } else {
      console.log(green('\n✔ All target packages are already up-to-date.'));
    }
    return;
  }

  if (argv['add-app']) return addApp(argv._[0], argv.template || argv.t, versions);

  let targetDir = argv._[0];
  let template = argv.template || argv.t;

  const defaultTargetDir = 'lupine-project';

  function isValidPackageName(projectName) {
    return /^(?:@[a-z0-9-*~][a-z0-9-*._~]*\/)?[a-z0-9-~][a-z0-9-._~]*$/.test(projectName);
  }

  function toValidPackageName(projectName) {
    return projectName
      .trim()
      .toLowerCase()
      .replace(/\s+/g, '-')
      .replace(/^[._]/, '')
      .replace(/[^a-z0-9-~]+/g, '-');
  }

  if (!targetDir) {
    targetDir = (await prompt(`Project name: (${green(defaultTargetDir)}) `)) || defaultTargetDir;
  }

  while (!isValidPackageName(targetDir)) {
    console.log(red(`✖ Invalid project name: "${targetDir}". Name can not contain spaces or sensitive characters.`));
    const suggestion = toValidPackageName(targetDir);
    targetDir = (await prompt(`Project name: (${green(suggestion)}) `)) || suggestion;
  }

  const root = path.join(cwd, targetDir);

  if (fs.existsSync(root) && !isEmpty(root)) {
    const overwrite = await prompt(
      `Target directory "${green(targetDir)}" is not empty. Remove existing files and continue? (y/N) `
    );
    if (overwrite.toLowerCase() !== 'y') {
      throw new Error(red('✖ Operation cancelled'));
    }
    emptyDir(root);
  } else if (!fs.existsSync(root)) {
    fs.mkdirSync(root, { recursive: true });
  }

  const templateObj = await chooseTemplate(template);
  const commonDir = path.join(templatesRoot(), 'common');

  console.log(`\nScaffolding project in ${root}...`);

  copyDir(commonDir, root);
  fs.renameSync(path.join(root, '_gitignore'), path.join(root, '.gitignore'));
  fs.renameSync(path.join(root, '_env'), path.join(root, '.env'));
  // .env gets the keys and passwords of the project: only its owner reads it
  fs.chmodSync(path.join(root, '.env'), 0o600);

  const appName = path.basename(root);
  const targetAppDir = scaffoldApp(root, appName, templateObj);

  const pkg = {
    name: appName,
    version: '0.0.0',
    private: true,
    workspaces: ['apps/*', 'apps/*/*', 'packages/*'],
    scripts: {
      dev: 'lupine-build --env=.env.development --dev=1 --cmd=start-dev',
      build: 'lupine-build --env=.env.production --dev=0 --obfuscate=0',
      'start-dev': 'node dist/server_root/server/server-loader.js --env=.env.development',
      'start-production': 'node dist/server_root/server/server-loader.js --env=.env.production',
      // the apps: npm run native -- macos --app=<the folder in apps/> --run (ios, android, windows, web; test macos)
      native: 'lupine-native',
      // the app: npm run run-android, run-ios, run-mac, run-exe, build-android, build-ios, upload-ios, open-ios, open-android, bump, icons
      ...appScripts(appName),
      // a folder with what the server needs (dist/release/<name>): copy it to the server
      release: `lupine-build --env=.env.production --dev=0 --obfuscate=0 --release=dist/release/${appName}`,
      format: 'prettier --write "**/*.{js,json,css,scss,md,html,yaml,ts,jsx,tsx}"',
    },
    dependencies: {
      'lupine.api': versions['lupine.api'],
      'lupine.core': versions['lupine.core'],
      'lupine.web': versions['lupine.web'],
      'lupine.web.components': versions['lupine.web.components'],
      'lupine.native.core': versions['lupine.native.core'],
      'lupine.native.components': versions['lupine.native.components'],
      // the database of the templates (DB_TYPE=sqlite); another one: npm install mysql2, pg, mssql or oracledb
      'better-sqlite3': '^11.9.1',
    },
    devDependencies: {
      typescript: '^5.7.2',
      '@types/node': '^22.10.5',
      prettier: '^2.7.1',
    },
  };

  if (templateObj && templateObj.needsPress) {
    pkg.dependencies['lupine.press'] = versions['lupine.press'];
    pkg.devDependencies['gray-matter'] = '^4.0.3';
    pkg.devDependencies['marked'] = '^17.0.1';
  }
  if (templateObj && templateObj.needsCms) pkg.dependencies['lupine.cms'] = versions['lupine.cms'];
  // the page for GitHub Pages: npm run build, then npm run cp-docs
  if (fs.existsSync(path.join(targetAppDir, 'web/src/github-pj-name'))) {
    pkg.scripts['cp-docs'] = `node dev/cp-folder.js dist/server_root/${appName}_web/github-pj-name docs`;
  }
  // lupine.cms: the published pages of the running site (npm run dev) as files in docs/ for GitHub Pages
  if (templateObj && templateObj.needsCms) pkg.scripts['update-docs'] = `lupine-cms export --out=docs --base=/${path.basename(root)}`;

  fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify(pkg, null, 2));

  if (fs.existsSync(path.join(root, '.env'))) {
    let envContent = fs.readFileSync(path.join(root, '.env'), 'utf-8');

    // Auto-generate keys & random layered scrypt password placeholders
    const secretKeys = ['CRYPTO_KEY=', 'DEV_CRYPTO_KEY=', 'DEV_TOKEN='];
    secretKeys.forEach((key) => {
      envContent = envContent.replace(new RegExp(`^${key}.*`, 'gm'), () => `${key}${generateRandomString(32)}`);
    });
    const passwordKeys = ['ADMIN_PASS=', 'DEV_ADMIN_PASS='];
    passwordKeys.forEach((key) => {
      envContent = envContent.replace(
        new RegExp(`^${key}.*`, 'gm'),
        () => `${key}${generateLayeredPasswordHash(generateRandomString(32))}`
      );
    });

    envContent = envContent.replace(/{APP-NAME}/g, () => appName);
    fs.writeFileSync(path.join(root, '.env'), envContent, { mode: 0o600 });
    fs.chmodSync(path.join(root, '.env'), 0o600);
  }

  console.log(`\nDone. Now run:\n`);
  console.log(`  cd ${targetDir}`);
  console.log(`  npm install`);
  console.log(`  npm run dev                                   # the site`);
  console.log(`  npm run run-mac                               # the app (run-ios, run-android, run-exe)`);
  console.log(``);
}

import readline from 'node:readline';

function prompt(question) {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

function copy(src, dest) {
  const stat = fs.statSync(src);
  if (stat.isDirectory()) {
    copyDir(src, dest);
  } else {
    fs.copyFileSync(src, dest);
  }
}

function copyDir(srcDir, destDir) {
  fs.mkdirSync(destDir, { recursive: true });
  for (const file of fs.readdirSync(srcDir)) {
    const srcFile = path.resolve(srcDir, file);
    const destFile = path.resolve(destDir, file);
    copy(srcFile, destFile);
  }
}

function changePkgName(src, name) {
  if (fs.existsSync(src)) {
    const pkgJson = JSON.parse(fs.readFileSync(src, 'utf-8'));
    pkgJson.name = name;
    fs.writeFileSync(src, JSON.stringify(pkgJson, null, 2));
  }
}

function isEmpty(path) {
  const files = fs.readdirSync(path);
  return files.length === 0 || (files.length === 1 && files[0] === '.git');
}

function emptyDir(dir) {
  if (!fs.existsSync(dir)) {
    return;
  }
  for (const file of fs.readdirSync(dir)) {
    const abs = path.resolve(dir, file);
    if (file === '.git') {
      continue;
    }
    fs.rmSync(abs, { recursive: true, force: true });
  }
}

init().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
