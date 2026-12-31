"use strict";

// 개발자의 동기를 추정하지 않고, 이 기능으로 할 수 있는 일과 실제 조작 순서를 안내한다.
const workflows = {
  guides: [
    "변경된 기능이 언제 필요한지 파악하고 필요한 메뉴를 바로 찾을 수 있습니다.",
    "아래 **v1.0**에서 **조건별조회** 항목을 누르면 ‘강원대 간호’를 검색하는 순서가 펼쳐집니다.",
  ],
  history: [
    "지금 사용 중인 버전과 이전 버전에서 달라진 점을 비교할 수 있습니다.",
    "화면 하단의 **버전 번호**를 누르고 원하는 날짜의 변경 사항을 선택하세요.",
  ],
  autoHistory: [
    "프로그램을 다시 열 때 지난번 사용 이후 무엇이 바뀌었는지 확인할 수 있습니다.",
    "하단의 **버전 번호**를 누르세요. 맨 위에서 최신 변경 사항을 보고 아래로 내려 이전 기록과 비교하세요.",
  ],
  saved: [
    "보고서를 받은 사람도 인터넷 연결 없이 보고서 작성 당시의 기능을 확인할 수 있습니다.",
    "저장한 HTML 파일을 브라우저로 열고 보고서 맨 아래의 **버전 번호**를 누르세요.",
  ],
  update: [
    "공유 주소를 바꾸지 않고 새 버전을 이용할 수 있습니다.",
    "기존 주소로 접속해 하단의 **최신 버전** 표시와 업데이트 시각을 확인하세요. 분석 중인 화면은 자동으로 바뀌지 않습니다.",
  ],
  brand: [
    "화면에 집중할 때 로고의 움직임을 잠시 멈출 수 있습니다.",
    "첫 화면 상단의 **강원교육 심볼**을 누르세요. 한 번 더 누르면 다시 회전합니다.",
  ],
  upload: [
    "여러 해의 지원 결과를 한 보고서에서 비교할 수 있습니다.",
    "첫 화면의 **엑셀 업로드**에서 파일을 하나 이상 선택한 뒤 **{generate-btn}** 버튼을 누르세요.",
  ],
  sharing: [
    "분석 결과를 다른 사람도 브라우저에서 열어 볼 수 있는 파일로 저장합니다.",
    "보고서 상단의 **{export-shared-html-btn}**을 누르세요. 파일명을 확인하고 필요하면 열기 암호를 지정한 뒤 **전체 HTML 다운로드**를 선택하세요.",
  ],
  activePage: [
    "여러 분석 화면 중 지금 보고 있는 페이지만 따로 저장할 수 있습니다.",
    "저장하려는 화면을 열고 보고서 상단의 **{export-active-page-html-btn}**을 누른 뒤 **현재 페이지 다운로드**를 선택하세요.",
  ],
  download: [
    "상세 조회 결과를 엑셀에서 다시 정리할 수 있습니다.",
    "**상세 데이터** 창에서 원하는 결과를 고른 뒤 오른쪽 위의 **{detail-modal-export}**을 누르세요.",
  ],
  trendFilter: [
    "한 학급에서 특정 등급대의 합격 학생만 추려 상담 자료를 준비할 수 있습니다.",
    "**지원경향조회**에서 학급과 전교과등급을 고르고 **학생 합격 여부**에서 **1건 이상 합격**을 선택하세요. 학급은 반 정보가 있을 때만 표시됩니다.",
  ],
  trend: [
    "학생 한 명이 지원한 대학과 전형별 결과를 한꺼번에 살펴볼 수 있습니다.",
    "**지원경향조회**의 **학생별 지원 패턴**에서 학생 행을 눌러 전체 지원 목록을 여세요.",
  ],
  subject: [
    "지원 결과와 교과별 성적을 한 학생 단위로 비교할 수 있습니다.",
    "**지원경향조회**에서 학생을 누르고 **교과별 내신 성적**을 확인하세요. 성적 정보가 포함된 엑셀 파일이 필요합니다.",
  ],
  condition: [
    "학과명이 같아도 원하는 대학의 지원 결과만 골라 볼 수 있습니다.",
    "**조건별조회**의 **학과 검색**에 ‘강원대 간호’처럼 대학과 학과를 띄어 쓰세요. 결과를 추가하고 **{condition-finder-open-btn}**를 누르세요.",
  ],
  year: [
    "같은 대학이나 전형의 지원 추이를 학년도별로 비교할 수 있습니다.",
    "여러 해의 자료를 불러온 다음 **학년도**에서 두 해 이상을 고르고 **전체데이터요약**의 **연도별 비교**를 확인하세요.",
  ],
  detail: [
    "요약 수치에 포함된 개별 지원 기록을 찾을 수 있습니다.",
    "**상세 데이터** 창에서 **결과**를 고르세요. 선택 가능한 대학명이나 모집단위가 여러 개면 해당 필터로 범위를 더 좁히세요.",
  ],
  grade: [
    "충원합격을 포함했을 때 등급대별 합격률이 어떻게 달라지는지 비교할 수 있습니다.",
    "**전체데이터요약**의 **전교과 등급대별 지원 건수 및 합격률**에서 **충원 분리**와 **충원 합산**을 번갈아 선택하세요.",
  ],
  university: [
    "지원자가 많은 대학과 합격률이 높은 대학을 구분해 볼 수 있습니다.",
    "**전체데이터요약**의 **지원 상위 대학 TOP 20**에서 **지원건수순**과 **합격률순**을 번갈아 선택하세요.",
  ],
  plot: [
    "상담 자료나 발표에 사용할 그래프를 이미지로 저장할 수 있습니다.",
    "그래프 오른쪽 위의 **차트 내보내기**를 누른 뒤 **PNG 저장** 또는 **SVG 저장**을 선택하세요.",
  ],
  stats: [
    "전형별·지역별 집계와 그 수치에 포함된 지원 기록을 함께 확인할 수 있습니다.",
    "**전체데이터요약**에서 **전형별 현황** 또는 **지역별 현황**의 카드를 눌러 상세 내역을 확인하세요.",
  ],
  style: [
    "사용 중인 기기의 화면 크기에 맞는 배치로 내용을 읽을 수 있습니다.",
    "별도 설정 없이 적용됩니다. 작은 화면에서는 위아래로 스크롤해 아래쪽 항목을 확인하세요.",
  ],
  app: [
    "이번 변경은 특정 기능과 연결되지 않아 세부 목적을 자동으로 확인하지 못했습니다.",
    "기존 공유 주소로 접속해 하단의 버전 번호와 최종 업데이트 시각을 확인하세요.",
  ],
};

const actions = {
  "generate-btn": "upload",
  "export-shared-html-btn": "sharing",
  "export-active-page-html-btn": "activePage",
  "detail-modal-export": "download",
  "condition-finder-open-btn": "condition",
};

function guideFor(key, buttons) {
  const [purpose, steps] = workflows[key === "landing" ? "upload" : key] || workflows.app;
  const needs = [...steps.matchAll(/\{([\w-]+)\}/g)].map(m => m[1]);
  if (needs.some(id => !buttons[id])) return { purpose, usage: "이 버전에서 해당 버튼을 확인할 수 없습니다. 위의 변경 사항을 참고하세요." };
  return { purpose, usage: steps.replace(/\{([\w-]+)\}/g, (_, id) => buttons[id]) };
}

function buttonGuide(id, old, buttons) {
  const text = buttons[id];
  if (actions[id]) return guideFor(actions[id], buttons);
  if (old) return {
    purpose: "버튼 이름이 달라져도 이전에 쓰던 기능을 찾을 수 있습니다.",
    usage: `기존 ‘${old}’ 대신 **${text}** 버튼을 누르세요.`,
  };
  return {
    purpose: `새로 추가된 ‘${text}’ 기능을 화면에서 바로 실행할 수 있습니다.`,
    usage: `화면에서 **${text}** 버튼을 선택하세요.`,
  };
}

// 처음 안내를 도입할 때 기존 설명에만 보충한다. 이후에는 각 버전에 저장된 안내를 유지한다.
function includePastGuides(entry, buttons) {
  if (entry.guides) return entry;
  const guides = entry.changes.map(change => {
    for (const [word, key] of [
      ["조건별조회", "condition"], ["지원경향조회", "trendFilter"], ["강원교육", "brand"],
      ["새 버전을 자동", "update"], ["저장한 보고서", "saved"],
      ["목록에 자동", "autoHistory"], ["버전 번호", "history"],
    ]) {
      if (change.includes(word)) return guideFor(key, buttons);
    }
    return guideFor("app", buttons);
  });
  return { ...entry, guides };
}

module.exports = { guideFor, buttonGuide, includePastGuides };
