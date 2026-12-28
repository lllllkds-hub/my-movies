import { registerSW } from 'virtual:pwa-register';
import { signingIn } from '../data/store';
import { ui } from '../ui/state';

/**
 * Installs new versions by themselves: while the app is in the background, or in front as long as it has
 * not been touched since it was opened. Never while a form or Google's login window is open, so nothing
 * being typed or signed in to is ever lost to an update.
 */
export function keepUpdated() {
  let waiting = false;
  let touched = false;
  let check = () => {};
  const apply = () => {
    if (waiting && !signingIn && !ui.get().sheets.length && (document.hidden || !touched)) void update(true);
  };
  const update = registerSW({
    onNeedRefresh() {
      waiting = true;
      apply();
    },
    onRegisteredSW(_url, reg) {
      if (!reg) return;
      check = () => navigator.onLine && void reg.update().catch(() => undefined);
      setInterval(check, 3_600_000);
    },
  });
  for (const type of ['pointerdown', 'keydown']) addEventListener(type, () => (touched = true), true);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      touched = false;
      check();
    }
    apply();
  });
  // Asks the phone not to clear the records when space runs low.
  void navigator.storage?.persist?.().catch(() => false);
}
