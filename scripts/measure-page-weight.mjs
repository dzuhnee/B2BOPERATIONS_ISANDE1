// Page-weight / load-timing baseline tool for System Performance Management (Sprint 2).
//
// Usage:
//   python3 -m http.server 8123 --directory src &
//   "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
//     --headless=new --disable-gpu --remote-debugging-port=9222 \
//     --user-data-dir=/tmp/chrome-profile &
//   node scripts/measure-page-weight.mjs
//
// No npm dependencies: Node 22+ ships a native WebSocket and fetch, which is enough
// to drive headless Chrome over the DevTools Protocol directly.
//
// Everything here is driven off raw CDP events (Network.*, Page.lifecycleEvent),
// not Runtime.evaluate, because dashboards without an authenticated session block
// the main thread with alert() + location.replace("index.html") (see
// src/js/role-backend.js -> requireRole()), and Runtime.evaluate cannot run while
// a JS dialog is open. We capture whatever resources/timing already landed before
// the redirect preempts the page, which is exactly the real cold-load cost for a
// signed-out visitor.
const BASE = 'http://localhost:8123';
const PAGES = [
  'index.html',
  'engineering-head.html',
  'supply-chain.html',
  'finance-head.html',
  'business-development.html',
  'store-manager.html',
];

async function jsonFetch(url, opts) {
  const r = await fetch(url, opts);
  return r.json();
}

function cdp(ws) {
  let id = 0;
  const pending = new Map();
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id).resolve(msg.result);
      pending.delete(msg.id);
    }
  };
  return {
    send(method, params = {}) {
      const myId = ++id;
      return new Promise((resolve) => {
        pending.set(myId, { resolve });
        ws.send(JSON.stringify({ id: myId, method, params }));
      });
    },
  };
}

function waitOpen(ws) {
  return new Promise((resolve) => (ws.onopen = resolve));
}

async function measure(pageUrl) {
  const tab = await jsonFetch('http://localhost:9222/json/new?about:blank', { method: 'PUT' });
  const ws = new WebSocket(tab.webSocketDebuggerUrl);
  await waitOpen(ws);
  const client = cdp(ws);

  await client.send('Page.enable');
  await client.send('Page.setLifecycleEventsEnabled', { enabled: true });
  await client.send('Network.enable');
  await client.send('Network.setCacheDisabled', { cacheDisabled: true });

  const requestMeta = new Map(); // requestId -> {url, loaderId}
  const resources = new Map(); // url -> encodedDataLength
  const lifecycle = {};
  const navEpoch = { t: 0 };
  let dialogSeen = null;
  let mainLoaderId = null;
  let doneResolve;
  const done = new Promise((r) => (doneResolve = r));

  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(ev.data);
    switch (msg.method) {
      case 'Network.requestWillBeSent':
        requestMeta.set(msg.params.requestId, { url: msg.params.request.url, loaderId: msg.params.loaderId });
        break;
      case 'Network.loadingFinished': {
        const meta = requestMeta.get(msg.params.requestId);
        if (meta && meta.loaderId === mainLoaderId) resources.set(meta.url, msg.params.encodedDataLength);
        break;
      }
      case 'Page.frameNavigated':
        if (!msg.params.frame.parentId && mainLoaderId !== null && msg.params.frame.loaderId !== mainLoaderId) {
          doneResolve('navigated-away'); // e.g. auth redirect to index.html
        }
        break;
      case 'Page.lifecycleEvent':
        if (msg.params.loaderId === mainLoaderId && !(msg.params.name in lifecycle)) {
          lifecycle[msg.params.name] = Date.now() - navEpoch.t;
          if (msg.params.name === 'load') doneResolve('load');
        }
        break;
      case 'Page.javascriptDialogOpening':
        dialogSeen = msg.params.message;
        client.send('Page.handleJavaScriptDialog', { accept: true });
        break;
    }
  });

  navEpoch.t = Date.now();
  const navResult = await client.send('Page.navigate', { url: BASE + '/' + pageUrl });
  mainLoaderId = navResult.loaderId;

  const timeoutPromise = new Promise((r) => setTimeout(() => r('timeout'), 10000));
  const reason = await Promise.race([done, timeoutPromise]);
  await new Promise((r) => setTimeout(r, 400)); // let trailing events land

  await client.send('Target.closeTarget', { targetId: tab.id }).catch(() => {});
  ws.close();

  return { pageUrl, reason, dialogSeen, lifecycle, resources };
}

for (const p of PAGES) {
  const r = await measure(p);
  console.log(`\n=== ${p} ===`);
  console.log(`  outcome: ${r.reason}${r.dialogSeen ? `  (auth dialog: "${r.dialogSeen}")` : ''}`);
  console.log(`  DOMContentLoaded: ${r.lifecycle.DOMContentLoaded ?? 'n/a'} ms, FCP: ${r.lifecycle.firstContentfulPaint ?? 'n/a'} ms, load: ${r.lifecycle.load ?? 'n/a'} ms`);
  const entries = [...r.resources.entries()].sort((a, b) => b[1] - a[1]);
  const total = entries.reduce((s, [, n]) => s + n, 0);
  console.log(`  total transfer: ${(total / 1024).toFixed(1)} KB across ${entries.length} requests`);
  console.log('  top 8 heaviest:');
  for (const [url, size] of entries.slice(0, 8)) {
    console.log(`    ${(size / 1024).toFixed(1).padStart(8)} KB  ${url.replace(BASE + '/', '')}`);
  }
}
console.log('\nDONE');
