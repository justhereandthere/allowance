/** The Allowance mark: a coin dropping into a slot. */
export function Mark({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect x="3" y="12" width="26" height="17" rx="3" fill="#22345a" />
      <rect x="9" y="16" width="14" height="2.6" rx="1.3" fill="#fbf8f1" />
      <circle cx="16" cy="8.5" r="5.5" fill="#c0412a" />
      <path d="M14.6 6.4h2.8M14.6 10.6h2.8M16 5.2v6.6" stroke="#fbf8f1" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  );
}
