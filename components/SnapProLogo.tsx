type SnapProLogoProps = {
  className?: string;
};

/**
 * SnapPro.app brand lockup: a rounded accent tile with a lightning bolt
 * (a nod to "snap") plus the wordmark, with ".app" in the accent color.
 * Colors come from the theme tokens, so it follows light/dark mode.
 */
export function SnapProLogo({ className = "" }: SnapProLogoProps) {
  return (
    <h1 aria-label="SnapPro.app" className={`flex justify-center ${className}`}>
      <svg
        aria-hidden="true"
        focusable="false"
        viewBox="0 0 232 48"
        width="232"
        height="48"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="h-11 w-auto sm:h-12"
      >
        {/* Icon mark */}
        <rect x="1" y="1" width="46" height="46" rx="13" className="fill-accent" />
        <rect
          x="1.75"
          y="1.75"
          width="44.5"
          height="44.5"
          rx="12.25"
          stroke="#ffffff"
          strokeOpacity="0.18"
          strokeWidth="1.5"
        />
        <path
          d="M26.6 8.5 13.8 26.2c-.5.7 0 1.7.9 1.7h7.1l-2.3 11.1c-.3 1.3 1.4 2 2.1.9l12.8-17.7c.5-.7 0-1.7-.9-1.7h-7.1l2.3-11.1c.3-1.3-1.4-2-2.1-.9Z"
          fill="#ffffff"
        />

        {/* Wordmark */}
        <text
          x="60"
          y="33.5"
          fontSize="30"
          letterSpacing="-0.4"
          style={{ fontFamily: "var(--font-titillium-web), system-ui, sans-serif" }}
        >
          <tspan fontWeight="700" className="fill-foreground">
            SnapPro
          </tspan>
          <tspan fontWeight="600" className="fill-accent">
            .app
          </tspan>
        </text>
      </svg>
    </h1>
  );
}
