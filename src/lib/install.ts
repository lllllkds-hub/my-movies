import { createStore } from './create-store';

interface InstallPrompt extends Event {
  prompt(): Promise<unknown>;
}

/** Whether the app is on the home screen, which it must be to appear in the phone's share menu. */
export const install = createStore({
  /** Opened from its icon, not in a browser tab. */
  installed: matchMedia('(display-mode: standalone)').matches,
  /** The browser's own installer, once it offers one. Only a phone or a tablet has a share menu. */
  offer: null as InstallPrompt | null,
});

addEventListener('beforeinstallprompt', (e) => {
  if (!matchMedia('(any-pointer: coarse)').matches) return;
  e.preventDefault();
  install.set({ offer: e as InstallPrompt });
});
addEventListener('appinstalled', () => install.set({ offer: null }));
