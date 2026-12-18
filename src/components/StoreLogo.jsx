import { useId } from "react";

/**
 * Vector brand mark for Imzaqi Store.
 * Evolves the original curved two-line "IMZAQI / STORE" sticker wordmark into
 * a tight, razor-sharp jade-teal vector emblem with theme-adaptive palette
 * tokens (lighter Soft Jade on light ceramic surfaces; deep Jade on dark chrome).
 */
export default function StoreLogo({ alt = "imzaqi.store", className = "", ...props }) {
  const uid = useId().replace(/:/g, "");
  const gradId = `imz-logo-grad-${uid}`;
  const topArcId = `imz-logo-top-${uid}`;
  const botArcId = `imz-logo-bot-${uid}`;
  const decorative = alt === "";

  const fontStack =
    '"Bricolage Grotesque Variable", "Bricolage Grotesque", "Plus Jakarta Sans", sans-serif';

  const renderLines = (extraProps = {}) => (
    <>
      <text
        fontFamily={fontStack}
        fontWeight="800"
        fontSize="43"
        letterSpacing="-1.1"
        {...extraProps}
      >
        <textPath href={`#${topArcId}`} startOffset="50%" textAnchor="middle">
          IMZAQI
        </textPath>
      </text>
      <text
        fontFamily={fontStack}
        fontWeight="800"
        fontSize="33"
        letterSpacing="0.8"
        {...extraProps}
      >
        <textPath href={`#${botArcId}`} startOffset="50%" textAnchor="middle">
          STORE
        </textPath>
      </text>
    </>
  );

  return (
    <svg
      {...props}
      className={`store-logo-svg ${className}`.trim()}
      viewBox="0 0 220 108"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role={decorative ? undefined : "img"}
      aria-label={decorative ? undefined : alt}
      aria-hidden={decorative ? "true" : undefined}
      focusable="false"
    >
      <defs>
        <linearGradient id={gradId} x1="28" y1="6" x2="192" y2="104" gradientUnits="userSpaceOnUse">
          <stop offset="0%" style={{ stopColor: "var(--logo-grad-start, #24a875)" }} />
          <stop offset="55%" style={{ stopColor: "var(--logo-grad-mid, #108a5c)" }} />
          <stop offset="100%" style={{ stopColor: "var(--logo-grad-end, #076e47)" }} />
        </linearGradient>
        <path id={topArcId} d="M 16 49 Q 110 35 204 49" />
        <path id={botArcId} d="M 30 87 Q 110 76 190 87" />
      </defs>

      {/* 1. Tactile bottom extrusion lip (softened in light mode, rich in dark mode) */}
      <g
        transform="translate(0 2.8)"
        style={{
          fill: "var(--logo-lip, #055235)",
          stroke: "var(--logo-lip, #055235)",
          opacity: "var(--logo-lip-opacity, 0.54)",
        }}
        strokeWidth="17"
        strokeLinejoin="round"
        strokeLinecap="round"
        aria-hidden="true"
      >
        <rect x="40" y="34" width="140" height="44" rx="16" stroke="none" />
        {renderLines()}
      </g>

      {/* 2. Tight, smooth jade-teal die-cut outer badge contour (zero pinholes) */}
      <g
        fill={`url(#${gradId})`}
        stroke={`url(#${gradId})`}
        strokeWidth="17"
        strokeLinejoin="round"
        strokeLinecap="round"
        aria-hidden="true"
      >
        <rect x="40" y="34" width="140" height="44" rx="16" stroke="none" />
        {renderLines()}
      </g>

      {/* 3. Subtle crisp letter shadow for physical separation off the badge */}
      <g
        transform="translate(0 1.4)"
        style={{ fill: "var(--logo-text-shadow, rgba(6, 72, 48, 0.24))" }}
        aria-hidden="true"
      >
        {renderLines()}
      </g>

      {/* 4. Razor-sharp pure white display letterforms */}
      <g fill="#ffffff">
        {renderLines()}
      </g>
    </svg>
  );
}
