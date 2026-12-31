#!/usr/bin/env node

const fs = require("fs");
const path = require("path");
const { spawnSync } = require("node:child_process");
const { parseArgs } = require("node:util");
const { createHash } = require("node:crypto");
const { fingerprints, buttonLabels, makeHistory, renderHistory } = require("./release-history");

const ROOT = path.resolve(__dirname, "..");
const INDEX_PATH = path.join(ROOT, "index.html");
const VERSION_PATH = path.join(ROOT, "version.json");
const HISTORY_PATH = path.join(ROOT, "release-history.json");
const SRC_DIR = path.join(ROOT, "src");
const TEMPLATE_PATH = path.join(SRC_DIR, "index.template.html");
const STYLE_PATH = path.join(SRC_DIR, "styles.css");
const APP_PATH = path.join(SRC_DIR, "app.js");
const VENDOR_DIR = path.join(SRC_DIR, "vendor");
const MOTION_PATH = path.join(SRC_DIR, "brand-motion.js");
const LOGO_DIR = path.join(ROOT, "logo_img");

const STYLE_TOKEN = "{{INLINE_STYLE}}";
const VERSION_TOKEN = "{{INLINE_SITE_VERSION}}";
const LABEL_TOKEN = "{{INLINE_VERSION_LABEL}}";
const HISTORY_TOKEN = "{{INLINE_RELEASE_HISTORY}}";
const UPDATED_TOKEN = "{{INLINE_UPDATED_AT}}";
const KST_TOKEN = "{{INLINE_UPDATED_KST}}";
const APP_TOKEN = "{{INLINE_APP_JS}}";
const MOTION_TOKEN = "{{INLINE_BRAND_JS}}";
const BRAND_MEDIA = [
  { token: "{{INLINE_BRAND_LOGO}}", file: "BI_가로조합.png", type: "image/png", pattern: /(<img\b[^>]*\bid="landing-brand-logo"[^>]*\bsrc=")[^"]*(")/ },
  { token: "{{INLINE_BRAND_POSTER}}", file: "BI_motion_poster.png", type: "image/png", pattern: /(<video\b[^>]*\bposter=")[^"]*(")/ },
  { token: "{{INLINE_BRAND_VIDEO}}", file: "BI_motion.mp4", type: "video/mp4", pattern: /(<video\b[^>]*\bsrc=")[^"]*(")/ },
];
const VENDOR_SCRIPTS = [
  { name: "xlsx", token: "{{INLINE_XLSX_JS}}", path: path.join(VENDOR_DIR, "xlsx.full.min.js") },
  { name: "plotly", token: "{{INLINE_PLOTLY_JS}}", path: path.join(VENDOR_DIR, "plotly.min.js") },
];
const ALL_INLINE_TOKENS = [
  VERSION_TOKEN, LABEL_TOKEN, HISTORY_TOKEN, UPDATED_TOKEN, KST_TOKEN, STYLE_TOKEN, APP_TOKEN, MOTION_TOKEN,
  ...BRAND_MEDIA.map((asset) => asset.token),
  ...VENDOR_SCRIPTS.map((vendor) => vendor.token),
];

function ensureDir(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true });
}

function readUtf8(filePath) {
  return fs.readFileSync(filePath, "utf8");
}

function replaceToken(content, token, replacement) {
  return content.replace(token, () => replacement);
}

function makeInlineScriptHtmlSafe(content) {
  return content.replace(/<\/(script|body|html)/gi, (_, tagName) => `<\\/${tagName}`);
}

function assertNoInlineTokens(content, label) {
  const leftovers = ALL_INLINE_TOKENS.filter((token) => content.includes(token));
  if (leftovers.length) {
    throw new Error(`${label}에 치환되지 않은 토큰이 남아 있습니다: ${leftovers.join(", ")}`);
  }
}

function assertInlineScriptIsHtmlSafe(content, label) {
  const unsafeMatch = content.match(/<\/(script|body|html)/i);
  if (unsafeMatch) {
    throw new Error(`${label}에 ${unsafeMatch[0]} 문자열이 있어 인라인 HTML을 깨뜨릴 수 있습니다.`);
  }
}

function writeUtf8(filePath, content) {
  ensureDir(path.dirname(filePath));
  fs.writeFileSync(filePath, content, "utf8");
}

function extract() {
  const html = readUtf8(INDEX_PATH);
  const styleMatch = html.match(/<style>\n([\s\S]*?)\n  <\/style>/);
  if (!styleMatch) {
    throw new Error("index.html에서 <style> 블록을 찾지 못했습니다.");
  }
  const appScriptMatch = html.match(/  <script>\n([\s\S]*?)\n  <\/script>\n<\/body>/);
  if (!appScriptMatch) {
    throw new Error("index.html에서 메인 인라인 <script> 블록을 찾지 못했습니다.");
  }

  const motionMatch = html.match(/<script data-brand-motion>\n([\s\S]*?)\n\s*<\/script>/);
  if (!motionMatch) {
    throw new Error("index.html에서 로고 재생 스크립트를 찾지 못했습니다.");
  }

  let template = html
    .replace(/(<ol id="release-list"[^>]*>)[\s\S]*?(<\/ol>)/, `$1\n${HISTORY_TOKEN}\n      $2`)
    .replace(/(<meta name="susi-version" content=")[a-f0-9]{16}(")/, `$1${VERSION_TOKEN}$2`)
    .replace(/(<strong id="release-version">)(?:v\d+\.\d+|[a-f0-9]{8})(<\/strong>)/, `$1${LABEL_TOKEN}$2`)
    .replace(/<time datetime="[^"]+">[^<]+<\/time>/, `<time datetime="${UPDATED_TOKEN}">${KST_TOKEN}</time>`)
    .replace(motionMatch[0], `<script data-brand-motion>\n${MOTION_TOKEN}\n        </script>`)
    .replace(styleMatch[0], `<style>\n${STYLE_TOKEN}\n  </style>`)
    .replace(appScriptMatch[0], `  <script>\n${APP_TOKEN}\n  </script>\n</body>`);
  for (const asset of BRAND_MEDIA) {
    template = template.replace(asset.pattern, `$1${asset.token}$2`);
  }
  for (const vendor of VENDOR_SCRIPTS) {
    const vendorScriptPattern = new RegExp(`  <script data-vendor="${vendor.name}">\\n[\\s\\S]*?\\n  <\\/script>`);
    template = template.replace(
      vendorScriptPattern,
      `  <script data-vendor="${vendor.name}">\n${vendor.token}\n  </script>`
    );
  }

  writeUtf8(TEMPLATE_PATH, template);
  writeUtf8(STYLE_PATH, styleMatch[1].trimEnd() + "\n");
  writeUtf8(APP_PATH, appScriptMatch[1].trimEnd() + "\n");
  writeUtf8(MOTION_PATH, motionMatch[1].trimEnd() + "\n");

  console.log("extract 완료:");
  console.log(" - src/index.template.html");
  console.log(" - src/styles.css");
  console.log(" - src/app.js");
  console.log(" - src/brand-motion.js");
}

function committedJson(file) {
  // 한 번의 업데이트를 준비하면서 여러 번 빌드해도 번호는 한 번만 올린다.
  if (!fs.existsSync(path.join(ROOT, ".git"))) return null;
  const result = spawnSync("git", ["show", "HEAD:" + path.basename(file)], { cwd: ROOT, encoding: "utf8" });
  return result.status === 0 ? JSON.parse(result.stdout) : null;
}

function localJson(file, committed) {
  let local = null;
  if (fs.existsSync(file)) {
    try {
      local = JSON.parse(readUtf8(file));
    } catch (error) {
      // 작업 중 버전 파일이 손상되어도 마지막 커밋으로 복원할 수 있다.
      if (!committed || !(error instanceof SyntaxError)) throw error;
    }
  }
  return local;
}

function releaseInfo(built) {
  const committed = committedJson(VERSION_PATH);
  const local = localJson(VERSION_PATH, committed);
  const base = committed ?? local;
  // 화면 번호를 내부 식별자에도 포함해 이전 화면으로 되돌린 경우에도 업데이트를 감지한다.
  const source = createHash("sha256").update(built);
  const idFor = (label) => source.copy().update(label).digest("hex").slice(0, 16);
  let displayVersion = "v1.0";
  if (base?.displayVersion != null) {
    const parts = typeof base.displayVersion === "string" && /^v(\d+)\.(\d+)$/.exec(base.displayVersion);
    if (!parts) throw new Error("version.json의 displayVersion 형식은 v1.0과 같아야 합니다.");
    displayVersion = base.version === idFor(base.displayVersion)
      ? base.displayVersion
      : `v${parts[1]}.${Number(parts[2]) + 1}`;
  }
  const version = idFor(displayVersion);
  const stamp = [base, local].find((entry) => entry?.version === version)?.updatedAt;
  const updatedAt = Number.isFinite(Date.parse(stamp)) && new Date(stamp).toISOString() === stamp
    ? stamp
    : new Date().toISOString();
  return { version, displayVersion, updatedAt };
}

function formatKoreanTime(updatedAt) {
  const parts = new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul", hourCycle: "h23",
    year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
  }).formatToParts(new Date(updatedAt));
  const { year, month, day, hour, minute } = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${year}.${month}.${day} ${hour}:${minute}`;
}

function renderRelease(overrides = {}) {
  const template = readUtf8(TEMPLATE_PATH);
  const styles = readUtf8(STYLE_PATH).trimEnd();
  const app = readUtf8(APP_PATH).trimEnd();
  const motion = readUtf8(MOTION_PATH).trimEnd();

  for (const token of ALL_INLINE_TOKENS) {
    if (!template.includes(token)) {
      throw new Error(`템플릿에 ${token} 토큰이 없습니다.`);
    }
  }

  let built = replaceToken(template, STYLE_TOKEN, styles);
  built = replaceToken(built, APP_TOKEN, makeInlineScriptHtmlSafe(app));
  built = replaceToken(built, MOTION_TOKEN, makeInlineScriptHtmlSafe(motion));
  const assets = [], vendors = {};
  for (const asset of BRAND_MEDIA) {
    const data = fs.readFileSync(path.join(LOGO_DIR, asset.file)).toString("base64");
    assets.push(data);
    built = replaceToken(built, asset.token, `data:${asset.type};base64,${data}`);
  }
  for (const vendor of VENDOR_SCRIPTS) {
    const vendorContent = makeInlineScriptHtmlSafe(readUtf8(vendor.path).trimEnd());
    vendors[vendor.name] = vendorContent;
    assertInlineScriptIsHtmlSafe(vendorContent, vendor.path);
    built = replaceToken(built, vendor.token, vendorContent);
  }
  // 내역을 추가하는 작업 자체가 다음 버전을 만들지 않도록 먼저 버전을 결정한다.
  const release = releaseInfo(built);
  const { version, displayVersion, updatedAt } = release;
  const koreaTime = formatKoreanTime(updatedAt);
  const committed = committedJson(HISTORY_PATH);
  const history = makeHistory({
    release, date: koreaTime.slice(0, 10).replaceAll(".", "-"), ...overrides,
    committed, local: localJson(HISTORY_PATH, committed),
    areas: fingerprints({ template, app, styles, motion, assets, vendors }),
    buttons: buttonLabels(template, app),
  });
  let html = replaceToken(built, VERSION_TOKEN, version);
  html = replaceToken(html, LABEL_TOKEN, displayVersion);
  html = replaceToken(html, UPDATED_TOKEN, updatedAt);
  html = replaceToken(html, KST_TOKEN, koreaTime);
  html = replaceToken(html, HISTORY_TOKEN, renderHistory(history));
  assertNoInlineTokens(html, "index.html");
  return [
    [INDEX_PATH, html],
    [VERSION_PATH, JSON.stringify(release) + "\n"],
    [HISTORY_PATH, JSON.stringify(history, null, 2) + "\n"],
  ];
}

function build() {
  const { values } = parseArgs({
    args: process.argv.slice(3),
    options: { note: { type: "string" }, purpose: { type: "string" }, usage: { type: "string" } },
  });
  for (const key of Object.keys(values)) {
    values[key] = values[key].trim();
    if (!values[key]) throw new Error(`--${key} 항목에 내용을 입력하세요.`);
  }
  for (const [file, content] of renderRelease(values)) writeUtf8(file, content);
  console.log("프로그램과 버전 정보, 업데이트 내역을 생성했습니다.");
}

function check() {
  for (const [file, expected] of renderRelease()) {
    if (!fs.existsSync(file) || readUtf8(file) !== expected) {
      throw new Error(`${path.basename(file)}이 소스와 일치하지 않습니다. npm run build를 실행하세요.`);
    }
  }
  console.log("프로그램과 버전 정보, 업데이트 내역이 일치합니다.");
}

function printUsage() {
  console.log("사용법:");
  console.log("  node tools/single-file.js extract");
  console.log("  node tools/single-file.js build");
  console.log("  node tools/single-file.js check");
}

const command = process.argv[2];

try {
  if (command === "extract") {
    extract();
  } else if (command === "build") {
    build();
  } else if (command === "check") {
    check();
  } else {
    printUsage();
    process.exitCode = command ? 1 : 0;
  }
} catch (error) {
  console.error(error && error.message ? error.message : error);
  process.exitCode = 1;
}
