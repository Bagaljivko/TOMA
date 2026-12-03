// A text that leaves TOMA while the sample is on (copied, shared, opened in Viber / WhatsApp / SMS / mail) starts with "PRIMER — ", so nothing made from invented data can pass as a real message of a real agency. Pure (unit-tested);
// views call markOut() from demomark.js, which knows whether the sample is on. The real space is never touched.
export const markOutText = (text, on, prefix) => (on && typeof text === 'string' && text.trim() && !text.startsWith(prefix) ? `${prefix} ${text}` : text);
