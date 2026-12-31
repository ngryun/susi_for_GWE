const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "../src/brand-motion.js"), "utf8");
const emit = (target, type) => target.dispatchEvent(new Event(type));

function setup({ reduced = false, codec = "probably", hidden = false } = {}) {
  const hero = { hidden };
  const preference = Object.assign(new EventTarget(), { matches: reduced });
  const button = Object.assign(new EventTarget(), {
    hidden: true, dataset: {}, setAttribute(key, value) { this[key] = value; },
  });
  const video = Object.assign(new EventTarget(), {
    paused: true, readyState: 4, currentTime: 2, canPlayType: () => codec,
    async play() { this.paused = false; emit(this, "playing"); },
    pause() { this.paused = true; emit(this, "pause"); },
  });
  const classes = new Set();
  const lockup = {
    closest: () => hero,
    classList: { add: name => classes.add(name), remove: name => classes.delete(name) },
  };
  const player = {
    parentElement: lockup, querySelector: selector => ({ video, button })[selector],
    remove() { this.removed = true; },
  };
  const document = Object.assign(new EventTarget(), { currentScript: { parentElement: player }, hidden: false });
  let setView;
  vm.runInNewContext(source, {
    document, CSS: { supports: () => true }, matchMedia: () => preference,
    window: { IntersectionObserver: true },
    MutationObserver: class {
      constructor(callback) { this.callback = callback; }
      observe(target) { target.changed = this.callback; }
    },
    IntersectionObserver: class {
      constructor(callback) { setView = isIntersecting => callback([{ isIntersecting }]); }
      observe() {}
    },
  });
  return { hero, preference, button, video, classes, player, document, setView };
}

test("로고는 무음 재생하고 탭이나 화면을 벗어나도 사용자가 선택한 일시정지를 유지한다", () => {
  const { video, button, document, setView } = setup();
  assert.equal(video.muted, true);
  assert.equal(video.paused, false);
  assert.equal(button.hidden, false);
  assert.match(button["aria-label"], /일시정지/);
  document.hidden = true;
  emit(document, "visibilitychange");
  assert.equal(video.paused, true);
  document.hidden = false;
  emit(document, "visibilitychange");
  assert.equal(video.paused, false);
  setView(false);
  assert.equal(video.paused, true);
  setView(true);
  assert.equal(video.paused, false);
  emit(button, "click");
  assert.match(button["aria-label"], /재생/);
  setView(false);
  setView(true);
  assert.equal(video.paused, true);
  emit(button, "click");
  assert.equal(video.paused, false);
});

test("동작 줄이기를 켜면 자동 재생을 막고 재생 중에는 첫 프레임으로 돌아간다", () => {
  const { preference, video, button } = setup({ reduced: true });
  assert.equal(video.paused, true);
  emit(button, "click");
  assert.equal(video.paused, false);
  emit(button, "click");
  preference.matches = false;
  emit(preference, "change");
  assert.equal(video.paused, false);
  preference.matches = true;
  emit(preference, "change");
  assert.equal(video.paused, true);
  assert.equal(video.currentTime, 0);
});

test("보고서 전환 시 로고를 멈추고 이미 숨겨진 첫 화면에서도 재생하지 않는다", () => {
  const { hero, video, setView } = setup();
  hero.hidden = true;
  hero.changed();
  assert.equal(video.paused, true);
  setView(true);
  assert.equal(video.paused, true);
  assert.equal(setup({ hidden: true }).video.paused, true);
});

test("MP4 미지원 또는 디코딩 오류 시 영상만 제거하고 정적 BI를 유지한다", () => {
  const unsupported = setup({ codec: "" });
  assert.equal(unsupported.player.removed, true);
  assert.equal(unsupported.video.paused, true);
  const { video, player, classes } = setup();
  assert.ok(classes.has("has-film"));
  emit(video, "error");
  assert.equal(player.removed, true);
  assert.ok(!classes.has("has-film"));
});
