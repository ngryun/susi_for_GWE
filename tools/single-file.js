#!/usr/bin/env node

const fs = require("fs");
const path = require("path");
const { createHash } = require("node:crypto");

const ROOT = path.resolve(__dirname, "..");
const INDEX_PATH = path.join(ROOT, "index.html");
const VERSION_PATH = path.join(ROOT, "version.json");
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
  VERSION_TOKEN, LABEL_TOKEN, UPDATED_TOKEN, KST_TOKEN, STYLE_TOKEN, APP_TOKEN, MOTION_TOKEN,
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
    .replace(/(<meta name="susi-version" content=")[a-f0-9]{16}(")/, `$1${VERSION_TOKEN}$2`)
    .replace(/(<strong id="release-version">)[a-f0-9]{8}(<\/strong>)/, `$1${LABEL_TOKEN}$2`)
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

function releaseTime(version) {
  // 같은 소스로 다시 빌드하거나 다른 시간대에서 검사할 때는 최초 빌드 시각을 유지한다.
  if (fs.existsSync(VERSION_PATH)) {
    let previous;
    try {
      previous = JSON.parse(readUtf8(VERSION_PATH));
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
    }
    const stamp = previous?.updatedAt;
    if (previous?.version === version && Number.isFinite(Date.parse(stamp)) &&
        new Date(stamp).toISOString() === stamp) return stamp;
  }
  return new Date().toISOString();
}

function formatKoreanTime(updatedAt) {
  const parts = new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul", hourCycle: "h23",
    year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
  }).formatToParts(new Date(updatedAt));
  const { year, month, day, hour, minute } = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${year}.${month}.${day} ${hour}:${minute}`;
}

function renderRelease() {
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
  for (const asset of BRAND_MEDIA) {
    const data = fs.readFileSync(path.join(LOGO_DIR, asset.file)).toString("base64");
    built = replaceToken(built, asset.token, `data:${asset.type};base64,${data}`);
  }
  for (const vendor of VENDOR_SCRIPTS) {
    const vendorContent = makeInlineScriptHtmlSafe(readUtf8(vendor.path).trimEnd());
    assertInlineScriptIsHtmlSafe(vendorContent, vendor.path);
    built = replaceToken(built, vendor.token, vendorContent);
  }
  // 자동 생성되는 버전과 날짜를 제외한 페이지 내용으로 버전을 결정한다.
  const version = createHash("sha256").update(built).digest("hex").slice(0, 16);
  const updatedAt = releaseTime(version);
  let html = replaceToken(built, VERSION_TOKEN, version);
  html = replaceToken(html, LABEL_TOKEN, version.slice(0, 8));
  html = replaceToken(html, UPDATED_TOKEN, updatedAt);
  html = replaceToken(html, KST_TOKEN, formatKoreanTime(updatedAt));
  assertNoInlineTokens(html, "index.html");
  return { html, manifest: JSON.stringify({ version, updatedAt }) + "\n" };
}

function build() {
  const { html, manifest } = renderRelease();
  writeUtf8(INDEX_PATH, html);
  writeUtf8(VERSION_PATH, manifest);
  console.log("index.html과 version.json을 생성했습니다.");
}

function check() {
  const { html, manifest } = renderRelease();
  for (const [file, expected] of [[INDEX_PATH, html], [VERSION_PATH, manifest]]) {
    if (!fs.existsSync(file) || readUtf8(file) !== expected) {
      throw new Error(`${path.basename(file)}이 소스와 일치하지 않습니다. npm run build를 실행하세요.`);
    }
  }
  console.log("index.html과 version.json이 소스와 일치합니다.");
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
