// The scripts a YouTube page gets, in the order build.js puts them, with stand-ins
// for the page itself: an element here only remembers what was done to it.
const vm = require("vm");
const { read, shared, dateFor, fakeChrome } = require("./background.js");

// db.js is IndexedDB, bootstrap.js starts everything on a real page.
const LEFT_OUT = ["shared/db.js", "init/bootstrap.js"];

function pageFiles() {
  const list = read("build.js").match(/const JS_FILES = \[([\s\S]*?)\];/);
  if (!list) throw new Error("JS_FILES is not in build.js any more");
  return [...list[1].matchAll(/^\s*'([^']+)'/gm)].map((m) => m[1]).filter((f) => !LEFT_OUT.includes(f)).map((f) => `src/${f}`);
}

function fakeElement(props = {}) {
  const classes = new Set();
  const attributes = {};
  return {
    style: {
      setProperty(name, value) { this[name] = value; },
      removeProperty(name) { delete this[name]; },
      getPropertyValue(name) { return this[name] ?? ""; },
    },
    classList: {
      add: (...c) => c.forEach((x) => classes.add(x)),
      remove: (...c) => c.forEach((x) => classes.delete(x)),
      contains: (c) => classes.has(c),
      toggle: (c, on = !classes.has(c)) => (on ? classes.add(c) : classes.delete(c), on),
    },
    dataset: {}, children: [], textContent: "", innerHTML: "", value: "", checked: false,
    parentElement: null, previousElementSibling: null,
    setAttribute: (name, value) => { attributes[name] = String(value); },
    getAttribute: (name) => attributes[name] ?? null,
    removeAttribute: (name) => { delete attributes[name]; },
    addEventListener() {}, removeEventListener() {}, dispatchEvent: () => true, focus() {}, remove() {},
    appendChild(child) { this.children.push(child); return child; },
    prepend(child) { this.children.unshift(child); },
    replaceChildren(...children) { this.children = children; },
    querySelector: () => null, querySelectorAll: () => [], closest: () => null,
    getBoundingClientRect: () => ({ x: 0, y: 0, width: 0, height: 0, top: 0, left: 0, right: 0, bottom: 0 }),
    ...props,
  };
}

// The page's own variables (allHistory, breakSettings, ...) can be read and set on
// the result. ids: elements by id. found: what a selector finds, by its exact text.
function loadPage({ now, url = "https://www.youtube.com/watch?v=vid1" }) {
  const clock = { now: new Date(now).getTime() };
  const ids = {};
  const found = {};
  const sent = [];
  const chrome = fakeChrome({});
  chrome.runtime.sendMessage = (message) => void sent.push(message);
  const kept = {};
  const store = { getItem: (k) => kept[k] ?? null, setItem: (k, v) => { kept[k] = String(v); }, removeItem: (k) => { delete kept[k]; } };
  const document = fakeElement({
    head: fakeElement(), body: fakeElement(), documentElement: fakeElement(), hidden: false, readyState: "complete",
    createElement: () => fakeElement(),
    getElementById: (id) => ids[id] ?? null,
    querySelector: (selector) => found[selector]?.[0] ?? null,
    querySelectorAll: (selector) => found[selector] ?? [],
  });
  class Observer { observe() {} disconnect() {} }
  const ctx = {
    console: { ...console, log: () => {} },
    chrome, clock, ids, found, sent, document,
    Date: dateFor(clock),
    location: new URL(url), navigator: { userAgent: "test", platform: "test" },
    localStorage: store, sessionStorage: { ...store },
    MutationObserver: Observer, ResizeObserver: Observer, IntersectionObserver: Observer,
    URL, URLSearchParams, CustomEvent, Event, structuredClone,
    setTimeout: (...a) => setTimeout(...a).unref(),
    setInterval: (...a) => setInterval(...a).unref(),
    clearTimeout, clearInterval,
    requestAnimationFrame: () => 0, cancelAnimationFrame() {},
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    getComputedStyle: () => fakeElement().style,
    addEventListener() {}, removeEventListener() {}, innerWidth: 1280, innerHeight: 800,
  };
  ctx.window = ctx.self = ctx;
  vm.createContext(ctx);
  for (const file of pageFiles()) vm.runInContext(shared(read(file)), ctx, { filename: file });
  return ctx;
}

module.exports = { fakeElement, loadPage };
