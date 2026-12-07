const stroke = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.6,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true as const,
};

export function IconAgent({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} {...stroke}>
      <rect x="5" y="8" width="14" height="10" rx="3" />
      <path d="M12 4v4M9 18v2M15 18v2M8 12h.01M16 12h.01" />
    </svg>
  );
}

export function IconJson({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} {...stroke}>
      <path d="M8 4c-2 0-3 1.2-3 3v2c0 1.2-.8 2-2 2 1.2 0 2 .8 2 2v2c0 1.8 1 3 3 3" />
      <path d="M16 4c2 0 3 1.2 3 3v2c0 1.2.8 2 2 2-1.2 0-2 .8-2 2v2c0 1.8-1 3-3 3" />
      <circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function IconConnect({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} {...stroke}>
      <path d="M9 8H7a4 4 0 0 0 0 8h2M15 8h2a4 4 0 0 1 0 8h-2M8 12h8" />
    </svg>
  );
}

export function IconChat({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} {...stroke}>
      <path d="M5 6.5A2.5 2.5 0 0 1 7.5 4h9A2.5 2.5 0 0 1 19 6.5v6A2.5 2.5 0 0 1 16.5 15H10l-4 3.5V6.5z" />
    </svg>
  );
}
