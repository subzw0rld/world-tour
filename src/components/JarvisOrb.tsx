import { cn } from '@/lib/utils';

interface JarvisOrbProps {
  className?: string;
  size?: number;
}

export function JarvisOrb({ className, size = 76 }: JarvisOrbProps) {
  return (
    <div
      className={cn(
        'relative shrink-0 select-none pointer-events-none',
        className,
      )}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      {/* Ambient radial glow behind the orb */}
      <div className="jarvis-orb-glow absolute inset-1 rounded-full" />

      <svg
        viewBox="0 0 200 200"
        className="relative h-full w-full overflow-visible"
        fill="none"
      >
        <defs>
          <radialGradient id="jarvisCoreGrad" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#eafffb" />
            <stop offset="35%" stopColor="#34f5c5" />
            <stop offset="72%" stopColor="#06b6d4" stopOpacity="0.6" />
            <stop offset="100%" stopColor="#06b6d4" stopOpacity="0" />
          </radialGradient>

          <filter id="jarvisCyanGlow" x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="2.4" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Layer 1: Outermost sweeping cyan arcs (slow clockwise) */}
        <g className="jarvis-orb-cw-slow" style={{ transformOrigin: '100px 100px' }}>
          <circle
            cx="100"
            cy="100"
            r="94"
            stroke="#22f3c8"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeDasharray="44 58 28 72 52 50"
            filter="url(#jarvisCyanGlow)"
            opacity="0.92"
          />
          <circle
            cx="100"
            cy="100"
            r="88"
            stroke="#38bdf8"
            strokeWidth="1"
            strokeDasharray="18 22 6 14 28 18"
            opacity="0.55"
          />
        </g>

        {/* Layer 2: Barcode / segmented data ring + 3 star glints (counter-clockwise) */}
        <g className="jarvis-orb-ccw-med" style={{ transformOrigin: '100px 100px' }}>
          <circle
            cx="100"
            cy="100"
            r="81"
            stroke="#2ef2c9"
            strokeWidth="5.5"
            strokeDasharray="2 3 6 2 1 4 9 3 2 2 5 6 1 3 11 4"
            opacity="0.88"
          />
          <circle
            cx="100"
            cy="100"
            r="75"
            stroke="#0ea5e9"
            strokeWidth="1"
            opacity="0.5"
          />
          {/* 3 bright blue-white lens flare star glints */}
          {[
            { cx: 142, cy: 31 },
            { cx: 24, cy: 128 },
            { cx: 162, cy: 152 },
          ].map((glint, i) => (
            <g key={i} className="jarvis-orb-glint">
              <circle cx={glint.cx} cy={glint.cy} r="5.5" fill="#38bdf8" opacity="0.35" />
              <line
                x1={glint.cx - 8}
                y1={glint.cy}
                x2={glint.cx + 8}
                y2={glint.cy}
                stroke="#e0f9ff"
                strokeWidth="1.2"
              />
              <line
                x1={glint.cx}
                y1={glint.cy - 8}
                x2={glint.cx}
                y2={glint.cy + 8}
                stroke="#e0f9ff"
                strokeWidth="1.2"
              />
              <circle cx={glint.cx} cy={glint.cy} r="2.2" fill="#ffffff" />
            </g>
          ))}
        </g>

        {/* Layer 3: Fine radial tick scale + cardinal pointer triangles (clockwise) */}
        <g className="jarvis-orb-cw-med" style={{ transformOrigin: '100px 100px' }}>
          <circle
            cx="100"
            cy="100"
            r="65"
            stroke="#7dd3fc"
            strokeWidth="4.5"
            strokeDasharray="1.5 3.2"
            opacity="0.72"
          />
          <circle
            cx="100"
            cy="100"
            r="59"
            stroke="#2ef2c9"
            strokeWidth="1.4"
            strokeDasharray="32 14 12 14 48 16"
            opacity="0.85"
          />
          <polygon points="100,32 96.5,38 103.5,38" fill="#34f5c5" opacity="0.9" />
          <polygon points="100,168 96.5,162 103.5,162" fill="#34f5c5" opacity="0.9" />
        </g>

        {/* Layer 4: Inner stepped technical ring (fast counter-clockwise) */}
        <g className="jarvis-orb-ccw-fast" style={{ transformOrigin: '100px 100px' }}>
          <circle
            cx="100"
            cy="100"
            r="50"
            stroke="#22d3ee"
            strokeWidth="4"
            strokeDasharray="16 8 4 6 22 10 3 5"
            opacity="0.82"
          />
          <circle
            cx="100"
            cy="100"
            r="42"
            stroke="#34f5c5"
            strokeWidth="2.5"
            strokeDasharray="2 5"
            opacity="0.75"
          />
        </g>

        {/* Layer 5: Inner energy containment ring + pulsing luminous nucleus */}
        <g className="jarvis-orb-core" style={{ transformOrigin: '100px 100px' }}>
          <circle cx="100" cy="100" r="30" fill="url(#jarvisCoreGrad)" />
          <circle
            cx="100"
            cy="100"
            r="22"
            stroke="#34f5c5"
            strokeWidth="2.2"
            strokeDasharray="18 5 10 4"
            filter="url(#jarvisCyanGlow)"
            opacity="0.95"
          />
          <circle
            cx="100"
            cy="100"
            r="14"
            fill="#2ef2c9"
            filter="url(#jarvisCyanGlow)"
            opacity="0.9"
          />
          <circle cx="100" cy="100" r="7.5" fill="#eafffb" />
        </g>
      </svg>
    </div>
  );
}
