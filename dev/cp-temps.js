// node dev/cp-temps.js: the templates of apps/ into create-lupine (packages/create-lupine/templates) and into the
// repositories of the templates on GitHub (dev/github/<template>, each a git repository of its own).
const fs = require('fs');
const path = require('path');
const copyFolder = require('./cp-folder');

// a folder replaces its old copy, so that files that were deleted or moved don't stay there
const replaceFolder = (src, dest, skip = []) => {
  if (!fs.existsSync(path.resolve(process.cwd(), src))) return console.log(`Source directory ${src} does not exist. Skipping copy.`);
  fs.rmSync(path.resolve(process.cwd(), dest), { recursive: true, force: true });
  copyFolder(src, dest, skip);
};

const templates = [
  'lupine-template-cv-starter',
  'lupine-template-doc-starter',
  'lupine-template-responsive-starter',
  'lupine-template-fullstack-starter',
  'lupine-template-fullstack-note',
  'lupine-template-cms-starter',
];

// create-lupine
replaceFolder('.agents/skills/lupine-framework', 'packages/create-lupine/templates/common/.agents/skills/lupine-framework');
copyFolder('dev/cp-folder.js', 'packages/create-lupine/templates/common/dev/cp-folder.js');
replaceFolder('apps/server', 'packages/create-lupine/templates/common/apps/server');
// (apps/<template>/docs: the pictures of the READMEs, dev/screenshots.js, only in the repositories; create-lupine takes them
// out of the README)
for (const name of templates) {
  replaceFolder(`apps/${name}`, `packages/create-lupine/templates/${name}`);
  fs.rmSync(`packages/create-lupine/templates/${name}/docs`, { recursive: true, force: true });
}

// the repositories of the templates: the app in apps/<template>, the server, the skill; their own files (package.json,
// README.md, docs/ for GitHub Pages ...) are kept
for (const name of templates) {
  const repo = `dev/github/${name}`;
  if (!fs.existsSync(repo)) {
    console.log(`${repo} does not exist. Skipping.`);
    continue;
  }
  replaceFolder('.agents/skills/lupine-framework', `${repo}/.agents/skills/lupine-framework`);
  copyFolder('dev/cp-folder.js', `${repo}/dev/cp-folder.js`);
  replaceFolder('apps/server', `${repo}/apps/server`);
  replaceFolder(`apps/${name}`, `${repo}/apps/${name}`);
}

// other repositories: the skill
for (const name of ['lupine-image-editor', 'lupine-pdf-editor', 'lupine-notes-and-tools']) {
  const repo = `dev/github/${name}`;
  if (!fs.existsSync(repo)) continue;
  replaceFolder('.agents/skills/lupine-framework', `${repo}/.agents/skills/lupine-framework`);
  copyFolder('dev/cp-folder.js', `${repo}/dev/cp-folder.js`);
}
