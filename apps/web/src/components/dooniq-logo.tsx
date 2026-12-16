import { TailoredLetters } from "./tailored-letters";

const artwork = {
  wordmark: { file: null, viewBox: "0 0 575.3 174", width: 575.3, height: 174 },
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
      shapeRendering="geometricPrecision"
      color="#5B4BFF"
      className={className}
      role={decorative ? undefined : "img"}
      aria-label={decorative ? undefined : "Dooniq"}
      aria-hidden={decorative || undefined}
      focusable="false"
    >
      {file ? <use href={`/brand/${file}?tailored#artwork`} /> : <TailoredLetters />}
    </svg>
  );
}
