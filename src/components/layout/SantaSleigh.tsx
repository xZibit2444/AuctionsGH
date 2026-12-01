'use client';

import { useEffect, useState } from 'react';

// One pass of Santa and his sleigh across the page per full page load.
// Skipped for visitors who prefer reduced motion. Never blocks clicks.
export default function SantaSleigh() {
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const start = window.setTimeout(() => setShow(true), 1200);
    return () => window.clearTimeout(start);
  }, []);

  if (!show) return null;

  return (
    <div className="santa-lane" aria-hidden="true" onAnimationEnd={() => setShow(false)}>
      <div className="santa-bob">
        <svg viewBox="-60 0 480 130" width="100%" height="100%" role="presentation">
          {/* reins */}
          <path d="M96 62 Q150 52 205 66" stroke="#7a4a21" strokeWidth="2" fill="none" />
          {/* reindeer */}
          <g>
            <ellipse cx="60" cy="70" rx="26" ry="14" fill="#8b5a2b" />
            <rect x="40" y="76" width="5" height="26" rx="2" fill="#6b4220" />
            <rect x="66" y="76" width="5" height="26" rx="2" fill="#6b4220" />
            <rect x="80" y="62" width="9" height="9" fill="#8b5a2b" transform="rotate(-30 84 66)" />
            <circle cx="92" cy="52" r="10" fill="#8b5a2b" />
            <circle cx="100" cy="55" r="4" fill="#d62828" />
            <circle cx="90" cy="49" r="1.8" fill="#222" />
            <path d="M88 44 L84 28 M84 28 L78 32 M84 28 L90 24 M94 43 L99 27 M99 27 L93 28 M99 27 L105 25" stroke="#5a3a1a" strokeWidth="2.4" strokeLinecap="round" fill="none" />
          </g>
          <g transform="translate(-52 6) scale(0.95)" opacity="0.92">
            <ellipse cx="60" cy="70" rx="26" ry="14" fill="#a06a35" />
            <rect x="40" y="76" width="5" height="26" rx="2" fill="#7b5128" />
            <rect x="66" y="76" width="5" height="26" rx="2" fill="#7b5128" />
            <circle cx="92" cy="52" r="10" fill="#a06a35" />
            <circle cx="100" cy="55" r="3.5" fill="#222" />
            <path d="M88 44 L84 28 M84 28 L78 32 M94 43 L99 27 M99 27 L105 25" stroke="#5a3a1a" strokeWidth="2.4" strokeLinecap="round" fill="none" />
          </g>
          {/* sleigh */}
          <path d="M200 58 H330 Q352 58 354 40 L348 40 Q344 50 326 50 H206 Z" fill="#c1121f" />
          <path d="M196 56 H340 L328 94 H214 Z" fill="#c1121f" />
          <path d="M214 94 H328 L326 100 H216 Z" fill="#f5c518" />
          <path d="M196 56 Q192 44 182 46" stroke="#f5c518" strokeWidth="4" fill="none" strokeLinecap="round" />
          <path d="M190 108 H352 Q372 108 372 92 M190 108 Q180 108 182 98" stroke="#f5c518" strokeWidth="4" fill="none" strokeLinecap="round" />
          <path d="M226 94 V108 M312 94 V108" stroke="#f5c518" strokeWidth="3" />
          {/* gift sack */}
          <path d="M290 58 Q282 22 312 24 Q342 26 334 58 Z" fill="#8d5524" />
          <rect x="300" y="38" width="24" height="5" fill="#f5c518" />
          {/* Santa */}
          <circle cx="244" cy="30" r="13" fill="#f4c7a1" />
          <path d="M231 28 Q244 46 257 28 Q256 42 244 48 Q232 42 231 28 Z" fill="#fff" />
          <path d="M230 24 Q244 -2 260 22 Z" fill="#d62828" />
          <circle cx="262" cy="22" r="5" fill="#fff" />
          <rect x="229" y="21" width="30" height="6" rx="3" fill="#fff" />
          <circle cx="249" cy="31" r="1.6" fill="#222" />
          <rect x="228" y="42" width="32" height="18" rx="6" fill="#d62828" />
          <path d="M260 48 L276 58" stroke="#d62828" strokeWidth="7" strokeLinecap="round" />
          <circle cx="278" cy="59" r="4" fill="#fff" />
        </svg>
      </div>
      <style>{`
        .santa-lane {
          position: fixed;
          top: 14%;
          left: 0;
          width: 300px;
          height: 94px;
          z-index: 60;
          pointer-events: none;
          transform: translateX(-340px);
          animation: santa-fly 11s linear 1 forwards;
        }
        .santa-bob { width: 100%; height: 100%; animation: santa-bob 1.6s ease-in-out infinite; }
        @keyframes santa-fly { to { transform: translateX(calc(100vw + 340px)); } }
        @keyframes santa-bob {
          0%, 100% { transform: translateY(0) rotate(-1.5deg); }
          50% { transform: translateY(-14px) rotate(1.5deg); }
        }
        @media (max-width: 640px) {
          .santa-lane { width: 210px; height: 66px; top: 11%; animation-duration: 8s; }
        }
        @media (prefers-reduced-motion: reduce) { .santa-lane { display: none; } }
      `}</style>
    </div>
  );
}
