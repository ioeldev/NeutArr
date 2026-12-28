"""Per-connection plans and durable attempt receipts. No Arr credentials are stored here."""

import json
import re
import sqlite3
from contextlib import contextmanager
from src.primary import settings_manager

APPS = ("radarr", "sonarr")
COMMON = dict(
    enabled=False,
    priority=50,
    batch=5,
    interval_minutes=15,
    cooldown_hours=24,
    require_tags=False,
    tags=[],
    exclude_tags=[],
    order="random",
    min_age_days=0,
    max_age_days=0,
    stale_days=0,
    fill_unused=False,
    adaptive=False,
)
MOVIE = dict(lists=[], require_lists=False, release="digital")
TV = dict(
    strategy="pack_first",
    min_missing=1,
    max_missing=0,
    min_percent=0,
    complete_only=True,
    series_type="any",
    fallback_after=3,
)
RANGES = dict(
    priority=(1, 100),
    batch=(1, 100),
    interval_minutes=(1, 43200),
    cooldown_hours=(1, 8760),
    min_age_days=(0, 36500),
    max_age_days=(0, 36500),
    stale_days=(0, 36500),
    min_missing=(1, 5000),
    max_missing=(0, 5000),
    min_percent=(0, 100),
    fallback_after=(1, 10),
)


def validate(app, rows):
    if app not in APPS or not isinstance(rows, list) or len(rows) > 40:
        raise ValueError("Expected up to 40 search profiles.")
    defaults = {**COMMON, **(MOVIE if app == "radarr" else TV)}
    choices = dict(
        order=["random", "newest", "added", "oldest", "never", "weighted"]
        + (["popular"] if app == "radarr" else ["most_missing"]),
        release=["digital", "physical", "cinema"],
        strategy=["pack_first", "pack_only", "episodes"],
        series_type=["any", "standard", "anime", "daily"],
    )
    profiles = []
    for row in rows:
        if not isinstance(row, dict) or set(row) - set(defaults) - {"id", "name"}:
            raise ValueError("Unknown profile field.")
        p = {**defaults, **row}
        if not isinstance(p.get("id"), str) or not re.fullmatch(r"[a-zA-Z0-9_-]{1,64}", p["id"]):
            raise ValueError("Invalid profile ID.")
        if not isinstance(p.get("name"), str) or not 1 <= len(p["name"].strip()) <= 80:
            raise ValueError("Give each profile a name of at most 80 characters.")
        p["name"] = p["name"].strip()
        if any(other["id"] == p["id"] or other["name"].casefold() == p["name"].casefold() for other in profiles):
            raise ValueError("Profile names and IDs must be unique.")
        for k, default in defaults.items():
            value = p[k]
            if type(value) is not type(default):
                raise ValueError(f"Invalid type for {k}.")
            if k in RANGES:
                low, high = RANGES[k]
                if not low <= value <= high:
                    raise ValueError(f"{k} must be between {low} and {high}.")
            if k in choices and value not in choices[k]:
                raise ValueError(f"Invalid {k}.")
            if isinstance(value, list) and (len(value) > 200 or any(type(i) != int or i <= 0 for i in value)):
                raise ValueError(f"Invalid IDs for {k}.")
        if p["require_tags"] and not p["tags"]:
            raise ValueError("Select an included tag for " + p["name"] + ".")
        if p.get("require_lists") and not p["lists"]:
            raise ValueError("Select an import list for " + p["name"] + ".")
        if set(p["tags"]) & set(p["exclude_tags"]):
            raise ValueError("A tag cannot be both included and excluded.")
        for a, b in (("min_age_days", "max_age_days"), ("min_missing", "max_missing")):
            if p.get(b) and p[b] < p[a]:
                raise ValueError(f"{b} must cover {a}.")
        profiles.append(p)
    return profiles


def path():
    return settings_manager.SETTINGS_DIR / "search-profiles.sqlite3"


@contextmanager
def database():
    db = sqlite3.connect(path(), timeout=10)
    db.row_factory = sqlite3.Row
    try:
        with db:
            db.execute("""CREATE TABLE IF NOT EXISTS plans(
               app TEXT, instance TEXT, revision INTEGER, managed INTEGER, profiles TEXT,
               PRIMARY KEY(app,instance))""")
            db.execute("""CREATE TABLE IF NOT EXISTS runs(
               app TEXT, instance TEXT, profile TEXT, at INTEGER, note TEXT,
               PRIMARY KEY(app,instance,profile))""")
            db.execute("""CREATE TABLE IF NOT EXISTS attempts(
               id INTEGER PRIMARY KEY, app TEXT, instance TEXT, profile TEXT, target TEXT,
               at INTEGER, outcome TEXT, ids TEXT, imported INTEGER DEFAULT 0)""")
            db.execute("CREATE INDEX IF NOT EXISTS recent ON attempts(app,instance,at)")
            db.execute("CREATE INDEX IF NOT EXISTS by_target ON attempts(app,instance,target,id)")
            db.execute("CREATE TABLE IF NOT EXISTS activity(attempt INTEGER PRIMARY KEY, snapshot TEXT NOT NULL)")
            yield db
    finally:
        db.close()


def plan(app, instance):
    if path().exists():
        with database() as db:
            row = db.execute("SELECT * FROM plans WHERE app=? AND instance=?", (app, instance)).fetchone()
            if row:
                return dict(
                    revision=row["revision"], managed=bool(row["managed"]), profiles=json.loads(row["profiles"])
                )
    return dict(revision=0, managed=False, profiles=[])


def managed_instances(app):
    if not path().exists():
        return set()
    with database() as db:
        return {r[0] for r in db.execute("SELECT instance FROM plans WHERE app=? AND managed=1", (app,))}


class Conflict(Exception):
    pass


def save(app, instance, data):
    if (
        not isinstance(data, dict)
        or set(data) != {"managed", "revision", "profiles"}
        or type(data["managed"]) != bool
        or type(data["revision"]) != int
    ):
        raise ValueError("Supply managed, revision and profiles.")
    rows = validate(app, data["profiles"])
    with database() as db:
        db.execute("BEGIN IMMEDIATE")
        row = db.execute("SELECT revision FROM plans WHERE app=? AND instance=?", (app, instance)).fetchone()
        if (row[0] if row else 0) != data["revision"]:
            raise Conflict()
        db.execute(
            "INSERT OR REPLACE INTO plans VALUES(?,?,?,?,?)",
            (app, instance, data["revision"] + 1, data["managed"], json.dumps(rows)),
        )
    return plan(app, instance)


def runs(app, instance):
    if not path().exists():
        return {}
    with database() as db:
        return {
            r["profile"]: dict(r) for r in db.execute("SELECT * FROM runs WHERE app=? AND instance=?", (app, instance))
        }


def mark(app, instance, profile, at, note):
    with database() as db:
        db.execute("INSERT OR REPLACE INTO runs VALUES(?,?,?,?,?)", (app, instance, profile, at, note))


def receipts(app, instance):
    if not path().exists():
        return []
    with database() as db:
        return [
            dict(r)
            for r in db.execute("SELECT * FROM attempts WHERE app=? AND instance=? ORDER BY id DESC", (app, instance))
        ]


def activity_rows(instance, since, limit):
    with database() as db:
        return [
            dict(row)
            for row in db.execute(
                """SELECT a.id, a.target, a.at, a.profile, a.outcome, a.imported, b.snapshot
               FROM attempts a LEFT JOIN activity b ON b.attempt=a.id
               WHERE a.app='radarr' AND a.instance=? AND a.at>=?
               ORDER BY a.at DESC, a.id DESC LIMIT ?""",
                (instance, since, limit),
            )
        ]


def latest_movie(instance, key):
    with database() as db:
        row = db.execute(
            "SELECT * FROM attempts WHERE app='radarr' AND instance=? AND target=? ORDER BY id DESC LIMIT 1",
            (instance, key),
        ).fetchone()
        return dict(row) if row else None


def reserve(app, instance, profile, key, at, ids, *, snapshot=None, expected=None):
    # Commit before the remote request. A crash or lost response must not trigger an immediate second grab.
    with database() as db:
        # A manual action and the scheduler may have selected the same movie.
        if expected is not None:
            db.execute("BEGIN IMMEDIATE")
            last = db.execute(
                "SELECT max(id) FROM attempts WHERE app=? AND instance=? AND target=?", (app, instance, key)
            ).fetchone()[0]
            if (last or 0) != expected:
                return None
        receipt = db.execute(
            """INSERT INTO attempts(app,instance,profile,target,at,outcome,ids)
          VALUES(?,?,?,?,?,'uncertain',?)""",
            (app, instance, profile, key, at, json.dumps(ids)),
        ).lastrowid
        if snapshot is not None:
            db.execute("INSERT INTO activity VALUES (?,?)", (receipt, json.dumps(snapshot)))
        return receipt


def finish(receipt, outcome):
    with database() as db:
        db.execute("UPDATE attempts SET outcome=? WHERE id=?", (outcome, receipt))


def observe(app, instance, imports, now):
    # Attribute an import only once, to the most recent matching submission before it.
    if not imports:
        return
    with database() as db:
        db.execute("BEGIN IMMEDIATE")
        rows = db.execute(
            """SELECT * FROM attempts WHERE app=? AND instance=? AND at>=?
            AND outcome IN ('movie','pack','episodes','uncertain') ORDER BY id DESC""",
            (app, instance, now - 30 * 86400),
        )
        for row in rows:
            matches = [i for i in json.loads(row["ids"]) if imports.get(i, 0) >= row["at"]]
            if matches:
                db.execute("UPDATE attempts SET imported=1 WHERE id=?", (row["id"],))
                for i in matches:
                    imports.pop(i, None)
            if not imports:
                break
