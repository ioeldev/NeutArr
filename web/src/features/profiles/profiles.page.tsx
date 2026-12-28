import { useEffect, useRef } from "react";
import { useBeforeUnload, useBlocker } from "react-router";
import { requestWithSession } from "../../api/client";
import { mountProfiles } from "../../../../frontend/static/js/profiles.js";
import "../../../../frontend/static/css/profiles.css";

export function ProfilesPage() {
  const root = useRef<HTMLElement>(null);
  const isDirty = useRef<() => boolean>(() => false);
  useEffect(() => {
    if (root.current) isDirty.current = mountProfiles(root.current, requestWithSession) ?? (() => false);
  }, []);
  useBeforeUnload((event) => {
    if (isDirty.current()) event.preventDefault();
  });
  useBlocker(() => isDirty.current() && !window.confirm("Discard unsaved profile changes?"));

  return (
    <section ref={root} id="profilesSection" className="content-section">
      <div className="section-header">
        <div className="section-heading">
          <p>Prioritize missing media within the app’s hourly limit.</p>
        </div>
        <div className="sp-actions">
          <select id="sp-instance" aria-label="Connection"></select>
          <button type="button" id="sp-reload" title="Reload saved plan">
            Reload
          </button>
          <button type="button" id="sp-save" className="sp-primary" disabled>
            Save plan
          </button>
        </div>
      </div>
      <div className="sp-wrap">
        <div id="sp-message" role="status" aria-live="polite"></div>
        <div id="sp-content" hidden>
          <div className="sp-bar">
            <label>
              <input id="sp-managed" type="checkbox" /> Use profiles for missing searches
            </label>
            <span id="sp-rate"></span>
            <button type="button" id="sp-plan-preview">
              Preview enabled profiles
            </button>
          </div>
          <p className="sp-help">
            When saved and active, profiles replace the connection’s default missing search. Upgrades keep
            their existing schedule. All searches require monitored, missing media.
          </p>
          <div className="sp-grid">
            <div>
              <div className="sp-actions">
                <select id="sp-template" aria-label="New profile template"></select>
                <button type="button" id="sp-add">
                  + Add
                </button>
              </div>
              <div id="sp-list"></div>
            </div>
            <div>
              <form id="sp-editor" className="sp-panel"></form>
              <div id="sp-results" className="sp-panel" tabIndex={-1} hidden></div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
