"""Browser fixtures use real Flask routes, disposable storage and no background worker."""

import os
import random
import tempfile
import time
from contextlib import nullcontext
from datetime import datetime, timezone
from unittest.mock import patch

from test_support import configure_test_environment

temporary = tempfile.TemporaryDirectory()
os.environ.update(NEUTARR_CONFIG_DIR=temporary.name, STATEFUL_DIR=temporary.name + "/stateful")
configure_test_environment()

from src.primary import auth, background, settings_manager, stats_manager
from src.primary.profiles import store
from src.primary.profiles.arr import Arr
from src.primary.web_server import app

INSTANCE = "Radarr · Movies"
PROFILES = ["Recent releases", "Watchlist", "Library", "Forgotten movies", "Tagged titles"]
MOVIES = [
    ("Arrival", 2016),
    ("Dune: Part Two", 2024),
    ("The Grand Budapest Hotel", 2014),
    ("Past Lives", 2023),
    ("Everything Everywhere All at Once", 2022),
]
now = int(time.time())


def configure_app(name, instances, used):
    connections = [
        dict(name=instance, enabled=index == 0, api_url="https://fixture.invalid", api_key="fixture")
        for index, instance in enumerate(instances)
    ]
    assert settings_manager.save_settings(name, dict(instances=connections, hourly_cap=100))
    background._set_cycle_status(name, "waiting")
    caps = stats_manager.load_hourly_caps()
    caps[name]["api_hits"] = used
    stats_manager.save_hourly_caps(caps)


def seed_activity():
    profiles = [dict(id=str(index), name=name, enabled=True) for index, name in enumerate(PROFILES)]
    store.save("radarr", INSTANCE, dict(managed=True, revision=0, profiles=profiles))
    for profile in profiles:
        store.mark("radarr", INSTANCE, profile["id"], now - 60, "")

    events = []
    randomizer = random.Random(12)
    movie = 0
    for hour, count in enumerate(
        [25, 16, 22, 38, 31, 24, 27, 15, 11, 18, 12, 8, 15, 25, 20, 33, 22, 18, 21, 14, 17, 26, 13, 9, 3]
    ):
        for index in range(count):
            title, year = MOVIES[movie % len(MOVIES)]
            profile = randomizer.choices(profiles, weights=[38, 25, 18, 12, 7])[0]
            at = now - hour * 3600 - (index + 1) * 90
            snapshot = dict(
                title=title, year=year, profile=profile["name"], tags=[], lists=["Watchlist"] if movie % 2 else []
            )
            movie += 1
            receipt = store.reserve("radarr", INSTANCE, profile["id"], str(movie), at, [movie], snapshot=snapshot)
            store.finish(receipt, "movie")
            outcome = [0.2, 0.6, 0.9, 0.1, 0.3][movie - 1] if movie <= 5 else randomizer.random()
            for limit, kind in [(0.7, "grabbed"), (0.46, "downloadFolderImported")]:
                if outcome < limit:
                    events.append(
                        dict(
                            eventType=kind,
                            movieId=movie,
                            date=datetime.fromtimestamp(at + 30, timezone.utc).isoformat(),
                        )
                    )
    return events


if __name__ == "__main__":
    assert auth.auth_config.create_user("reviewer", os.environ["OVERVIEW_TEST_PASSWORD"])
    configure_app("radarr", [INSTANCE, "Archive & 4K / 日本"], 25)
    configure_app("sonarr", ["Series"], 12)
    # Commit the synthetic library in a single transaction.

    with store.database() as database, patch.object(store, "database", return_value=nullcontext(database)):
        events = seed_activity()

    def fixture_request(self, path, params=None, body=None):
        assert body is None and path == "history/since"
        return events

    with (
        patch.object(Arr, "request", fixture_request),
        patch.object(Arr, "busy", return_value=set()),
        patch.object(Arr, "catalog", return_value={"tags": [], "lists": []}),
        patch("src.primary.apps.radarr.api.check_connection", return_value=True),
        patch("src.primary.apps.sonarr.api.check_connection", return_value=True),
        patch("requests.sessions.Session.request", side_effect=AssertionError("Unexpected external request")),
    ):
        app.run(host="127.0.0.1", port=19705, use_reloader=False)
