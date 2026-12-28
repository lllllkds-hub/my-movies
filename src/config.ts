import type { FirebaseOptions } from 'firebase/app';

/** The name in `.env`, also used for the icon label and the page title. */
export const APP_NAME = import.meta.env.VITE_APP_NAME;

/**
 * Firebase web settings from `.env.production` (VITE_FIREBASE_CONFIG). They identify the project
 * and are not secret; `firestore.rules` decides who may read. Without them the app keeps
 * everything on this device.
 */
export const FIREBASE: FirebaseOptions | null = import.meta.env.VITE_FIREBASE_CONFIG
  ? (JSON.parse(import.meta.env.VITE_FIREBASE_CONFIG) as FirebaseOptions)
  : null;

/** Sample-data build for trying the app out: no login, no network, nothing kept. */
export const PREVIEW = import.meta.env.MODE === 'preview';
