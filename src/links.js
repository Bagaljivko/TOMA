// Links that open the user's own messaging app with a text ready (plan N3 / N4): Viber, WhatsApp, SMS. Pure, no store — used by the
// planner's message sheet and by the driver's / guide's page, which must stay light.

/**
 * A phone as the number of a chat: "+381 (0)64 123 4567", "064/123-4567 ext 2", "0038164 1234567", "64 123 4567" (no trunk zero) and
 * landlines all become +381…; anything that is not a usable number → '' (the message then goes out as a forward with no recipient).
 */
export function chatNumber(phone) {
  let x = String(phone || '').replace(/\(0\)/g, '').split(/[a-z]/i)[0].replace(/[^\d+]/g, ''); // "(0)" and an extension ("ext 2", "lok. 12") are not part of the number
  if (x.startsWith('+')) x = '+' + x.slice(1).replace(/\+/g, '');
  else x = x.replace(/\+/g, '');
  let d;
  if (x.startsWith('+')) d = x.slice(1);
  else if (x.startsWith('00')) d = x.slice(2);
  else if (x.startsWith('0')) d = '381' + x.slice(1);
  else d = '381' + x; // a Serbian number typed without the trunk zero
  return /^\d{9,15}$/.test(d) ? '+' + d : '';
}

/** Links that open the planner's own app: for the guide straight to their number, for parents with no recipient (a group chat). */
export function sendLinks(text, phone = '') {
  const q = encodeURIComponent(text), plus = chatNumber(phone);
  return plus
    ? { viber: `viber://chat?number=${encodeURIComponent(plus)}&draft=${q}`, whatsapp: `https://wa.me/${plus.slice(1)}?text=${q}`, sms: `sms:${plus}?&body=${q}` }
    : { viber: `viber://forward?text=${q}`, whatsapp: `https://wa.me/?text=${q}`, sms: `sms:?&body=${q}` };
}
