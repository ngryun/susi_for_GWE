const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

test("빌드 버전은 HTML과 일치하고 소스 변경만 반영하며 추출 후 재빌드해도 유지된다", (t) => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "susi-build-"));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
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
    const result = spawnSync(process.execPath, ["tools/single-file.js", command], { cwd, encoding: "utf8" });
    assert.ifError(result.error);
    assert.equal(result.status, expectedStatus, [command, result.stdout, result.stderr].join("\n"));
  }

  function build() {
    run("build");
    const json = fs.readFileSync(file("version.json"), "utf8");
    const manifest = JSON.parse(json);
    assert.match(manifest.version, /^[0-9a-f]{16}$/);
    const html = fs.readFileSync(file("index.html"), "utf8");
    const tags = html.match(/<meta name="susi-version"[^>]*>/g);
    assert.deepEqual(tags, [`<meta name="susi-version" content="${manifest.version}" />`]);
    run("check");
    return { html, json, version: manifest.version };
  }

  const first = build();
  fs.appendFileSync(file("src/styles.css"), "\nbody { --version-test: 1; }\n");
  run("check", 1);
  const second = build();
  assert.notEqual(second.version, first.version);

  fs.writeFileSync(file("version.json"), first.json);
  run("check", 1);
  fs.writeFileSync(file("version.json"), second.json);
  run("extract");
  const rebuilt = build();
  assert.equal(rebuilt.json, second.json);
  assert.ok(rebuilt.html === second.html, "extract 후 재빌드한 HTML이 달라졌습니다.");
});
