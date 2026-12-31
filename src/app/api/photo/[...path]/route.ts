import { NextRequest, NextResponse } from 'next/server';
import { PROXIED_PHOTO_BUCKETS } from '@/lib/photo';

/**
 * Serves listing and profile photos through Vercel instead of straight from
 * Supabase Storage.
 *
 * The first request for a photo fetches it from Supabase once and hands it to
 * Vercel's CDN with a one-year immutable cache lifetime, so every later view is
 * answered from the edge and never reaches Supabase. Uploads write a new,
 * unique object path each time, so a cached photo can never go stale.
 *
 * If Supabase cannot serve the photo (restriction, outage, bad path), the route
 * redirects to the original URL instead of returning an error, so a visitor
 * sees the photo or the same failure they would have seen before, never a
 * broken image caused by this route.
 */

const SUPABASE_URL = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? '').replace(/\/$/, '');

const ONE_YEAR_SECONDS = 31536000;
const STALE_IF_ERROR_SECONDS = 604800;

const CONTENT_TYPES: Record<string, string> = {
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    webp: 'image/webp',
    avif: 'image/avif',
    gif: 'image/gif',
};

export const dynamic = 'force-dynamic';

function notFound() {
    return new NextResponse('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });
}

function serveOriginal(origin: string) {
    return NextResponse.redirect(origin, { status: 307, headers: { 'Cache-Control': 'no-store' } });
}

export async function GET(req: NextRequest) {
    // Keep the raw (percent-encoded) remainder so object keys with spaces or
    // unicode reach Supabase exactly as they were uploaded.
    const pathname = new URL(req.url).pathname;
    const path = pathname.startsWith('/api/photo/') ? pathname.slice('/api/photo/'.length) : '';
    const bucket = path.split('/')[0];
    const extension = path.split('.').pop()?.toLowerCase() ?? '';

    if (
        !SUPABASE_URL ||
        !path ||
        !(PROXIED_PHOTO_BUCKETS as readonly string[]).includes(bucket) ||
        path.split('/').length < 2 ||
        path.includes('..') ||
        !CONTENT_TYPES[extension]
    ) {
        return notFound();
    }

    const origin = `${SUPABASE_URL}/storage/v1/object/public/${path}`;

    let upstream: Response;
    try {
        upstream = await fetch(origin, { cache: 'no-store' });
    } catch {
        return serveOriginal(origin);
    }

    if (!upstream.ok || !upstream.body) {
        return serveOriginal(origin);
    }

    const headers = new Headers({
        'Content-Type': upstream.headers.get('content-type') ?? CONTENT_TYPES[extension],
        'Cache-Control': `public, max-age=${ONE_YEAR_SECONDS}, immutable`,
        'CDN-Cache-Control': `public, max-age=${ONE_YEAR_SECONDS}, immutable`,
        'Vercel-CDN-Cache-Control': `public, max-age=${ONE_YEAR_SECONDS}, immutable, stale-if-error=${STALE_IF_ERROR_SECONDS}`,
    });

    const contentLength = upstream.headers.get('content-length');
    if (contentLength) headers.set('Content-Length', contentLength);

    // The streamed body is passed straight through; the cast keeps the generic
    // ReadableStream typing happy across TypeScript versions.
    return new NextResponse(upstream.body as unknown as BodyInit, { status: 200, headers });
}
