import time
import unittest
import tempfile
from pathlib import Path
from unittest.mock import patch, Mock
from contextlib import ExitStack
from datetime import datetime, timezone
from test_support import configure_test_environment

configure_test_environment()
from src.primary import auth
from src.primary.profiles import store, activity, manual
from src.primary.profiles.arr import Unavailable
from src.primary.web_server import app

DEMO = dict(name="Demo", api_url="http://example.invalid", api_key="test-key", enabled=True)
MOVIE = dict(id=5, title="Test", year=2026, tmdbId=44, monitored=True, hasFile=False, isAvailable=True, tags=[7])
RELEASE = dict(
    guid="private-guid",
    title="Test.2026",
    indexerId=3,
    mappedMovieId=5,
    approved=True,
    downloadAllowed=True,
    downloadUrl="private-url",
    seeders=0,
)
SELECT = dict(movieId=5, attempt=0)


class ActivityTests(unittest.TestCase):
    def setUp(self):
        stack = ExitStack()
        self.addCleanup(stack.close)
        directory = Path(stack.enter_context(tempfile.TemporaryDirectory()))
        stack.enter_context(patch.object(store.settings_manager, "SETTINGS_DIR", directory))
        self.config = {"instances": [DEMO.copy()]}
        stack.enter_context(patch.object(manual.settings_manager, "load_settings", return_value=self.config))
        self.charge = stack.enter_context(patch.object(manual, "increment_stat", return_value=True))
        stack.enter_context(patch.object(manual, "log_processed_media"))
        self.arr = stack.enter_context(patch.object(manual, "Arr")).return_value
        self.arr.url = "http://example.invalid"
        self.arr.busy.return_value = set()
        self.arr.queue_size = 0
        self.arr.movie_lists.return_value = {44: [2, 3]}
        self.arr.catalog.return_value = dict(
            lists=[dict(id=2, name="Trending"), dict(id=3, name="Latest")], tags=[dict(id=7, name="hot")]
        )
        self.arr.request.side_effect = self.radarr
        self.arr.command.return_value = 7
        self.grabs = []
        self.movies = {5: MOVIE, 6: dict(MOVIE, id=6)}
        self.releases = [RELEASE]
        self.client = app.test_client()
        self.headers = {"X-Api-Key": auth.auth_config.get_api_key()}

    def radarr(self, path, params=None, body=None):
        if path.startswith("movie/"):
            return self.movies[int(path.split("/")[1])]
        self.assertEqual(path, "release")
        if body is None:
            return self.releases
        self.grabs.append(body)
        return {}

    def post(self, operation, **fields):
        return self.client.post(
            f"/api/activity/radarr/{operation}?instance=Demo", headers=self.headers, json={**SELECT, **fields}
        )

    def choice(self):
        response = self.post("releases")
        self.assertEqual(response.status_code, 200)
        return response.json["releases"][0]["token"]

    def test_missing_does_not_issue_searches_or_show_queued_movies(self):
        client = Mock()
        client.pages.return_value = [
            MOVIE,
            dict(MOVIE, id=6),
            dict(MOVIE, id=7, hasFile=True),
            dict(MOVIE, id=8, isAvailable=False),
            dict(MOVIE, id=9, monitored=False),
        ]
        client.busy.return_value = {"6"}
        receipt = store.reserve("radarr", "Demo", "p", "5", int(time.time()), [5])
        self.assertEqual(activity.missing(client, "Demo"), [dict(movieId=5, title="Test", year=2026, id=receipt)])
        client.request.assert_not_called()
        client.command.assert_not_called()

    def test_auth_and_scope(self):
        self.assertEqual(self.client.get("/api/activity/radarr?instance=Demo").status_code, 401)
        self.assertEqual(self.client.post("/api/activity/radarr/search?instance=Demo", json=SELECT).status_code, 401)
        self.assertEqual(self.post("search", movieId=True).status_code, 400)
        self.assertEqual(self.post("grab", token="x", guid="y").status_code, 400)
        self.assertEqual(self.post("grab", token="forged").status_code, 409)
        self.config["instances"][0]["enabled"] = False
        self.assertEqual(self.post("search").status_code, 409)
        self.arr.command.assert_not_called()
        self.assertFalse(self.grabs)

    def test_only_approved_same_movie_can_be_grabbed(self):
        for bad in [
            dict(mappedMovieId=6),
            dict(mappedMovieId=None),
            dict(rejected=True),
            dict(temporarilyRejected=True),
            dict(rejections=["quality"]),
            dict(downloadAllowed=False),
            dict(approved=False),
            dict(guid=""),
        ]:
            self.releases.append({**RELEASE, **bad})
        response = self.post("releases")
        self.assertNotIn(b"private", response.data)
        self.assertTrue(response.json["releases"][0]["token"])
        self.assertTrue(all(not r["token"] and r["reasons"] for r in response.json["releases"][1:]))
        self.assertEqual(self.grabs, [])
        self.arr.command.assert_not_called()
        self.assertIsNone(store.latest_movie("Demo", "5"))

    def test_matching_grab_once_and_history(self):
        token = self.choice()
        self.assertEqual(self.post("grab", token=token).status_code, 200)
        self.assertEqual(self.post("grab", token=token).status_code, 409)
        self.assertEqual(self.grabs, [dict(guid="private-guid", indexerId=3)])
        self.charge.assert_called_once_with("radarr", "hunted", require_budget=True)
        record = store.activity_rows("Demo", 0, 1)[0]
        self.assertNotIn("private", record["snapshot"])
        self.assertIn("Test.2026", record["snapshot"])
        self.assertEqual(record["outcome"], "movie")
        self.assertIsNone(store.reserve("radarr", "Demo", "p", "5", int(time.time()), [5], expected=0))

    def test_stale_and_wrong_movie(self):
        token = self.choice()
        self.assertEqual(self.post("grab", token=token, movieId=6).status_code, 409)
        token = self.choice()
        with patch.object(manual.time, "monotonic", return_value=time.monotonic() + 360):
            self.assertEqual(self.post("grab", token=token).status_code, 409)
        token = self.choice()
        store.reserve("radarr", "Demo", "p", "5", int(time.time()), [5])
        self.assertEqual(self.post("grab", token=token).status_code, 409)
        self.assertFalse(self.grabs)

    def test_target_changed_and_busy(self):
        token = self.choice()
        for change in (dict(hasFile=True), dict(monitored=False), dict(tmdbId=42)):
            self.movies[5] = {**MOVIE, **change}
            self.assertEqual(self.post("grab", token=token).status_code, 409)
        self.movies[5] = MOVIE
        self.arr.busy.return_value = {"5"}
        self.assertEqual(self.post("grab", token=token).status_code, 409)
        self.arr.busy.return_value = set()
        self.config["minimum_download_queue_size"] = 0
        self.assertEqual(self.post("search").status_code, 409)
        self.assertFalse(self.grabs)
        self.arr.command.assert_not_called()

    def test_budget_and_manual_search(self):
        self.charge.return_value = False
        for action in ("releases", "search"):
            self.assertEqual(self.post(action).status_code, 409)
        self.arr.command.assert_not_called()
        self.charge.return_value = True
        self.assertEqual(self.post("search").status_code, 200)
        self.arr.command.assert_called_once_with("MoviesSearch", movieIds=[5])
        self.assertEqual(self.post("search").status_code, 409)

    def test_uncertain_timeout_is_not_replayed(self):
        self.arr.command.side_effect = Unavailable("error")
        self.assertEqual(self.post("search").status_code, 502)
        last = store.latest_movie("Demo", "5")
        self.assertEqual(last["outcome"], "uncertain")
        self.assertEqual(self.post("search", attempt=last["id"]).status_code, 409)
        self.arr.command.assert_called_once()

    def test_old_and_new_receipts_and_event_attribution(self):
        now = int(time.time())
        snap = activity.capture(MOVIE, "Lists", activity.source_catalog(self.arr))
        for offset, context in [(100, None), (30, snap)]:
            receipt = store.reserve("radarr", "Demo", "p", "5", now - offset, [5], snapshot=context)
            store.finish(receipt, "movie")
        client = Mock()
        client.busy.return_value = set()
        client.request.return_value = [
            dict(
                movieId=5,
                eventType=kind,
                data={"indexer": "Example", "downloadUrl": "private"},
                date=datetime.fromtimestamp(now - offset, timezone.utc).isoformat(),
            )
            for kind, offset in [
                ("grabbed", 50),
                ("downloadFailed", 45),
                ("grabbed", 20),
                ("downloadFolderImported", 10),
            ]
        ]
        with patch.object(
            activity, "get_history", return_value=dict(entries=[dict(id=5, instance_name="Demo", processed_info="Old")])
        ):
            data = activity.feed(client, "Demo", 1)
        new, old = data["rows"]
        self.assertEqual(new["status"], "Imported")
        self.assertEqual(new["lists"], ["Trending", "Latest"])
        self.assertEqual(new["tags"], ["hot"])
        self.assertEqual(new["grab"]["indexer"], "Example")
        self.assertNotIn("private", str(data))
        self.assertEqual(old["status"], "Failed")
        self.assertIsNone(old["lists"])
        self.assertFalse(old["latest"])
        self.assertEqual(old["title"], "Old")
        client.request.assert_called_once()
        self.assertEqual(client.request.call_args.args[0], "history/since")
