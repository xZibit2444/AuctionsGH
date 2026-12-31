import { describe, it, expect } from 'vitest';
import { photoSrc, storagePhotoPath } from '@/lib/photo';

// Listing and profile photos must reach the browser through /api/photo, the
// route Vercel caches at the edge, so repeat views never hit Supabase Storage.

const STORAGE = 'https://djuvkrjotiowrngcjqrm.supabase.co/storage/v1/object/public';

describe('storagePhotoPath', () => {
    it('extracts the bucket and object path from a public storage URL', () => {
        expect(storagePhotoPath(`${STORAGE}/auction-images/user-1/listing-1/1700000000-abc123.jpg`)).toBe(
            'auction-images/user-1/listing-1/1700000000-abc123.jpg'
        );
    });

    it('accepts profile photos', () => {
        expect(storagePhotoPath(`${STORAGE}/profile-images/user-1/avatar.png`)).toBe(
            'profile-images/user-1/avatar.png'
        );
    });

    it('keeps percent-encoded object keys intact', () => {
        expect(storagePhotoPath(`${STORAGE}/auction-images/u/a/my%20phone.jpg`)).toBe(
            'auction-images/u/a/my%20phone.jpg'
        );
    });

    it('ignores buckets that are not proxied', () => {
        expect(storagePhotoPath(`${STORAGE}/auction-videos/u/a/clip.mp4`)).toBeNull();
    });

    it('ignores non-Supabase and non-storage URLs', () => {
        expect(storagePhotoPath('https://example.com/photo.jpg')).toBeNull();
        expect(storagePhotoPath('blob:https://auctionsgh.com/1234')).toBeNull();
        expect(storagePhotoPath('data:image/png;base64,AAAA')).toBeNull();
        expect(storagePhotoPath(null)).toBeNull();
    });

    it('rejects path traversal', () => {
        expect(storagePhotoPath(`${STORAGE}/auction-images/../../secret.jpg`)).toBeNull();
    });
});

describe('photoSrc', () => {
    it('routes Supabase photos through the cached photo route', () => {
        expect(photoSrc(`${STORAGE}/auction-images/u/a/1.jpg`)).toBe('/api/photo/auction-images/u/a/1.jpg');
    });

    it('leaves every other image untouched', () => {
        expect(photoSrc('/logo.png')).toBe('/logo.png');
        expect(photoSrc('blob:https://auctionsgh.com/1234')).toBe('blob:https://auctionsgh.com/1234');
        expect(photoSrc(null)).toBe('');
    });
});
