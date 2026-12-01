// TOMA — one place for everything that changes between environments.
//
// Google sign-in: TOMA's own Google Cloud project "TOMA" (consent screen shows TOMA), web client "TOMA web".
// Token helper: TOMA's own Google Apps Script (source: tools/token-helper.gs, same setup as MARLI). The client secret
// lives only in its Script properties. It swaps the one-time sign-in code (popup "postmessage" code flow) for a
// long-lived refresh token kept on the device, so the user signs in once and then stays signed in silently.
//
// Neither value is a secret: the client ID is public by design, and the helper URL only exchanges/refreshes tokens.
export const GOOGLE_CLIENT_ID = '697491932943-q5tfo6jp3mnc644birq1q600r635dch2.apps.googleusercontent.com';
export const TOKEN_HELPER_URL = 'https://script.google.com/macros/s/AKfycbwfhZEKeQp0izIiclrbRbwm3X_E5Z3ScG3lOhm768y3GMF0JVIHPVtVe-Vmz7T3U9VJRQ/exec';

/**
 * Google API key (browser key, plan Phase 2) — lets someone WITHOUT a Google sign-in read a file a planner shared by link
 * (the guide share, plan 3c). Not a secret: a browser key is visible in the page by design. It is restricted in Google
 * Cloud to this site (https://bagaljivko.github.io/TOMA/*) and to the Google Drive API only, so it is useless anywhere
 * else (checked 2026-11-29: refused without TOMA's address, refused for other APIs). The user approved keeping it here.
 */
export const GOOGLE_API_KEY = 'AIzaSyAYbfljGa8r109ZIfrFqYTMaK1LC4xC7LI';

/**
 * Google scopes — exactly the ones on TOMA's consent screen:
 * sign-in identity (name, email, picture) + drive.file: only files TOMA itself creates (the "TOMA" folder in the
 * user's Drive, used for sync, pictures and uploaded documents). TOMA never sees any other Drive file.
 */
export const DRIVE_SCOPES = [
  'openid',
  'https://www.googleapis.com/auth/userinfo.email',
  'https://www.googleapis.com/auth/userinfo.profile',
  'https://www.googleapis.com/auth/drive.file',
];

/**
 * Storage namespace. TOMA shares the bagaljivko.github.io origin with other apps (e.g. Gitara), and origins share
 * localStorage, IndexedDB and Cache Storage — so every key, database and cache name starts with this prefix.
 */
export const NS = 'toma';

/** Public address (used for share links / QR later). */
export const APP_URL = 'https://bagaljivko.github.io/TOMA/';

/**
 * Feedback & diagnostics: the author's own Google Sheet, through a small Apps Script web app (source and setup:
 * tools/feedback-apps-script.gs, tools/FEEDBACK-SETUP.md). Empty = not set up yet: messages wait on the device.
 */
export const FEEDBACK_URL = 'https://script.google.com/macros/s/AKfycbwSzSkCgbNhISr5UUTVXSkkj7wfmBOHSKLl3VsaUbnsQYHwrIi6Y_4nVFYkX7P476oI/exec'; // Apps Script web app (tools/FEEDBACK-SETUP.md) — public URL, not a secret

/** The time zone of every trip (travel from Serbia): calendar entries carry it, so they land at the right hour wherever the phone is. */
export const CAL_TZ = 'Europe/Belgrade';
