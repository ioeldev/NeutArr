"""Search profiles use NeutArr's existing session and X-Api-Key authentication."""

from pathlib import Path
from flask import Blueprint, jsonify, request, send_file
from src.primary import settings_manager
from . import store, engine, activity, manual
from .arr import Arr, Unavailable

profiles_api = Blueprint("profiles", __name__)


def configured(app):
    if app not in store.APPS:
        raise ValueError("Unknown integration.")
    cfg = settings_manager.load_settings(app, persist_defaults=False)
    return {i["name"]: i for i in cfg.get("instances", []) if i.get("name") and i.get("api_url") and i.get("api_key")}


@profiles_api.errorhandler(ValueError)
def bad_request(exc):
    return jsonify(error=str(exc)), 400


@profiles_api.errorhandler(Unavailable)
def unavailable(exc):
    return jsonify(error=str(exc)), 502


@profiles_api.errorhandler(store.Conflict)
def conflict(exc):
    return jsonify(error="Plan changed elsewhere. Reload before saving."), 409


@profiles_api.after_request
def no_cache(resp):
    resp.headers["Cache-Control"] = "no-store"
    return resp


@profiles_api.get("/llms.txt")
def guide():
    return send_file(Path(__file__).resolve().parents[3] / "llms.txt", mimetype="text/plain")


@profiles_api.get("/api/profiles")
def connections():
    return jsonify(
        [
            dict(app=app, instance=name, enabled=bool(i.get("enabled")))
            for app in store.APPS
            for name, i in configured(app).items()
        ]
    )


@profiles_api.route("/api/profiles/<app>", methods=["GET", "PUT"])
@profiles_api.route("/api/profiles/<app>/<operation>", methods=["GET", "POST"])
def profile_api(app, operation=None):
    name = request.args.get("instance", "")
    connection = configured(app).get(name)
    if not connection:
        raise ValueError("Select a configured connection.")
    if request.method == "GET" and not operation:
        return jsonify(plan=store.plan(app, name), **engine.report(app, name))
    if request.method == "PUT" and not operation:
        return jsonify(plan=store.save(app, name, request.get_json()))
    if (operation, request.method) not in (("catalog", "GET"), ("preview", "POST")):
        return jsonify(error="Unknown profile operation."), 404
    client = Arr(app, connection)
    if operation == "catalog":
        return jsonify(client.catalog())
    body = request.get_json()
    if not isinstance(body, dict) or not body.get("profiles"):
        raise ValueError("Choose at least one profile to preview.")
    return jsonify(engine.preview(client, name, store.validate(app, body["profiles"])))


@profiles_api.get("/api/activity/radarr")
def radarr_activity():
    name = request.args.get("instance", "")
    connection = configured("radarr").get(name)
    if not connection:
        raise ValueError("Select a configured connection.")
    return jsonify(activity.feed(Arr("radarr", connection), name, request.args.get("days", 1, type=int)))


@profiles_api.get("/api/activity/radarr/missing")
def radarr_missing():
    instance = request.args.get("instance", "")
    try:
        return jsonify(activity.missing(Arr("radarr", manual.connection(instance)), instance))
    except manual.Changed as exc:
        return jsonify(error=str(exc)), 409


@profiles_api.post("/api/activity/radarr/<operation>")
def radarr_action(operation):
    if operation not in ("releases", "search", "grab"):
        return jsonify(error="Unknown activity action."), 404
    try:
        return jsonify(manual.perform(request.args.get("instance", ""), operation, request.get_json()))
    except manual.Changed as exc:
        return jsonify(error=str(exc)), 409
