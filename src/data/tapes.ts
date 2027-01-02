import { local } from '../lib/create-store';
import { eachOf, orNothing, tapeFacts, type TapeFacts } from '../lib/tmdb';
import { data, TAPES } from './store';

/** What TMDB said, by film. It stays on this device, so that a picture looks the same without a connection. */
const known: Record<string, TapeFacts> = local.read(TAPES) ?? {};

/** What stands on the tapes of these films. What is missing is asked for each time, and is left out when no answer comes soon. */
export async function tapesOf(films: (number | null)[]): Promise<Record<string, TapeFacts>> {
  const key = data.get().settings.tmdbKey;
  const missing = films.filter((id) => id !== null && !(known[id]?.title && known[id].art));
  if (key && missing.length) {
    const soon = AbortSignal.timeout(6000);
    await eachOf(missing, missing.length, async (id) => {
      const facts = await tapeFacts(id!, key, soon).catch(orNothing);
      if (facts) known[id!] = facts;
    }).catch(() => {});
    local.write(TAPES, known);
  }
  return known;
}
