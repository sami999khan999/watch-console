// What a backup holds and what a restore brings back: node tests/verify_comprehensive_backups.js
const assert = require("assert");
const { loadBackground } = require("./helpers/background.js");

const start = async () => {
  const bg = loadBackground({ now: "2026-04-19T12:00:00" });
  await bg.loadPromise;
  return bg;
};

(async () => {
  // A setting changed in a page reaches the background at once.
  {
    const bg = await start();
    const change = (changes) => bg.chrome.storage.onChanged.listeners.forEach((listen) => listen(changes, "local"));
    assert.strictEqual(bg.keybindSettings.toggleSidebar, "Alt+S");
    change({ ytt_keybind_settings: { newValue: { toggleSidebar: "Alt+P" } } });
    assert.strictEqual(bg.keybindSettings.toggleSidebar, "Alt+P");
    change({ ytt_opacity_settings: { newValue: { enabled: true, value: 0.25 } } });
    assert.strictEqual(bg.opacitySettings.value, 0.25);
  }

  // A backup has every setting, as it is now.
  {
    const bg = await start();
    bg.keybindSettings.toggleSidebar = "Alt+K";
    bg.opacitySettings = { enabled: true, value: 0.1 };
    await bg.createBackup();
    assert.strictEqual(bg.backups.length, 1);
    const [backup] = bg.backups;
    assert.strictEqual(backup.keybindSettings.toggleSidebar, "Alt+K");
    assert.strictEqual(backup.opacitySettings.value, 0.1);
    for (const name of ["allHistory", "shortsBlockerSettings", "breakSettings", "backupSettings", "retentionSettings", "dislikeCountSettings",
      "hideSuggestionsSettings", "focusModeSettings", "adBlockSettings", "playbackSettings", "playlists"]) assert.ok(backup[name], name);
    assert.ok(!("smartFullscreenSettings" in backup), "the removed Floating Video setting stays out");
  }

  // A restore reaches memory, storage and the answer the page gets, and is backed up.
  {
    const bg = await start();
    const answer = await bg.handleImportBackup({
      ytt_history: { "2026-04-19": { watchTime: 100, videos: [] } },
      ytt_keybind_settings: { toggleSidebar: "Alt+X" },
      ytt_opacity_settings: { enabled: true, value: 0.99 },
      // From a backup taken before the Floating Video setting went away.
      ytt_smart_fullscreen_settings: { enabled: false },
    });
    assert.strictEqual(answer.success, true);
    assert.strictEqual(answer.settings.ytt_keybind_settings.toggleSidebar, "Alt+X");
    assert.strictEqual(answer.settings.ytt_opacity_settings.value, 0.99);
    assert.strictEqual(bg.keybindSettings.toggleSidebar, "Alt+X");
    assert.strictEqual(bg.keybindSettings.navMusic, "Alt+N", "a shortcut newer than the backup keeps its key");
    const stored = bg.chrome.storage.local.data;
    assert.strictEqual(stored.ytt_keybind_settings.toggleSidebar, "Alt+X");
    assert.strictEqual(stored.ytt_history["2026-04-19"].watchTime, 100);
    assert.strictEqual(bg.backups.length, 1);
  }
  console.log("backups: all passed");
})();
