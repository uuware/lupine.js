---
layout: home
title: Lupine.js Doc
sidemenu-width: 260px
github-title: View on GitHub
github-link: https://github.com/uuware/lupine.js

lang:
  title: English
  id: en

hero:
  name: Lupine.js
  text: Approachable, Fast, Full-stack
  tagline: Web sites, back ends and native apps with signals and TSX.
  actions:
    - theme: brand
      text: Get Started
      link: /en/guide/quick-start
    - theme: alt
      text: View on GitHub
      link: https://github.com/uuware/lupine.js

nav:
  - text: Guide
    link: /en/guide/introduction
  - text: Web
    link: /en/lupine.web/overview
  - text: Native
    link: /en/native/overview
  - text: Server
    link: /en/lupine.api/overview
  - text: CMS
    link: /en/cms/overview
  - text: Demo
    link: /demo
    target: _blank

sidebar:
  - submenu: /en/guide
  - submenu: /en/essentials
  - submenu: /en/lupine.web
  - submenu: /en/lupine.web.components
  - submenu: /en/native
  - submenu: /en/native-components
  - submenu: /en/lupine.api
  - submenu: /en/lupine.press
  - submenu: /en/cms
  - text: Articles
    items:
      - /en/articles/introduce-lupine.js
      - /en/articles/lupine-cms
      - /en/articles/lupine-cms-apps
      - /en/articles/lupine-cms-logic
      - /en/articles/cross-platform-app
      - /en/articles/lupine-native-5-platforms
      - /en/articles/components-tour
      - /en/articles/harmonyos-next
      - /en/articles/mini-programs
      - /en/articles/js-machine-code
      - /en/articles/hot-reload
      - /en/articles/ssr-comparison
      - /en/articles/css-in-js-lupine.js
      - /en/articles/lupine-image-editor
      - /en/articles/lupine-pdf-editor
      - /en/articles/lupine-notes-and-tools

styles:
  ':root': { '--primary-accent-color': '#0ac92a' }
  # body: { font-family: var(--font-family-base); }
  '.markdown-body ul': { list-style: disc, padding-left: 1.5rem }
  '.markdown-body ol': { list-style: decimal, padding-left: 1.5rem }
  '.markdown-body table': { display: block, overflow-x: auto, border-collapse: collapse, margin: 1rem 0 }
  '.markdown-body th, .markdown-body td': { padding: 6px 12px, text-align: left, vertical-align: top, border-bottom: 'var(--primary-border)' }
  '.markdown-body th': { font-weight: bold }
  '.markdown-body thead:not(:has(th:not(:empty)))': { display: none }
  '.markdown-body blockquote': { margin: 1rem 0, padding: 0.25rem 1rem, border-left: 4px solid var(--primary-accent-color) }
  '.markdown-body :not(pre) > code': { padding: 1px 5px, border-radius: 4px, background-color: var(--secondary-bg-color) }

features:
  - title: Reactive, no virtual DOM
    details: 'A component function runs once; when a signal changes, only the places that have read it are updated. No compiler of its own; the smallest page is 7.1 KB gzipped.'
  - title: Full stack with SSR
    details: 'lupine.api is a back end in the style of Express with server-side rendering: the first page is complete HTML with styles and theme.'
  - title: Five platforms
    details: 'lupine.native makes iOS, Android, macOS, Windows and web apps from the same TSX, with native controls.'
  - title: Components
    details: 'One set of components for apps and web pages: forms, pickers, overlays, lists, charts, games, light and dark themes, languages; plus rich-text, image and PDF editors for the web.'
  - title: Hardly any dependencies
    details: 'No huge tree of packages: fast builds, simple deployment.'
  - title: Documentation sites
    details: 'lupine.press turns Markdown into documentation in several languages, which GitHub Pages hosts for free.'
---
