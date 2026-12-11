function HeroCalendarIllustration() {
  return (
    <svg
      viewBox="0 0 460 360"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="Campus calendar and confirmed booking illustration"
      className="hero-illustration-svg"
    >
      {/* Lavender backdrop circle */}
      <circle cx="236" cy="180" r="148" fill="#EDE9FC" />
      <circle cx="348" cy="84" r="24" fill="#DCD4FA" />
      <circle cx="108" cy="272" r="16" fill="#DCD4FA" />

      {/* Decorative leaves left */}
      <path
        d="M112 288 C86 244, 72 206, 90 162 C110 198, 122 242, 118 288 Z"
        fill="#7C5FD3"
        opacity="0.85"
      />
      <path
        d="M116 288 C74 268, 52 240, 56 202 C88 220, 108 250, 118 288 Z"
        fill="#C4B5FD"
      />

      {/* Decorative leaves right */}
      <path
        d="M356 290 C372 248, 396 218, 412 184 C382 198, 356 240, 348 290 Z"
        fill="#C4B5FD"
      />
      <path
        d="M348 290 C376 270, 404 252, 418 226 C384 230, 360 256, 346 290 Z"
        fill="#7C5FD3"
        opacity="0.85"
      />

      {/* Calendar shadow */}
      <rect x="122" y="74" width="218" height="214" rx="20" fill="#201A3D" opacity="0.1" />

      {/* Main calendar body */}
      <rect
        x="116"
        y="66"
        width="218"
        height="214"
        rx="20"
        fill="#FFFFFF"
        stroke="#DDDDEA"
        strokeWidth="2"
      />

      {/* Top calendar header bar */}
      <path
        d="M116 86 C116 74.954 124.954 66 136 66 H314 C325.046 66 334 74.954 334 86 V118 H116 V86 Z"
        fill="#5738A8"
      />

      {/* Calendar binder rings */}
      <rect x="158" y="48" width="14" height="32" rx="7" fill="#201A3D" />
      <rect x="278" y="48" width="14" height="32" rx="7" fill="#201A3D" />

      {/* Header bar subtle marks */}
      <rect x="148" y="88" width="84" height="10" rx="5" fill="#EDE9FC" opacity="0.9" />
      <circle cx="294" cy="93" r="6" fill="#C4B5FD" />

      {/* Grid cells */}
      <rect x="140" y="138" width="32" height="28" rx="6" fill="#F3F0FD" />
      <rect x="184" y="138" width="32" height="28" rx="6" fill="#F3F0FD" />
      <rect x="228" y="138" width="32" height="28" rx="6" fill="#5738A8" />
      <rect x="272" y="138" width="32" height="28" rx="6" fill="#F3F0FD" />

      <rect x="140" y="178" width="32" height="28" rx="6" fill="#F3F0FD" />
      <rect x="184" y="178" width="32" height="28" rx="6" fill="#EDE9FC" />
      <rect x="228" y="178" width="32" height="28" rx="6" fill="#F3F0FD" />
      <rect x="272" y="178" width="32" height="28" rx="6" fill="#F3F0FD" />

      <rect x="140" y="218" width="32" height="28" rx="6" fill="#F3F0FD" />
      <rect x="184" y="218" width="32" height="28" rx="6" fill="#F3F0FD" />
      <rect x="228" y="218" width="32" height="28" rx="6" fill="#EDE9FC" />

      {/* Foreground Checkmark Badge */}
      <circle cx="322" cy="248" r="40" fill="#201A3D" />
      <circle cx="322" cy="248" r="34" fill="#5738A8" />
      <path
        d="M306 248 L317 259 L339 237"
        stroke="#FFFFFF"
        strokeWidth="6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default HeroCalendarIllustration;
