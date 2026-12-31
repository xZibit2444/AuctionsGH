/**
 * Photos live in Supabase Storage. Serving them straight from supabase.co meant
 * every view, including every repeat view, counted against the project's cached
 * egress quota - 9.5GB of image views in one month was enough to get the whole
 * project restricted.
 *
 * Listing and profile photos now go through /api/photo, a route Vercel caches at
 * the edge, so Supabase is asked for a given photo roughly once instead of once
 * per view. The images themselves are untouched and stay where they are.
 */

const STORAGE_PUBLIC_PATH = '/storage/v1/object/public/';

/** Buckets whose public objects may be served through the photo route. */
export const PROXIED_PHOTO_BUCKETS = ['auction-images', 'profile-images'] as const;

/** Public storage path of a Supabase URL, e.g. `auction-images/user/listing/1.jpg`. */
export function storagePhotoPath(url: string | null | undefined): string | null {
    if (!url) return null;
    let parsed: URL;
    try {
        parsed = new URL(url);
    } catch {
        return null;
    }
    if (!parsed.hostname.endsWith('.supabase.co')) return null;
    if (!parsed.pathname.startsWith(STORAGE_PUBLIC_PATH)) return null;
    const path = parsed.pathname.slice(STORAGE_PUBLIC_PATH.length);
    const bucket = path.split('/')[0];
    if (!(PROXIED_PHOTO_BUCKETS as readonly string[]).includes(bucket)) return null;
    if (path.split('/').length < 2 || path.includes('..')) return null;
    return path;
}

/**
 * The URL an <img> should use: the edge-cached route for Supabase photos, the
 * original URL for anything else (blob previews, external images, data URLs).
 */
export function photoSrc(url: string | null | undefined): string {
    if (!url) return '';
    const path = storagePhotoPath(url);
    return path ? `/api/photo/${path}` : url;
}
