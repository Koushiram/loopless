'use client';

import { useId } from 'react';

export function LoopLessMark({
  size = 36,
  variant = 'emerald',
  className = '',
}: {
  size?: number;
  variant?: 'emerald' | 'mono';
  className?: string;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const loopGradId = 'llLoopGrad_' + uid;
  const arrowGradId = 'llArrowGrad_' + uid;
  const glowFilterId = 'llGlow_' + uid;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient
          id={loopGradId}
          x1="10"
          y1="14"
          x2="52"
          y2="54"
          gradientUnits="userSpaceOnUse"
        >
          {variant === 'emerald' ? (
            <>
              <stop offset="0%" stopColor="#34D399" />
              <stop offset="50%" stopColor="#10B981" />
              <stop offset="100%" stopColor="#047857" />
            </>
          ) : (
            <>
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="100%" stopColor="#CBD5E1" />
            </>
          )}
        </linearGradient>

        <linearGradient
          id={arrowGradId}
          x1="18"
          y1="44"
          x2="52"
          y2="13"
          gradientUnits="userSpaceOnUse"
        >
          {variant === 'emerald' ? (
            <>
              <stop offset="0%" stopColor="#059669" />
              <stop offset="55%" stopColor="#34D399" />
              <stop offset="100%" stopColor="#A7F3D0" />
            </>
          ) : (
            <>
              <stop offset="0%" stopColor="#E2E8F0" />
              <stop offset="100%" stopColor="#FFFFFF" />
            </>
          )}
        </linearGradient>

        <filter
          id={glowFilterId}
          x="-20%"
          y="-20%"
          width="140%"
          height="140%"
        >
          <feDropShadow
            dx="0"
            dy="3"
            stdDeviation="3"
            floodColor={variant === 'emerald' ? '#10B981' : '#000000'}
            floodOpacity={variant === 'emerald' ? '0.38' : '0.35'}
          />
        </filter>
      </defs>

      <g filter={'url(#' + glowFilterId + ')'}>
        {/* Open Möbius Loop */}
        <path
          d="M 47.85 27.5 A 19 19 0 1 1 25.1 15.65"
          stroke={'url(#' + loopGradId + ')'}
          strokeWidth="6.5"
          strokeLinecap="round"
        />

        {/* Subtle Inner Specular Highlight on Loop */}
        <path
          d="M 46.8 28.2 A 17.5 17.5 0 1 1 25.6 17.1"
          stroke="#FFFFFF"
          strokeOpacity={variant === 'emerald' ? '0.28' : '0.35'}
          strokeWidth="1.2"
          strokeLinecap="round"
        />

        {/* Checkmark-to-Upward-Arrow Breaking Out of the Loop */}
        <path
          d="M 18.5 33.5 L 28 43 L 46.8 18.4"
          stroke={'url(#' + arrowGradId + ')'}
          strokeWidth="6.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Crisp Arrowhead */}
        <path
          d="M 51 13 L 40.8 15.4 L 51.2 23.3 Z"
          fill={'url(#' + arrowGradId + ')'}
        />
      </g>
    </svg>
  );
}

export function LoopLessLogo({
  size = 34,
  textClassName = 'text-lg font-extrabold tracking-tight text-slate-950',
}: {
  size?: number;
  textClassName?: string;
}) {
  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      <LoopLessMark size={size} variant="emerald" />
      <span className={textClassName}>
        Loop<span className="font-black">Less</span>
      </span>
    </span>
  );
}
