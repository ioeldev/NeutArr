import { useQuery } from "@tanstack/react-query";
import { LogOut } from "lucide-react";
import { useState } from "react";
import { navigation, currentSection } from "./sections";
import { Link, useLocation } from "react-router";
import { readVersion } from "../api/client";
import type { ReactNode } from "react";

export function Navigation({
  closeButton,
  onNavigate,
}: {
  closeButton?: ReactNode;
  onNavigate?: () => void;
}) {
  const version = useQuery({ queryKey: ["version"], queryFn: readVersion });
  const location = useLocation();
  const active = currentSection(location.hash);
  const [logoutFailed, setLogoutFailed] = useState(false);

  async function logout() {
    try {
      const response = await fetch("/api/auth/logout", { method: "POST" });
      if (response.ok) window.location.replace("/login");
      else setLogoutFailed(true);
    } catch {
      setLogoutFailed(true);
    }
  }

  return (
    <div className="navigation">
      <div className="brand">
        <Link to="/" className="flex items-center gap-2.5" aria-label="NeutArr home" onClick={onNavigate}>
          <img src="/static/logo/neutarr.svg" alt="" width="35" />
          NeutArr
        </Link>
        {closeButton}
      </div>
      <nav aria-label="Main">
        {navigation.map(({ group, links }) => (
          <div key={group}>
            <h2>{group}</h2>
            {links.map(({ name, hash, Icon }) => (
              <Link
                to={hash ? "/#" + hash : "/"}
                onClick={onNavigate}
                aria-current={active.hash === hash ? "page" : undefined}
                key={hash}
              >
                <Icon />
                {name}
              </Link>
            ))}
          </div>
        ))}
      </nav>
      <footer className="mt-auto">
        <button className="control ghost w-full justify-start!" onClick={() => void logout()}>
          <LogOut /> Log out
        </button>
        {logoutFailed ? <p role="alert">Could not log out. Try again.</p> : null}
        <div className="px-3 py-2 text-xs text-muted">
          NeutArr {version.data ? "v" + version.data : "· version unavailable"}
        </div>
      </footer>
    </div>
  );
}
