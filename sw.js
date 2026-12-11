// Service worker: Swingset starts from the copy saved on the device and works offline.
//  - The app itself (page, scripts, Python engine) is saved whole for each version, all files or none:
//    a new version downloads in the background and takes over only when the user taps "Update"
//    (the page posts "skip"), so the app is never half old, half new.
//  - vendor/ and fonts/ (Python, Verovio): saved once per library version, kept across app updates.
//  - sounds/ (SoundFonts): saved once, kept across app updates.
const VERSION = "1.2.4-34e9b66-45d04f";
const SHELL = `swingset-shell-${VERSION}`;
const SOUNDS = "swingset-sounds-1";
const VENDOR = "swingset-vendor-58f59358";
const SHELL_FILES = ["app.js", "audio.js", "engine.js", "help.js", "icons/icon-180.png", "icons/icon-192.png", "icons/icon-512.png", "index.html", "manifest.webmanifest", "py.js", "py/swingset.zip", "store.js", "style.css"];    // filled in by tools/build_web.py
const VENDOR_FILES = ["vendor/pyodide/pyodide-lock.json", "vendor/pyodide/pyodide.asm.mjs", "vendor/pyodide/pyodide.asm.wasm", "vendor/pyodide/pyodide.mjs", "vendor/pyodide/python_stdlib.zip", "vendor/spessasynth.js", "vendor/spessasynth_processor.min.js", "vendor/verovio/verovio-module.mjs", "vendor/verovio/verovio.mjs", "fonts/MuseJazzText.otf", "fonts/Petaluma.otf", "fonts/PetalumaScript.otf", "fonts/PetalumaText.otf"];

const scoped = (f) => new URL(f, self.registration.scope).href;

self.addEventListener("install", (e) => {
  e.waitUntil((async () => {
    // a deploy that is still spreading through the servers can hand out old and new files mixed: refuse those
    const v = await fetch(scoped("version.txt"), { cache: "no-store" });
    if (!v.ok || (await v.text()).trim() !== VERSION) throw new Error("server still on another version");
    const shell = await caches.open(SHELL);
    await shell.addAll(SHELL_FILES.map((f) => new Request(scoped(f), { cache: "no-cache" })));  // atomic
    const app = await shell.match(scoped("app.js"));
    if (!app || !(await app.text()).includes(VERSION)) {
      await caches.delete(SHELL);
      throw new Error("mixed versions on the server");
    }
    const vendor = await caches.open(VENDOR);
    const have = new Set((await vendor.keys()).map((r) => new URL(r.url).pathname));
    const missing = VENDOR_FILES.map(scoped).filter((u) => !have.has(new URL(u).pathname));
    if (missing.length) await vendor.addAll(missing);
  })());
});

self.addEventListener("message", (e) => { if (e.data === "skip") self.skipWaiting(); });

self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) {
      if (k.startsWith("swingset-") && ![SHELL, SOUNDS, VENDOR].includes(k)) await caches.delete(k);
    }
    await self.clients.claim();
  })());
});

async function cacheFirst(req, name) {
  const cache = await caches.open(name);
  const hit = await cache.match(req, { ignoreSearch: true });
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) await cache.put(req, res.clone());
  return res;
}

async function fromShell(req, key) {
  const hit = await caches.match(key || req, { cacheName: SHELL, ignoreSearch: true });
  return hit || fetch(req);
}

async function networkFirst(req) {
  try {
    return await fetch(req);
  } catch (err) {
    const hit = await caches.match(req, { ignoreSearch: true });
    if (hit) return hit;
    throw err;
  }
}

const SHELL_PATHS = new Set(SHELL_FILES.map((f) => new URL(scoped(f)).pathname));

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  const path = url.pathname;
  if (e.request.mode === "navigate") e.respondWith(fromShell(e.request, scoped("index.html")));
  else if (SHELL_PATHS.has(path)) e.respondWith(fromShell(e.request));
  else if (path.includes("/sounds/")) e.respondWith(cacheFirst(e.request, SOUNDS));
  else if (path.includes("/vendor/") || path.includes("/fonts/")) e.respondWith(cacheFirst(e.request, VENDOR));
  else e.respondWith(networkFirst(e.request));
});
