// Part of the service worker: vite.config.ts adds it. When another app shares a picture with this one, the
// phone sends it to "share" as a form. There is no server to take it, so it waits here while the app opens.
const inbox = new URL('share', self.registration.scope).href;

async function takeIn(request) {
  let count = 0;
  try {
    const pictures = (await request.formData()).getAll('ticket').filter((f) => f.size);
    if (pictures[0]) await (await caches.open('shared')).put(inbox, new Response(pictures[0]));
    count = pictures.length;
  } catch (e) {
    console.error(e);
  }
  return Response.redirect(`${self.registration.scope}?shared=${count}`, 303);
}

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'POST' || event.request.url !== inbox) return;
  event.stopImmediatePropagation();
  event.respondWith(takeIn(event.request));
});
