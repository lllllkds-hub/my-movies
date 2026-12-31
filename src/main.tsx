import { createRoot } from 'react-dom/client';
import { App } from './App';
import { directors, keepLookedUp, openings } from './data/lookups';
import { start } from './data/store';
import './lib/install';
import './styles.css';

createRoot(document.getElementById('root')!).render(<App />);
void start();
if (import.meta.env.MODE === 'preview') void import('./preview/sample').then(({ made, opened }) => (directors.set({ of: made }), openings.set({ of: opened })));
else keepLookedUp();
if (import.meta.env.PROD && import.meta.env.MODE !== 'preview') void import('./lib/update').then((m) => m.keepUpdated());
