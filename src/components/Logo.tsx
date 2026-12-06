export function Logo({ className = "h-8 w-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" fill="none" aria-hidden="true" className={className}>
      <defs>
        <linearGradient id="logo-grad" x1="4" y1="28" x2="28" y2="4" gradientUnits="userSpaceOnUse">
          <stop stopColor="#22d3ee" />
          <stop offset="1" stopColor="#a5f3fc" />
        </linearGradient>
      </defs>
      <path d="M5 27 15.5 5h1L27 27" stroke="url(#logo-grad)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M10 18c4-3 9-3 13 0M8.5 22c5-2 10-2 15 0" stroke="url(#logo-grad)" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}
