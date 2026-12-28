import { useQuery } from "@tanstack/react-query";
import {
  ArrowUpRight,
  CalendarClock,
  ChartNoAxesCombined,
  History,
  LayoutDashboard,
  Logs,
  PanelsTopLeft,
  Settings2,
  SlidersHorizontal,
  Blocks,
} from "lucide-react";
import { NavLink, useLocation } from "react-router";
import { readVersion } from "../api/client";
import type { ReactNode } from "react";

const navigation = [
  {
    group: "Workspace",
    links: [
      { name: "Search activity", hash: "activity", Icon: ChartNoAxesCombined },
      { name: "Search profiles", hash: "profiles", Icon: SlidersHorizontal },
      { name: "Scheduling", hash: "scheduling", Icon: CalendarClock },
      { name: "History", hash: "history", Icon: History },
    ],
  },
  {
    group: "System",
    links: [
      { name: "Apps", hash: "apps", Icon: Blocks },
      { name: "Logs", hash: "logs", Icon: Logs },
      { name: "Settings", hash: "settings", Icon: Settings2 },
    ],
  },
];

export function Navigation({
  closeButton,
  onNavigate,
}: {
  closeButton?: ReactNode;
  onNavigate?: () => void;
}) {
  const version = useQuery({ queryKey: ["version"], queryFn: readVersion });
  const location = useLocation();

  return (
    <div className="navigation">
      <div className="brand">
        <img src="/static/logo/neutarr.svg" alt="" width="35" />
        NeutArr{closeButton}
      </div>
      <nav aria-label="Main">
        {navigation.map(({ group, links }) => (
          <div key={group}>
            <h2>{group}</h2>
            {group === "Workspace" ? (
              <NavLink to={location} onClick={onNavigate}>
                <LayoutDashboard />
                Overview
              </NavLink>
            ) : null}
            {links.map(({ name, hash, Icon }) => (
              <a href={"/#" + hash} key={hash}>
                <Icon />
                {name}
              </a>
            ))}
          </div>
        ))}
      </nav>
      <footer className="mt-auto">
        <a href="/#home">
          <PanelsTopLeft />
          Legacy UI
          <ArrowUpRight className="ml-auto" />
        </a>
        <div className="px-3 py-2 text-xs text-muted">
          NeutArr {version.data ? "v" + version.data : "· version unavailable"}
        </div>
      </footer>
    </div>
  );
}
