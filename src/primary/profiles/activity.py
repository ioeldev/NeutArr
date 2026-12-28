"""Radarr activity. Store display metadata, never download URLs or raw release payloads."""

import json
import time
from datetime import datetime, timezone

from src.primary.history_manager import get_history
from . import store
from .arr import DAY, Unavailable, timestamp

MAX_ROWS = 5000


def source_catalog(client):
    try:
        labels = client.catalog()
        return (
            {x["id"]: x["name"] for x in labels["lists"]},
            {x["id"]: x["name"] for x in labels["tags"]},
            client.movie_lists(),
        )
    except (Unavailable, KeyError, TypeError):
        # Optional display information must not stop an unrelated search.
        return None


def capture(movie, profile, catalog):
    result = dict(
        title=movie["title"], year=movie.get("year"), tmdbId=movie.get("tmdbId"), profile=profile, lists=None, tags=None
    )
    if catalog:
        lists, tags, members = catalog
        result.update(
            lists=[lists.get(i, f"List #{i}") for i in members.get(movie.get("tmdbId"), [])],
            tags=[tags.get(i, f"Tag #{i}") for i in movie.get("tags") or []],
        )
    return result


def event_summary(event):
    return dict(
        at=timestamp(event.get("date")),
        release=event.get("sourceTitle"),
        indexer=(event.get("data") or {}).get("indexer"),
        quality=((event.get("quality") or {}).get("quality") or {}).get("name"),
    )


def enrich(rows, events):
    # Assign events only to the last eligible attempt preceding the event.
    attempts = {}
    for row in rows:
        if row["outcome"] in ("movie", "uncertain"):
            attempts.setdefault(row["movieId"], []).append(row)
    for event in events:
        kind = {
            "grabbed": "grab",
            "downloadFolderImported": "import",
            "downloadFailed": "failure",
            "1": "grab",
            "3": "import",
            "4": "failure",
        }.get(str(event.get("eventType")))
        if not kind:
            continue
        summary = event_summary(event)
        for row in attempts.get(event.get("movieId"), []):
            if row["at"] <= summary["at"]:
                if summary["at"] > row.get(kind, {}).get("at", 0):
                    row[kind] = summary
                break


def missing(client, instance):
    movies = client.pages("wanted/missing", monitored="true")
    busy = client.busy()
    with store.database() as db:
        latest = dict(
            db.execute(
                "SELECT target,max(id) FROM attempts WHERE app='radarr' AND instance=? GROUP BY target",
                (instance,),
            )
        )
    return [
        dict(movieId=m["id"], title=m["title"], year=m.get("year"), id=latest.get(str(m["id"]), 0))
        for m in movies
        if m.get("monitored")
        and not m.get("hasFile")
        and m.get("isAvailable") is not False
        and str(m["id"]) not in busy
    ]


def feed(client, instance, days):
    if days not in (1, 7):
        raise ValueError("Select a day or a week.")
    rows = store.activity_rows(instance, int(time.time()) - days * DAY, MAX_ROWS + 1)
    result = dict(rows=rows[:MAX_ROWS], truncated=len(rows) > MAX_ROWS, warnings=[])
    rows = result["rows"]
    if not rows:
        return result
    legacy = {}
    if any(not row["snapshot"] for row in rows):
        for entry in get_history("radarr", page_size=20000)["entries"]:
            if entry.get("instance_name") == instance:
                legacy.setdefault(str(entry["id"]), entry.get("processed_info"))
    profiles = {p["id"]: p["name"] for p in store.plan("radarr", instance)["profiles"]}
    latest = set()
    for row in rows:
        key = row.pop("target")
        snapshot = row.pop("snapshot")
        row["movieId"] = int(key)
        row["latest"] = key not in latest
        latest.add(key)
        row["profileId"] = row["profile"]
        if snapshot:
            row.update(json.loads(snapshot))
        else:
            row.update(
                title=legacy.get(key) or f"Movie #{key}",
                profile=profiles.get(row["profile"], row["profile"]),
                tags=None,
                lists=None,
            )
    since = datetime.fromtimestamp(rows[-1]["at"] - 1, timezone.utc).isoformat()
    try:
        enrich(rows, client.request("history/since", {"date": since}))
    except (Unavailable, KeyError, TypeError):
        result["warnings"].append("Radarr history unavailable. Showing recorded attempts and import observations.")
    try:
        busy = client.busy()
    except (Unavailable, KeyError, TypeError):
        busy = set()
        result["warnings"].append("Could not check the current queue.")
    for row in rows:
        row["busy"] = row["latest"] and str(row["movieId"]) in busy
        if row["imported"] or row.get("import"):
            status = "Imported"
        elif row["busy"]:
            status = "In progress"
        elif row.get("failure") and row["failure"]["at"] >= row.get("grab", {}).get("at", 0):
            status = "Failed"
        elif row.get("grab"):
            status = "Grabbed"
        else:
            status = {
                "movie": "Searched",
                "blocked": "Budget reached",
                "changed": "Skipped",
                "uncertain": "Unconfirmed",
            }.get(row["outcome"], "Unknown")
        row["status"] = status
    return result
