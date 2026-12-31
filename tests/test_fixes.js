// Bugs that were fixed once and must stay so: node tests/test_fixes.js
const assert = require("assert");
const { loadBackground } = require("./helpers/background.js");
const { fakeElement, loadPage } = require("./helpers/page.js");

(async () => {
  // Watch time that arrives before storage has been read is added to the saved
  // history. It once replaced it.
  {
    const saved = { "2026-04-01": { watchTime: 100, videos: [] } };
    const bg = loadBackground({ now: "2026-04-03T12:00:00", stored: { ytt_history: saved }, holdStorage: true });
    const answered = bg.send({ action: "REPORT_WATCH_TIME", delta: 10, videoId: "new_vid" });
    await new Promise((r) => setTimeout(r, 20));
    assert.strictEqual(bg.chrome.storage.local.data.ytt_history, saved, "nothing is written before the load");
    bg.releaseStorage();
    assert.strictEqual((await answered).success, true);
    const written = bg.chrome.storage.local.data.ytt_history;
    assert.strictEqual(written["2026-04-01"].watchTime, 100);
    assert.strictEqual(written["2026-04-03"].watchTime, 10);
  }

  // YouTube starts the next video before the page's address says so: its length
  // and position must not land on the video that just ended.
  {
    const page = loadPage({ now: "2026-04-03T12:00:00" });
    const ended = { uid: "2026-04-03_videoA", id: "videoA", title: "A", channelName: "c", watchedDuration: 599, currentPosition: 599, totalDuration: 600 };
    page.allHistory = { "2026-04-03": { watchTime: 599, videos: [ended] } };
    page.lastVideoId = "videoA";
    const video = fakeElement({ duration: 180, currentTime: 0.5, paused: false, ended: false, readyState: 4 });
    page.found.video = [video];
    page.updateStats("videoA", false);
    assert.deepStrictEqual([ended.totalDuration, ended.currentPosition], [600, 599]);
    assert.strictEqual(page.sent.length, 0, "and nothing is reported for it");

    // The same video playing on is still followed.
    ended.currentPosition = 300;
    Object.assign(video, { duration: 600, currentTime: 301 });
    page.updateStats("videoA", false);
    assert.strictEqual(ended.currentPosition, 301);
    assert.strictEqual(page.sent.at(-1).currentPosition, 301);
  }

  // Old days go at the chosen number of days, that day itself still kept.
  {
    const days = Object.fromEntries(["2026-04-10", "2026-04-04", "2026-04-03", "2026-04-02", "2026-03-01"].map((d) => [d, { watchTime: 1, videos: [] }]));
    const bg = loadBackground({ now: "2026-04-10T12:00:00", stored: { ytt_history: days, ytt_retention_settings: { duration: 7 } } });
    await bg.loadPromise;
    assert.deepStrictEqual(Object.keys(bg.allHistory), ["2026-04-10", "2026-04-04", "2026-04-03"]);
    assert.deepStrictEqual(Object.keys(bg.chrome.storage.local.data.ytt_history), Object.keys(bg.allHistory), "in storage too");
  }
  console.log("fixes: all passed");
})();
