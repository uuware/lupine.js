---
title: "Eight apps, no page code: what we built with lupine.cms"
description: "A coffee shop with coupons and online payment, a Q&A forum, bookings, a money book, team tasks, invoices, a book reader and a card gallery: each one a lupine.cms site of pages, data, rules and flows, without page code, and each one on the web, iOS, Android, macOS and Windows. What they do, and what building them taught the CMS."
---

# Eight apps, no page code: what we built with lupine.cms

![Eight apps built with lupine.cms](/lupine.js/assets/doc/cms-articles/cms-apps-grid.png)

Every CMS can make a blog. The question is what happens at the first thing that is not a page: a cart, a booking that must not clash with another, a total that has to be right, a screen in the kitchen that changes when an order comes in.

To find out, we took eight kinds of apps that people use every day and rebuilt each one with [lupine.cms](https://uuware.github.io/lupine.js/en/articles/lupine-cms), side by side with the real thing:

| Our app | Like |
| --- | --- |
| Coffee shop | Luckin, Starbucks |
| Q&A forum | Stack Overflow |
| Bookings | Fresha, Calendly |
| Money book | Money Manager |
| Team tasks | Trello, Asana |
| Invoices | Zoho Invoice |
| Books | WeChat Read, Qidian |
| Card gallery | the home screens of app stores |

The rule was strict: **no page code**. Each app is one site of pages, collections, rules and flows: what the designer saves, kept as a template file of 460 to 1,200 lines. The app that runs it is the same small shell for all of them. Whenever an app needed something the CMS could not do, we did not write it into the app; we added it to the CMS, as a setting that every site can use.

The screenshots below are from the apps themselves: from their automated test runs on an Android phone and the iOS Simulator, and from the same pages on the web. They are the same pages everywhere.

## The coffee shop

![Ordering a coffee: menu, options, cart with a coupon, pickup number, receipt, the board of numbers](/lupine.js/assets/doc/cms-articles/cms-shop-journey.png)

The biggest of the eight, and the one that pushed the CMS hardest. A customer:

1. picks from the **menu**; a drink with options (size, temperature, milk, sugar) opens a sheet to choose them;
2. reviews the **cart**, which lives on the device, not on the server, and can type a **coupon**: money off from a total, a percent off, valid between two days, so many uses;
3. gets a **pickup number** on a page that **updates by itself** while the order is made. It works for guests too, who only have the order's secret code;
4. can **pay online**, and print a **receipt**.

At a table, the customer scans the table's QR code and the order goes to that table. Staff have a **kitchen board** that fills as orders come in, today's orders, sold-out switches, the tables' QR codes, and a screen for the counter with the numbers being made and ready. When an order is ready, the member gets a **notice**. Members also see their past orders, collect points and can **order again** in one press.

The coupon check, the payment and the live pickup number are all flows and settings; how they work is in the next article, [Business logic without a backend](https://uuware.github.io/lupine.js/en/articles/lupine-cms-logic).

## The Q&A forum

![The Q&A forum: questions, a question with answers and votes, asking a question](/lupine.js/assets/doc/cms-articles/cms-app-forum.png)

Members ask in **Markdown** (a toolbar and a preview) with **tags**. Others answer, **vote** up or down (once each) and comment. The asker accepts the best answer, and votes and accepted answers give **reputation**. Visitors read questions by newest, by votes or without answers, browse tags and search.

Moderation is built from the same parts: members report posts, three open reports hide a post until a moderator looks at it, and a member may write at most 6 posts in 10 minutes. Search engines get a sitemap with every question.

## Bookings

![Bookings: services, free times of a day, my bookings](/lupine.js/assets/doc/cms-articles/cms-app-booking.png)

A hair salon. A member picks a service, a stylist and a day, and sees only the **free times**: the stylist's working hours, cut by the length of the service, minus what is booked. A time is **never booked twice**: the server refuses a booking that overlaps another one of the same stylist, also when two people press at the same moment. Members cancel up to two hours before; stylists see their day on a **schedule** with a column each; the evening before, every member is reminded.

## The money book

![The money book: a month with charts, a new entry, budgets](/lupine.js/assets/doc/cms-articles/cms-app-money.png)

A personal book of what one spent and earned. The month page has the totals, the last six months as columns and the spending by category as a donut, all from one data source that groups and sums. Categories have **budgets**. **Recurring entries** (the rent on the 1st) are written by the server every month. An entry made **offline** is kept on the phone and sent when the connection is back. A member's records are theirs alone, by one rule: `{ created_by: '$USER' }`. It holds for the pages, the charts and the CSV download.

## Team tasks

![Team tasks: the board, a task with comments, the calendar](/lupine.js/assets/doc/cms-articles/cms-app-tasks.png)

A member makes a team and shares its code. Tasks sit on a **board**, with a column per status: a card is held and dragged to another column and saved. They also sit on a **calendar**, where dragging changes the due day. Comments have replies and **@mentions**, assignees are told, and a bell shows what is new. The board, the bell and the comments are **live**: what the others do shows up without a reload. Which records a member sees is one rule that reads the team memberships.

## Invoices

![Invoices: what is owed, an invoice with its lines, printing](/lupine.js/assets/doc/cms-articles/cms-app-invoice.png)

For a freelancer or a small business. An invoice has **lines** (item, quantity, price), and the server works out the subtotal, the tax and the total. Its status only goes the **allowed ways** (draft → sent → paid, or void), and only a draft can be changed. Every change is kept in its **history**. The invoice page **prints** as the invoice itself, without the menu or buttons. The first page shows what is owed, what is overdue and what was paid this month.

## Books

![Books: the shelf, a book, the reader](/lupine.js/assets/doc/cms-articles/cms-app-book.png)

Books in chapters with a reader that has its own settings, a shelf that remembers where the member stopped, books for members only, reviews with stars, and a notice when a kept book gets a new chapter. The number of chapters and the latest chapter of a book are **rollups**: fields that the CMS keeps right when chapters are added or removed. An admin imports a whole text and the CMS cuts it into chapters.

## The card gallery

![The card gallery: groups of cards in different layouts](/lupine.js/assets/doc/cms-articles/cms-app-cards.png)

A home screen made of groups, like an app store's: a grid, a row that scrolls, a ranking, bento, icons, chips. Each group is a **record** that says its layout, which of the 26 starter cards it uses, its background and the decorative line under its title. An admin rearranges the whole home page in a form, not in the designer. A palette chosen in the header recolors the whole site and is kept on the device.

## What the apps taught the CMS

Each app ran into something a plain CMS does not have. Each of those became a setting of lupine.cms, so the next site gets it for free:

| An app needed | lupine.cms now has |
| --- | --- |
| a cart, a table's QR code | values kept on the device (`local.x`), records read by a secret code (`key`) |
| order status for guests, a kitchen board | **live** data sources: a page loads again when its collection changes |
| "your coffee is ready" | the flow step **notify**, the blocks NoticeBell and NoticeList |
| coupons, payments | rule checks in flows, `_inc` counters, `payment.create` with a provider of a few lines |
| charts of a month | the data source **aggregate**: group by day, week, month; count, sum, average |
| chapters, what a customer owes | **rollup** fields that stay right |
| no double booking | **free times** (`slots`) and **no overlap** of a collection |
| invoices that can't be rewritten | allowed **transitions** of a status, **history** of every change, **print** |
| a forum | one vote each (`uniqueTogether`), limits of how often, tags, search, sitemap, RSS |
| a money book on the subway | forms that work **offline** |

## How we know they work

Every app has two kinds of tests, and neither needs page code:

- **Server tests**: `cmsTestSite(bundle)` loads the app's site into a database in memory, and `node --test` runs its flows and opens its pages as a guest, a member or the staff. The shop's test, for example, places orders with each coupon, checks that a used-up or expired coupon is refused, pays an order and prints its receipt.
- **Device tests**: the real app is built, installed and driven on an Android phone and the iOS Simulator: it presses buttons, types into forms and checks what the screen shows. The coffee shop alone has 48 checks, from the first coffee to the kitchen board. The screenshots in this article are from these runs.

## What's next

The apps look different, but they are made of the same few ideas: collections with rules, flows with steps, and data sources that can be live. The next article opens up the coffee shop to show them: [Business logic without a backend: flows, rules, live pages and payments](https://uuware.github.io/lupine.js/en/articles/lupine-cms-logic).

- The first article: [lupine.cms: design a page in the browser, get the web site and the apps](https://uuware.github.io/lupine.js/en/articles/lupine-cms)
- Documentation: [Building apps with lupine.cms](https://uuware.github.io/lupine.js/en/cms/apps)
