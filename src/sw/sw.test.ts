// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import source from './sw.js?raw';

const ORIGIN = 'https://system-intelligence.com';
type Handler = (event: any) => void;

/** Runs the worker template against in-memory `self`, `caches` and `fetch`. */
function load(fetchImpl: (input: any) => Promise<Response>, dev = false) {
  const handlers: Record<string, Handler> = {};
  const stores = new Map<string, Map<string, Response>>();
  const key = (r: any) => new URL(typeof r === 'string' ? r : r.url, ORIGIN).pathname;
  const caches = {
    open: async (name: string) => {
      const store = stores.get(name) ?? new Map<string, Response>();
      stores.set(name, store);
      return {
        match: async (r: any) => store.get(key(r))?.clone(),
        put: async (r: any, response: Response) => void store.set(key(r), response),
      };
    },
    keys: async () => [...stores.keys()],
    delete: async (name: string) => stores.delete(name),
  };
  const skipWaiting = vi.fn(async () => {});
  const self = { skipWaiting, location: { origin: ORIGIN }, addEventListener: (type: string, h: Handler) => (handlers[type] = h) };
  const code = source.replace('__DEV__', String(dev)).replace('__VERSION__', 'test').replace('__PRECACHE__', '["/","/assets/main.js"]');
  new Function('self', 'caches', 'fetch', code)(self, caches, fetchImpl);

  const run = async (type: string) => {
    let done: Promise<unknown> | undefined;
    handlers[type]({ waitUntil: (p: Promise<unknown>) => (done = p) });
    await done;
  };
  const request = (path: string, { method = 'GET', mode = 'cors', origin = ORIGIN } = {}) => {
    let response: Promise<Response> | undefined;
    handlers.fetch({
      request: { url: origin + path, method, mode },
      respondWith: (p: Promise<Response>) => (response = p),
      waitUntil: () => {},
    });
    return response;
  };
  return { stores, caches, run, request, skipWaiting };
}

const file = (body: string, type = 'text/javascript') => new Response(body, { headers: { 'content-type': type } });
const online = async (input: any) => (input === '/' ? file('page', 'text/html') : file('code'));
const offline = async (): Promise<Response> => {
  throw new TypeError('offline');
};

describe('service worker', () => {
  it('leaves API calls, other origins and non-GET requests alone', () => {
    const sw = load(online);
    expect(sw.request('/v1/user/me')).toBeUndefined();
    expect(sw.request('/assets/main.js', { origin: 'https://service.system-intelligence.com' })).toBeUndefined();
    expect(sw.request('/assets/main.js', { method: 'POST' })).toBeUndefined();
  });

  it('caches nothing and takes over at once under the dev server', async () => {
    const sw = load(online, true);
    await sw.run('install');
    expect(sw.skipWaiting).toHaveBeenCalled();
    expect(sw.stores.size).toBe(0);
    expect(sw.request('/', { mode: 'navigate' })).toBeUndefined();
    expect(sw.request('/icons/a.png')).toBeUndefined();
  });

  it('serves the precached page and assets when offline', async () => {
    let network = online;
    const sw = load((input) => network(input));
    await sw.run('install');
    network = offline;
    expect(await (await sw.request('/dashboard', { mode: 'navigate' }))!.text()).toBe('page');
    expect(await (await sw.request('/assets/main.js'))!.text()).toBe('code');
  });

  it('does not cache the HTML fallback as an asset', async () => {
    const sw = load(async () => file('<html>', 'text/html'));
    await sw.request('/assets/removed.js');
    expect(sw.stores.get('si-shell-test')!.size).toBe(0);
    await expect(sw.run('install')).rejects.toThrow('/assets/main.js');
  });

  it('refreshes a cached image in the background', async () => {
    let body = 'old';
    const sw = load(async () => file(body, 'image/png'));
    await sw.request('/icons/menu/a.png');
    body = 'new';
    expect(await (await sw.request('/icons/menu/a.png'))!.text()).toBe('old');
    await vi.waitFor(async () => expect(await (await sw.request('/icons/menu/a.png'))!.text()).toBe('new'));
  });

  it('removes only its own outdated caches', async () => {
    const sw = load(online);
    for (const name of ['si-shell-old', 'si-shell-test', 'si-images-v1', 'other']) await sw.caches.open(name);
    await sw.run('activate');
    expect([...sw.stores.keys()]).toEqual(['si-shell-test', 'si-images-v1', 'other']);
  });
});
