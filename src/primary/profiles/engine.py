"""One planner shared by preview and the existing per-app background worker."""

import logging
import random
import time
from collections import Counter, defaultdict

from src.primary import settings_manager
from src.primary.stats_manager import get_hourly_cap_status, increment_stat
from src.primary.stateful_manager import get_processed_ids, add_processed_id
from src.primary.utils.history_utils import log_processed_media
from . import store, activity
from .arr import Arr, DAY, Unavailable

log = logging.getLogger("neutarr.profiles")


def index_receipts(rows):
    by_key = defaultdict(list)
    for row in rows:
        by_key[row["target"]].append(row)
    return by_key


def select(p, item, history, now, delay):
    tags = set(item["tags"])
    if (p["tags"] and tags.isdisjoint(p["tags"])) or tags.intersection(p["exclude_tags"]):
        return
    if "lists" in p:
        if p["lists"] and set(p["lists"]).isdisjoint(item["lists"]):
            return
        date = item["dates"].get(p["release"])
        if not date or date + delay > now:
            return
        action = "movie"
    else:
        n = len(item["ids"])
        if p["series_type"] not in ("any", item["series_type"]):
            return
        if (
            n < p["min_missing"]
            or (p["max_missing"] and n > p["max_missing"])
            or n * 100 < item["total"] * p["min_percent"]
        ):
            return
        if (p["complete_only"] or p["strategy"] != "episodes") and not item["complete"]:
            return
        date = item["air"]
        action = "episodes" if p["strategy"] == "episodes" else "pack"
        if (
            p["strategy"] == "pack_first"
            and len(history) >= p["fallback_after"]
            and all(h["outcome"] == "no_pack" for h in history[: p["fallback_after"]])
        ):
            action = "episodes"
    age = (now - date) / DAY
    if (p["min_age_days"] and age < p["min_age_days"]) or (p["max_age_days"] and age > p["max_age_days"]):
        return
    last = max(item.get("last", 0), history[0]["at"] if history else 0)
    if last and p["order"] == "never":
        return
    misses = 0
    for h in history[:3]:
        if h["imported"] or h["outcome"] in ("changed", "unfinished"):
            break
        misses += 1
    multiplier = 2 ** max(0, misses - 1) if p["adaptive"] else 1
    if last and now - last < max(p["stale_days"] * DAY, p["cooldown_hours"] * 3600 * multiplier):
        return
    return dict(item, action=action, date=date, last=last)


def ranked(p, items, history, now, delay):
    pool = [v for i in items if (v := select(p, i, history.get(i["key"], []), now, delay))]
    # Stable for preview and execution within the same interval.
    rng = random.Random(f"{p['id']}:{now // (60 * p['interval_minutes'])}")
    pool.sort(key=lambda i: i["key"])
    rng.shuffle(pool)
    order = p["order"]
    if order == "weighted":
        # Weighted sampling without replacement; recent titles have higher probability.
        pool.sort(key=lambda i: rng.expovariate(1 + 8 / (1 + max(0, now - i["date"]) / (30 * DAY))))
    elif order == "most_missing":
        pool.sort(key=lambda i: len(i["ids"]), reverse=True)
    elif order not in ("random", "never"):
        key = {"newest": "date", "added": "added", "oldest": "last", "popular": "popularity"}[order]
        pool.sort(key=lambda i: i[key], reverse=order != "oldest")
    return pool


def allocate(profiles, items, history, now, delay, remaining):
    """Higher priority wins collisions. Only unused slots from due profiles may spill over."""
    selected = set()
    unused = 0
    batches = []
    for p in sorted(profiles, key=lambda p: -p["priority"]):
        matches = ranked(p, items, history, now, delay)
        slots = min(remaining, p["batch"] + (unused if p["fill_unused"] else 0))
        batch = [i for i in matches if i["key"] not in selected][:slots]
        selected.update(i["key"] for i in batch)
        remaining -= len(batch)
        unused += p["batch"] - len(batch)
        batches.append((p, batch, len(matches)))
    return batches


def snapshot(client, instance, profiles, now):
    app = client.app
    busy = client.busy()
    history = index_receipts(store.receipts(app, instance))
    legacy = get_processed_ids(app, instance)
    available = []
    for item in client.candidates(profiles, now):
        key = item["key"]
        if (
            key in busy
            or f"{item.get('sid')}:*" in busy
            or (app == "sonarr" and any(str(i) in busy for i in item["ids"]))
        ):
            continue
        if key not in history and not item.get("last") and key.replace(":", "_") in legacy:
            continue
        available.append(item)
    return available, history


def preview(client, instance, profiles):
    now = int(time.time())
    items, history = snapshot(client, instance, profiles, now)
    remaining = get_hourly_cap_status(client.app)["remaining"]
    batches = allocate(profiles, items, history, now, client.delay, remaining)
    return dict(
        remaining=remaining,
        profiles=[
            dict(
                id=p["id"],
                name=p["name"],
                eligible=count,
                items=[
                    dict(
                        key=i["key"],
                        title=i["title"],
                        action=i["action"],
                        missing=len(i["ids"]),
                        date=i["date"],
                        last=i["last"],
                    )
                    for i in batch
                ],
            )
            for p, batch, count in batches
        ],
    )


def report(app, instance):
    totals = defaultdict(Counter)
    for r in store.receipts(app, instance):
        counts = totals[r["profile"]]
        counts[r["outcome"]] += 1
        counts["attempts"] += 1
        counts["imported"] += r["imported"]
    return dict(runs=store.runs(app, instance), stats=totals)


def process(app, settings, stop):
    instance = settings["instance_name"]
    plan = store.plan(app, instance)
    if not plan["managed"]:
        return False
    now = int(time.time())
    runs = store.runs(app, instance)
    due = [
        p
        for p in plan["profiles"]
        if p["enabled"] and now >= runs.get(p["id"], {}).get("at", 0) + p["interval_minutes"] * 60
    ]
    if not due:
        return False
    client = Arr(app, settings)
    try:
        try:
            if runs:
                since = max(now - 7 * DAY, max(row["at"] for row in runs.values()) - 3600)
                store.observe(app, instance, client.imports(since), now)
        except (Unavailable, KeyError, TypeError):
            log.warning("Could not reconcile %s imports. Keeping existing observations.", app)
        items, history = snapshot(client, instance, due, now)
        batches = allocate(due, items, history, now, client.delay, get_hourly_cap_status(app)["remaining"])
    except Exception as exc:
        for p in due:
            store.mark(app, instance, p["id"], now, "Selection unavailable")
        log.warning("Skipping %s profile selection (%s)", app, type(exc).__name__)
        return False
    processed = False
    metadata = activity.source_catalog(client) if app == "radarr" and any(b for _, b, _ in batches) else None
    for p, batch, count in batches:
        results = Counter()
        for item in batch:
            if stop() or not get_hourly_cap_status(app)["remaining"]:
                return processed
            if store.plan(app, instance)["revision"] != plan["revision"]:
                return processed
            latest = settings_manager.load_settings(app, use_cache=False)
            if not latest.get("enabled", True) or not any(
                i.get("name") == instance
                and i.get("enabled")
                and i.get("api_key") == settings["api_key"]
                and i.get("api_url", "").rstrip("/") == settings["api_url"].rstrip("/")
                for i in latest.get("instances", [])
            ):
                return processed
            if int(latest.get("hunt_missing_movies" if app == "radarr" else "hunt_missing_items", 0)) <= 0:
                return processed
            at = int(time.time())
            options = {}
            if app == "radarr":
                previous = history.get(item["key"], [])
                options = dict(
                    snapshot=activity.capture(item, p["name"], metadata), expected=previous[0]["id"] if previous else 0
                )
            receipt = store.reserve(app, instance, p["id"], item["key"], at, item["ids"], **options)
            if receipt is None:
                continue
            # Count a season probe as one operation even if it returns no eligible pack.
            if not increment_stat(app, "hunted", require_budget=True):
                store.finish(receipt, "blocked")
                return processed
            try:
                result = client.dispatch(item, item["action"], at)
            except Exception as exc:
                log.warning("%s profile dispatch uncertain (%s)", app, type(exc).__name__)
                store.mark(app, instance, p["id"], at, "Dispatch uncertain. Check Arr before retrying.")
                return processed
            store.finish(receipt, result)
            results[result] += 1
            if result in ("movie", "episodes", "pack"):
                processed = True
                key = item["key"].replace(":", "_")
                add_processed_id(app, instance, key)
                log_processed_media(
                    app, item["title"], key, instance, "missing", {"search_reason": p["name"], "media_type": result}
                )
        note = ", ".join(f"{n} {k}" for k, n in results.items()) or "No allocation"
        store.mark(app, instance, p["id"], now, f"{count} eligible · {note}")
        log.info("%s profile %s: %s", app, p["id"], note)
    return processed
