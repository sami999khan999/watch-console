// The extension's real background script in a fake browser, for the tests here.
// The files and their order come from build.js, so a test runs what is shipped.
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.join(__dirname, "..", "..");
const read = (file) => fs.readFileSync(path.join(ROOT, file), "utf-8");

// Top-level let and const stay inside a vm script; as var, a test can read and set them.
const shared = (code) => code.replace(/^(?:let|const) (?=[\w$]+\s*=)/gm, "var ");

function backgroundFiles() {
  const list = read("build.js").match(/const BACKGROUND_FILES = \[([\s\S]*?)\];/);
  if (!list) throw new Error("BACKGROUND_FILES is not in build.js any more");
  // db.js is IndexedDB, which Node doesn't have: `backups` below stands in for it.
  return [...list[1].matchAll(/'([^']+)'/g)].map((m) => m[1]).filter((f) => f !== "src/shared/db.js");
}

// A Date that stands still until the test moves it: clock.now is in ms.
function dateFor(clock) {
  return class extends Date {
    constructor(...args) {
      if (args.length) super(...args);
      else super(clock.now);
    }
    static now() {
      return clock.now;
    }
  };
}

// Callback or promise, and always a moment later, as Chrome's own calls are.
const answer = (value, cb) => (typeof cb === "function" ? void Promise.resolve(value).then(cb) : Promise.resolve(value));

function event() {
  const listeners = [];
  return { listeners, addListener: (fn) => listeners.push(fn), removeListener: (fn) => listeners.splice(listeners.indexOf(fn), 1) };
}

function storageArea(data) {
  return {
    data,
    get(keys, cb) {
      const names = keys == null ? Object.keys(data) : typeof keys === "string" ? [keys] : Array.isArray(keys) ? keys : Object.keys(keys);
      const found = {};
      for (const name of names) if (name in data) found[name] = structuredClone(data[name]);
      return answer(found, cb);
    },
    set(values, cb) {
      Object.assign(data, JSON.parse(JSON.stringify(values)));
      return answer(undefined, cb);
    },
    remove(keys, cb) {
      for (const key of [].concat(keys)) delete data[key];
      return answer(undefined, cb);
    },
  };
}

function fakeChrome(stored) {
  return {
    storage: { local: storageArea(stored), session: storageArea({}), onChanged: event() },
    runtime: {
      id: "test", lastError: null, getURL: (p) => `chrome-extension://test/${p}`, sendMessage: () => Promise.resolve(),
      onMessage: event(), onConnect: event(), onInstalled: event(), onStartup: event(),
    },
    tabs: {
      query: (q, cb) => answer([], cb), sendMessage: () => Promise.resolve(), create: () => Promise.resolve({ id: 1 }),
      update: () => Promise.resolve(), remove: () => {}, onUpdated: event(), onRemoved: event(),
    },
    windows: {
      getAll: () => Promise.resolve([]), getLastFocused: () => Promise.resolve({}), create: () => Promise.resolve({}), update: () => Promise.resolve(),
      onCreated: event(), onRemoved: event(), onFocusChanged: event(),
    },
    alarms: { get: (name, cb) => answer(undefined, cb), create: () => {}, clear: (name, cb) => answer(true, cb), onAlarm: event() },
    commands: { onCommand: event() },
    notifications: { create: () => {}, clear: () => {}, onClicked: event(), onButtonClicked: event() },
    contextMenus: { create: () => {}, removeAll: (cb) => answer(undefined, cb), onClicked: event() },
    declarativeNetRequest: { updateDynamicRules: () => Promise.resolve(), updateSessionRules: () => Promise.resolve() },
  };
}

// now: the time it is, stored: what chrome.storage.local holds, holdStorage: the
// first read waits for ctx.releaseStorage(), as a slow disk would.
function loadBackground({ now, stored = {}, holdStorage = false }) {
  const clock = { now: new Date(now).getTime() };
  const chrome = fakeChrome(stored);
  const backups = [];
  let releaseStorage = () => {};
  if (holdStorage) {
    const get = chrome.storage.local.get;
    const waiting = [];
    chrome.storage.local.get = (keys, cb) =>
      new Promise((resolve) => waiting.push(() => resolve(get(keys, cb))));
    releaseStorage = () => {
      chrome.storage.local.get = get;
      waiting.forEach((go) => go());
    };
  }

  const ctx = {
    console: { ...console, log: () => {} },
    chrome, clock, backups, releaseStorage,
    Date: dateFor(clock),
    URL, URLSearchParams, TextEncoder, TextDecoder, AbortController, structuredClone, atob, btoa, crypto: globalThis.crypto,
    // Never keep the test running, and never reach the network.
    setTimeout: (...a) => setTimeout(...a).unref(),
    setInterval: (...a) => setInterval(...a).unref(),
    clearTimeout, clearInterval,
    fetch: async (url) => { throw new Error(`A test asked the network for ${url}`); },
    yttDB: {
      addBackup: async (data) => void backups.push(structuredClone(data)),
      getAllBackups: async () => backups,
      getBackupById: async (id) => backups[id],
      purgeOldBackups: async () => {},
      deleteBackup: async () => {},
      clearAllBackups: async () => {},
    },
  };
  ctx.self = ctx;
  vm.createContext(ctx);
  for (const file of backgroundFiles()) vm.runInContext(shared(read(file)), ctx, { filename: file });

  // Sends a message as a page does, and gives back the answer.
  ctx.send = (request, sender = {}) =>
    new Promise((resolve) => chrome.runtime.onMessage.listeners.forEach((listen) => listen(request, sender, resolve)));
  return ctx;
}

module.exports = { ROOT, read, shared, dateFor, event, fakeChrome, loadBackground };
