// Joca: robozinho original do Portal MM (desenho próprio, cores do portal)
export default function JocaAvatar({ size = 40, mood = "ok", className = "" }) {
  const blink = mood === "pensando";
  return (
    <svg
      className={`joca-avatar ${blink ? "is-thinking" : ""} ${className}`}
      width={size}
      height={size}
      viewBox="0 0 64 64"
      role="img"
      aria-label="Joca"
    >
      {/* antena */}
      <line x1="32" y1="6" x2="32" y2="15" stroke="#587589" strokeWidth="3" strokeLinecap="round" />
      <circle className="joca-light" cx="32" cy="6" r="4.5" fill="#eaa55a" />
      {/* orelhas */}
      <rect x="4" y="27" width="7" height="14" rx="3.5" fill="#4a6578" />
      <rect x="53" y="27" width="7" height="14" rx="3.5" fill="#4a6578" />
      {/* cabeça */}
      <rect x="9" y="14" width="46" height="40" rx="15" fill="#587589" />
      {/* visor */}
      <rect x="15" y="21" width="34" height="23" rx="10" fill="#fdf1e1" />
      {/* olhos */}
      <g className="joca-eyes">
        <ellipse cx="25" cy="31" rx="3.6" ry="4.2" fill="#1a1a1a" />
        <ellipse cx="39" cy="31" rx="3.6" ry="4.2" fill="#1a1a1a" />
        <circle cx="26.2" cy="29.6" r="1.2" fill="#fff" />
        <circle cx="40.2" cy="29.6" r="1.2" fill="#fff" />
      </g>
      {/* sorriso */}
      <path d="M26 38.5 Q32 42.5 38 38.5" stroke="#1a1a1a" strokeWidth="2.4" fill="none" strokeLinecap="round" />
      {/* bochechas */}
      <circle cx="19.5" cy="38" r="2.4" fill="#f7d3a3" />
      <circle cx="44.5" cy="38" r="2.4" fill="#f7d3a3" />
      {/* pescoço */}
      <rect x="25" y="54" width="14" height="5" rx="2.5" fill="#4a6578" />
    </svg>
  );
}
