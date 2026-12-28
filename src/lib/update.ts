import { registerSW } from 'virtual:pwa-register';
import { signingIn } from '../data/store';
import { ui } from '../ui/state';
import { sharing } from './shared';

/**
 * Installs new versions by themselves: while the app is in the background, or in front as long as it has
 * not been touched since it was opened. Never while a form or Google's login window is open or a shared
 * picture is on its way in, so nothing being typed, signed in to or shared is ever lost to an update.
 */
export function keepUpdated() {
  let waiting = false;
  /** The new version is in charge already, while this page is still the old one. */
  let taken = false;
  let touched = false;
  /** When this page was last told to make way. The phone opens a shared picture in place of it. */
  let leaving = 0;
  let check = () => {};
  const apply = () => {
    if (signingIn || sharing() || ui.get().sheets.length || Date.now() - leaving < 10_000) return;
    if (taken) location.reload();
    else if (waiting && (document.hidden || !touched)) void update(true);
  };
  const update = registerSW({
    onNeedRefresh() {
      waiting = true;
      apply();
    },
    onNeedReload() {
      taken = true;
      apply();
    },
    onRegisteredSW(_url, reg) {
      if (!reg) return;
      check = () => navigator.onLine && void reg.update().catch(() => undefined);
      setInterval(check, 3_600_000);
    },
  });
  for (const type of ['pointerdown', 'keydown']) addEventListener(type, () => (touched = true), true);
  addEventListener('beforeunload', () => (leaving = Date.now()));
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
