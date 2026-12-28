"""Bounded Arr reads for candidate selection. Previews never search indexers or submit work."""

from collections import defaultdict
from datetime import datetime, timezone
import requests

from src.primary import settings_manager
from src.primary.apps.radarr.missing import RADARR_RELEASE_TYPE_FIELDS

DAY = 86400


def timestamp(value):
    if not value:
        return 0
    try:
        dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return int(dt.timestamp())
    except (AttributeError, TypeError, ValueError):
        return 0


class Unavailable(Exception):
    """Do not include remote response bodies, URLs or credentials in API errors."""


class Arr:
    def __init__(self, app, settings):
        self.app = app
        self.url = settings["api_url"].rstrip("/") + "/api/v3/"
        self.timeout = settings.get("api_timeout", 120)
        self.client = requests.Session()
        self.client.headers.update({"X-Api-Key": settings["api_key"]})
        self.client.verify = settings_manager.get_ssl_verify_setting()
        self.delay = 0
        self.list_membership = None

    def request(self, path, params=None, body=None):
        try:
            r = self.client.request(
                "GET" if body is None else "POST",
                self.url + path,
                params=params,
                json=body,
                timeout=self.timeout,
                allow_redirects=False,
            )
            if not 200 <= r.status_code < 300:
                raise Unavailable(f"Arr returned HTTP {r.status_code}.")
            return r.json()
        except (requests.RequestException, ValueError):
            raise Unavailable("Arr request failed or returned invalid JSON.") from None

    def pages(self, path, **params):
        rows = []
        for page in range(1, 201):
            data = self.request(path, dict(page=page, pageSize=1000, **params))
            rows.extend(data["records"])
            if len(rows) >= data["totalRecords"]:
                return rows
            if not data["records"]:
                break
        raise Unavailable("Incomplete Arr pagination.")

    def catalog(self):
        def labels(endpoint, field):
            return [{"id": x["id"], "name": x[field]} for x in self.request(endpoint)]

        return dict(tags=labels("tag", "label"), lists=labels("importlist", "name") if self.app == "radarr" else [])

    def busy(self):
        blocked = set()
        tv = self.app == "sonarr"
        queue = self.pages("queue", includeUnknownSeriesItems="false" if tv else "true")
        self.queue_size = len(queue)
        for item in queue:
            if not tv:
                blocked.add(str(item.get("movieId")))
            elif item.get("seriesId"):
                # Queue entries don't always include season numbers. Protect the whole series.
                blocked.add(f"{item['seriesId']}:*")
        for command in self.request("command"):
            if command.get("status") not in {"queued", "started", "running"}:
                continue
            body = command.get("body") or {}
            for key in ("movieIds", "episodeIds"):
                blocked.update(str(i) for i in body.get(key) or [])
            if body.get("seriesId"):
                blocked.add(f"{body['seriesId']}:*")
        return blocked

    def movie_lists(self):
        if self.list_membership is None:
            self.list_membership = {x["tmdbId"]: x["lists"] for x in self.request("importlist/movie")}
        return self.list_membership

    def candidates(self, profiles, now):
        if self.app == "radarr":
            self.delay = int(self.request("config/indexer").get("availabilityDelay", 0)) * DAY
            lists = {}
            if any(p["lists"] for p in profiles):
                lists = self.movie_lists()
            movies = self.pages("wanted/missing", monitored="true")
            for m in movies:
                if not m.get("monitored") or m.get("hasFile") or m.get("isAvailable") is False:
                    continue
                yield dict(
                    key=str(m["id"]),
                    title=m["title"],
                    tmdbId=m.get("tmdbId"),
                    year=m.get("year"),
                    tags=m.get("tags", []),
                    lists=lists.get(m.get("tmdbId"), []),
                    added=timestamp(m.get("added")),
                    last=timestamp(m.get("lastSearchTime")),
                    popularity=m.get("popularity") or 0,
                    ids=[m["id"]],
                    dates={k: timestamp(m.get(v)) for k, v in RADARR_RELEASE_TYPE_FIELDS.items()},
                )
            return
        shows = {s["id"]: s for s in self.request("series") if s.get("monitored")}
        grouped = defaultdict(dict)
        for e in self.pages("wanted/missing", monitored="true", includeSeries="false"):
            if eligible(e, now):
                grouped[e["seriesId"], e["seasonNumber"]][e["id"]] = e
        for (sid, num), episodes in grouped.items():
            s = shows.get(sid)
            if not s:
                continue
            season = next((x for x in s["seasons"] if x["seasonNumber"] == num and x.get("monitored")), None)
            if not season:
                continue
            stats = season.get("statistics", {})
            total = stats.get("totalEpisodeCount") or 0
            if not total or len(episodes) > total:
                continue
            aired = timestamp(stats.get("previousAiring")) or max(timestamp(e["airDateUtc"]) for e in episodes.values())
            yield dict(
                key=f"{sid}:{num}",
                title=f"{s['title']} · S{num:02}",
                sid=sid,
                season=num,
                tags=s.get("tags", []),
                added=timestamp(s.get("added")),
                series_type=s.get("seriesType"),
                ids=sorted(episodes),
                total=total,
                air=aired,
                complete=stats.get("episodeCount", 0) >= total and not stats.get("nextAiring") and aired <= now,
            )

    def imports(self, since):
        field = "movieId" if self.app == "radarr" else "episodeId"
        since = datetime.fromtimestamp(since, timezone.utc).isoformat()
        result = {}
        for h in self.request("history/since", {"date": since, "eventType": 3}):
            if h.get(field) and str(h.get("eventType")) in ("downloadFolderImported", "3"):
                result[h[field]] = max(result.get(h[field], 0), timestamp(h.get("date")))
        return result

    def dispatch(self, item, action, now):
        if action == "movie":
            m = self.request("movie/" + item["key"])
            if not m.get("monitored") or m.get("hasFile") or m.get("isAvailable") is False:
                return "changed"
            self.command("MoviesSearch", movieIds=item["ids"])
            return "movie"
        sid, num = item["sid"], item["season"]
        params = {"seriesId": sid, "seasonNumber": num}
        show = self.request(f"series/{sid}")
        if not show.get("monitored") or not any(
            x.get("monitored") and x["seasonNumber"] == num for x in show.get("seasons", [])
        ):
            return "changed"
        episodes = [e for e in self.request("episode", params) if e["seriesId"] == sid and e["seasonNumber"] == num]
        missing = {e["id"] for e in episodes if eligible(e, now)}
        if not missing or missing != set(item["ids"]):
            return "changed"
        if action == "episodes":
            self.command("EpisodeSearch", episodeIds=sorted(missing))
            return "episodes"
        if len(episodes) != item["total"] or any(
            not e.get("monitored") or not 0 < timestamp(e.get("airDateUtc")) <= now for e in episodes
        ):
            return "unfinished"
        releases = self.request("release", params)
        if not isinstance(releases, list):
            raise Unavailable("Invalid season release response.")
        # Sonarr ranks the interactive results. Never override rejections or delete files.
        for r in releases:
            if eligible_pack(r, sid, num):
                # An interactive search may take minutes. Avoid grabbing over newly queued/imported work.
                busy = self.busy()
                if f"{sid}:*" in busy or any(str(i) in busy for i in missing):
                    return "changed"
                fresh = {e["id"] for e in self.request("episode", params) if eligible(e, now)}
                if fresh != missing:
                    return "changed"
                self.request("release", body=r)
                return "pack"
        return "no_pack"

    def command(self, name, **kwargs):
        result = self.request("command", body={"name": name, **kwargs})
        if not result.get("id"):
            raise Unavailable("Arr did not return a command receipt.")
        return result["id"]


def eligible(e, now):
    return (
        e.get("monitored")
        and not e.get("hasFile")
        and e.get("seasonNumber", 0) > 0
        and 0 < timestamp(e.get("airDateUtc")) <= now
    )


def eligible_pack(r, sid, num):
    mapped = r.get("mappedSeasonNumber")
    return (
        r.get("fullSeason") is True
        and r.get("mappedSeriesId") == sid
        and all(ep.get("seasonNumber") == num for ep in r.get("mappedEpisodeInfo") or [])
        and (mapped if mapped is not None else r.get("seasonNumber")) == num
        and (not r.get("seasonNumbers") or r["seasonNumbers"] == [num])
        and r.get("approved") is True
        and r.get("downloadAllowed") is True
        and not any(r.get(k) for k in ("rejected", "temporarilyRejected", "rejections"))
        and bool(r.get("guid"))
        and (r.get("indexerId") or 0) > 0
    )
