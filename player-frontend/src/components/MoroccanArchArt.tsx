// Abstract Moroccan arch + hanging lantern motif, used in place of a photo
// on the auth modals' side panel. Built natively in SVG (no image asset).
export function MoroccanArchArt({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 400 500"
      preserveAspectRatio="xMidYMid slice"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="moroccan-bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#1a1510" />
          <stop offset="55%" stopColor="#14181f" />
          <stop offset="100%" stopColor="#12161c" />
        </linearGradient>
        <radialGradient id="moroccan-glow" cx="50%" cy="46%" r="42%">
          <stop offset="0%" stopColor="#ffb300" stopOpacity="0.55" />
          <stop offset="55%" stopColor="#ffb300" stopOpacity="0.12" />
          <stop offset="100%" stopColor="#ffb300" stopOpacity="0" />
        </radialGradient>
        <pattern id="moroccan-tile" width="60" height="60" patternUnits="userSpaceOnUse">
          <rect x="15" y="15" width="30" height="30" fill="none" stroke="#21d5ed" strokeOpacity="0.14" strokeWidth="1" />
          <rect x="15" y="15" width="30" height="30" fill="none" stroke="#ffb300" strokeOpacity="0.12" strokeWidth="1" transform="rotate(45 30 30)" />
        </pattern>
      </defs>

      <rect width="400" height="500" fill="url(#moroccan-bg)" />
      <rect width="400" height="500" fill="url(#moroccan-tile)" />

      {/* Horseshoe arch frame */}
      <path
        d="M 90 470 L 90 280 C 90 160 135 70 200 70 C 265 70 310 160 310 280 L 310 470"
        fill="none"
        stroke="#ffb300"
        strokeOpacity="0.55"
        strokeWidth="3"
      />
      <path
        d="M 112 470 L 112 282 C 112 172 150 96 200 96 C 250 96 288 172 288 282 L 288 470"
        fill="none"
        stroke="#21d5ed"
        strokeOpacity="0.35"
        strokeWidth="1.5"
      />

      <circle cx="200" cy="230" r="150" fill="url(#moroccan-glow)" />

      {/* Hanging lantern */}
      <line x1="200" y1="60" x2="200" y2="118" stroke="#ffb300" strokeOpacity="0.6" strokeWidth="2" />
      <circle cx="200" cy="124" r="6" fill="none" stroke="#ffb300" strokeOpacity="0.7" strokeWidth="2" />

      {/* lamp dome */}
      <path d="M 178 150 L 200 130 L 222 150 Z" fill="none" stroke="#ffb300" strokeOpacity="0.7" strokeWidth="2" strokeLinejoin="round" />

      {/* lamp body - hexagon */}
      <polygon
        points="168,158 232,158 248,196 232,234 168,234 152,196"
        fill="#1a1510"
        fillOpacity="0.4"
        stroke="#ffb300"
        strokeOpacity="0.75"
        strokeWidth="2"
      />
      <polygon
        points="178,168 222,168 234,196 222,224 178,224 166,196"
        fill="none"
        stroke="#21d5ed"
        strokeOpacity="0.45"
        strokeWidth="1"
      />
      <line x1="200" y1="158" x2="200" y2="234" stroke="#ffb300" strokeOpacity="0.35" strokeWidth="1" />
      <line x1="168" y1="196" x2="232" y2="196" stroke="#ffb300" strokeOpacity="0.35" strokeWidth="1" />

      {/* lamp finial */}
      <path d="M 192 234 L 200 258 L 208 234 Z" fill="none" stroke="#ffb300" strokeOpacity="0.7" strokeWidth="2" strokeLinejoin="round" />
      <line x1="200" y1="258" x2="200" y2="272" stroke="#ffb300" strokeOpacity="0.5" strokeWidth="1.5" />
      <circle cx="200" cy="277" r="3" fill="#ffb300" fillOpacity="0.6" />

      {/* sparkles */}
      <g stroke="#ffe9b0" strokeOpacity="0.8" strokeWidth="1.5" strokeLinecap="round">
        <path d="M 130 200 L 130 212 M 124 206 L 136 206" />
        <path d="M 280 160 L 280 170 M 275 165 L 285 165" />
        <path d="M 260 340 L 260 350 M 255 345 L 265 345" />
      </g>

      {/* ground accent */}
      <line x1="60" y1="470" x2="340" y2="470" stroke="#ffb300" strokeOpacity="0.3" strokeWidth="1.5" />
    </svg>
  );
}
