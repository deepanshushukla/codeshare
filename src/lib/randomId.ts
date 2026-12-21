const ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';

// A room id is the only thing standing between a public room and a stranger
// (rooms can only be opened by exact id, see migration 0011), so it comes
// from the CSPRNG, not Math.random. 12 chars of base36 is ~62 bits. Bytes
// >= 252 are redrawn so every character is equally likely (252 = 7 * 36).
export function generateSessionId(length = 12): string {
  let id = '';
  const bytes = new Uint8Array(length * 2);
  while (id.length < length) {
    crypto.getRandomValues(bytes);
    for (const b of bytes) {
      if (b < 252) id += ALPHABET[b % 36];
      if (id.length === length) break;
    }
  }
  return id;
}
