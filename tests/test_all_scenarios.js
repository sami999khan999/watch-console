// The main things the extension does, one by one: node tests/test_all_scenarios.js
const assert = require("assert");
const { loadBackground } = require("./helpers/background.js");
const { fakeElement, loadPage } = require("./helpers/page.js");

(async () => {
  // ─── Watch time ───
  {
    const bg = loadBackground({ now: "2026-04-03T12:00:00" });
    await bg.loadPromise;
    const first = "2026-04-03";
    bg.handleWatchTimeReport({ delta: 10, videoId: "v1", videoTitle: "T1", currentPosition: 100, totalDuration: 600 });
    assert.strictEqual(bg.allHistory[first].videos[0].watchedDuration, 10);
    // The same video in two tabs is one entry.
    bg.handleWatchTimeReport({ delta: 5, videoId: "v1" });
    bg.handleWatchTimeReport({ delta: 5, videoId: "v1" });
    assert.deepStrictEqual([bg.allHistory[first].videos.length, bg.allHistory[first].videos[0].watchedDuration], [1, 20]);
    // Watched across midnight, a video is on both days.
    bg.clock.now = new Date("2026-04-03T23:59:59").getTime();
    bg.handleWatchTimeReport({ delta: 1, videoId: "v2" });
    bg.clock.now = new Date("2026-04-04T00:00:01").getTime();
    bg.handleWatchTimeReport({ delta: 1, videoId: "v2" });
    assert.deepStrictEqual([bg.allHistory[first].videos.length, bg.allHistory["2026-04-04"].videos.length], [2, 1]);
    // Clearing leaves an empty today.
    bg.handleClearHistory();
    assert.deepStrictEqual(Object.keys(bg.allHistory), ["2026-04-04"]);
    assert.strictEqual(bg.allHistory["2026-04-04"].videos.length, 0);
  }

  const NOW = "2026-04-04T12:00:00";
  const today = "2026-04-04";

  // ─── Analytics: the charts get the chosen days' real sums ───
  {
    const page = loadPage({ now: NOW });
    const seen = {};
    page.updateAnalyticsOverview = page.renderActivityHeatmap = page.renderDetailedInsights = () => {};
    page.renderMainTrendsChart = (data) => { seen.trends = data; };
    page.renderWatchDistribution = (data) => { seen.channels = data; };
    page.allHistory = {
      [today]: { watchTime: 3600, videos: [{ title: "V1", channelName: "One", watchedDuration: 2600 }, { title: "V2", channelName: "Two", watchedDuration: 1000 }] },
      "2026-04-03": { watchTime: 50, videos: [{ title: "V3", channelName: "One", watchedDuration: 50 }] },
    };
    page.renderAnalyticsView();
    assert.strictEqual(seen.trends.totalWatchTime, 3600, "today only");
    page.selectedDayFilter = "7days";
    page.renderAnalyticsView();
    assert.strictEqual(seen.trends.totalWatchTime, 3650);
    assert.strictEqual(seen.trends.days.length, 7);
    assert.deepStrictEqual(Array.from(seen.channels.channels, (c) => [c.label, c.value]), [["One", 2650], ["Two", 1000]]);
  }

  // ─── Shorts: a shelf of them is hidden, another shelf isn't ───
  {
    const page = loadPage({ now: NOW });
    const shelf = (link) => fakeElement({ querySelector: (s) => (s === link ? fakeElement() : null) });
    const shorts = shelf('a[href*="/shorts/"]');
    const videos = shelf('a[href*="/watch"]');
    page.found[".ytGridShelfViewModelHost"] = [shorts, videos];
    page.hideShortsShelves();
    assert.deepStrictEqual([shorts.style.display, videos.style.display], ["none", undefined]);
  }

  // ─── Break reminder: after the chosen time of watching without a pause, once ───
  {
    const page = loadPage({ now: NOW });
    let shown = 0;
    let paused = 0;
    page.showBreakModal = () => { shown++; };
    page.updateTimerBadge = () => {};
    page.breakSettings = { enabled: true, intervalValue: 1, intervalUnit: "minutes" };
    page.found.video = [fakeElement({ paused: false, pause: () => { paused++; } })];
    page.checkBreakReminder();
    page.clock.now += 50_000;
    page.checkBreakReminder();
    assert.strictEqual(shown, 0, "not before the minute is over");
    page.clock.now += 11_000;
    page.checkBreakReminder();
    page.checkBreakReminder();
    assert.deepStrictEqual([shown, paused], [1, 1]);
  }

  // ─── History: the video that is playing goes to the top of the list ───
  {
    const page = loadPage({ now: NOW });
    const video = (id, extra) => ({ uid: `${today}_${id}`, id, title: id, watchedDuration: 1, currentPosition: 1, totalDuration: 10, ...extra });
    page.allHistory = { [today]: { watchTime: 2, videos: [video("newer", { lastStarted: 900 }), video("playing", { lastStarted: 100, isPlaying: true })] } };
    page.currentUid = `${today}_playing`;
    // The list is drawn already.
    Object.assign(page, { lastRenderedView: "history", lastRenderedFilter: "today", lastVideoCount: 2 });
    const row = (id, above) => fakeElement({ dataset: { uid: `${today}_${id}` }, previousElementSibling: above });
    const newer = row("newer", null);
    const playing = row("playing", newer);
    const list = (page.ids["video-history-list"] = fakeElement({ querySelectorAll: () => [newer, playing] }));
    page.renderStats();
    assert.strictEqual(list.children[0], playing);
    assert.strictEqual(list.children.length, 1);
    assert.ok(playing.classList.contains("active-tab-video") && !newer.classList.contains("active-tab-video"));
  }
  console.log("scenarios: all passed");
})();
