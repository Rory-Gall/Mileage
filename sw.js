/* KEI Mileage service worker.
   CACHE carries the build number — bump it together with var BUILD in index.html.
   A byte-different sw.js is what makes phones pick up a new build.
   Copied from the Field Sheet app's worker (b13), which is the proven original. */
"use strict";
var CACHE = "kei-mileage-b13";
var ASSETS = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./icon-192.png",
  "./icon-512.png",
  "./icon-maskable-512.png",
  "./apple-touch-icon.png"
];

self.addEventListener("install", function (e) {
  e.waitUntil(
    caches.open(CACHE)
      .then(function (c) {
        /* cache:"reload" bypasses the HTTP cache. Without it, GitHub Pages'
           10-minute max-age can hand the PREVIOUS build's index.html to the
           NEW build's cache — the update pill then reports an update that
           reloads into the old build. Silent success on stale data; never. */
        return c.addAll(ASSETS.map(function (u) {
          return new Request(u, { cache: "reload" });
        }));
      })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener("activate", function (e) {
  e.waitUntil(
    caches.keys()
      .then(function (keys) {
        return Promise.all(keys.filter(function (k) { return k !== CACHE; })
          .map(function (k) { return caches.delete(k); }));
      })
      .then(function () { return self.clients.claim(); })
  );
});

/* Build 11: the "Mileage trip open" notice on the lock screen. Tapping it brings the app forward
   on the Trip page. The notice is NOT closed here - it stays up until the trip is ended, and the
   app takes it down then. */
self.addEventListener("notificationclick", function (e) {
  /* The Field Sheet, task board and other KEI apps live on this same web address, and matchAll
     lists THEIR windows too - only a window inside this app's own folder counts (review,
     2026-11-18: with only the Field Sheet open, the tap used to bring the Field Sheet forward). */
  var scope = self.registration.scope;
  function fresh() { return self.clients.openWindow(scope); }
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (list) {
      var mine = list.filter(function (c) { return !!c.url && c.url.indexOf(scope) === 0; });
      if (!mine.length || !("focus" in mine[0])) return fresh();
      mine[0].postMessage({ type: "kei-open-trip" });
      /* iPhones can refuse focus() for an app in the background - open it instead */
      return mine[0].focus().catch(fresh);
    })
  );
});

/* Cache-first with background refresh. Offline at a site, everything serves from
   cache; in signal, the cache quietly updates so the next launch is current. */
self.addEventListener("fetch", function (e) {
  if (e.request.method !== "GET") return;
  var url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return;
  var key = e.request.mode === "navigate" ? "./index.html" : e.request;
  e.respondWith(
    caches.match(key).then(function (hit) {
      /* no-cache: revalidate with the origin, not the browser's HTTP cache */
      var refresh = fetch(e.request, { cache: "no-cache" }).then(function (res) {
        if (res && res.ok) {
          var copy = res.clone();
          return caches.open(CACHE)
            .then(function (c) { return c.put(key, copy); })
            .then(function () { return res; });
        }
        return res;
      }).catch(function () {
        /* offline and nothing cached: a real network-error response, never
           an undefined that turns into an opaque browser failure page */
        return hit || Response.error();
      });
      /* keep the worker alive until the background write finishes — iOS kills
         idle workers fast enough to abort an untracked cache.put */
      e.waitUntil(refresh.catch(function () {}));
      return hit || refresh;
    })
  );
});
