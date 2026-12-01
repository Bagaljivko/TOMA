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
    if (el.type === 'tel' || el.type === 'email') { el.inputMode = el.inputMode || el.type; el.type = 'text'; } // a phone or e-mail of someone else is plain text with the right keyboard (never a field the browser offers to fill from the planner's own data)
    if (el.getAttribute('autocomplete') !== 'off') el.setAttribute('autocomplete', 'off');
    for (const [k, v] of Object.entries(IGNORE)) if (!el.hasAttribute(k)) el.setAttribute(k, v);
  }
}
/** Enter in a record sheet runs the form's own handler but is never a native submit (the browser reads a real submit as 'save this address / password?'). */
function enterIsNotASubmit(e) {
  if (e.key !== 'Enter' || e.isComposing || e.defaultPrevented) return;
  const el = e.target, form = el?.closest?.('form');
  if (!form || form.closest('[data-own]') || !el.matches('input') || ['button', 'submit', 'checkbox', 'radio'].includes(el.type)) return;
  // the browser's own rule for implicit submission: only when the form has a submit button, or exactly one single-line field — never otherwise
  const hasSubmit = !!form.querySelector('button:not([type]), button[type=submit], input[type=submit]'), singles = form.querySelectorAll('input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]):not([type=hidden]):not([type=file])').length;
  if (!hasSubmit && singles !== 1) return;
  e.preventDefault(); form.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true })); // the handlers already preventDefault; nothing is really submitted
}
export function startNoAutofill() {
  document.addEventListener('keydown', enterIsNotASubmit); // bubble phase: a field's own Enter handler (add a tag, search an address) runs first and its preventDefault is respected
  noAutofill(document.body);
  new MutationObserver((list) => { for (const m of list) for (const n of m.addedNodes) if (n.nodeType === 1) noAutofill(n); }).observe(document.body, { childList: true, subtree: true });
}
