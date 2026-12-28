import { useState } from "react";
import { Outlet } from "react-router";
import { PanelLeft } from "lucide-react";
import { Button } from "../shared/ui/button";
import { MobileNavigation } from "./mobile-navigation";
import { Navigation } from "./navigation";

export function AppLayout() {
  const [width, setWidth] = useState(236);
  const [isVisible, setVisible] = useState(true);
  const resize = (pixels: number) => setWidth(Math.min(340, Math.max(212, pixels)));

  return (
    <div className="flex">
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
      <main className="flex-1 min-w-0">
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
          <h1>Overview</h1>
        </header>
        <Outlet />
      </main>
    </div>
  );
}
