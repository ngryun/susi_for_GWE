const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const XLSX = require("../src/vendor/xlsx.full.min.js");

const source = fs.readFileSync(path.join(__dirname, "../src/app.js"), "utf8");
function createApp() {
  const element = { addEventListener() {} };
  const app = vm.createContext({
    window: element,
    document: {
      ...element,
      getElementById: () => element,
      querySelector: () => ({ dataset: { tab: "trend" } }),
    },
    FileReader: class {
      readAsArrayBuffer(file) { this.onload({ target: { result: file.bytes } }); }
    },
    requestAnimationFrame: (fn) => fn(),
    setTimeout, XLSX,
  });
  vm.runInContext(source, app);
  app.state = vm.runInContext("appState", app);
  return app;
}

function record(fields = {}) {
  return {
    academic_year: 2026, student_key: "Y2026::test", class_no: "1", all_subj_grade: 2.1,
    univ: "강원대학교", region: "강원", dept: "간호학과", apptype: "학생부교과",
    subtype: "지역인재", result: "불합격", ...fields,
  };
}

function workbook(rows) {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), "가상자료");
  return { name: "예시_2026.xlsx", bytes: XLSX.write(book, { type: "buffer", bookType: "xlsx" }) };
}

test("학교 양식은 반을 읽고 같은 학년·반·번호를 파일과 학년도별로 구분한다", async () => {
  const app = createApp();
  const row = [3, "01", 1, 2026, "가상대", "종합", "일반", "간호", "합격", 2.5];
  const file = workbook([
    ["학년", "반", "번호", "학년도", "대학명", "전형유형", "세부유형", "모집단위", "결과", "내등급(환산)"],
    [], row, row, row.map((v, i) => i === 3 ? 2025 : v),
  ]);
  const one = await app.parseExcel(file, null, 1);
  const two = await app.parseExcel(file, null, 2);
  const students = app.makeStudentTrendRows([...one.records, ...two.records]);
  assert.equal(students.length, 4);
  assert.equal(students.filter((r) => r.apps.length === 2).length, 2);
  assert.ok(students.every((r) => r.classLabel === "1반"));
});

test("통합본의 고유코드를 학급으로 표시하지 않는다", async () => {
  const app = createApp();
  const row = [];
  Object.assign(row, { 1: "code", 2: 2026, 9: "가상대", 11: "교과", 13: "일반", 15: "간호", 21: 2, 24: "합격" });
  const { records } = await app.parseExcel(workbook([["대학명 모집단위 전형유형 세부유형 결과"], [], [], row]), null, 2);
  assert.equal(records[0].student_key, "Y2026::code");
  assert.equal(records[0].class_no, "");
});

test("대학명·지역 검색은 띄어쓰기와 대소문자를 무시하고 지역 제한 후 최소 건수를 계산한다", () => {
  const app = createApp();
  const data = [record(), record(), record({ region: "서울" }), record({ univ: "테스트대" })];
  Object.assign(app.state.filters, { conditionRegionMode: "some", selectedRegions: ["강원"] });
  const entries = app.getCachedUnivFinderEntries(app.getFinderRecords(data));
  assert.equal(app.matchesSearch("ai 학", "AI 학부"), true);
  assert.equal(app.matchesSearch("간호".normalize("NFD"), "간 호학과"), true);
  assert.equal(app.getUnivFinderMatches(entries, "강원대 강원", 2)[0].total, 2);
  assert.equal(app.getUnivFinderMatches(entries, "서울", 0).length, 0);
  assert.equal(app.getUnivFinderMatches(entries, "", 3).length, 0);
  assert.equal(app.getCachedDeptFinderEntries(app.getFinderRecords(data))[0].total, 3);
  assert.equal(app.getCachedSubtypeFinderEntries(app.getFinderRecords(data))[0].total, 3);
});

test("대학명과 학과명을 함께 검색하면 동명 학과가 다른 대학으로 확장되지 않는다", () => {
  const app = createApp();
  const data = [record(), record({ univ: "서울대" }), record({ subtype: "일반" })];
  assert.equal(app.findDeptCandidates(data, "dept", "간호")[0].total, 3);
  const dept = app.findDeptCandidates(data, "dept", "간호 강원대");
  assert.equal(dept.length, 1);
  assert.equal(dept[0].mode, "univ");
  assert.equal(dept[0].total, 2);
  const types = app.getSubtypeFinderMatches(app.getCachedSubtypeFinderEntries(data), "교과 지역");
  const criteria = app.normalizeConditionCriteria({ deptKeys: [dept[0].key], subtypeKeys: [types[0].key] }, data);
  const selected = app.filterRecordsByConditionCriteria(data, criteria);
  assert.equal(selected.length, 1);
  assert.equal(selected[0], data[0]);
});

test("더 보기와 표시 결과 모두 추가의 범위가 같고 선택한 항목은 제외한다", () => {
  const app = createApp();
  const matches = Array.from({ length: 65 }, (_, key) => ({ key: String(key) }));
  const host = { querySelectorAll: () => [] };
  let added;
  const render = () => app.renderFinderResults(host, {}, {
    kind: "dept", label: "학과", matches, selectedKeys: new Set(["0"]),
    title: (item) => item.key, subtitle: () => "", add: (keys) => { added = keys; }, more: render,
  });
  const click = (attr) => host.onclick({ target: { closest: () => ({ hasAttribute: (name) => name === attr }) } });
  render();
  click("data-dept-add-all");
  assert.equal(added.length, 30);
  assert.equal(added[0], "1");
  click("data-finder-more");
  click("data-dept-add-all");
  assert.equal(added.length, 60);
  click("data-finder-more");
  click("data-dept-add-all");
  assert.equal(added.length, 64);
  assert.doesNotMatch(host.innerHTML, /data-finder-more/);
});

test("7번째 지원도 검색하고 모든 검색어가 한 지원에서 일치해야 한다", () => {
  const app = createApp();
  const data = Array.from({ length: 6 }, () => record({ univ: "테스트대", dept: "국어", subtype: "일반" }));
  const rows = app.makeStudentTrendRows([...data, record({ result: "충원합격" })]);
  const keyword = "간호 강원대 지역 교과";
  assert.equal(app.filterStudentTrendRows(rows, { keyword, outcome: "passed" }).length, 1);
  assert.equal(app.filterStudentTrendRows(rows, { keyword: "강원대 국어" }).length, 0);
  const html = app.buildStudentTrendCells(rows[0], keyword);
  assert.match(html, /is-match/);
  assert.ok(html.indexOf("강원대학교") < html.indexOf("테스트대"));
  assert.equal(rows[0].apps[0].univ, "테스트대");
  assert.equal(rows[0].apps.length, 7);
});

test("학급·등급대·합격 여부를 결합하고 같은 지원의 중복 합격은 한 번만 센다", () => {
  const app = createApp();
  const rows = app.makeStudentTrendRows([
    record({ result: "충원합격" }), record({ result: "합격" }),
    record({ student_key: "B", result: "합격" }), record({ student_key: "B", result: "충원합격", subtype: "일반" }),
    record({ student_key: "C", all_subj_grade: null, class_no: "2" }),
  ]);
  const selected = app.filterStudentTrendRows(rows, { classLabel: "1반", gradeBand: "2등급대", outcome: "multiple" });
  assert.equal(selected.length, 1);
  assert.equal(selected[0].key, "B");
  assert.equal(app.filterStudentTrendRows(rows, { gradeBand: "missing", outcome: "failed" })[0].key, "C");
  assert.equal(app.filterStudentTrendRows(rows, { classLabel: "2반", outcome: "passed" }).length, 0);
});

test("지원경향 현재 페이지 공유는 모든 쪽의 일치 학생과 그 지원만 익명화하고 전체 공유에는 필터를 적용하지 않는다", () => {
  const app = createApp();
  const records = Array.from({ length: 102 }, (_, i) => record({ student_key: "key" + i, class_no: i < 101 ? "1" : "2" }));
  records.push(record({ student_key: "key0", dept: "경영" }));
  app.state.data.reportRecords = records;
  const trend = app.state.trend;
  trend.filters = { classLabel: "1반", keyword: "강원대 간호" };
  trend.filteredRows = app.filterStudentTrendRows(app.makeStudentTrendRows(records), trend.filters);
  trend.page = 2;
  assert.equal(app.getStudentTrendPagination(trend.filteredRows.length).startIndex, 100);
  const shared = app.buildActivePageSharedExportContext();
  assert.equal(shared.records.length, 102);
  assert.equal(app.makeStudentTrendRows(shared.records).length, 101);
  assert.equal(shared.records.at(-1).dept, "경영");
  assert.equal(shared.records[0].student_key, shared.records.at(-1).student_key);
  assert.doesNotMatch(JSON.stringify(shared), /class_no|1반|강원대 간호|key0/);
  assert.doesNotMatch(JSON.stringify(app.packRecordsForShared(shared.records)), /class_no/);
  const full = app.buildFullSharedExportContext();
  assert.equal(full.records.length, 103);
  assert.doesNotMatch(JSON.stringify(full), /class_no|1반|강원대 간호|key0/);
  trend.filteredRows = [];
  assert.throws(() => app.buildActivePageSharedExportContext(), /학생이 없어/);
});

test("학생을 식별할 수 없는 지원은 합격 여부 필터와 학생 수에서 제외한다", () => {
  const app = createApp();
  const packed = app.packRecordsForShared([record({ student_unidentified: true, result: "합격" })]);
  const rows = app.makeStudentTrendRows(app.normalizeLoadedRecords(app.unpackSharedRecords(packed)));
  assert.equal(app.filterStudentTrendRows(rows, { outcome: "passed" }).length, 0);
  const html = app.buildStudentTrendToolbarHtml(app.getStudentTrendPagination(1), rows, 0);
  assert.match(html, /0명.*학생 미식별 1건 별도 표시/);
});
