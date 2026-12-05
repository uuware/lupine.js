import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { PageRouter } from './page-router';
import { PageProps } from '../models/page-props';
import { VNode } from '../jsx';

describe('PageRouter Engine', () => {

  const createDummyProps = (url: string): PageProps => ({
    url,
    query: {},
    urlParameters: {},
    renderPageFunctions: {} as any
  });

  const mockVNode = (type: any, props: any, children: any[] = []): VNode<any> => ({ $$typeof: Symbol.for('lupine.vnode'), type, props: { ...props, children }, html: [] }) as any;

  it('should correctly register and match exact basic routes', async () => {
    const router = new PageRouter();
    
    // Mocks
    const pageA = async (props: PageProps) => mockVNode('div', { id: 'A' });
    const pageB = async (props: PageProps) => mockVNode('div', { id: 'B' });
    
    router.use('/a', pageA);
    router.use('/b', pageB);

    const matchA = await router.handleRoute('/a', createDummyProps('/a'), false);
    assert.ok(matchA.vnode);
    assert.equal(matchA.vnode.props.id, 'A');

    const matchB = await router.handleRoute('/b', createDummyProps('/b'), false);
    assert.ok(matchB.vnode);
    assert.equal(matchB.vnode.props.id, 'B');

    const matchC = await router.handleRoute('/c', createDummyProps('/c'), false);
    assert.equal(matchC.routeNotFound, true, 'Should mark routeNotFound for unmatched route');
    assert.equal(matchC.vnode, null);
  });

  it('should accurately parse mandatory and optional dynamic parameters', async () => {
    const router = new PageRouter();
    let parametersExtracted: any = {};
    
    const handler = async (props: PageProps) => {
      parametersExtracted = props.urlParameters;
      return mockVNode('div', {});
    };
    
    // Matches /users/:id/details/?scope
    router.use('/users/:id/details/?scope', handler);

    const props1 = createDummyProps('/users/123/details');
    await router.handleRoute('/users/123/details', props1, false);
    assert.equal(parametersExtracted.id, '123');
    assert.equal(parametersExtracted.scope, undefined);

    const props2 = createDummyProps('/users/999/details/admin');
    await router.handleRoute('/users/999/details/admin', props2, false);
    assert.equal(parametersExtracted.id, '999');
    assert.equal(parametersExtracted.scope, 'admin');

    const props3 = createDummyProps('/users');
    const result = await router.handleRoute('/users', props3, false);
    assert.equal(result.routeNotFound, true);
    assert.equal(result.vnode, null);
  });

  it('should intercept execution via setFilter middleware', async () => {
    const router = new PageRouter();
    let filterHit = false;

    router.setFilter(async (props) => {
      filterHit = true;
      if (props.url === '/blocked') {
        return mockVNode('div', { id: 'blocked' }); 
      }
      return null; 
    });

    const handler = async (props: PageProps) => mockVNode('div', { id: 'ok' });
    router.use('/*', handler);

    const result1 = await router.handleRoute('/blocked', createDummyProps('/blocked'), false);
    assert.ok(filterHit);
    assert.ok(result1.vnode);
    assert.equal(result1.vnode.props.id, 'blocked');

    filterHit = false;
    const result2 = await router.handleRoute('/allowed', createDummyProps('/allowed'), false);
    assert.ok(filterHit);
    assert.ok(result2.vnode);
    assert.equal(result2.vnode.props.id, 'ok');
  });

  it('should wrap outputs correctly using setFramePage', async () => {
    const router = new PageRouter();

    const TopFrame = async (placeholderClassname: string, vnode: VNode<any>) => {
      return mockVNode('div', { class: 'frame' }, [vnode]);
    };

    router.setFramePage({
      component: TopFrame,
      placeholderClassname: 'internal-placeholder'
    });

    const handler = async (props: PageProps) => mockVNode('div', { id: 'inner' });
    router.use('/', handler);

    const result = await router.handleRoute('/', createDummyProps('/'), false);
    
    assert.ok(result.vnode);
    assert.equal(result.vnode.type, 'div');
    assert.equal(result.vnode.props.class, 'frame');
    assert.equal(result.vnode.props.children[0].props.id, 'inner');
  });

  it('should traverse recursively into nested sub-routers', async () => {
    const rootRouter = new PageRouter();
    const subRouter = new PageRouter();

    subRouter.use('/profile', async () => mockVNode('div', { id: 'sub-profile' }));
    rootRouter.use('/user', subRouter);

    const match = await rootRouter.handleRoute('/user/profile', createDummyProps('/user/profile'), false);
    assert.ok(match.vnode);
    assert.equal(match.vnode.props.id, 'sub-profile');

    const miss = await rootRouter.handleRoute('/user/settings', createDummyProps('/user/settings'), false);
    assert.equal(miss.routeNotFound, true);
    assert.equal(miss.vnode, null);
  });

  it('should set frameMounted when rendering partial page in frontend', async () => {
    const router = new PageRouter();
    const TopFrame = async (placeholderClassname: string, vnode: VNode<any>) => {
      return mockVNode('div', { class: 'frame' }, [vnode]);
    };

    router.setFramePage({
      component: TopFrame,
      placeholderClassname: 'internal-placeholder'
    });

    const handler = async (props: PageProps) => mockVNode('div', { id: 'inner' });
    router.use('/page', handler);

    const originalWindow = (globalThis as any).window;
    const originalDocument = (globalThis as any).document;
    try {
      const mockEl: any = {
        innerHTML: '',
        nodeType: 1,
        querySelectorAll: () => [],
        getElementsByTagName: () => [],
      };
      (globalThis as any).window = {};
      (globalThis as any).document = {
        querySelector: (selector: string) => (selector === '.internal-placeholder' ? mockEl : null),
        querySelectorAll: () => [],
        getElementsByTagName: () => [],
        createTreeWalker: () => ({ nextNode: () => null }),
      };

      const result = await router.handleRoute('/page', createDummyProps('/page'), true);
      assert.ok(result.frameMounted, 'Should set frameMounted to true when partial container exists');
    } finally {
      (globalThis as any).window = originalWindow;
      (globalThis as any).document = originalDocument;
    }
  });

  it('should enforce subDir boundary, decode urlParameters, and invoke errorHandler', async () => {
    const router = new PageRouter();
    router.setSubDir('/admin');
    router.setErrorHandler(async (err) => mockVNode('div', { id: 'err', msg: err.message }));

    router.use('/users/:name', async (props) => mockVNode('div', { name: props.urlParameters.name }));
    router.use('/boom', async () => {
      throw new Error('explode');
    });

    const decoded = await router.handleRoute('/admin/users/hello%20world', createDummyProps('/admin/users/hello%20world'), false);
    assert.equal(decoded.vnode?.props.name, 'hello world');

    // '/admin2/users/abc' must NOT match subDir '/admin'
    const nonBoundary = await router.handleRoute('/admin2/users/abc', createDummyProps('/admin2/users/abc'), false);
    assert.equal(nonBoundary.routeNotFound, true);

    const errored = await router.handleRoute('/admin/boom', createDummyProps('/admin/boom'), false);
    assert.equal(errored.vnode?.props.id, 'err');
    assert.equal(errored.vnode?.props.msg, 'explode');
  });
  it('keep: the options come last, and the page of such a route is in a box with data-keep', async () => {
    const router = new PageRouter();
    const note = async (props: PageProps) => mockVNode('div', { id: 'note' });
    const app = async (props: PageProps) => mockVNode('div', { id: 'app' });
    router.use('/note/:id', note);
    router.use('*', app, { keep: true });

    const n = await router.handleRoute('/note/1', createDummyProps('/note/1'), false);
    assert.equal(n.vnode?.props.id, 'note');
    assert.equal(n.keep, undefined);

    const a = await router.handleRoute('/me', createDummyProps('/me'), false);
    assert.ok(a.keep, 'the key of the page that stays');
    assert.equal(a.vnode?.type, 'div');
    assert.equal(a.vnode?.props['data-keep'], a.keep);
    assert.deepEqual(a.vnode?.props.style, { display: 'contents' });
    assert.equal(a.vnode?.props.children.props.id, 'app');

    // another address of the same route: the same key (on the server, and without a document, it is made again)
    const b = await router.handleRoute('/settings', createDummyProps('/settings'), true);
    assert.equal(b.keep, a.keep);
  });

  it('keep: a sub-router is not taken for options', async () => {
    const sub = new PageRouter();
    sub.use('/x', async () => mockVNode('div', { id: 'x' }));
    const router = new PageRouter();
    router.use('/sub', sub);
    const r = await router.handleRoute('/sub/x', createDummyProps('/sub/x'), false);
    assert.equal(r.vnode?.props.id, 'x');
  });
});
