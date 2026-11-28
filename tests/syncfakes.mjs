// Test doubles for the sync engine: an in-memory Google Drive and a device store with the same semantics as store.js
// (hybrid logical clock, outbox, newest-rev-wins applyRemote, "records this device ever changed").
import { gzipSync, gunzipSync } from 'node:zlib';

export class FakeDrive {
  constructor() { this.files = new Map(); this.t = Date.parse('2026-12-01T10:00:00Z'); this.n = 0; this.calls = []; this.fail = null; this.folders = []; }
  tick() { this.t += 1000; return new Date(this.t).toISOString(); }
  hit(op) { this.calls.push(op); if (this.fail && this.fail(op)) { const e = new Error('drive ' + op); e.status = this.failStatus || 500; throw e; } }
  async folder() { this.hit('folder'); if (!this.folders.length) this.folders.push('fld_' + ++this.n); return this.folders[0]; }
  async list(fid) { this.hit('list'); if (!this.folders.includes(fid)) throw Object.assign(new Error('gone'), { status: 404 }); return [...this.files.values()].filter((f) => f.parent === fid && !f.trashed).map(({ id, name, modifiedTime, appProperties }) => ({ id, name, modifiedTime, appProperties: { ...appProperties } })); }
  async findOwn(fid, dev) { this.hit('findOwn'); return [...this.files.values()].find((f) => f.parent === fid && !f.trashed && (f.appProperties.dev === dev || f.name === `dev-${dev}.json.gz`))?.id || ''; }
  async download(id) { this.hit('download'); const f = this.files.get(id); if (!f || f.trashed) throw Object.assign(new Error('gone'), { status: 404 }); return f.body; }
  async create(fid, name, body, props) { this.hit('create'); const id = 'f_' + ++this.n; this.files.set(id, { id, name, parent: fid, body, appProperties: { ...props }, modifiedTime: this.tick() }); return id; }
  async update(id, body, props) { this.hit('update'); const f = this.files.get(id); if (!f || f.trashed) throw Object.assign(new Error('gone'), { status: 404 }); Object.assign(f, { body, appProperties: { ...props }, modifiedTime: this.tick() }); }
  put(name, obj, props, raw) { const id = 'f_' + ++this.n; this.files.set(id, { id, name, parent: this.folders[0], body: raw || gzipSync(JSON.stringify(obj)), appProperties: props, modifiedTime: this.tick() }); return id; }
  read(dev) { const f = [...this.files.values()].filter((x) => x.appProperties.dev === dev && !x.trashed && this.folders.includes(x.parent)).sort((a, b) => b.modifiedTime.localeCompare(a.modifiedTime))[0]; return f && JSON.parse(gunzipSync(f.body)); }
}

const pad = (n, w) => String(n).padStart(w, '0');
export class FakeStore {
  constructor(dev, clockMs = () => Date.parse('2026-12-01T10:00:00Z')) { this.dev = dev; this.map = new Map(); this.box = new Map(); this.mineIds = new Set(); this.clock = { l: 0, c: 0 }; this.ms = clockMs; this.events = 0; }
  tick() { const now = this.ms(); if (now > this.clock.l) { this.clock = { l: now, c: 0 }; } else this.clock.c++; return `${pad(this.clock.l, 16)}:${pad(this.clock.c, 4)}:${this.dev}`; }
  observe(rev) { const [l, c] = String(rev).split(':').map(Number); if (l > this.clock.l || (l === this.clock.l && c > this.clock.c)) this.clock = { l, c }; }
  write(rec) { this.map.set(rec.id, rec); this.box.set(rec.id, rec.rev); this.mineIds.add(rec.id); return rec; }
  create(id, fields = {}) { return this.write({ id, type: 'passenger', ...fields, rev: this.tick() }); }
  edit(id, patch) { return this.write({ ...this.map.get(id), ...patch, rev: this.tick() }); }
  del(id) { const c = this.map.get(id); return this.write({ id, type: c.type, deleted: true, rev: this.tick() }); }
  live() { return [...this.map.values()].filter((r) => !r.deleted); }
  get(id) { const r = this.map.get(id); return r && !r.deleted ? r : null; }
  // ---- engine interface ----
  records() { return [...this.map.values()]; }
  async mine() { return [...this.mineIds].map((id) => this.map.get(id)).filter(Boolean); }
  async outbox() { return new Map(this.box); }
  async clearOutbox(snap) { for (const [id, rev] of snap) if (this.box.get(id) === rev) this.box.delete(id); }
  async applyRemote(recs) { let n = 0; for (const r of recs) { this.observe(r.rev); const cur = this.map.get(r.id); if (cur && cur.rev >= r.rev) continue; this.map.set(r.id, r); n++; } if (n) this.events++; return n; }
  async touch(ids) { for (const id of ids) { const c = this.map.get(id); if (c) this.write({ ...c, rev: this.tick() }); } }
  async purge(ids) { for (const id of ids) { this.map.delete(id); this.box.delete(id); this.mineIds.delete(id); } }
}

export class FakeState {
  constructor() { this.m = new Map(); }
  get(k, d) { return this.m.has(k) ? structuredClone(this.m.get(k)) : d; }
  set(k, v) { this.m.set(k, structuredClone(v)); }
  del(k) { this.m.delete(k); }
}

export const gz = async (o) => gzipSync(JSON.stringify(o));
export const gunz = async (b) => JSON.parse(gunzipSync(b));
