---
title: The designer
---

# The designer

**Design** in Site › Pages opens a page, a frame or a global block in the designer, in a window of its own.

<img src="/lupine.js/assets/doc/cms/en/designer.png" width="100%" alt="The designer: blocks on the left, the page in the middle, the panel of the selected block on the right">

| | |
| --- | --- |
| left | **Add**: the blocks, to drag into the page; **Layers**: the tree of the page |
| middle | the page as visitors see it, at the width chosen in the toolbar |
| right | the selected block: **Content**, **Style**, **Events**; nothing selected: the page itself |
| bottom | the path of the selected block (Page › Section › Heading): press one to select it |

## The toolbar

| | |
| --- | --- |
| ← | back to the pages |
| 中文 English | the language that is edited (the texts of the page in that language) |
| phone, tablet, laptop, desktop | the width the page is shown at; the styles changed are those of that width (see Styles) |
| ☀ / ☾ | the page in the light or the dark theme (a preview: the admin keeps its theme) |
| ↶ ↷ | undo, redo |
| ⬚ | x-ray: an outline around every block, to see empty boxes and where each one ends |
| Preview | the page works: links, buttons, forms (it is not edited while preview is on) |
| Revisions | the published versions: view, changes, restore |
| Saved / Save | the draft is saved by itself a moment after a change; Save (⌘S) saves now |
| Publish ▾ | publish the draft; ▾: publish or take offline at a time |
| ↗ | the published page on the site |

## Adding blocks

Drag a block from **Add** into the page: a blue line shows where it goes. A block of the page can be dragged to another place too, and in **Layers** as well.

<img src="/lupine.js/assets/doc/cms/en/designer-layers.png" width="100%" alt="Layers: the tree of the page">

| | |
| --- | --- |
| Layout | Section (a band of the page, its content as wide as the site), Box, Row, Columns, Column, Grid, Scroll area, Space, Line, Page content (in frames) |
| Basic | Heading, Text, Rich text (Markdown), Button, Link, Icon |
| Media | Picture, Carousel |
| Navigation | Menu, Side menu, Footer menu, Button with a menu, Breadcrumb, Language switch ([Menus](menus)), Tabs, Accordion |
| Data | List (the records of a data source; its page links: links that search engines follow, page numbers, or none), Pages (the page numbers of a list anywhere on the page: **Data** the same data source as the List, a box to jump, how many on a page `?size=`), Refresh by itself |
| Form | Form, Field, Input, Send button |
| Ready-made sections | a header with a menu, a hero, two columns, three cards, layouts, a call to action, a footer: several blocks at once |

The app may add its own blocks ([For developers](code)); they are in Add too.

**Select**: click a block in the page, or in Layers. The keyboard:

| | |
| --- | --- |
| ↑ ↓ | the block before, after |
| ← → | the block around it, the first block inside |
| Alt + ↑ ↓ | move it up, down |
| Delete | delete it |
| ⌘C ⌘X ⌘V | copy, cut, paste after |
| ⌘D | duplicate |
| ⌘Z, ⇧⌘Z | undo, redo |
| Enter | to the fields of the block |
| Esc | select nothing |

The right button of the mouse on a block: duplicate, copy, cut, paste after, wrap in a box or a row, unwrap (keep what is inside), move up or down, select the parent, delete.

## Content

**Content** has the fields of the block: the text of a heading, the address of a link, the picture of a Picture …

- A text field has a value in each language; the chips under it (`zh` `en`) show which languages have one. The toolbar chooses the language that is edited.
- **{{ }}** inserts a value: a field of the record (`{{record.title}}`), of an item of a list (`{{item.name}}`), a param of the address (`{{params.id}}`), the member signed in, a text of the site.
- **fx**: the whole field is an expression, such as `item.stock > 0 ? 'In stock' : 'Sold out'` (the functions: [For developers](code#expressions)).
- **Settings of this element**: its name (in Layers), **Shown when** (an expression), **Shown on** (some widths only), **Switched off** (kept in the page, not shown), **Locked** (not moved or deleted by mistake).

With nothing selected, the panel is the page: its address, title, description and share image (for search engines and sharing), its frame, **Who may see it** (only signed in, or some roles: [Members](members)), and its **Data** ([Data](data#a-page-shows-records)).

<img src="/lupine.js/assets/doc/cms/en/designer-data.png" width="100%" alt="The panel of the page: address, title, frame, data">

## Styles

<img src="/lupine.js/assets/doc/cms/en/designer-style.png" width="100%" alt="Style: the widths, size, spacing">

**Changes apply to** chooses the width that a change is for:

| | |
| --- | --- |
| All widths | phones and wider: the base style |
| ≥768 tablet, ≥992 laptop, ≥1400 wide | from that width on (a dot marks the widths that have changes of their own) |
| Pressed | while it is pressed (buttons) |

So a row of three cards on a laptop can be one card under the other on a phone: Columns has **Side by side from** (the width from which they are side by side), and the styles of each width change the rest.

<img src="/lupine.js/assets/doc/cms/en/designer-phone.png" width="100%" alt="The page at the width of a phone">

The groups: **In its container**, **Size** (width, height, min and max, ratio), **Spacing** (margin and padding), **Layout** (direction, alignment, gap), **Text** (size, weight, color, line height; a box gives them to the texts inside), **Background**, **Border** (width, color, radius), **Effects** (such as a shadow), **Position**. A label in blue has a value of its own; **×** clears it.

Colors may be colors of the theme (`$text`, `$textSecondary` …: they change with light and dark) or of the site (Site settings › Colors), so the dark theme works without a second style.

## Events

**Events** say what happens when a block is pressed (buttons, links, boxes), a field is changed, a form is sent or a page is shown.

<img src="/lupine.js/assets/doc/cms/en/designer-events.png" width="100%" alt="Events: When pressed, Go to a page">

| Action | |
| --- | --- |
| Go to a page | a page of the site or an address (also the link field of a button); `#anchor` scrolls to the block of this page with that anchor, `/page#anchor` to one of another page |
| Go back | |
| Open an address | outside the site (a browser, the mail app) |
| Show a message | a toast: info, success, error |
| Set a value of the page | a value of the page (`state.count`), with an expression (`state.count + 1`); blocks show it with `{{state.count}}` |
| Switch the language | |
| Switch the colors (light, dark) | light ⇄ dark, light, dark or as the device; kept on the device. `{{theme}}` is `light` or `dark` (a sun or a moon on the button) |
| Send the form it is in | |
| Check the form | without sending it: all of it or some fields (a step of a long form), **Also on the server** for what only the server knows; the next actions run only when it is right |
| Set a field of the form, Empty the form | |
| If … (otherwise …) | actions for each case; in each other up to 3 deep |
| Load the data of the page again | |
| Run a flow (on the server) | with an input (`{"id": "{{item.id}}"}`); the next actions run only when it went right. **Ask first** asks before |
| Call the app's function | functions that the app defines ([For developers](code)) |
| Sign the member out | |

The actions run one after another. A form has **When it was saved** (the record) and **When it failed** (`error.message`) too.

## Revisions

<img src="/lupine.js/assets/doc/cms/en/designer-revisions.png" width="100%" alt="Revisions of a page">

**Revisions** lists what was published: **View** shows that version (Esc goes back), **Changes** lists what is different, **Restore** makes it the draft again.

<img src="/lupine.js/assets/doc/cms/en/designer-publish.png" width="100%" alt="Publish ▾: at a time">
