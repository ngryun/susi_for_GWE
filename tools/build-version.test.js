const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

test("하단 버전과 한국 시각은 version.json과 일치하고 같은 소스를 다시 빌드해도 유지된다", (t) => {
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
    const result = spawnSync(process.execPath, ["tools/single-file.js", command], {
      cwd, encoding: "utf8", env: { ...process.env, TZ: "UTC" },
    });
    assert.ifError(result.error);
    assert.equal(result.status, expectedStatus, [command, result.stdout, result.stderr].join("\n"));
  }

  function build() {
    run("build");
    const json = fs.readFileSync(file("version.json"), "utf8");
    const manifest = JSON.parse(json);
    assert.match(manifest.version, /^[0-9a-f]{16}$/);
    assert.equal(typeof manifest.updatedAt, "string", "version.json에 updatedAt이 필요합니다.");
    const date = new Date(manifest.updatedAt);
    assert.equal(manifest.updatedAt, date.toISOString());
    const koreaTime = new Date(date.getTime() + 9 * 3600000).toISOString()
      .slice(0, 16).replaceAll("-", ".").replace("T", " ");
    const html = fs.readFileSync(file("index.html"), "utf8");
    const tags = html.match(/<meta name="susi-version"[^>]*>/g);
    assert.deepEqual(tags, [`<meta name="susi-version" content="${manifest.version}" />`]);
    const footer = html.match(/<footer\b[^>]*>([\s\S]*?)<\/footer>/)?.[1] || "";
    assert.match(footer.replace(/<[^>]+>/g, ""), new RegExp(`${manifest.version.slice(0, 8)}(?![a-f0-9])`));
    assert.ok(footer.includes(`<time datetime="${manifest.updatedAt}">${koreaTime}</time>`), footer);
    run("check");
    return { html, json, ...manifest };
  }

  const first = build();
  assert.equal(build().updatedAt, first.updatedAt);
  fs.appendFileSync(file("src/styles.css"), "\nbody { --version-test: 1; }\n");
  run("check", 1);
  const second = build();
  assert.notEqual(second.version, first.version);

  fs.writeFileSync(file("version.json"), second.json.replace(second.version, first.version));
  run("check", 1);
  const wrongDate = new Date(Date.parse(second.updatedAt) - 86400000).toISOString();
  fs.writeFileSync(file("version.json"), second.json.replace(second.updatedAt, wrongDate));
  run("check", 1);
  fs.writeFileSync(file("version.json"), second.json);
  run("extract");
  const rebuilt = build();
  assert.equal(rebuilt.json, second.json);
  assert.ok(rebuilt.html === second.html, "extract 후 재빌드한 HTML이 달라졌습니다.");
});
