import { bindRenderPageFunctions, bindRouter, getRenderPageProps, isFrontEnd, PageProps, PageRouter, setDefaultPageTitle, setMeta } from 'lupine.web';
import { AppPage } from '../../app/src/index.web';
// the primitives of the app in the page that the server renders
import 'lupine.native.core/web/server';

// The page of the site is the app (apps/native-demo/app), in the same bundle. keep: the app is made once and stays; when
// the address changes (#components, the back button, a link of the site) it follows the address itself. /note/<id> is a
// page of the site itself, before the app: the server renders it for links (the title, the note's text); while it is
// shown the app is hidden, and its link back (/) shows the app again at that address. /admin: web/src/admin (lupine.json).

setDefaultPageTitle('Lupine Demo');
// fetchData of the pages in the browser (the server has its own); the pages here only get JSON. A site with sign-in
// takes fetchData of lupine.api/admin (with the token), as lupine-template-fullstack-starter does (web/src/services/fetch-data.ts).
if (isFrontEnd()) {
  bindRenderPageFunctions({
    baseUrl: (url = '') => url,
    fetchData: async (url: string) => ({ json: await fetch(url).then((r) => r.json()).catch(() => undefined) }),
  });
}

// /note/12: a link to a note shows its text in a chat or a search engine (getRenderPageProps().renderPageFunctions.fetchData
// gets the data while the server renders the page)
const NotePage = async (props: PageProps) => {
  const response = await getRenderPageProps().renderPageFunctions.fetchData(`/api/notes/${Number(props.urlParameters.id)}`);
  const note = response.json?.note;
  if (!note) return <div>No such note</div>;
  setMeta('og:title', `Lupine Demo: ${note.text.slice(0, 60)}`);
  setMeta('og:description', note.text);
  setMeta('og:type', 'article');
  return (
    <div style='padding: 16px; font-family: system-ui, sans-serif'>
      <p>{note.text}</p>
      <a href='/'>Lupine Demo</a>
    </div>
  );
};

const pageRouter = new PageRouter();
pageRouter.use('/note/:id', NotePage);
pageRouter.use('*', AppPage, { keep: true });
bindRouter(pageRouter);
