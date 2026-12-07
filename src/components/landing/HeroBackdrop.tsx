// Soft carbon code-stream backdrop. CSS-driven; disabled under prefers-reduced-motion.
const COLUMNS = [
  '{ "slug": "your-skill" }',
  "POST /api/v1/skills/*/invoke",
  "Authorization: Bearer ash_…",
  '{ "mode": "live", "data": {} }',
  "workflowSteps: [ … ]",
  "inputSchema · outputSchema",
  "sampleInput → JSON",
  "connect · verify · chat",
];

export function HeroBackdrop() {
  return (
    <div className="hero-backdrop" aria-hidden>
      <div className="hero-backdrop__glow" />
      <div className="hero-backdrop__grid" />
      <div className="hero-backdrop__streams">
        {COLUMNS.map((line, i) => (
          <div key={i} className="hero-stream" style={{ animationDelay: `${i * -2.4}s`, left: `${6 + i * 12}%` }}>
            <span>{line}</span>
            <span>{line}</span>
            <span>{line}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
