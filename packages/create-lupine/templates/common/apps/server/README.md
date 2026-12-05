# server

The server that runs the web apps of this repository (and of a project made with create-lupine): `src/index.ts` reads `.env`, finds the apps of `APPS` with their domains (`DOMAINS:<app>`) and databases, and starts lupine.api with a process per CPU core. `src/server-loader.ts` restarts it when it is rebuilt in development.

```bash
npm run dev               # build in watch mode and run with .env.development
npm run build && npm run start-production
```

What can be set: `.env.sample`.
