// The browser must never offer to save a password, an address or a name from TOMA (user, 2026-12-01: "Google save password pops up when I make an entry").
// Chrome ignores autocomplete="off" on password fields, so there are NO password fields (the Gemini key is a masked text field), and every other field and form
// the app draws gets autocomplete="off" plus the opt-outs of the common password managers — by one observer, so a sheet added later can never forget it.
// The planner's OWN data (their name, their feedback e-mail) sits in a [data-own] container and keeps normal autofill.
const IGNORE = { 'data-lpignore': 'true', 'data-1p-ignore': '', 'data-bwignore': 'true', 'data-form-type': 'other' };
const SEL = 'input, textarea, select, form';
export function noAutofill(root) {
  if (!root?.querySelectorAll) return;
  const list = root.matches?.(SEL) ? [root, ...root.querySelectorAll(SEL)] : [...root.querySelectorAll(SEL)];
  for (const el of list) {
    if (el.closest('[data-own]') || el.hasAttribute('data-own')) continue;
    if (el.type === 'password') el.type = 'text'; // never again (a safety net: the code has none)
    if (el.getAttribute('autocomplete') !== 'off') el.setAttribute('autocomplete', 'off');
    for (const [k, v] of Object.entries(IGNORE)) if (!el.hasAttribute(k)) el.setAttribute(k, v);
  }
}
export function startNoAutofill() {
  noAutofill(document.body);
  new MutationObserver((list) => { for (const m of list) for (const n of m.addedNodes) if (n.nodeType === 1) noAutofill(n); }).observe(document.body, { childList: true, subtree: true });
}
