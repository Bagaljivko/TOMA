// "Povezivanja — danas i sutra": what TOMA connects to, honestly. Data only (the screen is views/connectui.js).
// Every item has a tier — on (Radi danas) / wait (Na čekanju) / idea (Ideje) — and a direction: in = into TOMA, out = out of TOMA, both.
// needs: none | key (the planner's own key) | acct (the planner's own Google account). Texts: i18n keys cn.<id>.n / .s / .w / .k / .d.
export const TIERS = ['on', 'wait', 'idea'];
export const DIRS = ['in', 'out', 'both'];
export const CONNECTIONS = [
  // Radi danas (14)
  { id: 'drive', tier: 'on', dir: 'both', icon: 'drive', needs: 'acct' },
  { id: 'login', tier: 'on', dir: 'both', icon: 'user', needs: 'acct' },
  { id: 'xls', tier: 'on', dir: 'both', icon: 'sheet', needs: 'none' },
  { id: 'forms', tier: 'on', dir: 'both', icon: 'file', needs: 'acct' },
  { id: 'gem', tier: 'on', dir: 'both', icon: 'spark', needs: 'key' },
  { id: 'link', tier: 'on', dir: 'both', icon: 'link', needs: 'none' },
  { id: 'osm', tier: 'on', dir: 'in', icon: 'map', needs: 'none' },
  { id: 'wiki', tier: 'on', dir: 'in', icon: 'camera', needs: 'none' },
  { id: 'wx', tier: 'on', dir: 'in', icon: 'cloud', needs: 'none' },
  { id: 'etur', tier: 'on', dir: 'out', icon: 'hotel', needs: 'none' },
  { id: 'cal', tier: 'on', dir: 'out', icon: 'calendar', needs: 'none' },
  { id: 'msg', tier: 'on', dir: 'out', icon: 'chat', needs: 'none' },
  { id: 'mail', tier: 'on', dir: 'out', icon: 'mail', needs: 'none' },
  { id: 'nav', tier: 'on', dir: 'out', icon: 'route', needs: 'none' },
  // Na čekanju (4)
  { id: 'live', tier: 'wait', dir: 'both', icon: 'bus', needs: 'acct' },
  { id: 'file', tier: 'wait', dir: 'out', icon: 'upload', needs: 'none' },
  { id: 'ips', tier: 'wait', dir: 'out', icon: 'fit', needs: 'none' },
  { id: 'mup', tier: 'wait', dir: 'out', icon: 'shield', needs: 'none' },
  // Ideje (8)
  { id: 'gmail', tier: 'idea', dir: 'out', icon: 'mail', needs: 'acct' },
  { id: 'auto', tier: 'idea', dir: 'in', icon: 'refresh', needs: 'acct' },
  { id: 'bank', tier: 'idea', dir: 'in', icon: 'wallet', needs: 'none' },
  { id: 'book', tier: 'idea', dir: 'out', icon: 'rules', needs: 'acct' },
  { id: 'nar', tier: 'idea', dir: 'out', icon: 'bus', needs: 'none' },
  { id: 'prog', tier: 'idea', dir: 'out', icon: 'star', needs: 'none' },
  { id: 'osig', tier: 'idea', dir: 'out', icon: 'shield', needs: 'none' },
  { id: 'fly', tier: 'idea', dir: 'in', icon: 'globe', needs: 'none' },
];
export const byTier = (tier) => CONNECTIONS.filter((c) => c.tier === tier);
export const KEYS = ['n', 's', 'w', 'k', 'd', 'p', 'h', 'g']; // name, sub, what, needs, where the data goes, practice example, how it works now, where else it could go
