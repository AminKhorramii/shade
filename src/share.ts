import { compressToEncodedURIComponent, decompressFromEncodedURIComponent } from 'lz-string';

const PREFIX = 's=';

export function encodeToHash(source: string): string {
  return PREFIX + compressToEncodedURIComponent(source);
}

export function writeHash(source: string): void {
  const enc = encodeToHash(source);
  if (enc.length > 8192) {
    console.warn('shader exceeds URL budget', enc.length);
  }
  history.replaceState(null, '', '#' + enc);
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
