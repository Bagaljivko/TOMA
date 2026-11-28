// TOMA — feedback and diagnostics into this Google Sheet (Apps Script web app). Setup: tools/FEEDBACK-SETUP.md
// Tabs: "Utisci – srpski", "Utisci – engleski" (by app language) and "Dijagnostika". Created on first use.

// E-mail me when someone reports "Nešto ne radi" (true = yes, false = no)
const EMAIL_ON_BUG = true;

const TABS = {
  sr: { name: 'Utisci – srpski', head: ['Vreme', 'Vrsta', 'Tekst', 'Imejl', 'Uređaj (ID)', 'Ekran', 'Verzija', 'Uređaj', 'Tehnički podaci'] },
  en: { name: 'Utisci – engleski', head: ['Time', 'Kind', 'Text', 'E-mail', 'Device (ID)', 'Screen', 'Version', 'Device', 'Technical details'] },
  diag: { name: 'Dijagnostika', head: ['Vreme', 'Imejl', 'Uređaj (ID)', 'Verzija', 'Jezik', 'Uređaj', 'Napomena', 'Izveštaj'] },
};
const KINDS = { bug: 'Nešto ne radi', idea: 'Ideja', like: 'Sviđa mi se', dislike: 'Ne sviđa mi se' };

// Run ONCE after every code change (▶ Run → "setup"): creates / refreshes the tabs and asks for permissions.
function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(TABS).forEach(function (k) { sheetFor(ss, TABS[k]); });
  if (EMAIL_ON_BUG) MailApp.getRemainingDailyQuota();
}

function sheetFor(ss, tab) {
  let sh = ss.getSheetByName(tab.name);
  if (!sh) sh = ss.insertSheet(tab.name);
  const r = sh.getRange(1, 1, 1, tab.head.length);
  if (r.getValues()[0].join('|') !== tab.head.join('|')) { r.setValues([tab.head]); r.setFontWeight('bold'); sh.setFrozenRows(1); }
  return sh;
}

// App text never becomes a formula (=, +, -, @ at the start) and is length-limited
function safe(v, max) {
  let s = String(v == null ? '' : v).slice(0, max || 1000);
  if (/^[=+\-@]/.test(s)) s = "'" + s;
  return s;
}

function doPost(e) {
  try {
    const d = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (d.app !== 'toma') return out({ ok: false });
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    if (d.kind === 'diag') {
      sheetFor(ss, TABS.diag).appendRow([new Date(), safe(d.email, 200), safe(d.uid, 40), safe(d.version, 20), safe(d.lang, 5), safe(d.device, 200), safe(d.note, 2000), safe(d.report, 45000)]);
    } else {
      const tab = d.lang === 'en' ? TABS.en : TABS.sr;
      sheetFor(ss, tab).appendRow([new Date(), safe(KINDS[d.type] || d.type, 30), safe(d.text, 5000), safe(d.email, 200), safe(d.uid, 40), safe(d.screen, 100), safe(d.version, 20), safe(d.device, 200), safe(d.report, 45000)]);
      if (EMAIL_ON_BUG && d.type === 'bug') {
        MailApp.sendEmail(Session.getEffectiveUser().getEmail(), 'TOMA: nešto ne radi',
          String(d.text || '').slice(0, 3000) + '\n\nOd: ' + (d.email || '(bez imejla)') + ' · ' + (d.uid || '') +
          '\nEkran: ' + (d.screen || '') + ' · verzija ' + (d.version || '') + ' · ' + (d.device || '') + '\n\nTabela: ' + ss.getUrl());
      }
    }
    return out({ ok: true });
  } catch (err) {
    return out({ ok: false });
  }
}
function doGet() { return out({ ok: true, app: 'toma-feedback' }); }
function out(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
