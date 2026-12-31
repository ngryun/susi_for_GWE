"use strict";
const { createHash } = require("node:crypto");
const { guideFor, buttonGuide, includePastGuides } = require("./release-guides");

// 바뀐 코드나 데이터 자체를 공개하지 않고 이용자가 알아볼 수 있는 기능 이름만 기록한다.
const sections = [
  ["history", /release|siteversion/i, "버전 확인 및 업데이트 내역 표시를 수정했습니다."],
  ["brand", /brand|logo/i, "강원교육 로고 표시와 재생 방식을 조정했습니다."],
  ["landing", /landing-hero|upload-panel|generate-progress/i, "첫 화면과 엑셀 업로드 화면을 조정했습니다."],
  ["sharing", /shared|protected|exportpayload|anonymiz|preloaded/i, "보고서 저장 및 공유 기능을 수정했습니다."],
  ["download", /export|download/i, "표와 차트의 내려받기 기능을 수정했습니다."],
  ["upload", /excel|upload|generate|sheet|headercolumn|headerrow/i, "엑셀 파일 불러오기와 보고서 생성 기능을 수정했습니다."],
  ["trendFilter", /trendfilter|matchestrend|filterstudenttrend|trend-filter/i, "지원경향조회의 검색·필터 기능을 수정했습니다."],
  ["trend", /studenttrend|trend[-_]|trendrow|trendpage/i, "지원경향조회의 학생별 지원 현황 표시를 조정했습니다."],
  ["subject", /subjectgrade|subject-grade|csat/i, "학생별 교과 성적과 수능 정보 처리를 수정했습니다."],
  ["condition", /finder|condition|candidate|matchessearch|combo|region/i, "조건별조회의 대학·학과·전형 검색과 필터를 수정했습니다."],
  ["year", /year|locationfilter|globalfilter/i, "학년도별 비교 및 공통 필터를 수정했습니다."],
  ["detail", /detail|pagination/i, "상세 조회 화면을 조정했습니다."],
  ["grade", /gradeband|grade-band|apptypeband/i, "등급대별 분석 기능을 수정했습니다."],
  ["university", /univ|department|dept-|subtype/i, "대학·학과·전형별 분석을 수정했습니다."],
  ["plot", /plot|chart|histogram/i, "통계 그래프 표시를 조정했습니다."],
  ["stats", /stats|percentile|stddev|^mean$/i, "통계 지표 처리를 수정했습니다."],
  ["style", null, "화면 구성과 디자인을 조정했습니다."],
  ["app", null, "분석 프로그램의 동작을 수정했습니다."],
];

const staticButton = /<button\b[^>]*?\sid="([\w-]+)"[^>]*>\s*([^<>{}$\n]{1,48}?)\s*<\/button>/g;

function fingerprints({ template, app, styles, motion, assets, vendors }) {
  const groups = new Map();
  function add(key, value) {
    if (!groups.has(key)) groups.set(key, createHash("sha256"));
    groups.get(key).update(value).update("\0");
  }
  function area(name, fallback) {
    return sections.find(([, pattern]) => pattern?.test(name))?.[0] || fallback;
  }
  // 버튼 이름만 바뀌면 해당 기능도 바뀌었다는 설명이 중복되지 않게 한다.
  const maskLabel = (match, id, text) => /[가-힣]/.test(text) ? match.slice(0, match.indexOf(">") + 1) + "</button>" : match;
  app = app.replace(staticButton, maskLabel);
  template = template.replace(staticButton, maskLabel);
  for (const chunk of app.split(/(?=^\t?    (?:async )?function \w+\()/m)) {
    const name = chunk.match(/^\s*(?:async )?function (\w+)/)?.[1] || "";
    add(area(name, "app"), chunk.trim());
  }
  add("style", styles);
  for (const part of template.split(/(?=^  <(?:section|header|footer|dialog|div)\b)/m)) {
    const tag = part.match(/<[^>]+>/)?.[0] || "";
    add(area(tag, "style"), part.trim());
  }
  add("brand", motion);
  for (const value of assets) add("brand", value);
  add("upload", vendors.xlsx);
  add("plot", vendors.plotly);
  return Object.fromEntries([...groups].map(([key, hash]) => [key, hash.digest("hex").slice(0, 16)]));
}

// 정적인 버튼 문구만 비교한다. 실행 중 입력한 값이나 엑셀 자료는 빌드에서 읽지 않는다.
function buttonLabels(template, app) {
  return Object.fromEntries([...template.concat("\n", app).matchAll(staticButton)]
    .filter(([, , text]) => /[가-힣]/.test(text))
    .map(([, id, text]) => [id, text.replace(/\\u([0-9a-f]{4})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))]));
}

function automaticNotes(base, after, buttons) {
  const notes = new Map();
  function add(text, key) {
    notes.set(text, guideFor(key, buttons));
  }
  if (!base) {
    add("프로그램의 첫 버전을 배포했습니다.", "upload");
    return notes;
  }
  const before = base.areas;
  if (!before) {
    add("새 버전이 나올 때마다 업데이트 날짜와 변경된 기능이 이 목록에 자동으로 추가됩니다.", "autoHistory");
    return notes;
  }
  if (base.buttons) {
    for (const [id, text] of Object.entries(buttons)) {
      const old = base.buttons[id];
      if (old === text || (!old && Object.values(base.buttons).includes(text))) continue;
      const change = old ? `버튼 이름 변경 · ‘${old}’ → ‘${text}’` : `‘${text}’ 버튼을 추가했습니다.`;
      notes.set(change, buttonGuide(id, old, buttons));
    }
  }
  const changed = sections.filter(([key]) => before[key] !== after[key]);
  const addingGuides = !base.entries[0]?.guides && before.history !== after.history;
  for (const [key, , description] of changed) {
    if (notes.size && key === "app") continue;
    if (addingGuides && key === "style") continue;
    if (addingGuides && key === "history") {
      add("변경 사항마다 **개선 목적**과 **사용 방법**을 자동으로 기록합니다.", "guides");
    } else {
      add(description, key);
    }
  }
  if (!notes.size) add("프로그램의 내부 구성을 정리했습니다.", "app");
  return notes;
}

function makeHistory({ release, date, areas, buttons, committed, local, note, purpose, usage }) {
  const base = committed ?? local;
  const { version, displayVersion } = release;
  // 확정된 기록은 유지하고, 같은 커밋을 준비하는 동안에는 맨 위 한 항목만 갱신한다.
  const saved = committed?.version === version ? committed : local?.version === version ? local : null;
  const previous = (base?.entries || []).filter(e => e.displayVersion !== displayVersion)
    .map(entry => includePastGuides(entry, base.buttons || buttons));
  let entry = saved?.entries[0];
  if (!entry?.guides || entry.displayVersion !== displayVersion) {
    const notes = automaticNotes(base, areas, buttons);
    entry = { displayVersion, date, changes: [...notes.keys()], guides: [...notes.values()] };
  }
  if ((note || purpose || usage) && !committed?.entries.some(e => e.displayVersion === displayVersion)) {
    const combine = key => [...new Set(entry.guides.map(guide => guide[key]))].join(" ");
    const guide = { purpose: purpose || combine("purpose"), usage: usage || combine("usage") };
    entry = { ...entry, changes: [note || entry.changes.join(" ")], guides: [guide] };
  }
  return { version, areas, buttons, entries: [entry, ...previous] };
}

function escapeNote(value) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
}

function renderHistory(history) {
  return history.entries.map(({ displayVersion, date, changes, guides }, index) => {
    if (!/^v\d+\.\d+$/.test(displayVersion) || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
        !Array.isArray(changes) || !changes.length || changes.some(s => typeof s !== "string" || !s.trim()) ||
        !Array.isArray(guides) || guides.length !== changes.length ||
        guides.some(g => [g?.purpose, g?.usage].some(s => typeof s !== "string" || !s.trim()))) {
      throw new Error("release-history.json에서 업데이트 내역을 확인하세요.");
    }
    return [
      "        <li>",
      '          <div class="release-meta">',
      "            <h3>" + displayVersion + "</h3>",
      '            <time datetime="' + date + '">' + date.replaceAll("-", ".") + "</time>",
      "          </div>",
      "          <ul>",
      ...changes.flatMap((line, i) => [
        `            <li><details class="release-guide"${index === 0 ? " open" : ""}>`,
        `              <summary>${escapeNote(line)}</summary>`,
        "              <dl>",
        `                <dt>개선 목적</dt><dd>${escapeNote(guides[i].purpose)}</dd>`,
        `                <dt>사용 방법</dt><dd>${escapeNote(guides[i].usage)}</dd>`,
        "              </dl>",
        "            </details></li>",
      ]),
      "          </ul>",
      "        </li>",
    ].join("\n");
  }).join("\n");
}

module.exports = { fingerprints, buttonLabels, makeHistory, renderHistory };
