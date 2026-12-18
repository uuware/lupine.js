---
title: Pages
---

# Pages

**Site › Pages** lists everything the site shows, in three kinds:

| | |
| --- | --- |
| **Pages** | a page with an address: `/`, `/about`, `/articles/:id`. Its id names it (`home`, `about`); the address is what visitors open |
| **Frames** | what is around pages: the header, menus, the footer. A page goes into the **Page content** block (the slot) of its frame. A site has a default frame; a page may choose another one, or none |
| **Global blocks** | parts that pages and frames share, such as the header and the footer: change it once, it is changed everywhere |

<img src="/lupine.js/assets/doc/cms/en/pages.png" width="100%" alt="Site › Pages: pages, frames and global blocks">

On each row:

- the title (open it in the designer) and the id;
- the address, and whether it is **Published**, **Published · changed** (changes not published yet) or a **Draft**;
- **↗** opens the published page on the site (pages without parameters);
- **Design** opens the page in the designer, in a window of its own;
- **Publish** (when there are changes) and **Unpublish** (take it back: visitors no longer see it);
- **⋯** for the rest.

<img src="/lupine.js/assets/doc/cms/en/pages-menu.png" width="560" alt="The ⋯ menu of a page">

| ⋯ | |
| --- | --- |
| Publish at a time… | the page is published then by itself (also: the revision that is published, see below) |
| Take offline at a time… | for an offer that ends, for example |
| Copy | a new page with the same content |
| Copy for en | a page of its own for one language (see Languages) |
| Export | the page in a file, to import in [Export / import](site) (here or on another server) |
| Delete | asks first; a deleted page is gone with its revisions |

The buttons on top make a page, a frame or a global block; **Media** is the media library, **Export as a static site** puts pages on hosts without a server ([Export as a static site](static)), **Export…** puts chosen pages (one or many, with a search, all or none) into one file of [Export / import](site), **Site settings** the name, languages and colors of the site ([Site settings](site)).

<img src="/lupine.js/assets/doc/cms/en/export-parts.png" width="100%" alt="Export…: pages chosen from a list">

A site may have hundreds of pages: **Search…** finds them by id, address and title, and a list longer than 50 is shown 50 at a time (‹ 1 / 7 › under it).

## A new page

The list has a tab each for pages, frames and global blocks (with how many there are); the button **+** makes one of the tab's kind. The list shows the title, the address, the state and when and by whom a page was last changed; a press on a heading sorts by it (again: the other way, a third time: off). Long lists have pages: the page numbers, 20, 50 or 100 a page, and a box to go to a page. The sort and the size of a page are kept in the browser.

**+ Page** asks for the id, the address and the title, and a start: an empty page or a template: blank, a title and text, an article, questions, a landing page, or a layout (a header, a menu row or a menu at the left, the body, an aside, a footer).

<img src="/lupine.js/assets/doc/cms/en/page-new.png" width="100%" alt="A new page: id, address, title and a template">

- The id is a-z, 0-9, `-` and `_`. It names the page in links of the designer and in the export.
- The address starts with `/`. A part with `:` is a parameter: `/blog/:id` is one page for `/blog/1`, `/blog/2` …; the page reads it as `params.id` (a text `Post {{params.id}}`, a data source that takes the record of that id).
- A page that nobody opens by an address (a part to put somewhere) is a global block instead.

**Make and open** opens it in the [designer](designer).

## Drafts, publishing and revisions

What the designer changes is a **draft**: it is saved by itself a moment after each change (or with ⌘S / Ctrl+S). Visitors see the **published** version until **Publish**.

- Each publish is a **revision**. The **Revisions** button of the designer lists them: **View** an old one, see its **Changes**, or **Restore** it (it becomes the draft; publish it to show it).
- **Publish at a time** and **take offline at a time** wait on the server. A planned publish takes the revision of then; a change made after it shows a warning on the plan ("later changes are not in it").
- A page that is not published is not found by visitors (the 404 page of the site), but the designer shows it.

## Frames

A frame is a page around pages. Its **Page content** block (in Layout) marks where the page goes.

<img src="/lupine.js/assets/doc/cms/en/designer-frame.png" width="100%" alt="The frame docs: a menu on the left and the page content">

The CMS Starter has these frames: `site` (a header on top, the page, a footer), `docs` (a menu on the left), `dashboard` (a menu as high as the window, a tab bar on phones), `portal` (a menu, the page and a column on the right) and `app` (a tab bar at the bottom). A page chooses its frame in the page panel of the designer (nothing selected): **Frame**: the default one, another, or **No frame** (a landing page).

## Global blocks

A global block is a part that is used in several places: the header, the footer, a banner. In a page or a frame it is one block (**Global block**, in the Layers its name); **Edit this global block →** opens it.

<img src="/lupine.js/assets/doc/cms/en/designer-global.png" width="100%" alt="The global block footer in the designer">

A global block can let the pages that use it change some things: in the global block, select a block and press the name of a field ("Let the pages that use this global block change this"); the panel of the global block lists them as **What a use may change**. A page that uses it then has these fields, for example another copyright line in the footer of one frame.

### Making frames and global blocks from what is there

The ▾ next to **Save** in the designer has **Save as…**, **Save as a frame…** and **Save as a global block…** (frames and global blocks also **Save as a page…**): what is there now, with the changes not saved yet, becomes a new copy (a frame gets a **Page content** block when it has none), which the designer then opens; the one you came from stays as it was saved. In the designer, the menu of a block (right click, in the page or the Layers) has **Save as a global block…**: the block becomes a global block, published, and it is put in its place (unless **Here** is unchecked).

### Pages in the admin menu

**In the admin menu** of the page panel puts a page under **Manage** in the menu of the admin (a text, an icon, an order); it opens there. Such a page is for admins unless **Who may see it** says otherwise, and it has no frame. Its lists, forms and buttons work with records through flows, as on any page: this is how the pages that manage a [module](data#modules) are made.

## Languages

A site has languages (Site settings: the first one is the default). On the web the default language has no prefix (`/about`) and the others have theirs (`/en/about`); search engines see each language at its own address. Apps have a language setting instead.

There are two ways to have a page in several languages:

- **One page, its texts in each language** (the usual way). In the designer, the language buttons of the toolbar choose the language that is edited; each text field shows which languages it has (`zh` `en`). A text without the language shows the default one.
- **A copy for one language**: ⋯ › **Copy for en** makes the page `en:about`, a page of its own for `/en/about`. Use it when a language needs other content, not only other words.

The language switch of the site (in the header of the CMS Starter) is a block, and buttons can switch it too (the action **Switch the language**).

## Pages with parameters

`/articles/:id` is one page for every article. Its data source takes the record by `params.id` ([Data](data#a-page-shows-records)), and its texts use the fields of the record (`{{record.title}}`). An id that has no record shows the 404 page.

**Data › Make pages…** makes such pages for a collection: a list, the page of a record, new and change forms.
