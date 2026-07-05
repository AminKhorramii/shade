import { compressToEncodedURIComponent, decompressFromEncodedURIComponent } from 'lz-string';

const PREFIX = 's=';

export function encodeToHash(source: string): string {
  return PREFIX + compressToEncodedURIComponent(source);
}

export const URL_BUDGET_BYTES = 8192;

/** Writes the stack to location.hash. Returns true if the encoded state fits within URL_BUDGET_BYTES. */
export function writeHash(source: string): boolean {
  const enc = encodeToHash(source);
  const ok = enc.length <= URL_BUDGET_BYTES;
  if (!ok) console.warn('shader exceeds URL budget', enc.length);
  history.replaceState(null, '', '#' + enc);
  return ok;
}

export function readHash(): string | null {
  const h = location.hash.replace(/^#/, '');
  if (!h.startsWith(PREFIX)) return null;
  try {
    return decompressFromEncodedURIComponent(h.slice(PREFIX.length));
  } catch {
    return null;
  }
}
