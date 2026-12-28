import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch, Mock
from contextlib import ExitStack

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))
from test_support import configure_test_environment

configure_test_environment()

from src.primary.profiles import store, engine
from src.primary.profiles.arr import Arr, DAY, Unavailable, eligible_pack
from src.primary.web_server import app
from src.primary import auth

NOW = 1800000000
SETTINGS = dict(instance_name="Demo", api_url="http://example.invalid", api_key="test-key")
CONNECTION = dict(name="Demo", enabled=True, api_url=SETTINGS["api_url"], api_key=SETTINGS["api_key"])


def profile(app="radarr", name="A", **fields):
    return store.validate(app, [dict(id=name, name=name, **fields)])[0]


def movie(i=1, **fields):
    m = dict(
        title="Test",
        key=str(i),
        ids=[i],
        dates={"digital": NOW - DAY},
        tags=[3],
        lists=[2],
        last=0,
        popularity=10,
        added=NOW - 2 * DAY,
    )
    return {**m, **fields}


SEASON = dict(
    title="Test",
    key="4:2",
    sid=4,
    season=2,
    ids=[5, 6],
    total=2,
    complete=True,
    series_type="standard",
    air=NOW - 40 * DAY,
    tags=[3],
)
PACK = dict(
    guid="abc", indexerId=2, fullSeason=True, mappedSeriesId=4, seasonNumber=2, approved=True, downloadAllowed=True
)
EPISODES = [
    dict(id=i, seasonNumber=2, seriesId=4, monitored=True, hasFile=False, airDateUtc="2025-01-01") for i in [5, 6]
]
SHOW = dict(monitored=True, seasons=[dict(seasonNumber=2, monitored=True)])


class Profiles(unittest.TestCase):
    def setUp(self):
        stack = ExitStack()
        self.addCleanup(stack.close)
        self.temp = Path(stack.enter_context(tempfile.TemporaryDirectory()))
        stack.enter_context(patch.object(store.settings_manager, "SETTINGS_DIR", self.temp))
        self.legacy = stack.enter_context(patch.object(engine, "get_processed_ids", return_value=set()))
        self.budget = stack.enter_context(
            patch.object(engine, "get_hourly_cap_status", return_value=dict(remaining=120))
        )
        self.inc = stack.enter_context(patch.object(engine, "increment_stat", return_value=True))
        stack.enter_context(patch.object(engine, "add_processed_id"))
        stack.enter_context(patch.object(engine, "log_processed_media"))

    def test_bad_fields_and_conflict(self):
        for bad in [
            dict(batch=-1),
            dict(interval_minutes=True),
            dict(tags=[3], exclude_tags=[3]),
            dict(lists=["a"]),
            dict(order="bogus"),
            dict(require_tags=True),
            dict(require_lists=True),
            dict(api_key="x"),
            dict(min_age_days=8, max_age_days=4),
        ]:
            with self.assertRaises(ValueError):
                profile(**bad)
        data = dict(managed=True, profiles=[profile()], revision=0)
        store.save("radarr", "Demo", data)
        with self.assertRaises(store.Conflict):
            store.save("radarr", "Demo", data)
        self.assertEqual(store.managed_instances("radarr"), {"Demo"})
        self.assertFalse(store.plan("radarr", "Other")["managed"])

    def test_filter_intersection_and_date(self):
        p = profile(tags=[3, 4], lists=[2], exclude_tags=[9], max_age_days=30)
        for m in [
            movie(tags=[7]),
            movie(tags=[3, 9]),
            movie(lists=[]),
            movie(dates={}),
            movie(dates={"digital": NOW - 31 * DAY}),
        ]:
            self.assertIsNone(engine.select(p, m, [], NOW, 0))
        self.assertIsNotNone(engine.select(p, movie(), [], NOW, 0))
        self.assertIsNone(engine.select(p, movie(), [], NOW, 2 * DAY))

    def test_priority_dedup_spillover_and_cap(self):
        high = profile(priority=100, tags=[3], batch=3)
        low = profile(name="B", batch=1, fill_unused=True)
        items = [movie()] + [movie(i, tags=[]) for i in range(2, 7)]
        batches = engine.allocate([low, high], items, {}, NOW, 0, 3)
        self.assertEqual([len(b) for _, b, _ in batches], [1, 2])
        self.assertEqual(len({m["key"] for _, b, _ in batches for m in b}), 3)
        self.assertEqual(batches[0][0]["id"], "A")

    def test_shared_cooldown_and_backoff(self):
        h = [dict(outcome="movie", at=NOW - 30 * 3600, imported=0)] * 2
        self.assertIsNone(engine.select(profile(adaptive=True), movie(), h, NOW, 0))
        self.assertIsNotNone(engine.select(profile(), movie(), h, NOW, 0))
        self.assertIsNone(engine.select(profile(order="never"), movie(), h, NOW, 0))
        self.assertIsNone(engine.select(profile(), movie(last=NOW - 30), [], NOW, 0))

    def test_sonarr_filters_and_fallback(self):
        p = profile("sonarr", min_percent=100, min_missing=2, min_age_days=14)
        empty = dict(outcome="no_pack", at=NOW - 2 * DAY, imported=0)
        for changes in [dict(complete=False), dict(total=3), dict(air=NOW - 10 * DAY)]:
            self.assertIsNone(engine.select(p, {**SEASON, **changes}, [], NOW, 0))
        for outcomes, action in [
            ([empty] * 2, "pack"),
            ([empty] * 3, "episodes"),
            ([dict(empty, outcome="uncertain"), empty, empty], "pack"),
        ]:
            self.assertEqual(engine.select(p, SEASON, outcomes, NOW, 0)["action"], action)
        self.assertEqual(engine.select(dict(p, strategy="pack_only"), SEASON, [empty] * 5, NOW, 0)["action"], "pack")

    def test_pack_rejection_and_identity(self):
        self.assertTrue(eligible_pack(PACK, 4, 2))
        for bad in [
            dict(mappedSeriesId=8),
            dict(mappedSeasonNumber=1),
            dict(mappedEpisodeInfo=[dict(seasonNumber=3)]),
            dict(fullSeason=False),
            dict(approved=False),
            dict(rejected=True),
            dict(temporarilyRejected=True),
            dict(downloadAllowed=False),
            dict(rejections=["quality"]),
            dict(seasonNumbers=[2, 3]),
            dict(indexerId=0),
        ]:
            self.assertFalse(eligible_pack({**PACK, **bad}, 4, 2))

    def test_only_approved_pack_submitted(self):
        client = Arr("sonarr", SETTINGS)
        client.busy = Mock(return_value=set())
        client.request = Mock(side_effect=[SHOW, EPISODES, [dict(PACK, rejected=True), PACK], EPISODES, {}])
        self.assertEqual(client.dispatch(SEASON, "pack", NOW), "pack")
        client.request.assert_called_with("release", body=PACK)
        client.request = Mock(side_effect=[SHOW, EPISODES, []])
        self.assertEqual(client.dispatch(SEASON, "pack", NOW), "no_pack")
        self.assertEqual(client.request.call_count, 3)
        client.request = Mock(side_effect=[SHOW, EPISODES, Unavailable()])
        with self.assertRaises(Unavailable):
            client.dispatch(SEASON, "pack", NOW)

    def test_recheck_imports_and_only_missing_episode_ids(self):
        client = Arr("sonarr", SETTINGS)
        episodes = [dict(EPISODES[0], hasFile=True), EPISODES[1]]
        client.request = Mock(side_effect=[SHOW, episodes])
        self.assertEqual(client.dispatch(SEASON, "pack", NOW), "changed")
        client.request = Mock(side_effect=[SHOW, episodes, dict(id=123)])
        self.assertEqual(client.dispatch(dict(SEASON, ids=[6]), "episodes", NOW), "episodes")
        client.request.assert_called_with("command", body={"name": "EpisodeSearch", "episodeIds": [6]})

    def test_preview_never_calls_release_or_command_post(self):
        client = Arr("radarr", SETTINGS)
        movies = [
            dict(title="Film", id=i, monitored=True, tmdbId=i, tags=[3], digitalRelease="2025-01-01") for i in [1, 2, 3]
        ]
        responses = {
            "config/indexer": {},
            "importlist/movie": [dict(tmdbId=i, lists=[2]) for i in [1, 2, 3]],
            "queue": dict(records=[dict(movieId=2)], totalRecords=1),
            "wanted/missing": dict(records=movies, totalRecords=3),
            "command": [dict(status="started", body=dict(movieIds=[1]))],
        }
        client.request = lambda path, params=None: responses[path]
        data = engine.preview(client, "Demo", [profile(tags=[3], lists=[2])])
        self.assertEqual([i["key"] for i in data["profiles"][0]["items"]], ["3"])
        self.assertFalse(store.path().exists())
        self.inc.assert_not_called()

    def test_reconcile_once(self):
        for t in (NOW - 200, NOW - 100):
            row = store.reserve("radarr", "Demo", "A", "1", t, [1])
            store.finish(row, "movie")
        for _ in range(2):
            store.observe("radarr", "Demo", {1: NOW - 10}, NOW)
        self.assertEqual([r["imported"] for r in store.receipts("radarr", "Demo")], [1, 0])

    def test_worker_preserves_receipt_on_timeout(self):
        store.save("radarr", "Demo", dict(managed=True, profiles=[profile(enabled=True)], revision=0))
        with (
            patch.object(engine, "Arr") as cls,
            patch.object(
                engine.settings_manager,
                "load_settings",
                return_value=dict(instances=[CONNECTION], hunt_missing_movies=10),
            ),
            patch.object(engine.time, "time", return_value=NOW),
        ):
            client = cls.return_value
            client.app = "radarr"
            client.busy.return_value = set()
            client.candidates.return_value = [movie()]
            client.delay = 0
            client.dispatch.side_effect = Unavailable()
            engine.process("radarr", SETTINGS, lambda: False)
            engine.process("radarr", SETTINGS, lambda: False)
            client.dispatch.assert_called_once()
            self.assertEqual(store.receipts("radarr", "Demo")[0]["outcome"], "uncertain")

    def test_api_uses_existing_auth_and_hides_credentials(self):
        url = "/api/profiles/radarr?instance=Demo"
        with patch("src.primary.profiles.routes.configured", return_value={"Demo": CONNECTION}):
            c = app.test_client()
            self.assertEqual(c.get(url).status_code, 401)
            headers = {"X-Api-Key": auth.auth_config.get_api_key()}
            self.assertNotIn(b"test-key", c.get("/api/profiles", headers=headers).data)
            body = dict(revision=0, managed=False, profiles=[profile()])
            self.assertEqual(c.put(url, json=body, headers=headers).status_code, 200)
            self.assertEqual(c.put(url, json=body, headers=headers).status_code, 409)
            self.assertEqual(c.get(url, headers=headers).json["plan"]["revision"], 1)
            self.assertEqual(c.get("/llms.txt", headers=headers).status_code, 200)
