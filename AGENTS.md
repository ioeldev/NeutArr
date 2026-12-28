# NeutArr fork guide for Codex

Use the project coding-guidelines skill in [SKILL.md](.agents/skills/coding-guidelines/SKILL.md) when writing, reviewing, or refactoring code.

## Project and scope

Open the repository root as the project. This fork is based on upstream NeutArr 1.12.0. Search profiles and activity were merged from `ioel/search-profiles` into `ioeldev/NeutArr`’s `main`. Check the current branch, remotes, working tree and runtime version before changes. In the development checkout, `origin` is the fork and `upstream` is `I-am-PUID-0/NeutArr`. The upstream default branch may differ from the feature branch.

Read [the search profile guide](docs/search-profiles.md) and [the agent API guide](llms.txt). If present, read `.agents/deployment.local.md` for this checkout's private deployment references. Keep credentials, raw request headers, private configuration, database files and backups outside Git and build contexts. Keep server-specific notes in ignored local files.

For the React and Vite frontend migration, read [the migration handoff](docs/react-migration.md). It records the single Midnight Indigo theme, Fleet component references and checks for the compact Overview in `web/`. Build the client before serving Flask. Both `/` and `/#home` open the React Overview.

## Code map

- Python 3.12, Flask, vanilla JavaScript, HTML and CSS. `main.py` starts the web app and background workers. `src/primary/web_server.py` registers the profiles blueprint under existing session and API-key authentication.
- `src/primary/profiles/store.py` validates plans, checks revisions and stores them with run times and attempt receipts in SQLite. State belongs to an app and connection name. A rename can orphan plans and history.
- `src/primary/profiles/arr.py` reads tags, lists, missing media, queues, active commands and import history. Its dispatch path can start real searches and downloads. Keep release lookups and all mutations out of previews.
- `src/primary/profiles/engine.py` is the shared planner for preview and execution. Preserve priority ordering, overlapping-target deduplication, cooldowns and the distinction between an accepted search and an observed import.
- `src/primary/background.py` integrates managed profiles into the per-app worker. Keep the existing app and connection switches, hourly budget, queue guard, upgrade schedule and legacy behavior for unmanaged connections. `src/primary/stats_manager.py` owns the shared hourly counter.
- `src/primary/profiles/routes.py` exposes the authenticated API and `/llms.txt`. Use the connection name exactly and URL-encode it. Fetch the plan revision before PUT. Reconcile a 409 response before saving. Keep credentials in the X-Api-Key header or use a session.
- The sidebar opens `/#profiles`. Start in `web/src/features/profiles/profiles.page.tsx`, `frontend/static/js/profiles.js` and `frontend/static/css/profiles.css`. Render Arr names and titles as text. Keep templates, validation and documentation aligned.

## Behavior to preserve

- Use live list membership for current lists and tags for persistent classifications. Match any included tag, apply exclusions, and intersect with the selected lists. Required filters must fail closed if empty.
- One worker shares the budget across profiles. Treat one movie or one season as a target. A target may involve several indexer calls. Recheck the plan revision and available budget before dispatch. Preserve a receipt for uncertain requests so a timeout cannot immediately duplicate work.
- For Sonarr, require the intended series and season, a fully aired, monitored season and an approved, downloadable full pack. Respect rejections. Never delete existing files to make a pack eligible. A failed lookup is distinct from an empty successful result. Episode fallback targets missing monitored aired episodes only.
- Profile preview simulates all supplied rows due together. Disabled drafts can be previewed. Saving a managed plan with enabled rows can start downloads. A managed plan with no active rows pauses missing searches. Disabling managed mode resumes the legacy worker.

## Testing

Use an isolated test configuration and temporary state. Avoid starting `main.py` with production credentials during development. For a checkout with Poetry, Python 3.12 and Node installed, run the following from the root.

```bash
poetry install --no-root --with dev
poetry run ruff check .
poetry run ruff format --check .
node --check frontend/static/js/profiles.js
(
  export NEUTARR_CONFIG_DIR="$(mktemp -d)"
  export STATEFUL_DIR="$NEUTARR_CONFIG_DIR/stateful"
  PYTHONPATH=src:. poetry run python -m unittest discover -s tests
)
```

Start with `tests/test_profiles.py` and `tests/test_search_interval_worker.py` for changes to scheduling, selection, quota or retries. Use mocked Arr services for dispatch and isolated browser tests for filtering, preview, persistence and mobile layout. For diagnostics, prefer GET requests and the read-only preview endpoint. Avoid triggering manual cycles, release searches or grabs during a read-only review.

## Publication and deployment

The fork workflow `.github/workflows/profiles-ghcr.yml` publishes a Linux amd64 image on pushes to `ioel/search-profiles` or `ioel/react-overview`. The tag is `ghcr.io/ioeldev/neutarr:profiles-<full commit SHA>`. Verify the workflow, registry digest and OCI revision. The running image can differ from branch HEAD, including after documentation commits.

Treat source changes, publication and live deployment as separate actions. Follow the user's requested scope. For an authorized switch, check live mounts and settings, save the outgoing image and a verified stopped snapshot of the complete app data, then recreate only NeutArr. Never share writable production config across instances. Verify health, API access, previous state and first-cycle outcomes before reporting success.

## Search activity

The Radarr view at `/#activity` uses the React page in `web/src/features/activity/` with the activity stylesheet and JavaScript controller. The authenticated API in `src/primary/profiles/routes.py` is separate from the UI. See `activity.py` for receipt snapshots and history matching and `manual.py` for explicit searches and one-use release selections. Keep the tests in `tests/test_profiles_activity.py` isolated from production. Activity and missing GETs must never search indexers. Interactive lookups consume quota. Confirmed actions can start real downloads. Preserve queue checks, receipt concurrency checks, rejection handling and normal download client policy.
