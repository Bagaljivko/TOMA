// Record-entry fields carry NO `name` attribute (user bug report, 2026-12-01: the browser must never offer to fill or save a phone, name or address into a record):
// browsers and iPhone QuickType match on name="phone" / "firstName" / "address"… so the fields are marked data-f="phone" and read through these two helpers.
/** The control of a record form by its key (what form.elements[key] used to give). */
export const field = (form, key) => form.querySelector(`[data-f="${key}"]`);
/** A FormData of a record form: every data-f control (checked ones only for checkboxes and radios) — what new FormData(form) used to give. */
export function formData(form) {
  const fd = new FormData();
  for (const el of form.querySelectorAll('[data-f]')) {
    if (el.disabled) continue;
    if ((el.type === 'checkbox' || el.type === 'radio') && !el.checked) continue;
    fd.append(el.dataset.f, el.value);
  }
  return fd;
}
