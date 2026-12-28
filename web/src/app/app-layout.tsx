import { useState } from "react";
import { useLocation, ScrollRestoration } from "react-router";
import { ActivityPage } from "../features/activity/activity.page";
import { ProfilesPage } from "../features/profiles/profiles.page";
import { OverviewPage } from "../features/overview/overview.page";
import { currentSection } from "./sections";
import { AppsPage } from "../features/apps/apps.page";
import { SettingsPage } from "../features/settings/settings.page";
import { LogsPage } from "../features/logs/logs.page";
import { SchedulingPage } from "../features/scheduling/scheduling.page";
import { HistoryPage } from "../features/history/history.page";
import { PanelLeft } from "lucide-react";
import { Button } from "../shared/ui/button";
import { MobileNavigation } from "./mobile-navigation";
import { Navigation } from "./navigation";

export function AppLayout() {
  const location = useLocation();
  const section = currentSection(location.hash);
  const [width, setWidth] = useState(236);
  const [isVisible, setVisible] = useState(true);
  const resize = (pixels: number) => setWidth(Math.min(340, Math.max(212, pixels)));

  return (
    <div className="flex">
      <title>{section.name + " · NeutArr"}</title>
      <ScrollRestoration />
      <a
        href="#mainContent"
        className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-panel"
        onClick={(event) => {
          event.preventDefault();
          document.getElementById("mainContent")?.focus();
        }}
      >
        Skip to main content
      </a>
      {isVisible ? (
        <aside className="desktop-only sticky top-0 h-dvh shrink-0 border-r bg-sidebar" style={{ width }}>
          <Navigation />
          <div
            role="separator"
            aria-label="Sidebar width"
            aria-orientation="vertical"
            aria-valuenow={width}
            aria-valuemin={212}
            aria-valuemax={340}
            tabIndex={0}
            className="resize"
            onPointerDown={(event) => event.currentTarget.setPointerCapture(event.pointerId)}
            onPointerMove={(event) => {
              if (event.currentTarget.hasPointerCapture(event.pointerId)) resize(event.clientX);
            }}
            onKeyDown={(event) => {
              if (event.key === "ArrowRight") resize(width + 12);
              if (event.key === "ArrowLeft") resize(width - 12);
            }}
          />
        </aside>
      ) : null}
      <main id="mainContent" tabIndex={-1} className="flex-1 min-w-0">
        <header className="topbar">
          <MobileNavigation />
          <Button
            className="desktop-only"
            variant="ghost"
            aria-label="Toggle sidebar"
            aria-expanded={isVisible}
            onClick={() => setVisible(!isVisible)}
          >
            <PanelLeft />
          </Button>
          <span className="desktop-only h-5 border-l" />
          <h1 id="currentPageTitle">{section.name}</h1>
        </header>
        {renderSection(section.hash, location.search)}
      </main>
    </div>
  );
}

function renderSection(hash: string, search: string) {
  if (hash === "activity") return <ActivityPage key={search} />;
  if (hash === "profiles") return <ProfilesPage />;

  if (hash === "apps") return <AppsPage key={search} />;
  if (hash === "settings") return <SettingsPage />;
  if (hash === "logs") return <LogsPage />;
  if (hash === "scheduling") return <SchedulingPage />;
  if (hash === "history") return <HistoryPage />;
  return <OverviewPage />;
}
