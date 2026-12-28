import { useEffect, useRef } from "react";
import { requestWithSession } from "../../api/client";
import { mountActivity } from "../../../../frontend/static/js/activity.js";
import "../../../../frontend/static/css/activity.css";

export function ActivityPage() {
  const root = useRef<HTMLElement>(null);
  useEffect(() => {
    if (root.current) mountActivity(root.current, requestWithSession);
  }, []);

  return (
    <section ref={root} id="activitySection" className="content-section" aria-label="Search activity">
      <div className="sa-wrap">
        <div className="sa-toolbar">
          <label className="sa-connection">
            <img src="/static/arrs/48-radarr.png" width="18" height="18" alt="Radarr" />
            <select id="sa-instance" aria-label="Radarr connection"></select>
          </label>
          <select id="sa-days" aria-label="Time range">
            <option value="1">Last 24 hours</option>
            <option value="7">Last 7 days</option>
          </select>
          <button id="sa-reload">Refresh</button>
          <button id="sa-missing" className="sa-primary" disabled>
            Find missing movie
          </button>
        </div>
        <div id="sa-message" role="status"></div>
        <div id="sa-content" hidden>
          <div id="sa-metrics"></div>
          <div className="sa-filters">
            <input
              type="search"
              id="sa-query"
              aria-label="Find a movie or release"
              placeholder="Find a movie or release"
            />
            <button id="sa-toggle" aria-controls="sa-options" aria-expanded="false">
              Filters
            </button>
            <div id="sa-options">
              <select id="sa-profile" aria-label="Search profile"></select>
              <select id="sa-list" aria-label="Import list"></select>
              <select id="sa-tag" aria-label="Tag"></select>
              <select id="sa-status" aria-label="Status"></select>
              <button id="sa-reset">Clear filters</button>
            </div>
          </div>
          <div className="sa-flex sa-pagination">
            <span id="sa-count" role="status"></span>
            <button id="sa-prev">Previous</button>
            <button id="sa-next">Next</button>
          </div>
          <div className="sa-ledger">
            <table aria-label="Radarr search attempts">
              <thead>
                <tr>
                  <th scope="col">Movie</th>
                  <th scope="col">Profile</th>
                  <th scope="col">Lists &amp; tags</th>
                  <th scope="col">Status</th>
                  <th scope="col">Attempted</th>
                  <th scope="col">Actions</th>
                </tr>
              </thead>
              <tbody id="sa-rows"></tbody>
            </table>
          </div>
          <p id="sa-note">
            Events are matched by movie and time. Lists and tags reflect the search date when recorded.
            Interactive searches use one search slot.
          </p>
        </div>
      </div>
      <dialog id="sa-dialog" aria-labelledby="sa-title">
        <div className="sa-flex sa-dialog-head">
          <h3 id="sa-title"></h3>
          <button id="sa-close">Close</button>
        </div>
        <div id="sa-feedback" role="status"></div>
        <div id="sa-panel"></div>
      </dialog>
    </section>
  );
}
