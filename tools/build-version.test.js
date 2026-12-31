const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { createHash } = require("node:crypto");

function readNote(markup) {
  const text = markup.trim().replace(/<\/?strong>/g, "**");
  assert.ok(text, "요약과 개선 목적, 사용 방법은 비어 있을 수 없습니다.");
  assert.doesNotMatch(text, /[<>]/, "강조 표시 외의 태그는 텍스트로 표시해야 합니다.");
  return text.replaceAll("&lt;", "<").replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"').replaceAll("&#39;", "'").replaceAll("&amp;", "&");
}

function verifyHistory(filename, html, manifest) {
  const history = JSON.parse(fs.readFileSync(filename, "utf8"));
  assert.match(history.version, /^[0-9a-f]{16}$/);
  assert.equal(history.version, manifest.version);
  assert.ok(Object.keys(history.areas).length > 0);
  const list = html.match(/<ol id="release-list"[^>]*>([\s\S]*?)<\/ol>/)?.[1];
  assert.ok(list, "업데이트 내역이 없습니다.");
  const entries = [...list.matchAll(/<h3>(v\d+\.\d+)<\/h3>\s*<time datetime="([^"]+)">([^<]+)<\/time>\s*<\/div>\s*<ul>([\s\S]*?)<\/ul>/g)];
  assert.equal(entries.length, history.entries.length);
  assert.equal(entries[0]?.[1], manifest.displayVersion);
  assert.equal(entries[0][2], new Date(Date.parse(manifest.updatedAt) + 9 * 3600000).toISOString().slice(0, 10));
  entries.forEach(([, displayVersion, date, shown, items], index) => {
    assert.match(date, /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(shown, date.replaceAll("-", "."));
    const changes = [], guides = [];
    for (const [, item] of items.matchAll(/<li>([\s\S]*?)<\/li>/g)) {
      const details = item.trim().match(/^<details class="release-guide"( open)?>\s*<summary>([\s\S]*?)<\/summary>\s*<dl>([\s\S]*?)<\/dl>\s*<\/details>$/);
      assert.ok(details, item);
      assert.equal(Boolean(details[1]), index === 0, "최신 버전의 안내만 펼쳐져야 합니다.");
      const fields = details[3].trim().match(/^<dt>개선 목적<\/dt>\s*<dd>([\s\S]*?)<\/dd>\s*<dt>사용 방법<\/dt>\s*<dd>([\s\S]*?)<\/dd>$/);
      assert.ok(fields, details[3]);
      changes.push(readNote(details[2]));
      guides.push({ purpose: readNote(fields[1]), usage: readNote(fields[2]) });
    }
    assert.ok(changes.length);
    assert.deepEqual(history.entries[index], { displayVersion, date, changes, guides });
  });
  return history;
}

test("배포된 업데이트 내역은 v1.3부터 v1.0까지의 기록과 안내를 보존하며 최신순으로 이어진다", () => {
  const html = fs.readFileSync(path.join(__dirname, "../index.html"), "utf8");
  const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, "../version.json"), "utf8"));
  const { entries } = verifyHistory(path.join(__dirname, "../release-history.json"), html, manifest);
  const labels = entries.map((entry) => entry.displayVersion);
  assert.deepEqual(labels.slice(-4), ["v1.3", "v1.2", "v1.1", "v1.0"]);
  assert.deepEqual(entries.slice(-3).map(e => e.changes.length), [1, 2, 4]);
  labels.forEach((label, index) => assert.equal(label, `v1.${labels.length - index - 1}`));
});

function setup(t) {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "susi-build-"));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const env = { ...process.env, TZ: "UTC" };
  for (const key of Object.keys(env)) if (key.startsWith("GIT_")) delete env[key];
  const file = (name) => path.join(cwd, name);
  for (const name of [
    "package.json", "tools/single-file.js", "tools/release-history.js", "tools/release-guides.js",
    "src/index.template.html", "src/styles.css", "src/app.js",
    "src/brand-motion.js", "src/vendor/xlsx.full.min.js", "src/vendor/plotly.min.js",
    "logo_img/BI_가로조합.png", "logo_img/BI_motion_poster.png", "logo_img/BI_motion.mp4",
  ]) {
    fs.mkdirSync(path.dirname(file(name)), { recursive: true });
    fs.copyFileSync(path.join(__dirname, "..", name), file(name));
  }

  function run(command, expectedStatus = 0, ...args) {
    const result = spawnSync(process.execPath, ["tools/single-file.js", command, ...args], {
      cwd, encoding: "utf8", env,
    });
    assert.ifError(result.error);
    assert.equal(result.status, expectedStatus, [command, result.stdout, result.stderr].join("\n"));
  }

  function npm(command, ...args) {
    const result = spawnSync("npm", ["run", command, ...args], { cwd, env, encoding: "utf8" });
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stdout + result.stderr);
  }

  function readBuild(expectedLabel) {
    const json = fs.readFileSync(file("version.json"), "utf8");
    const manifest = JSON.parse(json);
    assert.match(manifest.version, /^[0-9a-f]{16}$/);
    assert.equal(manifest.displayVersion, expectedLabel);
    assert.equal(typeof manifest.updatedAt, "string", "version.json에 updatedAt이 필요합니다.");
    const date = new Date(manifest.updatedAt);
    assert.equal(manifest.updatedAt, date.toISOString());
    const koreaTime = new Date(date.getTime() + 9 * 3600000).toISOString()
      .slice(0, 16).replaceAll("-", ".").replace("T", " ");
    const html = fs.readFileSync(file("index.html"), "utf8");
    const tags = html.match(/<meta name="susi-version"[^>]*>/g);
    assert.deepEqual(tags, [`<meta name="susi-version" content="${manifest.version}" />`]);
    const footer = html.match(/<footer\b[^>]*>([\s\S]*?)<\/footer>/)?.[1] || "";
    assert.ok(footer.includes(`<strong id="release-version">${expectedLabel}</strong>`), footer);
    assert.ok(footer.includes(`<time datetime="${manifest.updatedAt}">${koreaTime}</time>`), footer);
    const history = verifyHistory(file("release-history.json"), html, manifest);
    run("check");
    return { html, json, history, ...manifest };
  }
  function build(expectedLabel, note) {
    run("build", 0, ...(note ? ["--note", note] : []));
    return readBuild(expectedLabel);
  }
  return { file, run, build, readBuild, npm, env };
}

test("같은 소스는 버전과 한국 시각을 유지하고 변경 시 v1.0에서 v1.1로 올라간다", (t) => {
  const { file, run, build } = setup(t);
  const first = build("v1.0");
  assert.equal(build("v1.0").json, first.json);
  fs.appendFileSync(file("src/styles.css"), "\nbody { --version-test: 1; }\n");
  run("check", 1);
  const second = build("v1.1");
  assert.notEqual(second.version, first.version);
  assert.match(second.history.entries[0].changes.join(" "), /화면/);
  assert.deepEqual(second.history.entries.slice(1), first.history.entries);

  fs.writeFileSync(file("version.json"), second.json.replace(second.version, first.version));
  run("check", 1);
  fs.writeFileSync(file("version.json"), second.json.replace(second.displayVersion, first.displayVersion));
  run("check", 1);
  const wrongDate = new Date(Date.parse(second.updatedAt) - 86400000).toISOString();
  fs.writeFileSync(file("version.json"), second.json.replace(second.updatedAt, wrongDate));
  run("check", 1);
  fs.writeFileSync(file("version.json"), second.json);
  run("extract");
  const rebuilt = build("v1.1");
  assert.equal(rebuilt.json, second.json);
  assert.deepEqual(rebuilt.history, second.history);
  assert.ok(rebuilt.html === second.html, "extract 후 재빌드한 HTML이 달라졌습니다.");
});

test("표시 문구 변경과 여러 기능 수정을 구별하고 읽어들인 코드 원문은 공개하지 않는다", (t) => {
  const { file, build } = setup(t);
  const first = build("v1.0");
  const template = file("src/index.template.html");
  const original = fs.readFileSync(template, "utf8");
  fs.writeFileSync(template, original.replace('id="generate-btn">보고서 생성', 'id="generate-btn">분석 시작'));
  const second = build("v1.1");
  assert.match(second.history.entries[0].changes.join(" "), /보고서 생성.*분석 시작/);
  assert.equal(second.history.entries[0].changes.length, 1);
  assert.match(second.history.entries[0].guides[0].usage, /분석 시작/);
  assert.deepEqual(second.history.entries[1], first.history.entries[0]);
  const app = file("src/app.js");
  const code = fs.readFileSync(app, "utf8").replace(/function filterStudentTrendRows[^\n]*/, "$&\n      // test-only-content");
  fs.writeFileSync(app, code);
  fs.appendFileSync(file("src/brand-motion.js"), "\n// motion revision\n");
  const third = build("v1.2");
  const changes = third.history.entries[0].changes.join(" ");
  assert.match(changes, /지원경향조회/);
  assert.match(changes, /강원교육/);
  assert.doesNotMatch(changes, /test-only-content|motion revision|분석 시작|엑셀/);
  const entry = third.history.entries[0];
  const trend = entry.guides[entry.changes.findIndex(text => text.includes("지원경향조회"))];
  const logo = entry.guides[entry.changes.findIndex(text => text.includes("강원교육"))];
  assert.notEqual(trend.purpose, logo.purpose);
  assert.notEqual(trend.usage, logo.usage);
  assert.match(trend.usage, /지원경향조회|검색|필터/);
  assert.match(logo.usage, /강원교육|로고|심볼/);
  assert.doesNotMatch(JSON.stringify(entry.guides), /test-only-content|motion revision/);
  assert.deepEqual(third.history.entries.slice(1), second.history.entries);
});

test("직접 적은 요약은 안전한 텍스트로 저장되고 추출과 재빌드 후에도 유지된다", (t) => {
  const { file, run, build, npm } = setup(t);
  const first = build("v1.0");
  fs.appendFileSync(file("src/styles.css"), "\nbody { --note-test: 1; }\n");
  const note = "검색 <대학> & 학과 개선";
  const second = build("v1.1", note);
  assert.deepEqual(second.history.entries[0].changes, [note]);
  assert.deepEqual(second.history.entries.slice(1), first.history.entries);
  assert.ok(second.html.includes("검색 &lt;대학&gt; &amp; 학과 개선"));
  npm("extract");
  npm("check");
  assert.deepEqual(build("v1.1").history, second.history);
  const filename = file("release-history.json");
  fs.writeFileSync(filename, fs.readFileSync(filename, "utf8").replace(note, "다른 요약"));
  run("check", 1);
});

test("직접 입력한 요약과 안내에 강조 표시만 적용하고 재빌드해도 원문을 보존한다", (t) => {
  const { file, build, npm, readBuild } = setup(t);
  const first = build("v1.0");
  fs.appendFileSync(file("src/styles.css"), "\nbody { --guide-test: 1; }\n");
  const note = "**학과** <검색> 개선";
  const purpose = "**대학** & <학과>를 함께 찾습니다.";
  const usage = "**조건별조회**에서 <간호>를 입력하세요.";
  npm("build", "--", "--note", note, "--purpose", purpose, "--usage", usage);
  const second = readBuild("v1.1");
  const [entry, ...older] = second.history.entries;
  assert.deepEqual(older, first.history.entries);
  assert.deepEqual(entry.changes, [note]);
  assert.deepEqual(entry.guides, [{ purpose, usage }]);
  assert.ok(second.html.includes("<strong>학과</strong> &lt;검색&gt; 개선"));
  assert.ok(second.html.includes("<strong>대학</strong> &amp; &lt;학과&gt;를 함께 찾습니다."));
  assert.ok(second.html.includes("<strong>조건별조회</strong>에서 &lt;간호&gt;를 입력하세요."));
  assert.deepEqual(build("v1.1").history, second.history);
});

test("v1.9 이후의 다음 버전은 v1.10이다", (t) => {
  const { file, build } = setup(t);
  const first = build("v1.0");
  fs.writeFileSync(file("version.json"), first.json.replace("v1.0", "v1.9"));
  fs.appendFileSync(file("src/styles.css"), "\nbody { --version-test: 10; }\n");
  build("v1.10");
});

test("한 커밋을 준비하며 여러 번 빌드해도 한 번만 증가하고 원래 소스로 돌아가면 번호도 복원된다", (t) => {
  if (spawnSync("git", ["--version"]).status !== 0) return t.skip("Git 미설치");
  const { file, build, env } = setup(t);
  function git(...args) {
    const result = spawnSync("git", [
      "-c", "user.name=Test", "-c", "user.email=test@example.test",
      "-c", "core.hooksPath=/dev/null", "-c", "commit.gpgSign=false", ...args,
    ], { cwd: file("."), encoding: "utf8", env });
    assert.equal(result.status, 0, result.stderr);
  }
  git("init", "-q");
  const original = build("v1.0");
  git("add", "version.json", "release-history.json");
  git("commit", "-q", "-m", "초기 버전 기록");
  const css = fs.readFileSync(file("src/styles.css"), "utf8");
  fs.appendFileSync(file("src/styles.css"), "\nbody { --preview: 1; }\n");
  const preview = build("v1.1");
  fs.appendFileSync(file("src/styles.css"), "\nbody { --preview: 2; }\n");
  const revised = build("v1.1", "화면 여백 조정");
  assert.notEqual(revised.version, preview.version);
  assert.deepEqual(revised.history.entries[0].changes, ["화면 여백 조정"]);
  assert.deepEqual(preview.history.entries.slice(1), original.history.entries);
  assert.deepEqual(revised.history.entries.slice(1), original.history.entries);
  fs.writeFileSync(file("src/styles.css"), css);
  const restored = build("v1.0");
  assert.equal(restored.json, original.json);
  assert.deepEqual(restored.history, original.history);
  fs.appendFileSync(file("src/styles.css"), "\nbody { --preview: 3; }\n");
  const published = build("v1.1");
  git("add", "version.json", "release-history.json");
  git("commit", "-q", "-m", "수정 버전 기록");
  assert.equal(build("v1.1").json, published.json);
  fs.writeFileSync(file("src/styles.css"), css);
  const next = build("v1.2");
  assert.notEqual(next.version, original.version);
  assert.deepEqual(next.history.entries.slice(1), published.history.entries);
});

test("이전 8자리 표기를 v1.0으로 바꾸면 자동 갱신용 버전도 달라진다", (t) => {
  const { file, build, run } = setup(t);
  const first = build("v1.0");
  // 동일한 페이지를 이전 빌드 방식으로 생성했을 때의 식별자를 구한다.
  const oldSource = first.html
    .replace(first.version, "{{INLINE_SITE_VERSION}}")
    .replace('id="release-version">v1.0', 'id="release-version">{{INLINE_VERSION_LABEL}}')
    .replace(/<time datetime="[^"]+">[^<]+<\/time>/, '<time datetime="{{INLINE_UPDATED_AT}}">{{INLINE_UPDATED_KST}}</time>');
  const version = createHash("sha256").update(oldSource).digest("hex").slice(0, 16);
  fs.writeFileSync(file("version.json"), JSON.stringify({ version, updatedAt: first.updatedAt }) + "\n");
  fs.writeFileSync(file("index.html"), first.html.replace(first.version, version)
    .replace('id="release-version">v1.0', `id="release-version">${version.slice(0, 8)}`));
  run("extract");
  const migrated = build("v1.0");
  assert.notEqual(migrated.version, version);
  assert.equal(build("v1.0").json, migrated.json);
});
