# doc

The documentation site of lupine.js, in English and Chinese: https://uuware.github.io/lupine.js/. Made with lupine.press from the Markdown files in `web/markdown/en` and `web/markdown/zh`; the component demo is at `/demo`.

```bash
npm run doc:build                        # in the root; Markdown -> web/src/markdown-built (twice: the pages come after the bundle)
npm run dev                              # in the root, with DOMAINS of .env: the site at http://localhost:11080
npm run cp-docs                          # the built site into docs/ for GitHub Pages
```
