/**
 * Friendly, modern coding-studio vector illustration for the Welcome Hero.
 * Crafted to look crisp in both Pure White Light Mode and Premium Midnight Dark Mode.
 */
export function WelcomeHeroIllustration({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 320 220"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <linearGradient id="ipHeroHalo" x1="20" y1="15" x2="295" y2="205" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#8B5CF6" stopOpacity="0.24" />
          <stop offset="55%" stopColor="#6D28D9" stopOpacity="0.12" />
          <stop offset="100%" stopColor="#22D3EE" stopOpacity="0.18" />
        </linearGradient>
        <linearGradient id="ipScreenGrad" x1="62" y1="42" x2="258" y2="164" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#192442" />
          <stop offset="100%" stopColor="#0D1428" />
        </linearGradient>
        <linearGradient id="ipAccentBar" x1="82" y1="84" x2="220" y2="84" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#8B5CF6" />
          <stop offset="100%" stopColor="#22D3EE" />
        </linearGradient>
        <linearGradient id="ipSuccessBadge" x1="224" y1="30" x2="292" y2="84" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#10B981" />
          <stop offset="100%" stopColor="#34D399" />
        </linearGradient>
      </defs>

      {/* Soft Lavender / Cyan Organic Backdrop */}
      <ellipse cx="164" cy="116" rx="134" ry="86" fill="url(#ipHeroHalo)" />
      <circle cx="48" cy="60" r="14" fill="#A78BFA" fillOpacity="0.22" />
      <circle cx="284" cy="156" r="18" fill="#22D3EE" fillOpacity="0.18" />

      {/* Laptop Screen Frame */}
      <rect
        x="58"
        y="40"
        width="196"
        height="126"
        rx="16"
        fill="url(#ipScreenGrad)"
        stroke="#8B5CF6"
        strokeOpacity="0.35"
        strokeWidth="1.5"
      />
      {/* Window Controls */}
      <circle cx="76" cy="56" r="3.5" fill="#F87171" />
      <circle cx="88" cy="56" r="3.5" fill="#FBBF24" />
      <circle cx="100" cy="56" r="3.5" fill="#34D399" />

      {/* Friendly Code & Progress Lines */}
      <rect x="76" y="74" width="62" height="7" rx="3.5" fill="url(#ipAccentBar)" />
      <rect x="146" y="74" width="38" height="7" rx="3.5" fill="#A78BFA" fillOpacity="0.45" />
      <rect x="86" y="92" width="118" height="6" rx="3" fill="#E2E8F0" fillOpacity="0.72" />
      <rect x="86" y="106" width="92" height="6" rx="3" fill="#22D3EE" fillOpacity="0.65" />
      <rect x="86" y="120" width="134" height="6" rx="3" fill="#A78BFA" fillOpacity="0.55" />

      {/* Mini Progress Pill inside IDE */}
      <rect x="76" y="138" width="160" height="14" rx="7" fill="#1E2B4D" />
      <rect x="78" y="140" width="114" height="10" rx="5" fill="url(#ipAccentBar)" />

      {/* Laptop Base */}
      <path
        d="M36 168H276C276 177 268 184 258 184H54C44 184 36 177 36 168Z"
        fill="#6D28D9"
        fillOpacity="0.22"
      />
      <rect x="128" y="172" width="56" height="4" rx="2" fill="#8B5CF6" fillOpacity="0.55" />

      {/* Floating Achievement Card (Top Right) */}
      <g>
        <rect
          x="212"
          y="22"
          width="86"
          height="52"
          rx="14"
          className="fill-white dark:fill-[#192442]"
          stroke="#10B981"
          strokeOpacity="0.35"
          strokeWidth="1.5"
        />
        <circle cx="234" cy="48" r="12" fill="url(#ipSuccessBadge)" />
        <path
          d="M229 48L232.5 51.5L239.5 44.5"
          stroke="#FFFFFF"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <rect x="252" y="39" width="34" height="6" rx="3" fill="#10B981" fillOpacity="0.75" />
        <rect x="252" y="50" width="24" height="5" rx="2.5" fill="#94A3B8" fillOpacity="0.55" />
      </g>

      {/* Floating Roadmap Milestone Pill (Bottom Left) */}
      <g>
        <rect
          x="18"
          y="126"
          width="96"
          height="46"
          rx="14"
          className="fill-white dark:fill-[#192442]"
          stroke="#8B5CF6"
          strokeOpacity="0.35"
          strokeWidth="1.5"
        />
        <circle cx="38" cy="149" r="9" fill="#F3E8FF" />
        <circle cx="38" cy="149" r="4.5" fill="#6D28D9" />
        <rect x="54" y="140" width="46" height="6" rx="3" fill="#6D28D9" fillOpacity="0.75" />
        <rect x="54" y="151" width="32" height="5" rx="2.5" fill="#94A3B8" fillOpacity="0.55" />
      </g>
    </svg>
  );
}
