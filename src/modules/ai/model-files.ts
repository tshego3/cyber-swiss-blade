/// <reference lib="webworker" />

// Model and runtime files for the AI workers: download once, check, and keep in Cache Storage.
// The cache names must not start with "csb-": the service worker deletes old caches with that prefix.

export interface ModelFileError {
  readonly type: 'load';
  readonly message: string;
}

const LOAD_FAILED: ModelFileError = { type: 'load', message: 'Unable to load the model. Please check your connection and try again.' };
const DOWNLOAD_TIMEOUT_MS = 10 * 60_000;

export function hexDigest(bytes: ArrayBuffer): string {
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function sha256(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  return hexDigest(await crypto.subtle.digest('SHA-256', bytes));
}

async function download(url: string, onBytes: (bytes: number) => void): Promise<Uint8Array<ArrayBuffer>> {
  const response = await fetch(url, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) });
  if (!response.ok || !response.body) throw LOAD_FAILED;
  const reader = response.body.getReader();
  const parts: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    total += value.length;
    onBytes(value.length);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.length;
  }
  return bytes;
}

// sha256: the expected SHA-256 (hex). A file with another hash is not used or kept (subresource integrity).
// The cache is best effort: when the browser cannot store the file, the download is still used.
export async function fetchCached(url: string, cacheName: string, onBytes: (bytes: number) => void, sha256Hex?: string): Promise<Uint8Array<ArrayBuffer>> {
  let cache: Cache | null = null;
  try {
    cache = await caches.open(cacheName);
    const cached = await cache.match(url);
    if (cached) {
      const bytes = new Uint8Array(await cached.arrayBuffer());
      if (!sha256Hex || (await sha256(bytes)) === sha256Hex) {
        onBytes(bytes.length);
        return bytes;
      }
      await cache.delete(url);
    }
  } catch (error) {
    console.warn('Model cache is not available', error);
  }
  const bytes = await download(url, onBytes);
  if (sha256Hex && (await sha256(bytes)) !== sha256Hex) {
    console.error(`Model file failed its integrity check: ${url}`);
    throw LOAD_FAILED;
  }
  try {
    await cache?.put(url, new Response(bytes, { headers: { 'Content-Type': 'application/octet-stream' } }));
  } catch (error) {
    console.warn('Model file could not be cached', error);
  }
  return bytes;
}
