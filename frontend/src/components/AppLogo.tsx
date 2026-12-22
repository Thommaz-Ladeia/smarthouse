'use client'

interface AppLogoProps {
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl'
  className?: string
  withGlow?: boolean
  showBadge?: boolean
}

const SIZE_MAP = {
  xs: 'w-6 h-6',
  sm: 'w-9 h-9',
  md: 'w-12 h-12',
  lg: 'w-16 h-16',
  xl: 'w-24 h-24',
}

export default function AppLogo({
  size = 'md',
  className = '',
  withGlow = true,
  showBadge = false,
}: AppLogoProps) {
  const boxClass = SIZE_MAP[size] || SIZE_MAP.md

  return (
    <div className={`relative inline-flex items-center shrink-0 ${className}`}>
      {/* Halo Neon Cibernético */}
      {withGlow && (
        <div className="absolute -inset-1 bg-gradient-to-tr from-cyan-500/30 via-blue-600/25 to-indigo-500/20 rounded-lg blur-md opacity-75 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none" />
      )}

      {/* Ícone Vetorial Puro (100% SVG, sem dependência de fotos ou arquivos rasterizados) */}
      <div
        className={`relative ${boxClass} rounded-lg overflow-hidden border border-cyan-500/30 bg-zinc-950/80 shadow-[0_4px_20px_rgba(6,182,212,0.15)] flex items-center justify-center transition-transform duration-200 group-hover:scale-105`}
      >
        <svg
          viewBox="0 0 512 512"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="w-full h-full"
        >
          <defs>
            <linearGradient id="appLogoBg" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#0f172a" />
              <stop offset="50%" stopColor="#090d16" />
              <stop offset="100%" stopColor="#020617" />
            </linearGradient>

            <linearGradient id="appLogoBorder" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.8" />
              <stop offset="40%" stopColor="#1e40af" stopOpacity="0.3" />
              <stop offset="100%" stopColor="#0284c7" stopOpacity="0.6" />
            </linearGradient>

            <linearGradient id="appLogoCyanBlue" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#38bdf8" />
              <stop offset="50%" stopColor="#06b6d4" />
              <stop offset="100%" stopColor="#3b82f6" />
            </linearGradient>

            <linearGradient id="appLogoLight" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#a5f3fc" />
              <stop offset="100%" stopColor="#0284c7" />
            </linearGradient>

            <filter id="appLogoNeonGlow" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="8" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* Fundo Squircle */}
          <rect
            x="24"
            y="24"
            width="464"
            height="464"
            rx="112"
            fill="url(#appLogoBg)"
            stroke="url(#appLogoBorder)"
            strokeWidth="8"
          />

          {/* Anéis de sinal e circuitos */}
          <g opacity="0.3" stroke="#38bdf8" strokeWidth="2.5" fill="none">
            <circle cx="260" cy="270" r="160" strokeDasharray="8 12" />
            <circle cx="260" cy="270" r="120" strokeDasharray="16 16" />
            <circle cx="260" cy="270" r="85" opacity="0.5" />

            <path d="M 100 240 L 150 240 L 180 270 L 180 330" />
            <circle cx="100" cy="240" r="4" fill="#38bdf8" />
            <circle cx="180" cy="330" r="4" fill="#38bdf8" />

            <path d="M 110 320 L 140 320 L 160 340 L 160 390 L 190 420" />
            <circle cx="110" cy="320" r="4" fill="#38bdf8" />
            <circle cx="190" cy="420" r="4" fill="#38bdf8" />

            <path d="M 120 180 L 170 180 L 200 150 L 250 150" />
            <circle cx="120" cy="180" r="4" fill="#38bdf8" />

            <path d="M 370 380 L 370 340 L 340 310" />
            <circle cx="370" cy="380" r="4" fill="#38bdf8" />
          </g>

          {/* Ondas sem fio */}
          <g
            stroke="url(#appLogoCyanBlue)"
            strokeWidth="14"
            strokeLinecap="round"
            fill="none"
            filter="url(#appLogoNeonGlow)"
          >
            <path d="M 335 155 A 40 40 0 0 1 375 195" opacity="0.95" />
            <path d="M 335 120 A 75 75 0 0 1 410 195" opacity="0.8" />
            <path d="M 335 85 A 110 110 0 0 1 445 195" opacity="0.65" />
          </g>
          <circle cx="335" cy="195" r="7" fill="#38bdf8" filter="url(#appLogoNeonGlow)" />

          {/* Emblema smartfrank */}
          <text
            x="235"
            y="345"
            textAnchor="middle"
            fontSize="230"
            fontWeight="900"
            fontFamily="ui-sans-serif, system-ui, sans-serif"
            fill="url(#appLogoCyanBlue)"
            filter="url(#appLogoNeonGlow)"
          >
            S
          </text>

          {/* Ponto Ativo (Verde) */}
          <circle cx="235" cy="390" r="5" fill="#34d399" filter="url(#appLogoNeonGlow)" />
        </svg>

        {showBadge && (
          <span className="absolute bottom-0.5 right-0.5 w-2 h-2 rounded-full bg-emerald-400 ring-2 ring-zinc-950 shadow-[0_0_6px_#34d399]" />
        )}
      </div>
    </div>
  )
}
