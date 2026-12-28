"""Explicit Radarr searches and one-use, server-selected releases."""

import secrets
import threading
import time
from collections import OrderedDict
from contextlib import contextmanager

from src.primary import settings_manager
from src.primary.stats_manager import increment_stat
from src.primary.utils.history_utils import log_processed_media
from . import activity, store
from .arr import Arr, Unavailable

# Radarr also caches interactive releases. Keep only the identity needed to
# post the selected release, never a user-supplied URL, GUID or release object.
_choices = OrderedDict()
_active = set()
_lock = threading.Lock()
TTL = 300


class Changed(Exception):
    pass


@contextmanager
def exclusive(target):
    with _lock:
        if target in _active:
            raise Changed("Another action is running for this movie.")
        _active.add(target)
    try:
        yield
    finally:
        with _lock:
            _active.discard(target)


def connection(instance):
    cfg = settings_manager.load_settings("radarr", use_cache=False, persist_defaults=False)
    matches = [i for i in cfg.get("instances", []) if i.get("name") == instance]
    if (
        not cfg.get("enabled", True)
        or len(matches) != 1
        or not matches[0].get("enabled")
        or not matches[0].get("api_url")
        or not matches[0].get("api_key")
    ):
        raise Changed("Choose an enabled Radarr connection.")
    return matches[0]


def check_movie(client, instance, movie_id, expected):
    last = store.latest_movie(instance, str(movie_id))
    if (last["id"] if last else 0) != expected:
        raise Changed("Activity changed. Refresh before trying again.")
    if last:
        age = time.time() - last["at"]
        if last["outcome"] == "uncertain" and age < 900:
            raise Changed("Submission unconfirmed. Check Radarr and wait 15 minutes before retrying.")
        if last["profile"] == ":manual" and age < 60:
            raise Changed("Just submitted. Check Radarr and wait one minute before retrying.")
    busy = client.busy()
    if str(movie_id) in busy:
        raise Changed("This movie is already queued or being searched.")
    limit = settings_manager.load_settings("general", persist_defaults=False).get("minimum_download_queue_size", -1)
    if limit >= 0 and client.queue_size >= limit:
        raise Changed("Download queue limit reached.")
    movie = client.request(f"movie/{movie_id}")
    if (
        movie.get("id") != movie_id
        or not movie.get("monitored")
        or movie.get("hasFile") is not False
        or movie.get("isAvailable") is False
        or not movie.get("tmdbId")
    ):
        raise Changed("Movie must still be monitored, available and missing.")
    return movie


def release_view(release, movie_id, binding):
    reasons = list(release.get("rejections") or [])
    if release.get("mappedMovieId") != movie_id:
        reasons.append("Movie match unconfirmed")
    if (
        release.get("approved") is not True
        or release.get("downloadAllowed") is not True
        or any(release.get(k) for k in ("rejected", "temporarilyRejected"))
    ):
        if not reasons:
            reasons.append("Not approved by Radarr")
    if not release.get("guid") or (release.get("indexerId") or 0) <= 0:
        reasons.append("Missing release identity")
    title = release.get("title") or "Untitled release"
    token = None
    if not reasons:
        token = secrets.token_urlsafe(24)
        identity = {k: release[k] for k in ("guid", "indexerId")}
        with _lock:
            _choices[token] = (time.monotonic() + TTL, binding, identity, title)
            while _choices and (len(_choices) > 2000 or next(iter(_choices.values()))[0] < time.monotonic()):
                _choices.popitem(last=False)
    return dict(
        title=title,
        quality=((release.get("quality") or {}).get("quality") or {}).get("name"),
        languages=[x["name"] for x in release.get("languages") or []],
        size=release.get("size"),
        indexer=release.get("indexer"),
        seeders=release.get("seeders"),
        score=release.get("customFormatScore"),
        protocol=release.get("protocol"),
        reasons=reasons,
        token=token,
    )


def take_selection(token, binding):
    with _lock:
        choice = _choices.pop(token, None)
    if not choice or choice[0] < time.monotonic() or choice[1] != binding:
        raise Changed("Release expired or changed. Run interactive search again.")
    return choice[2:]


def charge():
    if not increment_stat("radarr", "hunted", require_budget=True):
        raise Changed("Radarr hourly search limit reached.")


def perform(instance, action, body):
    fields = {"movieId", "attempt"} | ({"token"} if action == "grab" else set())
    if (
        not isinstance(body, dict)
        or set(body) != fields
        or type(body.get("movieId")) != int
        or body["movieId"] <= 0
        or type(body.get("attempt")) != int
        or body["attempt"] < 0
        or (action == "grab" and not isinstance(body["token"], str))
    ):
        raise ValueError("Invalid movie selection.")
    movie_id, expected = body["movieId"], body["attempt"]
    with exclusive((instance, movie_id)):
        settings = connection(instance)
        client = Arr("radarr", settings)
        # Fetch display metadata before the final queue and file checks.
        catalog = None if action == "releases" else activity.source_catalog(client)
        movie = check_movie(client, instance, movie_id, expected)
        binding = (instance, client.url, movie_id, movie["tmdbId"], expected)
        if action == "releases":
            charge()
            releases = client.request("release", {"movieId": movie_id})
            if not isinstance(releases, list):
                raise Unavailable("Radarr returned an invalid release list.")
            return dict(
                title=movie["title"],
                releases=[release_view(r, movie_id, binding) for r in releases[:500]],
                truncated=len(releases) > 500,
            )
        if action not in ("search", "grab"):
            raise ValueError("Unknown action.")
        snapshot = activity.capture(movie, "Manual grab" if action == "grab" else "Manual search", catalog)
        if connection(instance) != settings:
            raise Changed("Connection changed. Refresh first.")
        if action == "grab":
            identity, snapshot["selected"] = take_selection(body["token"], binding)
        else:
            charge()
        receipt = store.reserve(
            "radarr",
            instance,
            ":manual",
            str(movie_id),
            int(time.time()),
            [movie_id],
            snapshot=snapshot,
            expected=expected,
        )
        if receipt is None:
            raise Changed("Activity changed. Refresh first.")
        try:
            if action == "grab":
                client.request("release", body=identity)
            else:
                client.command("MoviesSearch", movieIds=[movie_id])
        except Unavailable:
            raise Unavailable("Submission unconfirmed. Check Radarr history and queue before retrying.") from None
        store.finish(receipt, "movie")
        log_processed_media(
            "radarr",
            movie["title"],
            str(movie_id),
            instance,
            "missing",
            {"search_reason": snapshot["profile"], "media_type": "movie"},
        )
        return dict(accepted=True, attempt=receipt)
