export function BrandLogo({ size = 28, showWordmark = true }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '10px' }}>
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 32 32"
        width={size}
        height={size}
        fill="none"
        aria-hidden="true"
      >
        <path
          d="M5 12V6a1 1 0 0 1 1-1h6"
          stroke="#187A5B"
          strokeWidth="2.5"
          strokeLinecap="square"
          strokeLinejoin="miter"
        />
        <path
          d="M20 5h6a1 1 0 0 1 1 1v6"
          stroke="#187A5B"
          strokeWidth="2.5"
          strokeLinecap="square"
          strokeLinejoin="miter"
        />
        <path
          d="M12 27H6a1 1 0 0 1-1-1v-6"
          stroke="#187A5B"
          strokeWidth="2.5"
          strokeLinecap="square"
          strokeLinejoin="miter"
        />
        <rect x="11" y="11" width="11" height="11" rx="2" fill="#1E2622" />
        <circle cx="22" cy="22" r="2.2" fill="#E6F2EC" stroke="#187A5B" strokeWidth="1.5" />
      </svg>
      {showWordmark && <span>SnapCut AI</span>}
    </span>
  );
}
