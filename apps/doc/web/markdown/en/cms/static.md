---
title: Export as a static site
---

# Export as a static site (GitHub Pages)

A site of lupine.cms has a server. Some sites don't need one to be read: the documentation of a project, a product page, a blog. **Export as a static site** saves chosen pages as files that any static host serves: GitHub Pages, Netlify, an S3 bucket, a folder of nginx.

So the docs of a project can be made in the CMS alone: pages in the designer, a menu in a frame, then a zip for GitHub Pages, or the files straight into `docs/` with [one command](#from-the-command-line).

This is not **Export / import** of the site: that one is a file of the site's data (pages, collections, flows) to import into another server running lupine.cms; this one is the pages as visitors see them, for a host without a server.

## What it makes

- each page as the server renders it (`docs/index.html`, `en/docs/index.html`): search engines read the text, and the page shows at once;
- the script of the site, so that the page then works as usual: links go from page to page in the browser, the theme follows the system, the language switch works;
- the pages as data (`cms-pages.json`), for the pages opened by a link;
- the media files the pages use;
- `404.html`: the not-found page of the site, which GitHub Pages answers unknown addresses with;
- `.nojekyll`, so that GitHub Pages serves every file as it is.

The addresses have the folder of the site in them: GitHub Pages of a repository is at `https://<user>.github.io/<repository>/`, so its pages are `/<repository>/docs`.

## Export

**Site › Pages › Export as a static site**:

<img src="/lupine.js/assets/doc/cms/en/static-export.png" width="100%" alt="Export as a static site: folder, languages, pages">

| | |
| --- | --- |
| Folder | where the site is on its host: `/<repository>` for GitHub Pages of a repository; empty for its own domain or `<user>.github.io` |
| Languages | each page is exported in these (`/docs` and `/en/docs`) |
| Pages | the pages to export (published ones; a page with parameters can't be chosen: it is many pages) |
| Also the pages with parameters that these pages link to | each article of a list: the links of the chosen pages to `/articles/1`, `/articles/2` … are followed and those pages exported too |

**Export** downloads `site-files.zip`. The window remembers what was chosen for the next export.

## Put it on GitHub Pages

1. Unzip it into the folder `docs/` of the repository (or into the branch `gh-pages`).
2. Commit and push.
3. In the settings of the repository, **Pages**: deploy from a branch, the branch `main` and the folder `/docs` (or `gh-pages` and `/`).

After a change in the CMS: publish it, export again, replace the folder, push.

To try it before: serve the folder with a static server under the same folder, e.g. put the files in `site/<repository>/` and run `npx serve site`, then open `http://localhost:3000/<repository>/`.

## From the command line

`lupine-cms export` does the same without the admin: it asks the running site for its published pages as a visitor, starting from the home page in each language and following the links, and writes them into a folder.

```bash
npx lupine-cms export --out=docs --base=/my-repository --url=https://me.github.io
```

| | |
| --- | --- |
| `--site` | the running server (`npm run dev`); a name under `.localhost` is asked at this computer. Without it, `HTTP_PORT` of `.env` on this computer (`--env=` for another file) |
| `--out` | the folder (`docs` for GitHub Pages) |
| `--base` | where the site is on its host: `/<repository>`; nothing for its own domain |
| `--url` | where the files will be (`https://me.github.io`): the server's address in the pages (`og:url` for sharing, `site.url` in expressions) becomes it with `--base`; without it, `--base` alone |
| `--from` | the pages to start from (`/` by default, in each language); `--follow=0`: only these, not the pages they link to |
| `--langs` | only these languages (`en,zh`) |

Only what an export wrote is replaced: the list is `.cms-export.json` in the folder, and the files of the last export that are gone now are deleted. Other files of the folder (the pictures of a README, say) stay. A folder whose `index.html` is not from an export (another site) is left alone unless `--force`; if it was overwritten anyway, git brings it back (`git checkout -- <folder>` and `git clean -fd <folder>`).

The CMS Starter has it as a script: `npm run update-docs` writes its site into `docs/` while `npm run dev` runs.

## What works and what doesn't

| Works | Doesn't |
| --- | --- |
| the pages, their texts and pictures as published | the pages that were not exported (they show the not-found page) |
| links between pages, back and forward of the browser | forms (sending needs the server), sign-in of members |
| other languages (`/en/...`) and the language switch | lists that change (they show what they showed at the export), search, `?page=2` |
| light and dark | flows, data from the app's functions after the export |

Export from the server the site really runs on, or from `npm run dev`: the files are a finished site either way (the reloads of development are switched off in them).

## Docs made with the CMS

The CMS Starter has a page `/docs` in the frame `docs`: a menu on the left (Links in a Column of the frame), the page, and "On this page" on the right.

<img src="/lupine.js/assets/doc/cms/en/site-docs.png" width="100%" alt="The docs page of the CMS Starter">

To make the docs of a project:

1. Make a page for each topic (`/docs/install`, `/docs/pages` …), with the frame `docs`. **Rich text** takes Markdown: headings, lists, code.
2. Change the menu in the frame `docs`: one **Link** for each page.
3. Publish them, then **Export as a static site** with the folder of the repository and the pages under `/docs`.

The pages are the same in the apps of the site, and they stay editable: anybody who can open the admin changes them without touching code.
