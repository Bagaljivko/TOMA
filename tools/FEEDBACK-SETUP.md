# Feedback & diagnostics → your Google Sheet (one-time, ~5 minutes)

1. In Google Drive: **New → Google Sheets**, name it e.g. `TOMA — utisci`.
2. In the sheet: **Extensions → Apps Script**. Delete what is there and paste all of `tools/feedback-apps-script.gs`. Save.
3. In the script editor pick the function **setup** and press **▶ Run**. Allow the permissions (the sheet, and e-mail if
   `EMAIL_ON_BUG = true`). The three tabs appear in the sheet.
4. **Deploy → New deployment → type: Web app**
   - Execute as: **Me**
   - Who has access: **Anyone**
   Press **Deploy** and copy the **Web app URL** (`https://script.google.com/macros/s/…/exec`).
5. Give that URL to Claude (or put it in `src/config.js` → `FEEDBACK_URL`). Until then, feedback waits on each device and
   is sent automatically once the URL is set.

After changing the script later: **Deploy → Manage deployments → ✎ → Version: New version → Deploy** (the URL stays the same),
then run **setup** once more.
