import { registerSW } from 'virtual:pwa-register';
import { ui } from '../ui/state';

/**
 * Installs new versions by themselves, but only while the app is in the background and no form is
 * open, so nothing being typed is ever lost to an update.
 */
export function keepUpdated() {
  let waiting = false;
  const apply = () => {
    if (waiting && document.hidden && !ui.get().sheets.length) void update(true);
  };
  const update = registerSW({
    onNeedRefresh() {
      waiting = true;
      apply();
    },
    onRegisteredSW(_url, reg) {
      if (reg) setInterval(() => navigator.onLine && void reg.update().catch(() => undefined), 3_600_000);
    },
  });
  document.addEventListener('visibilitychange', apply);
  // Asks the phone not to clear the records when space runs low.
  void navigator.storage?.persist?.().catch(() => false);
}
