export function Logo({ className = "h-8 w-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" fill="none" aria-hidden="true" className={className}>
      <defs>
        <linearGradient id="skynine-grad" x1="3" y1="29" x2="29" y2="3" gradientUnits="userSpaceOnUse">
          <stop stopColor="#2dd4bf" />
          <stop offset="0.5" stopColor="#22d3ee" />
          <stop offset="1" stopColor="#a5f3fc" />
        </linearGradient>
      </defs>
      {/* Angular 9 */}
      <circle cx="18" cy="13" r="6.2" stroke="url(#skynine-grad)" strokeWidth="2.15" />
      <path d="M24.2 13v5.2c0 3.4-2.4 5.8-6.2 5.8" stroke="url(#skynine-grad)" strokeWidth="2.15" strokeLinecap="round" />
      {/* Sky ticks */}
      <path d="M6 11h4.2M5 15h3.2M6.5 19H9" stroke="url(#skynine-grad)" strokeWidth="1.85" strokeLinecap="round" />
      {/* Sharp spark */}
      <path d="M22.2 4.8 23 7.2l2.4.4-1.9 1.6.6 2.3-2.1-1.3-2.1 1.3.6-2.3-1.9-1.6 2.4-.4z" fill="url(#skynine-grad)" />
    </svg>
  );
}
