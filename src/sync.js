// Sync between devices and team members — the seam for stage 2 (light version of Gitara's design).
//
// Design (same multi-device safety as Gitara, sized for TOMA's small data):
//  • A "TOMA" folder in the planner's own Google Drive, scope drive.file (TOMA sees only files it created). No server.
//  • Each device writes ONLY its own file:  dev-<deviceId>.json.gz  =  { records: [...], at }
//    → two devices never overwrite the same file, so a slow upload can never bring back an older version.
//  • A device's file holds every record it has changed (with rev). Readers merge all device files record by record:
//    the higher rev (hybrid logical clock from store.js) wins; deletions are tombstones and win the same way.
//  • Outbox (store.outbox) = records changed here since the last upload. Upload = rewrite own file in one request.
//  • Pull = list the TOMA folder (or the changes feed), download files whose modifiedTime changed, store.applyRemote().
//  • Team members later: same files, but in a shared Drive folder; createdBy/updatedBy already identify who changed what.
//
// Stage 1: only the merge rule is implemented (and tested). Upload/download arrive with the real data flows.
import { authState } from './auth.js';

/** Merge record lists from several devices: newest rev per id wins (tombstones included). */
export function mergeRecords(...lists) {
  const out = new Map();
  for (const list of lists) for (const r of list || []) {
    const cur = out.get(r.id);
    if (!cur || String(r.rev) > String(cur.rev)) out.set(r.id, r);
  }
  return [...out.values()];
}

/** UI status: 'off' (Drive not connected) | 'local' (connected; sync not built yet) | 'reconnect'. */
export function syncStatus() {
  const a = authState();
  if (!a.connected) return 'off';
  if (a.needsReconnect) return 'reconnect';
  return 'local';
}
