// "Dodaj hotel" in Sobe opens the sheet of the hotel catalogue (built by another session); until it lands this opens the hotels list in Podaci.
// The catalogue sheet registers itself with setAddHotel(fn).
let handler = () => { location.hash = '#/podaci/profili/hoteli'; };
export const setAddHotel = (fn) => { if (typeof fn === 'function') handler = fn; };
export const addHotelHook = () => handler();
