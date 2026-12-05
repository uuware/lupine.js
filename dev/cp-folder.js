const fs = require('fs');
const path = require('path');

// never copied: files of the Finder and installed packages
const skipped = new Set(['.DS_Store', 'node_modules']);

function copyRecursiveSync(src, dest, skip = []) {
  if (skipped.has(path.basename(src)) || skip.includes(path.basename(src))) return;
  const stats = fs.statSync(src);
  const isDirectory = stats.isDirectory();
  if (isDirectory) {
    fs.mkdirSync(dest, { recursive: true });
    fs.readdirSync(src).forEach((childItemName) => {
      copyRecursiveSync(path.join(src, childItemName), path.join(dest, childItemName), skip);
    });
  } else {
    // Ensure parent directory exists for file copy (just in case)
    const destDir = path.dirname(dest);
    fs.mkdirSync(destDir, { recursive: true });
    fs.copyFileSync(src, dest);
  }
}

// skip: names of files and folders that aren't copied either
function copyFolder(src, dest, skip = []) {
  if (!src || !dest) {
    console.error('Usage: node dev/cp-folder.js <source> <destination>');
    if (require.main === module) process.exit(1);
    return;
  }

  const srcPath = path.resolve(process.cwd(), src);
  const destPath = path.resolve(process.cwd(), dest);

  if (fs.existsSync(srcPath)) {
    console.log(`Copying from ${src} to ${dest}...`);
    copyRecursiveSync(srcPath, destPath, skip);
    console.log('Copy complete.');
  } else {
    console.log(`Source directory ${src} does not exist. Skipping copy.`);
  }
}

if (require.main === module) {
  const src = process.argv[2];
  const dest = process.argv[3];
  copyFolder(src, dest);
}

module.exports = copyFolder;
