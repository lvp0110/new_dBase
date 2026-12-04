import type { ReactNode } from "react";

type AppLogoProps = {
  id: string;
  logo?: string;
};

const tile = {
  fill: "#75a0a0e6",
  border: "#4e9dba",
  draw: "#fff",
} as const;

function LogoFrame({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true">
      <rect
        x="0.5"
        y="0.5"
        width="47"
        height="47"
        rx="13.5"
        fill={tile.fill}
        stroke={tile.border}
        strokeWidth="1"
      />
      {children}
    </svg>
  );
}

export function BackLogo() {
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <path
        d="M64 22 32 50 64 78"
        fill="none"
        stroke="#356873"
        strokeWidth="3.54"
        strokeLinecap="butt"
        strokeLinejoin="miter"
        strokeMiterlimit={8}
        opacity="0.8"
      />
    </svg>
  );
}

export function AppLogo({ id, logo }: AppLogoProps) {
  if (logo) {
    return (
      <img
        src={`${import.meta.env.BASE_URL}${logo.replace(/^\//, "")}`}
        alt=""
      />
    );
  }
  switch (id) {
    case "sound-calc":
      return null;
    case "acoustic-calc":
      return (
        <svg className="brands-header__icon" viewBox="0 0 100 100" aria-hidden="true">
          <g fill="currentColor">
            <rect x="7.13" y="15.88" width="3.54" height="66.26" rx="1.77" />
            <rect x="12.91" y="42.47" width="2.53" height="13.08" rx="1.26" />
            <rect x="18.3" y="35.77" width="2.53" height="26.48" rx="1.26" />
            <rect x="23.57" y="29.18" width="2.53" height="39.67" rx="1.26" />
            <rect x="28.96" y="37.09" width="2.42" height="23.85" rx="1.21" />
            <rect x="34.23" y="42.47" width="2.53" height="13.08" rx="1.26" />
            <rect x="39.51" y="45.11" width="2.64" height="7.8" rx="1.32" />
            <rect x="44.89" y="41.15" width="2.53" height="15.71" rx="1.26" />
            <rect x="50.27" y="34.45" width="2.42" height="29.12" rx="1.21" />
            <rect x="55.55" y="25.16" width="2.42" height="47.69" rx="1.21" />
            <rect x="60.82" y="15.88" width="2.53" height="66.26" rx="1.26" />
            <rect x="66.21" y="27.8" width="2.42" height="42.42" rx="1.21" />
            <rect x="71.48" y="37.09" width="2.53" height="23.85" rx="1.26" />
            <rect x="76.76" y="43.79" width="2.53" height="10.44" rx="1.26" />
            <rect x="82.14" y="39.78" width="2.42" height="18.46" rx="1.21" />
            <rect x="86.91" y="15.88" width="3.54" height="66.26" rx="1.77" />
          </g>
        </svg>
      );
    case "vibro-compare":
      return (
        <LogoFrame>
          <path
            d="M16 12v3.2c3.6 0 3.6 2.5 0 2.5s-3.6 2.5 0 2.5 3.6 2.5 0 2.5 3.6 2.5 0 2.5v3.3"
            fill="none"
            stroke={tile.draw}
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M32 12v2.4c3 0 3 1.9 0 1.9s-3 1.9 0 1.9 3 1.9 0 1.9 3 1.9 0 1.9 3 1.9 0 1.9v2.2"
            fill="none"
            stroke={tile.draw}
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </LogoFrame>
      );
    case "co-worker":
      return (
        <LogoFrame>
          <path
            d="M16 12h11.2L34 18.8V34a2 2 0 0 1-2 2H16a2 2 0 0 1-2-2V14a2 2 0 0 1 2-2z"
            fill="none"
            stroke={tile.draw}
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path
            d="M27.2 12v6.8H34"
            fill="none"
            stroke={tile.draw}
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path
            d="M18 26.5h12M18 31h8"
            fill="none"
            stroke={tile.draw}
            strokeWidth="2"
            strokeLinecap="round"
          />
        </LogoFrame>
      );
    default:
      return (
        <LogoFrame>
          <circle cx="24" cy="24" r="8" fill={tile.draw} />
        </LogoFrame>
      );
  }
}
