// Shared plumbing for the public functions: who may call them, where a caller is really calling
// from, and what a caller is told when something goes wrong.

export const APP_URL = (Deno.env.get('APP_URL') || 'https://physiolize.github.io/physiolize/').replace(/\/?$/, '/');

// Origins allowed to call these functions. ALLOWED_ORIGINS, when it is set, is the whole list.
// When it is not set, the site's own address is still allowed: an empty setting used to mean
// "anybody", which is the wrong way round for functions that make accounts and take payments.
// Working on a copy on your own computer means putting that address in ALLOWED_ORIGINS.
function allowedOrigins(): string[] {
  const listed = (Deno.env.get('ALLOWED_ORIGINS') || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (listed.length) return listed;
  try {
    return [new URL(APP_URL).origin];
  } catch {
    return [];
  }
}

// Whether an address the caller asked us to send someone to is one of our own.
export function originAllowed(value: string): boolean {
  try {
    return allowedOrigins().includes(new URL(value).origin);
  } catch {
    return false;
  }
}

export function cors(req: Request) {
  const origin = (req.headers.get('origin') || '').trim();
  const allow = origin !== '' && allowedOrigins().includes(origin);
  return {
    'Access-Control-Allow-Origin': allow ? origin : 'null',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
}

// The address to count tries against. X-Forwarded-For is a list that each proxy adds to, so
// whatever the caller sent arrives at the front of it and only the last entry comes from the edge
// itself. Counting the first entry let one computer look like thousands, and every limit built on
// it -- six checkouts an hour, the promo code tries -- counted nothing at all.
export function clientIp(req: Request): string {
  const direct = (req.headers.get('cf-connecting-ip') || req.headers.get('x-real-ip') || '').trim();
  if (direct) return direct;
  const chain = (req.headers.get('x-forwarded-for') || '').split(',').map((s) => s.trim()).filter(Boolean);
  return chain.length ? chain[chain.length - 1] : 'unknown';
}

// Messages written for the person stay; anything that reads like the inside of the system is kept
// out of the answer and written to the log instead. A database's own words name its tables,
// columns and functions, which is a map of the building for whoever is trying the doors.
const CODE = /^[a-z][a-z0-9_]{2,40}$/;
const INTERNAL = /(relation|column|function |operator|duplicate key|violates|permission denied|syntax error|pg_|::|\bschema\b|constraint|SQLSTATE|stack)/i;

export function publicError(e: unknown, fallback = 'Something went wrong. Please try again.'): string {
  const msg = String((e as Error)?.message ?? e ?? '').trim();
  if (!msg) return fallback;
  if (CODE.test(msg)) return msg;                       // a code the app knows, such as promo_invalid
  if (msg.length <= 160 && !INTERNAL.test(msg)) return msg; // a sentence written for the person
  console.error('hidden from the caller:', msg);
  return fallback;
}

export function jsonReply(headers: HeadersInit) {
  return (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });
}

// Only the five kinds of file a transfer screenshot ever is, and only when the bytes themselves
// say so. The browser's own word for the type used to be enough, and an empty word skipped the
// check completely.
const EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
  'application/pdf': 'pdf',
};

export async function sniffProof(file: File): Promise<{ type: string; ext: string } | null> {
  const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const bytes = (off: number, sig: number[]) => sig.every((b, i) => head[off + i] === b);
  const text = (off: number, s: string) => [...s].every((ch, i) => head[off + i] === ch.charCodeAt(0));
  let type: string | null = null;
  if (bytes(0, [0xff, 0xd8, 0xff])) type = 'image/jpeg';
  else if (bytes(0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) type = 'image/png';
  else if (text(0, '%PDF-')) type = 'application/pdf';
  else if (text(0, 'RIFF') && text(8, 'WEBP')) type = 'image/webp';
  else if (text(4, 'ftyp')) type = 'image/heic';
  return type ? { type, ext: EXT[type] } : null;
}
