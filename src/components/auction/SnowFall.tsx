'use client';

import { useEffect, useRef } from 'react';

// Soft falling snow for the homepage. Pointer events pass through, and it
// stays off for visitors who ask their device to reduce motion.
export default function SnowFall() {
    const ref = useRef<HTMLCanvasElement>(null);

    useEffect(() => {
        const canvas = ref.current;
        if (!canvas) return;
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        let w = 0;
        let h = 0;
        const resize = () => {
            w = window.innerWidth;
            h = window.innerHeight;
            canvas.width = w * dpr;
            canvas.height = h * dpr;
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        };
        resize();
        window.addEventListener('resize', resize);

        const count = w < 640 ? 45 : 90;
        const flakes = Array.from({ length: count }, () => ({
            x: Math.random() * w,
            y: Math.random() * h,
            r: 1.5 + Math.random() * 3.2,
            v: 0.5 + Math.random() * 1.2,
            p: Math.random() * Math.PI * 2,
            s: 0.01 + Math.random() * 0.02,
        }));

        let raf = 0;
        const tick = () => {
            ctx.clearRect(0, 0, w, h);
            for (const f of flakes) {
                f.y += f.v;
                f.p += f.s;
                f.x += Math.sin(f.p) * 0.6;
                if (f.y > h + 5) {
                    f.y = -5;
                    f.x = Math.random() * w;
                }
                ctx.beginPath();
                ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
                ctx.fillStyle = 'rgba(255,255,255,0.95)';
                ctx.shadowColor = 'rgba(120,160,210,0.75)';
                ctx.shadowBlur = 4;
                ctx.fill();
            }
            raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);

        return () => {
            cancelAnimationFrame(raf);
            window.removeEventListener('resize', resize);
        };
    }, []);

    return (
        <canvas
            ref={ref}
            aria-hidden="true"
            className="fixed inset-0 w-full h-full pointer-events-none z-40"
        />
    );
}
