---
title: Menus
---

# Menus

**Menus** in the admin menu keeps the menus of the site: the main menu of the header, the footer's links, a side menu of the docs … A menu is made once and shown by blocks on any page; a page that is added to it shows up in every place that shows the menu.

## A menu

A menu is a tree of items. Its texts are in each language of the site; a menu may also have a copy for one language (**Language copy…**), when that language needs other items, not only other words. A menu is saved, then published, like a page: visitors see the published one, the designer and its preview show what is saved.

| | |
| --- | --- |
| + Item | an item at the end (↑ ↓ move it, → puts it under the item above it, ← takes it out, ⧉ copies it, ✕ deletes it with what is under it) |
| + Pages | several pages at once, each an item |
| + Records | items made from the records of a collection (the latest articles) |

## An item

| | |
| --- | --- |
| Text | in each language |
| Goes to | **a page** of the site, **an address** (`https://…`, `/somewhere`), **records**, **nothing** (an item that only holds others), **sign out** |
| Page | the page, with the values of its address (`/articles/:id`: which article, picked from its records); a query and an anchor (`#part`) |
| Records | a collection, how many, their order, the field that is the text, a filter, and the page each record opens (with the parameter that takes its id) |
| New window, icon, description, badge | how it looks (the description: under the text in big menus; the badge: "new", a number) |
| Who sees it | everybody, guests only, members only, and roles |
| Panel | a global block that opens under the item: a big menu with columns, pictures, anything |
| Off | hidden, not deleted |

What a visitor can't open is not shown: a page that is not published, a page only for members (to a guest), a page whose address misses a value. The item of the current page is marked, and the items above it (for the breadcrumb and the side menu).

## Blocks

| | |
| --- | --- |
| Menu | a row (or a column) of items; sub items open below; on narrow screens a ☰ button; looks: links, a line under, pills, buttons |
| Side menu | a tree with the current page open; all of it or the part under the current top item; a bar that opens it on phones |
| Footer menu | items with sub items become columns (a title and its links) |
| Button with a menu | a button whose items open below it |
| Breadcrumb | the items down to the current page (Home / Docs / Pages) |
| Language switch | the languages of the site, as links or as a button |

Each block has **Menu of the site**; with none chosen it shows items of its own (typed in the block), as the blocks did before menus.

The starter site has them as global blocks too (Global blocks in the designer's Add): **Menu in a row** (`nav-row`), **Side menu** (`nav-side`), **Footer menu** (`nav-footer`), **Breadcrumb** (`nav-breadcrumb`) and **Button with a menu** (`nav-button`), besides the **Header (logo + menu)** and the **Footer**. Put one on a page or a frame; change it once and every page that has it changes.

## For developers

`GET /api/cms/menu?id=main&path=/docs/2&lang=en` answers a menu as a visitor sees it (texts in the language, addresses, the current item). In a page the menus that its blocks use come with the page.
