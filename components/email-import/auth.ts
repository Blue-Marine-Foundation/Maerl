import { createHash, timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';

const digest = (value: string) => createHash('sha256').update(value).digest();

/**
 * Returns a response to send back when the request is not allowed, or null when
 * the caller presented the shared secret.
 */
export function rejectUnauthorisedImport(request: Request): NextResponse | null {
  const secret = process.env.EMAIL_IMPORT_SECRET;
  if (!secret) {
    return NextResponse.json({ error: 'Email import is not configured.' }, { status: 503 });
  }
  const presented = /^Bearer (.+)$/.exec(request.headers.get('authorization') ?? '')?.[1] ?? '';
  // Hashing first gives equal-length buffers, as timingSafeEqual requires.
  if (!timingSafeEqual(digest(presented), digest(secret))) {
    return NextResponse.json({ error: 'Unauthorised.' }, { status: 401 });
  }
  return null;
}
