const COUNT = 'shared';

/** True from the moment the app is opened by a share until the picture has been taken in. */
export const sharing = () => new URLSearchParams(location.search).has(COUNT);

/**
 * The picture that came in through the phone's share menu, if the app was opened by it. The service worker
 * (public/share.js) keeps it and opens "?shared=<how many>"; there is no picture when keeping it failed.
 */
export async function takeShared(): Promise<{ count: number; picture: Blob | null } | null> {
  const count = new URLSearchParams(location.search).get(COUNT);
  if (count === null) return null;
  const from = new URL('share', document.baseURI).href;
  const box = await self.caches?.open('shared').catch(() => null);
  const picture = await box?.match(from).then((r) => r?.blob());
  // Only the address says that something came in, so a reload from here on does not open it a second time.
  history.replaceState(null, '', location.pathname);
  void box?.delete(from);
  return { count: +count, picture: picture ?? null };
}
