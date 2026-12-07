const generation="fc600ebd3101af716c059d8cd4642968783e2291094d8fcb096c8e82d4816da9";
const assets=[["app.mjs","d1d37330d92fe54b3a7099c87d15923f72fabe73bb7e62ad09e536278b27a8b8"],["icon.svg","3c9c12a016e32c7b7ab1f9a5b907286341d6f07b8871690b337880f2c6d718d1"],["index.html","a640a0bb49733be97bea55f3424980a867f701657bdd4c94dfa52355f76cdb87"],["manifest.webmanifest","0f5485f1ac1997098086230653a3f9f67a03faf9b4f4dc13f1d5606f017d8c90"],["scene-lab.css","35ac88e7f01685e00af6919c7fd38e123c395ce77aa92d82076aceb94b18b245"],["scene-lab.html","cf5f9f57aaf47797f4859da5706512d61286ceb7cd83e7a445817b6fa8e449bd"],["style.css","6a5ac4c557547d93686cd2a205a5049c93f6369046169ae4b6e80b87d3e0a593"],["terrain-stream.html","a91459cab01db55c60ffdc059db2292faef6ffcc261ef2d866563b7f1576e4b7"]];

const scope = new URL(self.registration.scope);
const cacheName = 'prism-offline:' + encodeURIComponent(scope.href) + ':' + generation;
const entry = new URL('index.html', scope).href;
const sceneLabEntry = new URL('scene-lab.html', scope);
const terrainEntry = new URL('terrain-stream.html', scope);
const marker = new URL('.prism-offline-complete', scope).href;

function assetURL(path) {
  if (!/^(?:[a-z0-9-]+\/)*[a-z0-9-]+\.(?:html|css|mjs|webmanifest|svg)$/.test(path)) {
    throw new Error('Invalid offline asset path: ' + path);
  }
  return new URL(path, scope).href;
}

const manifest = new Map(assets.map(([path, hash]) => {
  if (!/^[0-9a-f]{64}$/.test(hash)) throw new Error('Invalid offline asset hash');
  return [assetURL(path), hash];
}));
if (!/^[0-9a-f]{64}$/.test(generation) || manifest.size !== assets.length || !manifest.has(entry)) {
  throw new Error('Invalid offline manifest');
}

async function verified(response, hash, url) {
  if (!response?.ok || response.redirected || response.url !== url) throw new Error('Unavailable asset: ' + url);
  const bytes = await response.clone().arrayBuffer();
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  const actual = Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('');
  if (actual !== hash) throw new Error('Asset integrity mismatch: ' + url);
  return response;
}

const repairDeadlineMs = 8000;
let repairing;

async function currentCache() {
  return await caches.has(cacheName) ? caches.open(cacheName) : null;
}

async function isComplete(cache) {
  if (!cache || (await (await cache.match(marker))?.text()) !== generation) return false;
  const keys = new Set((await cache.keys()).map(request => request.url));
  return [...manifest.keys()].every(url => keys.has(url));
}

async function recover() {
  const existing = await currentCache();
  if (await isComplete(existing)) {
    try {
      for (const [url, hash] of manifest) await verified(await existing.match(url), hash, url);
      return existing;
    } catch {
      // The marker may survive deletion or corruption of an individual asset.
    }
  }
  await existing?.delete(marker);
  const abort = new AbortController();
  const deadline = setTimeout(() => abort.abort(), repairDeadlineMs);
  let responses;
  try {
    const downloads = [...manifest].map(async ([url, hash]) => [
      url, await verified(await fetch(url, {
        mode: 'same-origin', credentials: 'same-origin', redirect: 'error', cache: 'no-store',
        signal: abort.signal,
      }), hash, url),
    ]);
    try {
      responses = await Promise.all(downloads);
    } catch (error) {
      abort.abort();
      await Promise.allSettled(downloads);
      throw error;
    }
  } finally {
    clearTimeout(deadline);
  }

  const cache = existing ?? await caches.open(cacheName);
  for (const [url, response] of responses) await cache.put(url, response);
  // Verify storage as a whole before publishing the completion marker.
  for (const [url, hash] of manifest) await verified(await cache.match(url), hash, url);
  await cache.put(marker, new Response(generation));
  return cache;
}

function repair() {
  if (!repairing) repairing = recover().finally(() => { repairing = undefined; });
  return repairing;
}

async function serve(key) {
  const hash = manifest.get(key);
  try {
    if (repairing) return await verified(await (await repairing).match(key), hash, key);
    const cache = await currentCache();
    if (await isComplete(cache)) {
      try {
        return await verified(await cache.match(key), hash, key);
      } catch {
        // A cached response that fails verification must never escape.
      }
    }
    return await verified(await (await repair()).match(key), hash, key);
  } catch {
    // Do not fall through to network bytes from a different generation.
    return Response.error();
  }
}

self.addEventListener('install', event => event.waitUntil(repair()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== scope.origin) return;
  let key = url.href;
  if (request.mode === 'navigate' && (url.pathname === scope.pathname || url.pathname === new URL(entry).pathname)) {
    key = entry;
  } else if (request.mode === 'navigate' && url.pathname === sceneLabEntry.pathname) {
    key = sceneLabEntry.href;
  } else if (request.mode === 'navigate' && url.pathname === terrainEntry.pathname && (url.search === '' || url.search === '?offline=1' || url.search === '?offline=1&qa=stream-endurance')) {
    key = terrainEntry.href;
  }
  if (request.mode === 'navigate' && url.pathname.endsWith('.html')) {
    const canonical = new URL(url.pathname, scope.origin).href;
    if (manifest.has(canonical)) key = canonical;
  }
  if (!manifest.has(key)) return;
  event.respondWith(serve(key));
});
