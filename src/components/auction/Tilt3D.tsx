'use client';

import { useEffect, useRef } from 'react';
import type { CSSProperties, ReactNode, RefObject } from 'react';

interface Tilt3DProps {
    children: ReactNode;
    className?: string;
    style?: CSSProperties;
    /** Slide 0 of the hero is decorative, so its card is hidden from screen readers. */
    ariaHidden?: boolean;
    /** Element whose pointer movement drives the tilt. Defaults to the card itself. */
    track?: RefObject<HTMLElement | null>;
    /** Maximum rotation in degrees at the edges. */
    maxTilt?: number;
    scale?: number;
    disabled?: boolean;
}

/** How quickly the card eases toward the pointer each frame. */
const EASE = 0.12;

/**
 * Subtle pointer-following 3D tilt for a card.
 *
 * Transform-only (no layout work), eased with requestAnimationFrame so it
 * settles rather than snapping. Mouse on a fine pointer only, and never under
 * prefers-reduced-motion, so touch swiping and reduced-motion users get the
 * plain card.
 */
export default function Tilt3D({
    children,
    className = '',
    style,
    ariaHidden = false,
    track,
    maxTilt = 6,
    scale = 1.015,
    disabled = false,
}: Tilt3DProps) {
    const cardRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const card = cardRef.current;
        if (!card || disabled) return;
        if (typeof window.matchMedia !== 'function') return;
        if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

        const area = track?.current ?? card;
        const target = { x: 0, y: 0 };
        const current = { x: 0, y: 0 };
        let raf = 0;

        const paint = () => {
            raf = 0;
            current.x += (target.x - current.x) * EASE;
            current.y += (target.y - current.y) * EASE;

            const settled = Math.abs(target.x - current.x) < 0.001 && Math.abs(target.y - current.y) < 0.001;
            if (settled) {
                current.x = target.x;
                current.y = target.y;
            }

            // Scale only while tilted, so the resting card is exactly its normal size.
            const lift = Math.min(1, Math.hypot(current.x, current.y));
            const cardScale = 1 + (scale - 1) * lift;

            card.style.transform =
                `perspective(900px) rotateX(${(-current.y * maxTilt).toFixed(3)}deg) ` +
                `rotateY(${(current.x * maxTilt).toFixed(3)}deg) scale(${cardScale.toFixed(4)})`;
            card.style.setProperty('--tilt-shift-x', `${(-current.x * 9).toFixed(2)}px`);
            card.style.setProperty('--tilt-shift-y', `${(-current.y * 7).toFixed(2)}px`);

            if (!settled) raf = requestAnimationFrame(paint);
        };

        const schedule = () => {
            if (!raf) raf = requestAnimationFrame(paint);
        };

        const onPointerMove = (event: PointerEvent) => {
            if (event.pointerType !== 'mouse') return;
            const rect = area.getBoundingClientRect();
            if (rect.width === 0 || rect.height === 0) return;
            target.x = Math.max(-1, Math.min(1, ((event.clientX - rect.left) / rect.width) * 2 - 1));
            target.y = Math.max(-1, Math.min(1, ((event.clientY - rect.top) / rect.height) * 2 - 1));
            schedule();
        };

        const onPointerLeave = () => {
            target.x = 0;
            target.y = 0;
            schedule();
        };

        area.addEventListener('pointermove', onPointerMove, { passive: true });
        area.addEventListener('pointerleave', onPointerLeave, { passive: true });

        return () => {
            area.removeEventListener('pointermove', onPointerMove);
            area.removeEventListener('pointerleave', onPointerLeave);
            if (raf) cancelAnimationFrame(raf);
            card.style.transform = '';
            card.style.removeProperty('--tilt-shift-x');
            card.style.removeProperty('--tilt-shift-y');
        };
    }, [disabled, track, maxTilt, scale]);

    return (
        <div
            ref={cardRef}
            aria-hidden={ariaHidden || undefined}
            className={`tilt-3d ${className}`}
            style={style}
        >
            {children}
        </div>
    );
}
