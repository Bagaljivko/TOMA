// Google Drive layer for sync.js — only the few calls sync needs, scope drive.file (TOMA sees only files it created).
//  • Every request: 20 s timeout (uploads get 1 s more per 16 KB). On 401 the token is refreshed once and the request retried.
//  • token(force) must never open a window: background sync only uses the stored token or a silent refresh.
//  • Errors carry .status (HTTP) so sync.js can tell "gone" (404), "sign in again" (401/403) and "try later" apart.
import { FOLDER } from './sync.js';

const API = 'https://www.googleapis.com/drive/v3', UP = 'https://www.googleapis.com/upload/drive/v3';
const FOLDER_MIME = 'application/vnd.google-apps.folder';
const q = (s) => encodeURIComponent(s);
const esc = (s) => String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'");

export const SAMPLE_FOLDER = 'TOMA – Primer', SAMPLE_APP = 'toma-demo';
/** space: 'demo' → the sample plan's OWN folder ("TOMA – Primer", marked app:'toma-demo' — the real lookup (app:'toma' / name 'TOMA') can never find it, and the reverse); anything else → the real folder. */
export function createDrive({ token, fetchFn = (...a) => fetch(...a), timeout = 20000, space = 'real', folderSettleMs = 500 }) {
  const demo = space === 'demo', folderName = demo ? SAMPLE_FOLDER : FOLDER, folderApp = demo ? SAMPLE_APP : 'toma';
  async function req(url, opts = {}, size = 0, retried = false) {
    const tk = await token(retried);
    const ctrl = new AbortController(), ms = timeout + Math.ceil(size / 16384) * 1000;
    const tm = setTimeout(() => ctrl.abort(), ms);
    let r;
    try { r = await fetchFn(url, { ...opts, signal: ctrl.signal, headers: { Authorization: `Bearer ${tk}`, ...(opts.headers || {}) } }); }
    catch (e) { throw Object.assign(new Error(e.name === 'AbortError' ? 'timeout' : 'network'), { code: e.name === 'AbortError' ? 'timeout' : 'network' }); }
    finally { clearTimeout(tm); }
    if (r.status === 401 && !retried) return req(url, opts, size, true);
    if (!r.ok) {
      let err = null; try { err = (await r.json())?.error || null; } catch {}
      const reasons = (err?.errors || []).map((x) => x.reason).join(' ');
      // Google's "slow down" (429, or 403 rateLimitExceeded) is a pause — never "no access" and never "deleted"
      if (r.status === 429 || (r.status === 403 && /rateLimitExceeded|userRateLimitExceeded/.test(reasons + ' ' + (err?.message || '')))) {
        throw Object.assign(new Error(`drive ${r.status} rate limit`), { status: r.status, code: 'rate', retryAfter: (Number(r.headers.get('retry-after')) || 0) * 1000 });
      }
      throw Object.assign(new Error(`drive ${r.status} ${err?.message || ''}`.trim()), { status: r.status, reason: (err?.errors || [])[0]?.reason || err?.status || '', reasons });
    }
    return r;
  }
  const json = async (url, opts, size) => (await req(url, opts, size)).json();

  function multipart(meta, blob) {
    const fd = new FormData();
    fd.append('metadata', new Blob([JSON.stringify(meta)], { type: 'application/json' }));
    fd.append('file', blob instanceof Blob ? blob : new Blob([blob], { type: 'application/gzip' }));
    return fd;
  }
  const sizeOf = (b) => b?.size ?? b?.byteLength ?? 0;

  return {
    /** The visible "TOMA" folder (found by its appProperties, else by name; created when missing). */
    async folder() {
      const tries = [`appProperties has { key='app' and value='${folderApp}' } and mimeType='${FOLDER_MIME}' and trashed=false`, `name='${folderName}' and mimeType='${FOLDER_MIME}' and trashed=false`];
      const oldest = async (s) => (await json(`${API}/files?q=${q(s)}&fields=files(id,createdTime)&orderBy=createdTime&spaces=drive&pageSize=10`)).files?.[0]?.id || ''; // several folders (two devices made one at the same moment): everyone settles on the OLDEST
      for (const s of tries) { const id = await oldest(s); if (id) return id; }
      const r = await json(`${API}/files?fields=id`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: folderName, mimeType: FOLDER_MIME, appProperties: { app: folderApp }, description: demo ? 'TOMA — izmišljeni primer (sinhronizacija primera između uređaja). Briše se sa „Vrati primer“.' : 'TOMA — planovi, profili i rasporedi (sinhronizacija između uređaja). Ne menjaj ručno.' }) });
      // another device may have made its own at the same moment: keep the oldest, bin ours (it is still empty)
      await new Promise((res) => setTimeout(res, folderSettleMs));
      const first = await oldest(tries[0]).catch(() => '');
      if (first && first !== r.id) { await req(`${API}/files/${q(r.id)}?fields=id`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ trashed: true }) }).catch(() => {}); return first; }
      return r.id;
    },
    /** Every live folder of this kind (property OR name), oldest first — two devices that made one at the same moment, or an old build, leave more than one. [] when none. */
    async siblings() {
      const seen = new Map();
      for (const s of [`appProperties has { key='app' and value='${folderApp}' } and mimeType='${FOLDER_MIME}' and trashed=false`, `name='${folderName}' and mimeType='${FOLDER_MIME}' and trashed=false`]) {
        for (const f of (await json(`${API}/files?q=${q(s)}&fields=files(id,createdTime)&orderBy=createdTime&spaces=drive&pageSize=20`)).files || []) seen.set(f.id, f.createdTime || '');
      }
      return [...seen.entries()].sort((a, b) => String(a[1]).localeCompare(String(b[1]))).map(([id]) => id);
    },
    /** "Vrati primer": the sample's folder goes to the Drive trash with everything in it. Only ever the sample folder (found by its own marker, re-checked by name); a missing folder counts as done. */
    async trashSampleFolder() {
      if (!demo) throw new Error('trashSampleFolder: sample space only');
      const r = await json(`${API}/files?q=${q(`appProperties has { key='app' and value='${SAMPLE_APP}' } and mimeType='${FOLDER_MIME}' and trashed=false`)}&fields=files(id,name)&spaces=drive&pageSize=10`);
      let n = 0;
      for (const f of r.files || []) if (f.name === SAMPLE_FOLDER) { await req(`${API}/files/${q(f.id)}?fields=id`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ trashed: true }) }); n++; }
      return n;
    },
    /** Device files in the folder: id, name, modifiedTime, appProperties. */
    async list(fid) {
      const out = []; let page = '';
      do {
        const r = await json(`${API}/files?q=${q(`'${esc(fid)}' in parents and trashed=false`)}&fields=nextPageToken,files(id,name,modifiedTime,appProperties)&spaces=drive&pageSize=1000${page ? `&pageToken=${q(page)}` : ''}`);
        out.push(...(r.files || [])); page = r.nextPageToken || '';
      } while (page);
      // a deleted folder answers with an empty list, not 404 → check it still exists when nothing is listed
      if (!out.length) await json(`${API}/files/${q(fid)}?fields=id,trashed`).then((f) => { if (f.trashed) throw Object.assign(new Error('folder trashed'), { status: 404 }); });
      return out;
    },
    /** This device's own file, by appProperties (falls back to the name). */
    async findOwn(fid, dev) {
      for (const s of [`'${esc(fid)}' in parents and appProperties has { key='dev' and value='${esc(dev)}' } and trashed=false`, `'${esc(fid)}' in parents and name='dev-${esc(dev)}.json.gz' and trashed=false`]) {
        const r = await json(`${API}/files?q=${q(s)}&fields=files(id)&spaces=drive`);
        if (r.files?.[0]?.id) return r.files[0].id;
      }
      return '';
    },
    async download(id) { return (await req(`${API}/files/${q(id)}?alt=media`)).blob(); },
    async create(fid, name, blob, props) {
      const r = await json(`${UP}/files?uploadType=multipart&fields=id`, { method: 'POST', body: multipart({ name, parents: [fid], mimeType: 'application/gzip', appProperties: props }, blob) }, sizeOf(blob));
      return r.id;
    },
    /** Readable by anyone who has the link (used only for the guide's list, which is encrypted before upload). */
    async share(id) { await req(`${API}/files/${q(id)}/permissions?fields=id`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ role: 'reader', type: 'anyone' }) }); },
    /** Delete a file for good (revoking a guide's list). A file that is already gone counts as deleted. */
    async remove(id) { try { await req(`${API}/files/${q(id)}`, { method: 'DELETE' }); } catch (e) { if (e.status !== 404) throw e; } },
    // ---- recordings (VA): TOMA/Snimci, scope drive.file. Marked app:'toma-rec' (never 'toma'), so the sync never reads them as device files,
    //      and NEVER shared: no call below touches permissions (a guard test checks it). ----
    /** A sub-folder of `parent` made by TOMA (found by its appProperties, else created). */
    async subfolder(parent, name) {
      const r = await json(`${API}/files?q=${q(`'${esc(parent)}' in parents and mimeType='${FOLDER_MIME}' and appProperties has { key='app' and value='toma-rec' } and trashed=false`)}&fields=files(id)&spaces=drive&pageSize=5`);
      if (r.files?.[0]?.id) return r.files[0].id;
      return (await json(`${API}/files?fields=id`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name, mimeType: FOLDER_MIME, parents: [parent], appProperties: { app: 'toma-rec' } }) })).id;
    },
    /** Upload one clip: a resumable session (one PUT of the whole clip — a clip is under 14 MB; a broken transfer starts a fresh session). Returns the file id. */
    async upload(parent, name, blob, props) {
      const size = sizeOf(blob), type = blob.type || 'application/octet-stream';
      const start = await req(`${UP}/files?uploadType=resumable&fields=id`, { method: 'POST', headers: { 'content-type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': type, 'X-Upload-Content-Length': String(size) }, body: JSON.stringify({ name, parents: [parent], mimeType: type, appProperties: { app: 'toma-rec', ...props } }) });
      const session = start.headers.get('location');
      if (!session) throw Object.assign(new Error('drive upload: no session'), { status: 500 });
      const r = await req(session, { method: 'PUT', headers: { 'content-type': type }, body: blob }, size);
      return (await r.json()).id;
    },
    /** Files TOMA kept for one trip or one take (a property match works on every device). */
    async findRecs(key, value) {
      const out = []; let page = '';
      do {
        const r = await json(`${API}/files?q=${q(`appProperties has { key='app' and value='toma-rec' } and appProperties has { key='${esc(key)}' and value='${esc(value)}' } and mimeType!='${FOLDER_MIME}' and trashed=false`)}&fields=nextPageToken,files(id,name)&spaces=drive&pageSize=200${page ? `&pageToken=${q(page)}` : ''}`);
        out.push(...(r.files || [])); page = r.nextPageToken || '';
      } while (page);
      return out.sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'en', { numeric: true })).map((f) => f.id); // the clips of one call in the order they were made (the name starts with the time, ends with the clip number)
    },
    /** To the Drive trash (the user can still bring it back for a while). A file that is already gone counts as done. */
    async trash(id) { try { await req(`${API}/files/${q(id)}?fields=id`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ trashed: true }) }); } catch (e) { if (e.status !== 404) throw e; } },
    async update(id, blob, props) {
      await req(`${UP}/files/${q(id)}?uploadType=multipart&fields=id`, { method: 'PATCH', body: multipart({ appProperties: props }, blob) }, sizeOf(blob));
    },
  };
}
