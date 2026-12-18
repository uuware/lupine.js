# The site a new installation starts with

When the site has no page, collection or flow yet (a new database), the server imports `site.cms.json` from this
folder (it is copied to the app's data folder by the build). Without it, the site starts with the starter site of
lupine.cms: sample pages, articles, and a contact form that a flow saves.

To start new installations with your own site: in `/admin`, Site › Export / import, download the file (with the
records and media files you want), and put it here as `site.cms.json`.
