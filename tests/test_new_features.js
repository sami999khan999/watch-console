// Deleting videos and counting active time: node tests/test_new_features.js
const assert = require("assert");
const { loadBackground } = require("./helpers/background.js");
const { loadPage } = require("./helpers/page.js");

const NOW = "2026-04-07T12:00:00";
const today = "2026-04-07";
const start = async () => {
  const bg = loadBackground({ now: NOW });
  await bg.loadPromise;
  return { bg, day: () => bg.allHistory[today] };
};

(async () => {
  // Deleting a video takes its time off the day.
  {
    const { bg, day } = await start();
    bg.handleWatchTimeReport({ delta: 300, videoId: "vid1", videoTitle: "Video 1", currentPosition: 300, totalDuration: 600 });
    bg.handleWatchTimeReport({ delta: 200, videoId: "vid2", videoTitle: "Video 2", currentPosition: 200, totalDuration: 400 });
    assert.deepStrictEqual([day().watchTime, day().videos.length], [500, 2]);
    bg.handleDeleteVideo(`${today}_vid1`);
    assert.strictEqual(day().watchTime, 200);
    assert.deepStrictEqual(Array.from(day().videos, (v) => v.id), ["vid2"]);
    bg.handleDeleteVideo(`${today}_vid2`);
    assert.deepStrictEqual([day().watchTime, day().videos.length], [0, 0]);
    // One that isn't there, and one never watched.
    bg.handleDeleteVideo(`${today}_nonexistent`);
    bg.handleWatchTimeReport({ delta: 0, videoId: "vid3", videoTitle: "Video 3" });
    bg.handleDeleteVideo(`${today}_vid3`);
    assert.strictEqual(day().watchTime, 0);
  }

  // A report already on its way doesn't bring a deleted video back; watching it
  // again later does.
  {
    const { bg, day } = await start();
    bg.handleWatchTimeReport({ delta: 10, videoId: "vid1" });
    bg.handleDeleteVideo(`${today}_vid1`);
    bg.handleWatchTimeReport({ delta: 1, videoId: "vid1" });
    assert.strictEqual(day().videos.length, 0);
    bg.clock.now += 6000;
    bg.handleWatchTimeReport({ delta: 1, videoId: "vid1" });
    assert.strictEqual(day().videos.length, 1);
  }

  // The page stops reporting a deleted video, the one that is playing too: it
  // would come back within a second.
  {
    const page = loadPage({ now: NOW });
    page.currentUid = `${today}_vid1`;
    page.deleteHistoryVideo(`${today}_vid1`);
    page.deleteHistoryVideo(`${today}_vid2`);
    assert.ok(page.deletedUids.has(`${today}_vid1`) && page.deletedUids.has(`${today}_vid2`));
    assert.deepStrictEqual(page.sent.map((m) => [m.action, m.uid]), [["DELETE_VIDEO", `${today}_vid1`], ["DELETE_VIDEO", `${today}_vid2`]]);
  }

  // Active time follows the clock: with a video, without one, and once for two
  // tabs that report in the same second. Watch time counts both tabs.
  {
    const { bg, day } = await start();
    const second = (...reports) => {
      bg.clock.now += 1000;
      reports.forEach((r) => bg.handleWatchTimeReport(r));
    };
    for (let i = 0; i < 5; i++) second({ delta: 1, videoId: "vid1", videoTitle: "V1", currentPosition: i, totalDuration: 300 });
    assert.deepStrictEqual([day().activeTime, day().watchTime], [5, 5]);
    for (let i = 0; i < 3; i++) second({ delta: 0 });
    assert.deepStrictEqual([day().activeTime, day().watchTime], [8, 5], "browsing is active, not watched");
    second({ delta: 1, videoId: "vid1" }, { delta: 1, videoId: "vid2" });
    assert.deepStrictEqual([day().activeTime, day().watchTime], [9, 7]);
    // A computer that slept adds two seconds at most.
    bg.clock.now += 3_600_000;
    bg.handleWatchTimeReport({ delta: 0 });
    assert.strictEqual(day().activeTime, 11);
    bg.handleClearHistory();
    assert.strictEqual(day().activeTime, 0);
  }

  // Odd numbers, and deleting twice.
  {
    const { bg, day } = await start();
    bg.clock.now += 1000;
    bg.handleWatchTimeReport({ delta: 100, videoId: "vid1", videoTitle: "V1" });
    bg.handleWatchTimeReport({ delta: -50, videoId: "vid1" });
    assert.strictEqual(day().watchTime, 100, "time never runs back");
    bg.handleWatchTimeReport({ delta: 36000, videoId: "vid2", videoTitle: "V2" });
    assert.strictEqual(day().watchTime, 36100);
    bg.handleDeleteVideo(`${today}_vid1`);
    bg.handleDeleteVideo(`${today}_vid1`);
    assert.deepStrictEqual([day().videos.length, day().watchTime], [1, 36000]);
    bg.handleDeleteVideo(`${today}_vid2`);
    assert.strictEqual(day().activeTime, 1, "active time stays when the videos go");
  }
  console.log("deleting and active time: all passed");
})();
