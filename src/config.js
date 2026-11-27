// TOMA — one place for everything that changes between environments.
//
// Google sign-in: for now TOMA reuses the MARLI Google Cloud project (same origin, bagaljivko.github.io).
// Before the agency starts using TOMA, create a separate TOMA OAuth client + token helper and swap the two
// values below — nothing else in the code refers to them.
//
// Neither value is a secret: the client ID is public by design, and the helper URL only exchanges/refreshes
// tokens. The client secret lives ONLY in the helper's Apps Script properties (see tools/token-helper.gs).
export const GOOGLE_CLIENT_ID = '173144250680-avo1ds5dc2b2p6qamtc0ik6sof0ah3ot.apps.googleusercontent.com';
export const TOKEN_HELPER_URL = 'https://script.google.com/macros/s/AKfycbwcmmpoCw1i3CkWEcQqCjgblIDcl3QU4d4zgyPQ8jvbCtVkuR1EsOOKTWdY3_N8xml9/exec';

/** Drive scopes: hidden app folder for sync + files TOMA itself creates (exports, backups). */
export const DRIVE_SCOPES = [
  'https://www.googleapis.com/auth/drive.appdata',
  'https://www.googleapis.com/auth/drive.file',
];

/**
 * Storage namespace. TOMA shares the bagaljivko.github.io origin with other apps (e.g. Gitara), and origins share
 * localStorage, IndexedDB and Cache Storage — so every key, database and cache name starts with this prefix.
 */
export const NS = 'toma';

/** Public address (used for share links / QR later). */
export const APP_URL = 'https://bagaljivko.github.io/TOMA/';
