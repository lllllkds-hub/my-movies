import { createRoot } from 'react-dom/client';
import { App } from './App';
import { keepCasts } from './data/cast';
import { start } from './data/store';
import './lib/install';
import './styles.css';

createRoot(document.getElementById('root')!).render(<App />);
void start();
if (import.meta.env.MODE !== 'preview') keepCasts();
if (import.meta.env.PROD && import.meta.env.MODE !== 'preview') void import('./lib/update').then((m) => m.keepUpdated());
