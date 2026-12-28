# NeutArr frontend migration

Use NeutArr’s original **Midnight Indigo** as the only theme. Use Agent Fleet as the reference for component design and interaction. Keep NeutArr’s name, logo, colors and media workflows.

The compact read-only React Overview is the default when the web client is built. Opening `/` or signing in takes you to `/ui/#home`. The Legacy UI link opens `/#home`. Existing links such as `/#profiles` and `/#activity` continue to open the corresponding legacy screens. The legacy sidebar links back to Overview.

The browser chooses the landing page because URL fragments never reach Flask. Without `web/dist/index.html`, the original dashboard remains available at `/`. Docker builds the client in a separate Bun stage and copies only the compiled assets into the runtime image.

## Start the next session here

Review the Overview before migrating Search Activity. Follow [AGENTS.md](../AGENTS.md) and the [project coding guidelines](../.agents/skills/coding-guidelines/SKILL.md). The client uses React Router in data mode with a `/ui` basename. The selected connection and window live in URL search parameters. TanStack Query owns the requests, caches reads for a minute and keeps the activity, plan, status and usage requests independent. Refresh repeats active reads. A movie link opens legacy details by connection, window and receipt ID. Never trigger an interactive search on navigation.

### Local preview and checks

Use Python 3.12 with the project dependencies and Ruff on PATH. Use Bun for the client and Node for the existing JavaScript checks. From the repository root, the following commands passed on 2026-12-28 with 314 Python tests, 3 Bun tests and 11 Chromium tests.

```bash
ruff check .
ruff format --check .
node --check frontend/static/js/profiles.js
node --check frontend/static/js/activity.js
(
  export NEUTARR_CONFIG_DIR="$(mktemp -d)"
  export STATEFUL_DIR="$NEUTARR_CONFIG_DIR/stateful"
  PYTHONPATH=src:. python -m unittest discover -s tests
)
(
  cd web
  bun install --frozen-lockfile
  bun run typecheck
  bun run format:check
  bun run test
  bun run build
  bun run test:browser
)
```

The browser tests require Chromium. Run `bunx playwright install chromium` from `web/` for a fresh environment or set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` to an installed executable. This checkout used an existing Python virtual environment and cached Chromium with its shared libraries. Playwright starts temporary Flask and Vite servers, uses a disposable login and database, and mocks Arr requests. It writes full-page screenshots at 1440, 768, 390 and 320 px under `web/test-results/`.

For manual review, run the following in a terminal from the root with a temporary local password of your choice. The fixture never starts workers. Sign in as `reviewer` at `http://127.0.0.1:19705/login` after building. The Overview opens automatically. Stop the fixture before running browser tests.

```bash
read -rsp 'Temporary reviewer password ' OVERVIEW_TEST_PASSWORD
export OVERVIEW_TEST_PASSWORD
PYTHONPATH=src:tests:. python3 web/tests/server.py
unset OVERVIEW_TEST_PASSWORD
```

For hot reload run `cd web && bun run dev` in another terminal. Vite proxies the legacy UI, assets and API to the fixture on port 19705. Open `/ui/#home` on Vite’s loopback origin.

Read [the profile and activity guide](search-profiles.md) and [the API notes](../llms.txt). Use the existing authentication, API, scheduler and storage. The UI migration leaves download policies, Sonarr automation and profile settings alone. No uncached grab option is planned here.

## Visual direction

The source of truth is the default `:root` block in [redesign.css](../frontend/static/css/redesign.css). [theme-preload.js](../frontend/static/js/theme-preload.js) names it `midnight`. Both files match upstream tag `1.12.0` at handoff. Carry these values into a single token file in the new client.

| Role | Upstream values in order |
| --- | --- |
| Canvas, elevated canvas, sidebar | `#080d18`, `#0b1220`, `#0b1120` |
| Panel, raised panel, subtle fill | `#111827`, `#162033`, `#1b2639` |
| Border, strong border | `#26344b`, `#35445f` |
| Main, secondary, muted text | `#f8fafc`, `#cbd5e1`, `#8fa0b7` |
| Indigo accent, strong accent | `#818cf8`, `#6366f1` |
| Success, warning, danger | `#34d399`, `#fbbf24`, `#fb7185` |

- Keep the [NeutArr mark](../frontend/static/logo/neutarr.svg). Use indigo for selected navigation, focus and primary actions. Use text and icons alongside status colors. Check contrast on filled buttons.
- One theme from first paint, independent of OS preferences. Omit the appearance page, palette picker, light mode, terminal style, density, font and transparency controls. Leave legacy preferences intact while the old UI is available.
- Use Fleet’s restrained spacing, compact labels, rounded panels, subtle borders, pill buttons and quiet secondary actions. Start with system sans, tabular figures for counts and monospace for logs. Keep long film and release names readable.

### Fleet references

Inspect the sibling checkout at `../agent-fleet/` when available. It is a read-only reference. The NeutArr build must work from a standalone clone. Adapt the relevant patterns in local components and keep Fleet’s branding, settings and application code out of the bundle.

| Fleet source, relative to its root | Apply to NeutArr |
| --- | --- |
| `src/app/app-layout.tsx`, `desktop-sidebar.tsx`, `mobile-navigation.tsx` | Resizable desktop navigation, mobile drawer, clear active state |
| `src/shared/components/ui/button.tsx`, `input.tsx`, `picker.tsx` | Primary, outline and ghost actions, searchable lists, tags and connections |
| `src/shared/components/ui/panel.tsx`, `modal.tsx`, `tooltip.tsx`, `skeleton.tsx` | Panel headers, dialogs, loading states and accessible controls |
| `src/globals.css`, `src/shared/components/ui/controls.css` | Spacing, control sizes, touch targets and focus treatment |

Use React, TypeScript, Vite, Tailwind CSS, Base UI primitives, Lucide icons, TanStack Query and React Router. Build NeutArr’s own components. Follow Fleet’s Base UI guidance in its AGENTS.md, including the [composition guide](https://base-ui.com/react/handbook/composition.md) for the `render` prop.

## Milestone 1 — shell and read-only Overview

1. Scaffold a separate `web/` client with a lockfile, type checking, tests and a production build. Organize `src/app/` for navigation, `src/shared/ui/` for reusable controls, `src/api/` for typed requests and `src/features/overview/` for the first screen.
2. Keep the Flask entry point at `/` and the default Overview at `/ui/#home` behind existing authentication. Match Vite’s asset base to the route. Use an isolated Flask configuration and a same-origin development proxy. Leave unmigrated pages reachable via their existing URLs. Keep the two clients’ CSS and JS separate.
3. Build the sidebar, top bar, connection selector, panel, picker, buttons and loading states needed by Overview. The active page has one heading. Use a compact drawer on phones. Preserve keyboard navigation, Escape, visible focus and focus return.
4. Show the selected Radarr connection and time window above four metrics — attempts, observed grabs, observed imports and import rate. Follow with an activity trend, a per-profile breakdown and recent movies with links to Search Activity. Show app status and hourly usage separately so their scope is clear.
5. Handle an empty library, no configured Radarr, a disabled connection, partial service outages, expired sessions and truncated results. Keep successful panels usable when an unrelated request fails. Show the last refresh time. Never present an unavailable count as zero.

### Overview data

| Existing GET | Use |
| --- | --- |
| `/api/profiles` | Connection names, apps and enabled state |
| `/api/activity/radarr?instance={name}&days=1` | Selected connection’s metrics, trend, profile breakdown and recent attempts. The other supported window is 7 days. Surface warnings and the 5,000-row cap. |
| `/api/profiles/{app}?instance={name}` | Plan, profile run times and cumulative counts. Keep these separate from windowed activity. |
| `/api/status/{app}`, `/api/cycles`, `/api/hourly-caps` | Connection health, app cycle state and shared app budgets |
| `/api/version` | Running version as plain text |

Match [the current activity client](../frontend/static/js/activity.js). Count attempts as rows, grabs as rows with a grab event and imports as rows with status `Imported`. Divide observed imports by attempts and display a dash for an empty denominator. An accepted search, a grab and an observed import are different events. Matching by movie and time cannot establish causality. Preserve the distinction between an unknown source snapshot and a recorded empty list.

Use URL-encoded instance names and include the connection and window in query keys. Follow [auth.js](../frontend/static/js/auth.js) and [the Flask server](../src/primary/web_server.py) for session refresh, setup and login. Keep credentials server-side. Never bake API keys into the client or log release tokens. Render external titles and rejection messages as text.

### Milestone 1 acceptance

- Test with isolated fixtures and the real Flask route contracts. Opening, refreshing or navigating Overview never triggers an indexer search, download, plan save or manual cycle.
- Verify direct load, reload, browser history, keyboard operation and the route back to legacy pages. Check at 1440, 768, 390 and 320 px with long titles. Include desktop and phone screenshots for review.
- Run the client’s type check, tests and production build. Run the existing isolated Python suite from [AGENTS.md](../AGENTS.md). Check that `/#activity` and `/#profiles` still work. Record exact commands and results for the following session.

## Following milestones

1. **Search Activity.** Migrate filters, pagination, missing-movie picker, details and a release side panel. Show quality, languages, score, size, seeders, indexer and rejection reasons. Keep interactive lookup explicit because it consumes quota. Preserve confirmation, single-use selections, disabled controls and stale-result handling. Never automatically retry a grab or search. Test mutations against mocks only.
2. **Search Profiles.** Build a profile list and editor. Preserve drafts, preview, priority, cooldowns, list and tag rules, Sonarr pack selection and revision conflict handling. Saving can start real searches.
3. **Remaining screens.** Inventory Apps, Settings, Scheduling, History, Logs, account, login and setup. Preserve connection management, stream cleanup, authentication and existing actions. The single-theme decision applies throughout.
4. **Cutover.** Build static assets in a Docker build stage and serve them from Flask in the existing container on port 9705. Preserve deep links and API routes. Use content-hashed assets and revalidate the HTML entry point to prevent stale navigation. Verify an upgrade with a warm browser cache. Retire legacy code only after parity checks and a tested fallback.

Keep deployment separate from the UI work. Pushing `ioel/search-profiles` or `ioel/react-overview` triggers the GHCR workflow. Publishing an image does not switch the running service.
