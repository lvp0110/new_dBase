import type { ReactNode } from "react";

type AppLogoProps = {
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

export function AppLogo({ logo }: AppLogoProps) {
  if (logo) {
    return (
      <img
        src={`${import.meta.env.BASE_URL}${logo.replace(/^\//, "")}`}
        alt=""
      />
    );
  }
  return (
    <LogoFrame>
      <circle cx="24" cy="24" r="8" fill={tile.draw} />
    </LogoFrame>
  );
}
