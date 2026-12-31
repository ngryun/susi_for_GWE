const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "../src/app.js"), "utf8");
const current = "1234567890abcdef";
const next = "fedcba0987654321";
const base = "https://example.test/susi_for_GWE/";
const flush = () => new Promise((resolve) => setImmediate(resolve));

function openApp({ href = base, shared = false, preloaded = false, selected = false, reply } = {}) {
  const elements = new Map();
  const document = Object.assign(new EventTarget(), {
    getElementById(id) {
      if (id === "preloaded-shared-data" && !preloaded) return null;
      if (!elements.has(id)) elements.set(id, new EventTarget());
      return elements.get(id);
    },
    querySelector: () => ({ content: current }),
  });
  const input = document.getElementById("file-input");
  input.files = selected ? [{}] : [];
  const report = document.getElementById("report");
  report.hidden = true;
  const badge = document.getElementById("release-status");
  badge.hidden = true;
  const requests = [], navigations = [];
  const location = new URL(href);
  location.replace = (url) => navigations.push(url);
  const window = Object.assign(new EventTarget(), {
    location, SusiApp: { preloaded: { shared } },
    history: { replaceState(state, title, url) { location.href = url; } },
  });
  const fetch = async (url, options) => {
    requests.push({ url, options });
    return reply ? reply() : { ok: true, json: async () => ({ version: next }) };
  };
  vm.runInNewContext(source, { window, document, fetch, URL, AbortController, setTimeout, clearTimeout });
  return { input, report, badge, window, requests, navigations };
}

test("버전이 다르면 같은 경로에서 한 번만 갱신하고 기존 주소의 쿼리와 해시를 유지한다", async () => {
  const href = base + "?v=88fe845#intro";
  const app = openApp({ href });
  await flush();
  assert.equal(app.requests.length, 1);
  const [{ url, options }] = app.requests;
  assert.equal(url.origin + url.pathname, base + "version.json");
  assert.deepEqual([...url.searchParams.keys()], ["t"]);
  assert.equal(options.cache, "no-store");
  assert.equal(options.referrerPolicy, "no-referrer");
  assert.equal(options.credentials, "omit");
  assert.deepEqual(app.navigations, [base + "?v=88fe845&_susi_update=" + next + "#intro"]);

  // 두 파일이 아직 서로 다른 빌드여도 자동 이동을 반복하지 않는다.
  const updated = openApp({ href: app.navigations[0] });
  await flush();
  assert.equal(updated.window.location.href, href);
  assert.equal(updated.requests.length, 1);
  assert.equal(updated.badge.textContent, "새 버전 있음");
  assert.equal(updated.navigations.length, 0);
});

test("일반 접속과 자동 전환 직후 모두 실제 배포본과 같을 때만 최신 버전으로 표시한다", async () => {
  for (const href of [base, base + "?_susi_update=" + current]) {
    const app = openApp({ href, reply: () => ({ ok: true, json: async () => ({ version: current }) }) });
    assert.equal(app.badge.textContent, "버전 확인 중");
    await flush();
    assert.equal(app.badge.hidden, false);
    assert.equal(app.badge.textContent, "최신 버전");
    assert.equal(app.badge.className, "release-current");
    assert.equal(app.window.location.href, base);
    assert.equal(app.navigations.length, 0);
  }
});

test("버전 확인이 실패하면 현재 화면을 유지하고 확인할 수 없음을 표시한다", async () => {
  for (const reply of [
    () => ({ ok: true, json: async () => ({ version: "invalid" }) }),
    () => ({ ok: false, json: async () => ({ version: next }) }),
    () => { throw new Error("offline"); },
  ]) {
    const app = openApp({ reply });
    await flush();
    assert.equal(app.badge.textContent, "버전 확인 불가");
    assert.equal(app.requests.length, 1);
    assert.equal(app.navigations.length, 0);
  }
});

test("로컬 파일, 저장한 보고서, 파일을 선택한 화면에서는 버전을 요청하지 않는다", async () => {
  for (const options of [
    { href: "file:///example/index.html" }, { href: base + "report.html" },
    { shared: true }, { preloaded: true }, { selected: true },
  ]) {
    const app = openApp(options);
    await flush();
    assert.equal(app.badge.hidden, true);
    assert.equal(app.requests.length, 0);
    assert.equal(app.navigations.length, 0);
  }
});

test("버전 확인 도중 파일 선택을 시작하거나 보고서를 열면 자동 전환하지 않는다", async () => {
  for (const interrupt of [
    ({ input }) => input.dispatchEvent(new Event("click")),
    ({ input }) => { input.files = [{}]; },
    ({ input }) => { input.disabled = true; },
    ({ report }) => { report.hidden = false; },
    ({ window }) => window.dispatchEvent(new Event("pagehide")),
  ]) {
    const app = openApp();
    interrupt(app);
    await flush();
    assert.notEqual(app.badge.textContent, "최신 버전");
    assert.notEqual(app.badge.textContent, "버전 확인 중");
    assert.equal(app.requests.length, 1);
    assert.equal(app.navigations.length, 0);
  }
});

test("뒤로 가기로 복원한 빈 첫 화면에서만 버전을 다시 확인한다", async () => {
  const app = openApp({ href: base + "index.html", reply: () => ({ ok: false }) });
  const restore = () => app.window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));
  app.window.dispatchEvent(new Event("pageshow"));
  await flush();
  assert.equal(app.requests.length, 1);
  restore();
  await flush();
  assert.equal(app.requests.length, 2);
  assert.equal(app.requests[1].url.pathname, "/susi_for_GWE/version.json");
  app.report.hidden = false;
  restore();
  await flush();
  assert.equal(app.requests.length, 2);
});
