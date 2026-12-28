# Search profiles

This fork of NeutArr 1.12.0 adds **Search profiles** to the sidebar. Profiles are opt-in for each configured Radarr or Sonarr connection. Keep a single connection for each server so history, queues and cooldowns apply to every profile for that server.

## Start with a preview

1. Choose a connection and add a template. Name it, then choose the desired tags, lists and schedule. Select at least one tag for the By tag template or a list for Import list.
2. Select **Preview profile** to simulate that draft, even with its switch off. The preview reads the configured Arr and local state without querying indexers, downloading or consuming quota.
3. Enable the profiles you want and select **Preview enabled profiles** to simulate them all due together. Review the counts and selected titles. A higher number means higher priority. Ties use the saved order.
4. Save the plan with **Use profiles for missing searches** off to keep legacy searches. Switch it on and save to replace legacy missing searches for that connection. A managed plan with all profiles off pauses missing searches. Changing the switch back restores legacy behavior. Upgrades and other connections keep their own settings.

A disabled connection stays disabled. The app must have a positive missing batch setting and hourly cap. Active connections use the profile batch sizes. The worker checks due profiles at roughly one-minute intervals, subject to previous work and the existing queue guard. A newly managed connection is picked up when the worker wakes. The dashboard's existing missing timer represents the app schedule. Individual runs are shown on the profile cards. Use Reload to refresh them.

## Example Radarr plan

| Profile | Filter | Order | Batch | Interval | Retry | Priority |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| Current lists | Two live import lists | Newest release | 5 | 30 min | 12 h | 95 |
| Tagged titles | Either historical tag | Oldest search | 5 | 30 min | 24 h | 85 |
| Recent | Digital within 90 days | Oldest search | 5 | 15 min | 48 h | 75 |
| Forgotten | Idle 30 days or more | Oldest search | 8 | 60 min | 336 h | 50 |
| Library | All eligible movies | Random | 6 | 5 min | 168 h | 10 |

This totals 120 targets per hour before caps and cooldowns. Let Library take unused slots if desired. A film can match multiple profiles. During one cycle the highest-priority profile that selects it claims it once. Later each profile checks its own cooldown against the most recent shared attempt or Radarr search. A faster profile can therefore retry before a slower profile's interval expires. Random selection changes by time window. Weighted selection favors recent releases without starving older titles by design.

Tag inclusion matches any chosen tag and exclusion vetoes matches. Live lists use the Arr list IDs and TMDB IDs. If both kinds are selected, the film must satisfy both. Age is measured from the selected release date and eligibility respects minimum availability and the configured indexer delay. Unknown release dates are skipped.

## Example Sonarr plan

Start with five seasons per five minutes and an hourly cap of 60. Use Pack first with minimum two missing episodes, 100% missing, minimum age 14 days and three empty lookups before fallback. For partial seasons add a lower priority pack profile or a Small gaps profile with at most two missing episodes. Exclude overlapping groups if only packs are allowed for a subset. Plans share season cooldowns.

Sonarr filters operate on monitored seasons above zero and missing, monitored episodes that have aired. Age uses the last known air date in the season. Full packs require all known episodes to have aired and be monitored. Even then TV metadata may not include future episodes. The worker keeps Sonarr's ranking and accepts only approved, downloadable, correctly mapped full packs. It rechecks the queue and missing IDs before submitting a release. It never requests deletion. Sonarr's normal import and upgrade behavior still applies to accepted packs.

Pack only never requests individual episodes. Pack first searches the missing episode IDs on the next eligible attempt after the selected number of consecutive empty pack results. A failed request or uncertain submission does not count as an empty result. A cache rejection by a downstream client can still prevent an import. Episode mode groups the missing IDs into one Sonarr command per season. One target consumes one budget unit, including a pack lookup with no match. The Arr may make multiple indexer requests per operation.

## State and recovery

Plans, revisions, deadlines and attempts live in search-profiles.sqlite3 under the NeutArr config directory. Back up the entire config directory with NeutArr stopped before switching versions. Instance names identify plans. Renaming a connection requires reselecting or re-creating its plan. Keep names stable. Original settings, history and processed IDs remain in their normal stores. A fresh plan respects legacy processed IDs when no newer search timestamp is available.

The worker writes a receipt before dispatch. Interrupted requests keep an uncertain result and observe the cooldown. The UI shows attempts and how many later had at least one corresponding imported file event. Import observation is best effort, using Arr history on later cycles with a seven-day lookback limit. It does not certify playback, causality or a complete season. Adaptive cooldown doubles after two consecutive unconfirmed attempts, up to four times the base delay. Inspect Arr history and queue before intervening.

For authenticated API instructions see [llms.txt](../llms.txt). The GitHub workflow publishes a Linux amd64 image per feature commit under ghcr.io/ioeldev/neutarr with a profiles- prefix and the full commit hash. Pin the verified registry digest for a deployment. Publishing an image does not change the live service.

## Radarr search activity

Open **Search activity** at `/#activity`. Choose a Radarr connection and the last day or week. The view shows up to 5,000 recent profile and manual attempts. Filter by title, release, indexer, profile, list, tag or status. Counts and import rate apply to the filtered attempts. Repeat attempts for one movie can appear separately.

On small screens, expand **Filters** to choose a profile, list, tag or status. Tap a row to open **Details** and see the full title, sources and event history. Opening details uses no search quota. Eligible attempts offer **Interactive search** inside the dialog.

New attempts save the title, profile, lists and tags at selection time. A movie can belong to several lists. Membership alone does not identify which list originally added a movie. Older attempts use local history for titles when available. They show **Sources not recorded** when no snapshot exists. The page matches grabs, download failures and imports to the latest preceding submission for the same movie. Other activity can produce matching events. **Searched** means Radarr accepted a command. An empty history does not prove a search failed.

- **Interactive search** queries Radarr for releases. Use **Find missing movie** to pick an available monitored movie outside the recent feed. Both the feed and the missing-movie picker are read-only until a search is requested.
- Filter by text or **Eligible only**. Review the indexer, size, quality, languages, score, seeders and rejection reasons when available. **Grab** opens a confirmation. **Confirm grab** asks Radarr to send that release to its normal download client. A selection expires after five minutes. Reopen interactive search to select a release again.
- **Details** shows event times and release information. On a current eligible attempt, **Search again** asks Radarr to select a release automatically and may start a download after confirmation.
- Each interactive lookup or automatic search uses one slot of the shared hourly budget. The subsequent grab uses the same lookup. Manual actions can override the profile retry interval. They recheck the enabled connection, movie, active commands, queue and queue limit. The latest receipt must still match. Manual submissions enter the shared attempt history and affect future cooldowns. Check Radarr before retrying an unconfirmed submission.

The normal download settings stay in effect. This feature has no uncached override, rejection bypass or file deletion action. Sonarr scheduling and the existing profile preview are independent.
