// A fake Google Drive (the endpoints drive.js uses), shared by several browser contexts = several devices.
// Tracks who wrote what, so tests can check that each device only ever writes its own file.
import { gunzipSync } from 'node:zlib';

export function createFakeDrive() {
  const d = { files: new Map(), n: 0, t: Date.now(), writes: [], fail: null, delay: 0 };
  d.tick = () => new Date((d.t = Math.max(d.t + 1, Date.now()))).toISOString();
  d.deviceFiles = () => [...d.files.values()].filter((f) => !f.folder && !f.trashed);
  d.read = (dev) => { const f = d.deviceFiles().find((x) => x.appProperties?.dev === dev); return f && JSON.parse(gunzipSync(f.body)); };
  return d;
}

function multipart(buf, type) {
  const boundary = /boundary=(.+)$/.exec(type)?.[1];
  const parts = {}, sep = Buffer.from('--' + boundary);
  let i = buf.indexOf(sep);
  while (i !== -1) {
    const next = buf.indexOf(sep, i + sep.length);
    if (next === -1) break;
    const part = buf.subarray(i + sep.length + 2, next - 2), h = part.indexOf('\r\n\r\n');
    const head = part.subarray(0, h).toString(), name = /name="([^"]+)"/.exec(head)?.[1];
    parts[name] = part.subarray(h + 4);
    i = next;
  }
  return { meta: JSON.parse(parts.metadata?.toString() || '{}'), body: parts.file };
}

/** Route Drive for one context (= one device). device: name used in d.writes. */
export async function installDrive(ctx, d, device) {
  const cors = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
  const json = (r, body, status = 200) => r.fulfill({ status, headers: cors, body: JSON.stringify(body) });
  await ctx.route('https://www.googleapis.com/**', async (r) => {
    const req = r.request(), url = new URL(req.url()), m = req.method();
    if (m === 'OPTIONS') return r.fulfill({ status: 204, headers: { ...cors, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    if (d.delay) await new Promise((res) => setTimeout(res, d.delay(device)));
    if (d.fail) { const f = d.fail(device, m, url); if (f) return json(r, { error: { message: 'fake ' + f, ...(d.failReason ? { errors: [{ reason: d.failReason }] } : {}) } }, f); }
    const path = url.pathname, q = url.searchParams.get('q') || '';
    const signedIn = /^Bearer at-/.test(req.headers().authorization || '');
    // A file shared "anyone with the link" can be downloaded with only the browser API key (the guide's phone, plan 3c).
    const anon = /^\/drive\/v3\/files\/([^/]+)$/.exec(path);
    if (!signedIn && m === 'GET' && anon && url.searchParams.get('alt') === 'media' && url.searchParams.get('key')) {
      const f = d.files.get(anon[1]);
      (d.reads ||= []).push({ id: anon[1], key: url.searchParams.get('key'), referer: req.headers().referer || '', found: !!(f && f.public) });
      if (!f || f.trashed || !f.public) return json(r, { error: { message: 'File not found' } }, 404);
      return r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/octet-stream' }, body: f.body });
    }
    if (!signedIn) return json(r, { error: { message: 'no token' } }, 401);
    const pm = /^\/drive\/v3\/files\/([^/]+)\/permissions$/.exec(path);
    if (pm && m === 'POST') { const f = d.files.get(pm[1]); if (!f) return json(r, { error: { message: 'not found' } }, 404); if (d.noPublic) return json(r, { error: { message: 'sharing outside the organisation is not allowed', errors: [{ reason: 'publishOutNotPermitted' }] } }, 403); const b = JSON.parse(req.postData() || '{}'); if (b.type === 'anyone' && b.role === 'reader') f.public = true; return json(r, { id: 'anyoneWithLink' }); }
    const dm = /^\/drive\/v3\/files\/([^/]+)$/.exec(path);
    if (dm && m === 'DELETE') { const had = d.files.delete(dm[1]); d.writes.push({ device, op: 'delete' }); return r.fulfill({ status: had ? 204 : 404, headers: cors, body: had ? '' : JSON.stringify({ error: { message: 'not found' } }) }); }
    if (m === 'GET' && path === '/drive/v3/files') {
      if (d.lookupBarrier && /mimeType='application\/vnd.google-apps.folder'/.test(q) && !/toma-rec/.test(q)) await d.lookupBarrier(device); // tests: hold folder lookups until two devices have asked (the two-devices-at-once race)
      let list = [...d.files.values()].filter((f) => !f.trashed);
      if (/mimeType='application\/vnd.google-apps.folder'/.test(q)) list = list.filter((f) => f.folder && (/toma-rec/.test(q) ? f.appProperties?.app === 'toma-rec' && f.parents?.[0] === /'([^']+)' in parents/.exec(q)?.[1] : /appProperties/.test(q) ? f.appProperties?.app === (/key='app' and value='([^']+)'/.exec(q)?.[1] || 'toma') : f.name === (/name='([^']+)'/.exec(q)?.[1] || 'TOMA')));
      else if (/toma-rec/.test(q) && !/ in parents/.test(q)) { // VA: the kept recordings of one trip / take
        const pairs = [...q.matchAll(/key='(\w+)' and value='([^']+)'/g)].filter((x) => x[1] !== 'app');
        list = list.filter((f) => !f.folder && f.appProperties?.app === 'toma-rec' && pairs.every(([, k, v]) => f.appProperties[k] === v));
      } else {
        const parent = /'([^']+)' in parents/.exec(q)?.[1];
        list = list.filter((f) => !f.folder && f.parent === parent && !d.files.get(f.parent)?.trashed); // like Drive: the children of a trashed folder are gone with it
        const dev = /key='dev' and value='([^']+)'/.exec(q)?.[1], name = /name='([^']+)'/.exec(q)?.[1];
        if (dev) list = list.filter((f) => f.appProperties?.dev === dev);
        if (name) list = list.filter((f) => f.name === name);
      }
      if (/createdTime/.test(url.searchParams.get('orderBy') || '')) list.sort((x, y) => String(x.createdTime || '').localeCompare(String(y.createdTime || '')));
      return json(r, { files: list.map(({ id, name, modifiedTime, appProperties }) => ({ id, name, modifiedTime, appProperties })) });
    }
    if (m === 'POST' && path === '/drive/v3/files') { const meta = JSON.parse(req.postData()); const id = 'fld_' + ++d.n; d.files.set(id, { id, ...meta, folder: true, modifiedTime: d.tick(), createdTime: new Date(d.tick()).toISOString() }); return json(r, { id }); }
    const fm = /^\/drive\/v3\/files\/([^/]+)$/.exec(path);
    if (m === 'GET' && fm) {
      const f = d.files.get(fm[1]); if (!f) return json(r, { error: { message: 'not found' } }, 404);
      if (url.searchParams.get('alt') === 'media') return r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/gzip' }, body: f.body });
      return json(r, { id: f.id, trashed: !!f.trashed });
    }
    if (path === '/upload/drive/v3/files' && m === 'POST' && url.searchParams.get('uploadType') !== 'resumable') {
      const { meta, body } = multipart(req.postDataBuffer(), req.headers()['content-type']);
      const id = 'f_' + ++d.n; d.files.set(id, { id, name: meta.name, parent: meta.parents?.[0], appProperties: meta.appProperties, body, modifiedTime: d.tick() });
      d.writes.push({ device, op: 'create', dev: meta.appProperties?.dev }); return json(r, { id });
    }
    if (path === '/upload/drive/v3/files' && m === 'POST' && url.searchParams.get('uploadType') === 'resumable') { // VA: a resumable session
      const meta = JSON.parse(req.postData()), sid = 'sess_' + ++d.n; (d.sessions ||= new Map()).set(sid, meta);
      return r.fulfill({ status: 200, headers: { ...cors, location: `https://www.googleapis.com/upload/session/${sid}`, 'access-control-expose-headers': 'location' }, body: '{}' });
    }
    const sm = /^\/upload\/session\/([^/]+)$/.exec(path);
    if (sm && m === 'PUT') {
      const meta = d.sessions?.get(sm[1]); if (!meta) return json(r, { error: { message: 'no session' } }, 404);
      const id = 'rec_' + ++d.n; d.files.set(id, { id, name: meta.name, parent: meta.parents?.[0], appProperties: meta.appProperties, body: req.postDataBuffer(), modifiedTime: d.tick(), rec: true });
      d.writes.push({ device, op: 'create-rec' }); return json(r, { id });
    }
    const tm = /^\/drive\/v3\/files\/([^/]+)$/.exec(path);
    if (tm && m === 'PATCH') { const f = d.files.get(tm[1]); if (!f) return json(r, { error: { message: 'not found' } }, 404); Object.assign(f, JSON.parse(req.postData() || '{}')); d.writes.push({ device, op: 'trash' }); return json(r, { id: f.id }); }
    const um = /^\/upload\/drive\/v3\/files\/([^/]+)$/.exec(path);
    if (um && m === 'PATCH') {
      const f = d.files.get(um[1]); if (!f || f.trashed) return json(r, { error: { message: 'not found' } }, 404);
      const { meta, body } = multipart(req.postDataBuffer(), req.headers()['content-type']);
      Object.assign(f, { body, appProperties: meta.appProperties || f.appProperties, modifiedTime: d.tick() });
      d.writes.push({ device, op: 'update', dev: f.appProperties?.dev }); return json(r, { id: f.id });
    }
    return json(r, { error: { message: 'unhandled ' + m + ' ' + path } }, 400);
  });
}

/** Local storage for a device that is signed in to Google and uses its real data (not the sample plan). */
export const deviceInit = (dev, { account = '1234', email = 'ana.test@example.com', noLocks = false, connected = true, demo = false } = {}) => `
  if (!localStorage.getItem('toma-device')) {
    localStorage.setItem('toma-device', JSON.stringify(${JSON.stringify(dev)}));
    localStorage.setItem('toma-demo', '${demo}');
    ${connected ? `localStorage.setItem('toma-google', JSON.stringify({ connected: true, email: ${JSON.stringify(email)}, name: 'Ana', userId: ${JSON.stringify(account)} }));
    localStorage.setItem('toma-google-token', JSON.stringify({ t: 'at-${dev}', exp: Date.now() + 864e5 }));` : ''}
  }
  ${noLocks ? "try { Object.defineProperty(Navigator.prototype, 'locks', { get: () => undefined, configurable: true }); } catch (e) {} window.__tomaNoLocks = true;" : ''}
`;
