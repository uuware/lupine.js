import { start } from '../../../app/src/index.web';

// The page for GitHub Pages (https://<user>.github.io/lupine-template-doc-starter/): the app without the server, in the
// folder of the project. Its 404.html sends other addresses of the folder to this page. npm run build, then npm run cp-docs.
start(document.querySelector<HTMLElement>('.lupine-root') || document.body, '/lupine-template-doc-starter');
