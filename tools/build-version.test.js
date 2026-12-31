const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { createHash } = require("node:crypto");

test("업데이트 내역은 배포 버전과 날짜가 일치하고 v1.0까지 최신순으로 빠짐없이 표시된다", () => {
  const html = fs.readFileSync(path.join(__dirname, "../index.html"), "utf8");
  const { displayVersion, updatedAt } = JSON.parse(fs.readFileSync(path.join(__dirname, "../version.json"), "utf8"));
  const history = html.match(/<ol id="release-list"[^>]*>([\s\S]*?)<\/ol>/)?.[1];
  assert.ok(history, "업데이트 내역이 없습니다.");
  const entries = [...history.matchAll(/<h3>(v\d+\.\d+)<\/h3>\s*<time datetime="([^"]+)">([^<]+)<\/time>\s*<\/div>\s*<ul>([\s\S]*?)<\/ul>/g)];
  assert.equal(entries[0]?.[1], displayVersion, "새 버전의 업데이트 내역을 맨 앞에 추가하세요.");
  assert.equal(entries[0][2], new Date(Date.parse(updatedAt) + 9 * 3600000).toISOString().slice(0, 10));
  entries.forEach(([, label, date, shown, changes], index) => {
    assert.equal(label, `v1.${entries.length - index - 1}`);
    assert.equal(shown, date.replaceAll("-", "."));
    assert.match(changes, /<li>\s*\S/);
  });
});

function setup(t) {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "susi-build-"));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const env = { ...process.env, TZ: "UTC" };
  for (const key of Object.keys(env)) if (key.startsWith("GIT_")) delete env[key];
  const file = (name) => path.join(cwd, name);
  for (const name of [
    "tools/single-file.js", "src/index.template.html", "src/styles.css", "src/app.js",
    "src/brand-motion.js", "src/vendor/xlsx.full.min.js", "src/vendor/plotly.min.js",
    "logo_img/BI_가로조합.png", "logo_img/BI_motion_poster.png", "logo_img/BI_motion.mp4",
  ]) {
    fs.mkdirSync(path.dirname(file(name)), { recursive: true });
    fs.copyFileSync(path.join(__dirname, "..", name), file(name));
  }

  function run(command, expectedStatus = 0) {
    const result = spawnSync(process.execPath, ["tools/single-file.js", command], {
      cwd, encoding: "utf8", env,
    });
    assert.ifError(result.error);
    assert.equal(result.status, expectedStatus, [command, result.stdout, result.stderr].join("\n"));
  }

  function build(expectedLabel) {
    run("build");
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
    run("check");
    return { html, json, ...manifest };
  }
  return { file, run, build, env };
}

test("같은 소스는 버전과 한국 시각을 유지하고 변경 시 v1.0에서 v1.1로 올라간다", (t) => {
  const { file, run, build } = setup(t);
  const first = build("v1.0");
  assert.equal(build("v1.0").json, first.json);
  fs.appendFileSync(file("src/styles.css"), "\nbody { --version-test: 1; }\n");
  run("check", 1);
  const second = build("v1.1");
  assert.notEqual(second.version, first.version);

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
  assert.ok(rebuilt.html === second.html, "extract 후 재빌드한 HTML이 달라졌습니다.");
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
  git("add", "version.json");
  git("commit", "-q", "-m", "초기 버전 기록");
  const css = fs.readFileSync(file("src/styles.css"), "utf8");
  fs.appendFileSync(file("src/styles.css"), "\nbody { --preview: 1; }\n");
  const preview = build("v1.1");
  fs.appendFileSync(file("src/styles.css"), "\nbody { --preview: 2; }\n");
  const revised = build("v1.1");
  assert.notEqual(revised.version, preview.version);
  fs.writeFileSync(file("src/styles.css"), css);
  assert.equal(build("v1.0").json, original.json);
  fs.appendFileSync(file("src/styles.css"), "\nbody { --preview: 3; }\n");
  const published = build("v1.1");
  git("commit", "-q", "-m", "수정 버전 기록", "--", "version.json");
  assert.equal(build("v1.1").json, published.json);
  fs.writeFileSync(file("src/styles.css"), css);
  assert.notEqual(build("v1.2").version, original.version);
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
