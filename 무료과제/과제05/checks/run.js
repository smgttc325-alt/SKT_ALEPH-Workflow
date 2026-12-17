// 과제 05 고정 검사 실행 페이지.
// fixed-checks.json 의 검사 10개를 차례로 돌린다. 일부만 돌리는 기능은 없다.
// 결과는 화면의 표에 보여 주고, 실행기(tools/run_checks.py)가 띄운 서버면 /__result 로도 보낸다.

const TIMEOUT_MS = 4000; // 검사 하나가 기다리는 최대 시간
const POLL_MS = 100;
const SETTLE_MS = 300; // 기대값이 보인 뒤 한 번 더 확인하기까지

const norm = (text) => (text || '').replace(/\s+/g, ' ').trim();
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function describeExpect(expect) {
  const parts = [];
  if (expect.summary_contains && expect.summary_contains.length) parts.push(`보임: ${expect.summary_contains.join(' / ')}`);
  if (expect.summary_absent && expect.summary_absent.length) parts.push(`안 보임: ${expect.summary_absent.join(' / ')}`);
  if (expect.page_contains && expect.page_contains.length) parts.push(`화면 전체에 보임: ${expect.page_contains.join(' / ')}`);
  return parts.join(' · ');
}

function look(iframe, expect) {
  let doc = null;
  try {
    doc = iframe.contentDocument;
  } catch {
    doc = null;
  }
  const summary = doc ? doc.getElementById('summary') : null;
  const summaryText = summary ? norm(summary.innerText) : null;
  const pageText = doc && doc.body ? norm(doc.body.innerText) : '';
  const missing = (expect.summary_contains || []).filter((s) => summaryText === null || !summaryText.includes(norm(s)));
  const unexpected = (expect.summary_absent || []).filter((s) => summaryText !== null && summaryText.includes(norm(s)));
  const pageMissing = (expect.page_contains || []).filter((s) => !pageText.includes(norm(s)));
  const pass = summaryText !== null && missing.length === 0 && unexpected.length === 0 && pageMissing.length === 0;
  return { pass, summaryText, missing, unexpected, pageMissing };
}

async function runOne(check, host) {
  const iframe = document.createElement('iframe');
  const records = `../checks/${check.input.file}`;
  iframe.src = `../app/index.html?records=${encodeURIComponent(records)}`;
  host.replaceChildren(iframe);
  const started = Date.now();
  let seen = look(iframe, check.expect);
  while (Date.now() - started < TIMEOUT_MS) {
    await sleep(POLL_MS);
    seen = look(iframe, check.expect);
    if (seen.pass) {
      await sleep(SETTLE_MS);
      seen = look(iframe, check.expect);
      if (seen.pass) break;
    }
  }
  host.replaceChildren();
  return {
    id: check.id,
    pass: seen.pass,
    observed: seen.summaryText === null ? '(요약 영역 id="summary" 가 없음)' : seen.summaryText.slice(0, 400),
    missing: seen.missing,
    unexpected: seen.unexpected,
    page_missing: seen.pageMissing,
  };
}

function addRow(tbody, check, result) {
  const tr = document.createElement('tr');
  const cells = [
    check.id,
    check.input.description,
    describeExpect(check.expect),
    result ? (result.pass ? 'PASS' : 'FAIL') : '대기',
    result ? result.observed : '',
  ];
  cells.forEach((text, i) => {
    const td = document.createElement('td');
    td.textContent = text;
    if (i === 3 && result) td.className = result.pass ? 'pass' : 'fail';
    tr.append(td);
  });
  tbody.append(tr);
  return tr;
}

async function main() {
  const state = document.getElementById('state');
  const tbody = document.getElementById('rows');
  const host = document.getElementById('frames');
  let payload;
  try {
    const response = await fetch(`fixed-checks.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const file = await response.json();
    const checks = file.checks;
    const results = [];
    for (const check of checks) {
      state.textContent = `${check.id} 실행 중 (${results.length + 1}/${checks.length})`;
      const result = await runOne(check, host);
      results.push(result);
      addRow(tbody, check, result);
    }
    const passed = results.filter((r) => r.pass).length;
    state.textContent = `검사 ${results.length}개 중 ${passed}개 PASS, ${results.length - passed}개 FAIL`;
    state.className = passed === results.length ? 'pass' : 'fail';
    payload = { ok: true, results };
  } catch (error) {
    state.textContent = `검사 목록을 읽지 못했습니다: ${error.message}`;
    state.className = 'fail';
    payload = { ok: false, error: String(error.message || error) };
  }
  try {
    await fetch('/__result', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify(payload),
    });
  } catch {
    // 실행기 없이 연 경우(공개 사이트 등)에는 보낼 곳이 없다. 화면의 표가 결과다.
  }
}

main();
