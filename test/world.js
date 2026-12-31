/**
 * A small Trello and a small Automatio, both in memory, for a real Chrome.
 *
 * The Power-Up's pages are served at their real address with the headers
 * GitHub Pages sends. The Trello side is a page on trello.com that speaks to them
 * through Trello's own client library (power-up.min.js, from Trello), so the
 * storage, the popups and the encryption are Trello's code and not a copy.
 */
import { readFile } from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import { extname } from 'node:path';
import { chromium } from 'playwright-core';

export const HOST = 'https://automatio-co.github.io/automatio-trello';
const PUBLIC = new URL('../public/', import.meta.url);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json' };

/** What GitHub Pages sends with every file, besides its type. */
const HEADERS = { 'access-control-allow-origin': '*', 'cache-control': 'max-age=600' };

/** Automatio: sign-in, tokens and the two task tools. `behave` changes one answer. */
export function fakeAutomatio() {
  const state = {
    tasks: new Map(),
    starts: 0,
    codes: new Map(),
    access: new Set(),
    refresh: new Set(),
    revoked: [],
    calls: [],
    wrongAddress: [],
    tools: ['web_search', 'browse_web', 'get_browse_job'],
    readsUntilDone: 1,
    result: '## Found\n\n- **One** thing on [a page](https://example.com/a)\n- <img src=x onerror=alert(1)>',
    behave: {},
  };
  const issue = () => {
    const tokens = { access_token: `aoa_${randomUUID()}`, refresh_token: `aor_${randomUUID()}`, expires_in: 3600, token_type: 'Bearer', scope: 'mcp:tools' };
    state.access.add(tokens.access_token);
    state.refresh.add(tokens.refresh_token);
    return tokens;
  };
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'Content-Type, Authorization, Accept', 'access-control-expose-headers': 'Retry-After' };
  const json = (status, body, headers = {}) => ({ status, headers: { ...cors, 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });

  state.handle = async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    // The site has the sign-in page, the API's own address has the rest, and neither has both.
    if ((url.pathname === '/oauth/authorize') !== (url.hostname === 'automatio.ai')) {
      state.wrongAddress.push(url.origin + url.pathname);
      return route.fulfill(json(404, { error: 'Not found.' }));
    }
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (url.pathname === '/oauth/authorize') {
      const query = Object.fromEntries(url.searchParams);
      const code = `aoc_${randomUUID()}`;
      state.codes.set(code, query);
      const back = new URL(query.redirect_uri);
      const answer = state.behave.deny ? { error: 'access_denied' } : { code };
      for (const [k, v] of Object.entries({ ...answer, state: query.state, iss: url.origin })) back.searchParams.set(k, v);
      // As the live page does: it cuts the window that opened it.
      return route.fulfill({
        status: 200,
        headers: { 'content-type': 'text/html', 'cross-origin-opener-policy': 'same-origin' },
        body: `<h1>Allow?</h1><p id="opener"></p><a id="allow" href="${back.href.replace(/&/g, '&amp;')}">Allow</a><script>document.getElementById('opener').textContent=String(window.opener)</script>`,
      });
    }
    if (url.pathname === '/api/oauth/token') {
      const form = Object.fromEntries(new URLSearchParams(request.postData()));
      if (form.client_id !== `${HOST}/client.json`) return route.fulfill(json(401, { error: 'invalid_client' }));
      if (form.grant_type === 'authorization_code') {
        const asked = state.codes.get(form.code);
        const challenge = createHash('sha256').update(form.code_verifier ?? '').digest('base64url');
        if (asked?.code_challenge !== challenge || asked.redirect_uri !== form.redirect_uri) return route.fulfill(json(400, { error: 'invalid_grant' }));
        state.codes.delete(form.code);
        return route.fulfill(json(200, issue()));
      }
      // A refresh token works once; the second use ends the connection.
      if (!state.refresh.delete(form.refresh_token)) {
        state.access.clear();
        return route.fulfill(json(400, { error: 'invalid_grant', error_description: 'the refresh token is not valid' }));
      }
      return route.fulfill(json(200, issue()));
    }
    if (url.pathname === '/api/oauth/revoke') {
      state.revoked.push(new URLSearchParams(request.postData()).get('token'));
      return route.fulfill(json(200, {}));
    }
    if (url.pathname !== '/api/v1/mcp') return route.fulfill(json(404, { error: 'not here' }));

    if (!state.access.has((await request.headerValue('authorization'))?.slice(7))) {
      return route.fulfill(json(401, { error: 'API key not found or revoked', remedy: { action: 'Connect again.' } }));
    }
    const { id, method, params } = request.postDataJSON();
    const event = (result) =>
      route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'text/event-stream' }, body: `event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', id, result })}\n\n` });
    const say = (body, isError) => event({ content: [{ type: 'text', text: JSON.stringify(body) }], ...(isError ? { isError } : {}) });
    if (method === 'tools/list') return event({ tools: state.tools.map((name) => ({ name })) });
    state.calls.push(params);
    const special = state.behave[params.name]?.shift?.();
    if (special === 'lost before') return route.abort('connectionreset');
    if (special?.status) return route.fulfill(json(special.status, special.body, special.headers));
    if (special?.refuse) return say({ error: special.refuse }, true);
    if (params.name === 'browse_web') {
      const { request: words, jobId } = params.arguments;
      // The same words again within ten minutes: the same task.
      let task = [...state.tasks.values()].find((entry) => entry.words === words && entry.of === jobId);
      if (!task) {
        state.starts++;
        task = { jobId: jobId ?? randomUUID(), words, of: jobId, reads: 0 };
        state.tasks.set(task.jobId, task);
      }
      if (special === 'lost after') return route.abort('connectionreset');
      return say({ jobId: task.jobId, status: 'running' });
    }
    if (params.name === 'get_browse_job') {
      const task = state.tasks.get(params.arguments.jobId);
      if (!task) return say({ error: 'No such browsing task.' }, true);
      task.reads++;
      if (task.reads < state.readsUntilDone) return say({ jobId: task.jobId, status: 'running' });
      return say({ jobId: task.jobId, status: state.behave.status ?? 'completed', result: state.result, creditsSpent: 41.6 });
    }
    return route.abort();
  };
  return state;
}

/** The Trello page: one board, one card, the member `member`. */
const TRELLO_PAGE = `<!doctype html><title>Board</title>
<div id="buttons"></div><div id="badges"></div>
<div id="frames"></div><iframe id="connector" hidden></iframe>
<script src="https://p.trellocdn.com/power-up.min.js"></script>`;

/** Runs in the page. Answers the Power-Up the way Trello does. */
function trello({ host, card, member, shared, theme }) {
  const store = { shared: { card: shared }, private: { member: {}, card: {}, organization: {} } };
  const sizes = {};
  const context = { board: '5f0000000000000000000001', card: '5f0000000000000000000002', organization: '5f0000000000000000000003', member, permissions: { board: 'write', card: 'write', organization: 'write' }, theme, el: 'e1' };
  const data = () => {
    const out = {};
    for (const scope of ['board', 'card', 'member', 'organization']) {
      out[scope] = { shared: JSON.stringify(store.shared[scope] ?? {}), private: JSON.stringify(store.private[scope] ?? {}) };
    }
    return out;
  };
  const secret = 'the-secret';
  const connector = document.getElementById('connector').contentWindow;
  const closeFrame = (name) => document.querySelector(`iframe[name=${name}]`)?.remove();
  const openFrame = (name, content) => {
    closeFrame(name);
    const frame = document.createElement('iframe');
    frame.name = name;
    frame.src = content.url;
    frame.style.cssText = `width:${name === 'popup' ? 304 : 560}px;height:${content.height ?? 200}px;display:block;border:1px solid #ccc;margin:8px`;
    // Only the section is told to render: a popup draws itself.
    frame.onload = () => frame.contentWindow.postMessage('render', '*');
    document.getElementById('frames').append(frame);
  };
  const frameOf = (source) => [...document.querySelectorAll('#frames iframe')].find((f) => f.contentWindow === source);
  const ready = Promise.withResolvers();
  const handlers = {
    initialize: () => ({ secret, locale: 'en', member }),
    ready: () => { ready.resolve(); return null; },
    data,
    set(t, { scope, visibility, data: value }) {
      if (visibility === 'shared' && /token|secret|refresh/i.test(value)) throw new Error('Detected potential secret.');
      (store[visibility][scope] ??= {});
      store[visibility][scope] = JSON.parse(value);
      if (scope === 'card') document.querySelector('iframe[name=section]')?.contentWindow.postMessage('render', '*');
      return null;
    },
    card: (t, { fields }) => Object.fromEntries(fields.map((f) => [f, card[f]])),
    popup(t, options) { openFrame('popup', options.content); return null; },
    modal(t, options) { openFrame('modal', options.content); return null; },
    'close-popup': () => { closeFrame('popup'); return null; },
    resize(t, { height }) { const f = frameOf(t.source); if (f) { f.style.height = `${height}px`; sizes[f.name] = height; } return null; },
  };
  const io = new TrelloPowerUp.PostMessageIO({ Promise: TrelloPowerUp.Promise, local: window, remote: connector, targetOrigin: new URL(host).origin, secret, handlers, hostHandlers: {} });
  // Loaded last: it speaks first.
  document.getElementById('connector').src = `${host}/index.html`;
  window.store = store;
  window.sizes = sizes;
  window.capability = async (name) => {
    await ready.promise;
    return io.request(name, { context });
  };
  window.press = async () => {
    const [button] = await window.capability('card-buttons');
    await io.request('callback', { context, action: 'run', callback: button.callback._callback, options: {} });
    return button;
  };
  window.section = async () => {
    const section = await window.capability('card-back-section');
    if (section) openFrame('section', section.content);
    return section;
  };
  window.dynamicBadge = (badge) => io.request('callback', { context, action: 'run', callback: badge.dynamic._callback, options: {} });
}

/** Trello's own files, fetched once for all tests. */
const trelloFiles = new Map();
async function trelloFile(route) {
  const url = route.request().url();
  if (!trelloFiles.has(url)) trelloFiles.set(url, fetch(url).then(async (r) => ({ contentType: r.headers.get('content-type'), body: Buffer.from(await r.arrayBuffer()) })));
  await route.fulfill(await trelloFiles.get(url));
}

let browser;
export const closeBrowser = () => browser?.close();

export async function world({ automatio = fakeAutomatio(), card = { name: 'Find a venue', desc: 'For 40 people in Tallinn.' }, member = '5f0000000000000000000009', shared = {}, files = {}, dark = false } = {}) {
  browser ??= await chromium.launch({ channel: 'chrome', headless: true });
  const context = await browser.newContext({ colorScheme: dark ? 'dark' : 'light', permissions: [] });
  const problems = [];
  const comments = [];
  context.on('page', (page) => {
    page.on('pageerror', (error) => problems.push(`${page.url()}: ${error.message}`));
    page.on('console', (message) => {
      // Chrome logs every refused or lost request itself.
      // The feature gate is a warning of Trello's library about itself.
      const known = /^Failed to load resource|platform-dst-motion-theme-default/;
      if (['error', 'warning'].includes(message.type()) && !known.test(message.text())) problems.push(message.text());
    });
  });
  await context.route('https://p.trellocdn.com/**', trelloFile);
  await context.route('https://trello.com/**', (route) => route.fulfill({ contentType: 'text/html', body: TRELLO_PAGE }));
  await context.route(`${HOST}/**`, async (route) => {
    const pathname = new URL(route.request().url()).pathname.slice(new URL(HOST).pathname.length);
    const body = files[pathname] ?? (await readFile(new URL(`.${pathname}`, PUBLIC), 'utf8'));
    await route.fulfill({ status: 200, headers: { ...HEADERS, 'content-type': TYPES[extname(pathname)] }, body });
  });
  await context.route('https://automatio.ai/**', automatio.handle);
  await context.route('https://api.automatio.ai/**', automatio.handle);
  await context.route('https://api.trello.com/**', async (route) => {
    if (route.request().method() === 'POST') comments.push({ url: route.request().url(), body: route.request().postDataJSON(), auth: await route.request().headerValue('authorization') });
    await route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' , 'content-type': 'application/json'}, body: '{}' });
  });
  const page = await context.newPage();
  await page.goto('https://trello.com/b/test');
  await page.evaluate(trello, { host: HOST, card, member, shared, theme: dark ? 'dark' : 'light' });
  const frame = (name) => page.frameLocator(`iframe[name=${name}]`);
  return {
    automatio, context, page, frame, problems, comments,
    /** Signs in the way a member does, through both windows. */
    async connect(name = 'popup') {
      const first = context.waitForEvent('page');
      await frame(name).getByRole('button', { name: 'Connect Automatio' }).click();
      const connect = await first;
      const second = context.waitForEvent('page');
      await connect.getByRole('button', { name: 'Sign in to Automatio' }).click();
      const consent = await second;
      const opener = await consent.locator('#opener').textContent();
      await consent.locator('#allow').click();
      return { connect, consent, opener };
    },
    async close() {
      await context.close();
      if (automatio.wrongAddress.length) throw new Error(`Asked at the wrong address: ${automatio.wrongAddress}`);
    },
  };
}
