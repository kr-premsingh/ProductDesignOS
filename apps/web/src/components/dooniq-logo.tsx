const artwork = {
  lockup: { file: "dooniq-logo.svg", viewBox: "0 0 380 80", width: 152, height: 32 },
  mark: { file: "dooniq-mark.svg", viewBox: "0 0 80 80", width: 32, height: 32 },
  wordmark: { file: "dooniq-wordmark.svg", viewBox: "0 0 280 80", width: 112, height: 32 }
} as const;

export function DooniqLogo({
  variant = "lockup",
  className = "",
  decorative = false
}: {
  variant?: keyof typeof artwork;
  className?: string;
  decorative?: boolean;
}) {
  const { file, viewBox, width, height } = artwork[variant];
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={width}
      height={height}
      viewBox={viewBox}
      color="#5B4BFF"
      className={className}
      role={decorative ? undefined : "img"}
      aria-label={decorative ? undefined : "Dooniq"}
      aria-hidden={decorative || undefined}
      focusable="false"
    >
      <use href={`/brand/${file}#artwork`} />
    </svg>
  );
}
