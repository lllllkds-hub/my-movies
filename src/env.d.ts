/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

interface ImportMetaEnv {
  readonly VITE_APP_NAME: string;
  readonly VITE_FIREBASE_CONFIG?: string;
  /** "host:authPort:firestorePort", only for tests against the local emulator. */
  readonly VITE_FIREBASE_EMULATOR?: string;
}
