---
title: lupine.api
sidebar:
  - text: Start
    items:
      - /en/lupine.api/overview
      - /en/lupine.api/app
  - text: The API of an app
    items:
      - /en/lupine.api/routes
      - /en/lupine.api/realtime
      - /en/lupine.api/database
      - /en/lupine.api/jobs
      - /en/lupine.api/security
  - text: Running it
    items:
      - /en/lupine.api/admin
      - /en/lupine.api/deploy
---

# lupine.api

The Node.js back end of lupine.js: one server for several apps and domains, with their APIs, their web files and the pages that [lupine.web](../lupine.web/overview) renders on the server.

- [Overview](overview): what it does, the way of a request, the processes
- [The server](app): `apps/server`, the settings in `.env`, ports, SSL, logs, folders
- [Routes](routes): `ApiModule`, `ApiRouter`, requests, answers, uploads, static files
- [Realtime](realtime): WebSockets and rooms over all worker processes
- [Database](database): SQLite, MySQL and others, the helpers, shared values
- [Jobs at times](jobs): `defineJob`, once over all servers, Admin > Jobs
- [Security](security): passwords, sessions, the login guard, keys and files
- [Admin console](admin): `/admin`, its pages and who may sign in
- [Deploy](deploy): build, a release folder, updates, nginx, restarts
