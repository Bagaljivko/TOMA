// Why a Drive call for the guide list failed — said truthfully. Only Google's real "your organisation forbids link sharing" reasons are called a policy;
// any other refusal (scope, a stale sign-in, permissions) shows its own reason, so the planner is never told a wrong cause (v0.60).
const POLICY = /publishOutNotPermitted|shareOutNotPermitted|teamDriveDomainUsersOnlyRestriction|domainPolicy|cannotShareTeamDriveWithNonGoogleAccounts|sharingRateLimitExceeded_not|forbiddenByPolicy/i;
/** → { key, reason } — key is an i18n key; reason (text) goes into the message / Diagnostics when there is one. */
export function shareFailure(e, step = '') {
  const reason = String(e?.reason || e?.reasons || '').trim();
  if (e?.code === 'network' || e?.code === 'timeout') return { key: 'gl.e.net', reason };
  if (e?.status === 403 || e?.status === 401) {
    if (step === 'share' && POLICY.test(`${reason} ${e?.message || ''}`)) return { key: 'gl.e.share', reason };
    return { key: step === 'update' || step === 'revoke' ? 'gl.e.deniedKeep' : 'gl.e.denied', reason: reason || String(e?.message || '').replace(/^drive \d+\s*/, '').slice(0, 80) || `HTTP ${e.status}` };
  }
  return { key: 'gl.e.drive', reason };
}
