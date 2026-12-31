// How long history is kept, and moving through its days: node tests/simulate_full_history.js
const assert = require("assert");
const { loadBackground } = require("./helpers/background.js");
const { fakeElement, loadPage } = require("./helpers/page.js");

const NOW = "2026-04-08T12:00:00";
const day = (watchTime) => ({ watchTime, videos: [] });
const history = {
  "2026-04-08": day(100), // Today
  "2026-04-07": day(200), // Yesterday
  "2026-03-24": day(300), // 15 days ago
  "2026-03-09": day(400), // 30 days ago
  "2026-01-08": day(500), // 3 months ago
  "2025-04-08": day(600), // 1 year ago
};

(async () => {
  const bg = loadBackground({ now: NOW });
  await bg.loadPromise;
  const kept = (days) => Object.keys(bg.cleanupOldHistory(history, days));
  assert.deepStrictEqual(kept(7), ["2026-04-08", "2026-04-07"]);
  assert.deepStrictEqual(kept(30), ["2026-04-08", "2026-04-07", "2026-03-24", "2026-03-09"], "the 30th day still counts");
  assert.strictEqual(kept(-1).length, 6, "unlimited keeps everything");

  // An imported old day goes as soon as a shorter time is chosen, in storage too.
  await bg.handleImportBackup({ allHistory: { "2026-04-08": day(100), "2025-10-08": day(999) } });
  assert.strictEqual(Object.keys(bg.allHistory).length, 2);
  await bg.send({ action: "SAVE_SETTINGS", type: "retention", settings: { duration: 30 } });
  assert.deepStrictEqual(Object.keys(bg.allHistory), ["2026-04-08"]);
  assert.deepStrictEqual(Object.keys(bg.chrome.storage.local.data.ytt_history), ["2026-04-08"]);

  // The arrows beside the date. The panel is bound whole, so every element it asks for is there.
  const page = loadPage({ now: NOW });
  page.document.getElementById = (id) => (page.ids[id] ??= fakeElement({ querySelector: () => fakeElement() }));
  page.renderStats = () => {};
  page.bindSidebarEvents(fakeElement({ querySelector: () => fakeElement() }), fakeElement(), {});
  const click = (id) => page.ids[id].onclick({ stopPropagation() {} });
  assert.strictEqual(page.selectedDayFilter, "today");
  click("date-prev");
  assert.strictEqual(page.selectedDayFilter, "2026-04-07");
  click("date-prev");
  assert.strictEqual(page.selectedDayFilter, "2026-04-06");
  click("date-next");
  click("date-next");
  assert.strictEqual(page.selectedDayFilter, "today", "back at today, by name");
  console.log("history kept and days: all passed");
})();
