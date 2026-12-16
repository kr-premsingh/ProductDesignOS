const artwork = {
  wordmark: { file: "dooniq-wordmark.svg", viewBox: "0 0 575.3 174", width: 120, height: 36 },
  mark: { file: "dooniq-mark.svg", viewBox: "0 0 208 100", width: 52, height: 25 },
  micro: { file: "dooniq-micro.svg", viewBox: "0 0 219 100", width: 24, height: 11 }
} as const;

export function DooniqLogo({
  variant = "wordmark",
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
      <use href={`/brand/${file}?tailored#artwork`} />
    </svg>
  );
}
