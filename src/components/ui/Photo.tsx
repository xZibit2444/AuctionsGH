'use client';

import { useEffect, useState } from 'react';
import type { ImgHTMLAttributes } from 'react';
import { photoSrc } from '@/lib/photo';

type PhotoProps = ImgHTMLAttributes<HTMLImageElement> & { src: string };

/**
 * An <img> for Supabase-hosted photos. It points at /api/photo so Vercel's CDN
 * answers repeat views instead of Supabase Storage, and if that route ever fails
 * it falls back to the original Supabase URL so the photo still loads.
 *
 * Anything that is not a Supabase Storage URL (blob previews, data URLs) is
 * passed through untouched.
 */
export default function Photo({ src, onError, ...rest }: PhotoProps) {
    const cachedSrc = photoSrc(src);
    const [failed, setFailed] = useState(false);

    // A gallery reuses this component for a different photo on the next slide.
    useEffect(() => {
        setFailed(false);
    }, [src]);

    const finalSrc = failed ? src : cachedSrc;

    return (
        // eslint-disable-next-line @next/next/no-img-element
        <img
            {...rest}
            src={finalSrc}
            onError={(event) => {
                if (!failed && cachedSrc !== src) {
                    setFailed(true);
                    return;
                }
                onError?.(event);
            }}
        />
    );
}
