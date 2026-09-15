const UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const LOWER = "abcdefghijkmnopqrstuvwxyz";
const DIGITS = "23456789";
const SYMBOLS = "!@#$%^&*";
const ALL = UPPER + LOWER + DIGITS + SYMBOLS;

function randomIndex(max: number) {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return buf[0] % max;
}

function pick(alphabet: string) {
  return alphabet.charAt(randomIndex(alphabet.length));
}

/** Strong random password for User Master create/reset. Safe to call in the browser. */
export function generatePassword(length?: number) {
  const n = length && length >= 12 ? length : 16;
  const chars: string[] = [];
  chars.push(pick(UPPER));
  chars.push(pick(LOWER));
  chars.push(pick(DIGITS));
  chars.push(pick(SYMBOLS));
  for (let i = chars.length; i < n; i++) {
    chars.push(pick(ALL));
  }
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomIndex(i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }
  return chars.join("");
}
