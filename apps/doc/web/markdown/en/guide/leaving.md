---
title: If you leave lupine.js
---

# If you leave lupine.js

A small framework should be easy to leave. What you build with it stays yours, in plain forms that other tools read.

## Your data

- **The database** is yours: SQLite, MySQL or PostgreSQL, tables with plain columns. A collection of lupine.cms is one table, `$__c_<name>`, one column per field; dates are ISO text, lists and objects JSON text. Any SQL tool reads it.
- **Records as CSV**: the data screen of the designer downloads all records of a collection ([Data](../cms/data)).
- **Everything at once**: a backup of the whole site ([Database › The whole site](../lupine.api/database)) is one `.tar.gz` with `db.json.gz` (every table as JSON), the files as they are on disk, and a `manifest.json` with the `CREATE TABLE` of each table. `lupine-backup download` gets it from the server; `tar xzf` opens it.
- **Media** are files in the data folder (`cms-media/`), or in your own S3 bucket.
- **Members**: their passwords are scrypt hashes (salt and parameters in the stored text), which any scrypt library can check; sign-ins with Apple, Google and WeChat are kept by the ids those providers give.

## Your pages

- A site of lupine.cms becomes **plain HTML** with `lupine-cms export` ([Export as a static site](../cms/static)): pages, pictures, styles and scripts. It runs on any static host without a server.
- **Site › Export / import** writes pages, collections, flows and media as one JSON file you can read ([Site](../cms/site)).

## Your code

- Pages and components are TSX with signals; the API is functions that take a request and answer it. The ideas map to other frameworks (React/Solid components, Express/Fastify routes), so code moves piece by piece.
- Nothing calls home: no account, no license key, no service of ours between your users and your server. The packages are MIT, the source is on GitHub; a version you have keeps working.
- Payments, push, backups, sign-ins talk to Stripe, Alipay, WeChat Pay, APNs, FCM, S3 … directly with their public APIs, under your own accounts.

## Leaving step by step

1. Make a backup of the whole site and keep it.
2. Export the CMS site as static HTML if its pages should stay online meanwhile.
3. Move the tables to the new system with SQL or the CSV files; media are files to copy.
4. Rebuild the logic of flows in the new system (each flow is listed with its steps in the designer, and in the JSON of the export).
