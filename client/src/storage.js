// localStorage can be missing or throw (private windows, some in-app browsers).
// The game still works then; it just can't survive a refresh.
const fallback = new Map();

function read(key) {
  try {
    return localStorage.getItem(key) ?? fallback.get(key) ?? null;
  } catch {
    return fallback.get(key) ?? null;
  }
}
function write(key, value) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // kept in memory below
  }
  if (value === null) fallback.delete(key);
  else fallback.set(key, value);
}

const seatKey = (code) => `polashi:seat:${code}`;

export const seats = {
  token: (code) => read(seatKey(code)),
  save(code, token) {
    write(seatKey(code), token);
    write('polashi:last', code);
  },
  forget(code) {
    write(seatKey(code), null);
    if (read('polashi:last') === code) write('polashi:last', null);
  },
  /** The last room this browser still holds a seat in. */
  last() {
    const code = read('polashi:last');
    return code && read(seatKey(code)) ? code : null;
  },
};

export const lastName = {
  get: () => read('polashi:name') ?? '',
  set: (name) => write('polashi:name', name),
};
