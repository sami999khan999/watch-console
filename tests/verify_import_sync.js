// Old and new backups, and the settings page after one: node tests/verify_import_sync.js
const assert = require("assert");
const { loadBackground } = require("./helpers/background.js");
const { fakeElement, loadPage } = require("./helpers/page.js");

(async () => {
  // Old backups name things as storage does, newer ones as the code does.
  const bg = loadBackground({ now: "2026-04-13T12:00:00" });
  await bg.loadPromise;
  const old = await bg.handleImportBackup({
    ytt_history: { "2026-04-12": { watchTime: 100, videos: [] } },
    ytt_retention_settings: { duration: 15 },
    ytt_shorts_settings: { enabled: false },
  });
  assert.strictEqual(old.success, true);
  assert.strictEqual(old.settings.ytt_retention_settings.duration, 15);
  assert.strictEqual(old.settings.ytt_shorts_settings.enabled, false);
  assert.strictEqual(bg.allHistory["2026-04-12"].watchTime, 100);

  const recent = await bg.handleImportBackup({
    allHistory: { "2026-04-13": { watchTime: 200, videos: [] } },
    retentionSettings: { duration: 30 },
    shortsBlockerSettings: { enabled: true },
  });
  assert.strictEqual(recent.success, true);
  assert.strictEqual(recent.settings.ytt_retention_settings.duration, 30);
  assert.strictEqual(recent.settings.ytt_shorts_settings.enabled, true);
  assert.deepStrictEqual(Object.keys(bg.allHistory), ["2026-04-13"], "a restore replaces the history");
  await assert.rejects(bg.handleImportBackup(null), /No data/);

  // The open panel shows the restored settings without a reload.
  const page = loadPage({ now: "2026-04-13T12:00:00" });
  const parts = { ".dropdown-trigger span": fakeElement(), ".dropdown-item.special": fakeElement() };
  const period = (page.ids["history-period-dropdown"] = fakeElement({ querySelector: (s) => parts[s] ?? null }));
  const shorts = (page.ids["shorts-blocker-toggle"] = fakeElement({ checked: true }));
  page.shortsBlockerSettings = { enabled: false };
  page.retentionSettings = { duration: 90 };
  page.selectedDayFilter = "today";
  page.syncSettingsUI();
  assert.strictEqual(parts[".dropdown-item.special"].textContent, "90 Days History");
  assert.strictEqual(parts[".dropdown-trigger span"].textContent, "Today");
  assert.strictEqual(period.dataset.value, "today");
  assert.strictEqual(shorts.checked, false);
  console.log("import and settings page: all passed");
})();
