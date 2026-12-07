import { useEffect, useState } from "react";
import { fetchAdminSession, GUEST_USER, type SessionUser } from "./lib/auth.ts";
import { HomeScreen, LoginScreen } from "./screens/AuthScreens.tsx";
import { PortalScreen } from "./screens/PortalScreen.tsx";

export default function App() {
  const [user, setUser] = useState<SessionUser>(GUEST_USER);
  const [screen, setScreen] = useState<"home" | "portal">("home");
  const [authOpen, setAuthOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetchAdminSession().then((next) => {
      if (cancelled || !next) return;
      setUser(next);
      setAuthOpen(false);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  if (authOpen && user.roleId !== "admin") {
    return (
      <LoginScreen
        onLoggedIn={(next) => {
          setUser(next);
          setAuthOpen(false);
          setScreen("portal");
        }}
        onCancel={() => setAuthOpen(false)}
      />
    );
  }

  if (screen === "home") {
    return <HomeScreen onEnter={() => setScreen("portal")} />;
  }

  return (
    <PortalScreen
      key={user.id}
      user={user}
      onHome={() => setScreen("home")}
      onLogin={() => setAuthOpen(true)}
      onLogout={() => {
        setUser(GUEST_USER);
        setScreen("home");
      }}
    />
  );
}
