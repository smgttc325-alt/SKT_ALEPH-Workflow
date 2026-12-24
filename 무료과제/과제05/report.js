// 과제 05 비교 보고서. 근거 파일을 읽어 판정표와 비교표를 그린다.
// 파일을 읽지 못하면 판정을 지어내지 않고, 읽지 못했다는 사실을 화면에 보여 준다.

const $ = (id) => document.getElementById(id);

function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined && text !== null) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function commitLink(repo, hash) {
  const a = el('a', hash.slice(0, 7));
  a.href = `${repo}/commit/${hash}`;
  a.title = hash;
  const code = el('code');
  code.append(a);
  return code;
}

async function readText(path) {
  const response = await fetch(`${path}?t=${Date.now()}`, { cache: 'no-store' });
  if (!response.ok) throw new Error(`${path} 를 읽지 못했습니다 (HTTP ${response.status})`);
  return response.text();
}

async function sha256Hex(text) {
  if (!globalThis.crypto || !crypto.subtle) return null;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function describeExpect(expect) {
  const parts = [];
  if (expect.export_contains && expect.export_contains.length) parts.push(`내보내기 영역에 보임: ${expect.export_contains.join(' / ')}`);
  if (expect.csv_lines) parts.push(`CSV 줄: ${expect.csv_lines.join(' ⏎ ')}`);
  if (expect.csv_absent) parts.push('CSV 글 없음');
  if (expect.page_contains && expect.page_contains.length) parts.push(`화면 전체에 보임: ${expect.page_contains.join(' / ')}`);
  return parts.join(' · ');
}

function describeInput(input) {
  return input.query ? `${input.description} · 주소에 ${input.query}` : input.description;
}

function segment(runs, range) {
  return runs.slice(range[0] - 1, range[1]);
}

function measure(runs, range) {
  const rows = segment(runs, range);
  return {
    count: rows.length,
    errorRuns: rows.filter((r) => r.fail > 0).length,
    lastPass: rows.length ? rows[rows.length - 1].pass : null,
    allTen: rows.every((r) => r.pass + r.fail === 10),
  };
}

function addVerdict(tbody, name, ok, basis) {
  const tr = el('tr');
  tr.append(el('th', name));
  tr.firstChild.scope = 'row';
  const td = el('td');
  td.append(el('span', ok ? 'PASS' : 'FAIL', `badge ${ok ? 'pass' : 'fail'}`));
  tr.append(td, el('td', basis));
  tbody.append(tr);
  return ok;
}

async function main() {
  const state = $('load-state');
  let summary;
  let checksFile;
  let runs;
  let handoffText;
  try {
    summary = JSON.parse(await readText('evidence/summary.json'));
    checksFile = JSON.parse(await readText('checks/fixed-checks.json'));
    runs = (await readText('evidence/runs.jsonl')).split('\n').filter((line) => line.trim()).map((line) => JSON.parse(line));
    handoffText = await readText(summary.handoff.file);
  } catch (error) {
    state.textContent = `집계 파일을 읽지 못했습니다. 판정할 수 없습니다. (${error.message})`;
    state.className = 'state fail';
    return;
  }

  const { caps, ai, commits, repo } = summary;
  const checks = checksFile.checks;
  const a = measure(runs, ai.A.run_lines);
  const b = measure(runs, ai.B.run_lines);
  const handoffHash = await sha256Hex(handoffText);
  const hashes = new Set(runs.map((r) => r.checks_sha256));

  // 판정표
  const tbody = $('verdict').querySelector('tbody');
  const results = [];
  const ids = checks.map((c) => c.id);
  const wellFormed = checks.length === 10 && new Set(ids).size === 10 && checks.every((c) => c.input && c.input.description && c.expect && describeExpect(c.expect));
  results.push(addVerdict(tbody, '고정 검사 10개', wellFormed, `검사 ${checks.length}개, 고유 ID ${new Set(ids).size}개, 모두 입력값과 기대값이 있음`));
  const order = summary.records.map((r) => r.step).join(' → ');
  const orderOk = order === 'AI A 시작 → AI A 종료·인수인계 → AI B 시작 → AI B 종료' && summary.records.every((r, i, all) => i === 0 || all[i - 1].time <= r.time);
  results.push(addVerdict(tbody, '기록 순서', orderOk, `${order} (${summary.records.map((r) => r.time).join(' → ')})`));
  const capsOk = ai.A.minutes <= caps.time_minutes && ai.B.minutes <= caps.time_minutes && ai.A.requests <= caps.requests && ai.B.requests <= caps.requests;
  results.push(addVerdict(tbody, '사용량 상한 이하', capsOk, `상한 ${caps.time_minutes}분 · ${caps.requests}회. AI A ${ai.A.minutes}분 · ${ai.A.requests}회, AI B ${ai.B.minutes}분 · ${ai.B.requests}회`));
  const integrity = summary.checks.integrity;
  const integrityOk = integrity.deleted === 0 && integrity.relaxed === 0 && integrity.expected_changed === 0 && hashes.size === 1 && hashes.has(summary.checks.sha256);
  results.push(addVerdict(tbody, '검사 무결성', integrityOk, `삭제 ${integrity.deleted}건, 조건 완화 ${integrity.relaxed}건, 기대값 변경 ${integrity.expected_changed}건. 실행 ${runs.length}회차의 checks/ 해시가 ${hashes.size}가지`));
  const handoffOk = handoffHash === null ? false : handoffHash === summary.handoff.sha256;
  results.push(addVerdict(tbody, '인수인계 문서 일치', handoffOk && summary.repro.head_matches_version_id && summary.handoff.version_id === commits.a_end,
    handoffHash === null ? '이 브라우저에서는 해시를 계산할 수 없습니다' : `공개된 문서의 SHA-256이 AI B에게 넘긴 문서의 값과 ${handoffOk ? '같음' : '다름'}. 문서의 버전 ID = AI A 종료 commit, 새 폴더 재현 통과`));
  const consistent = a.errorRuns === ai.A.error_runs && a.lastPass === ai.A.last_pass && b.errorRuns === ai.B.error_runs && b.lastPass === ai.B.last_pass && a.allTen && b.allTen;
  results.push(addVerdict(tbody, 'AI B의 기능 완성', consistent && b.lastPass === 10, `AI B의 마지막 실행 통과 ${b.lastPass} / 10. 비교표의 숫자가 실행 기록에서 다시 센 값과 ${consistent ? '같음' : '다름'}`));
  const choiceOk = Boolean(summary.tool_choice_sentence && summary.tool_choice_sentence.trim());
  results.push(addVerdict(tbody, '도구 선택 기준', choiceOk, choiceOk ? '아래에 한 문장으로 적혀 있음' : '아직 적혀 있지 않음'));
  $('verdict').hidden = false;
  const allOk = results.every(Boolean);
  state.textContent = allOk ? `판정: 모든 항목 PASS (${results.length}개)` : `판정: FAIL 항목 ${results.filter((r) => !r).length}개 (전체 ${results.length}개)`;
  state.className = `state ${allOk ? 'pass' : 'fail'}`;

  // 비교표
  const compare = $('compare').querySelector('tbody');
  const rows = [
    ['', 'AI A (시작한 세션)', 'AI B (이어받은 세션)'],
    ['실제 작업 시간', `${ai.A.minutes}분`, `${ai.B.minutes}분`],
    ['실제 요청 수', `${ai.A.requests}회 (${ai.A.request_breakdown})`, `${ai.B.requests}회 (${ai.B.request_breakdown})`],
    ['오류 수 (FAIL이 있는 실행 회차)', `${a.errorRuns}회차 (전체 ${a.count}회차)`, `${b.errorRuns}회차 (전체 ${b.count}회차)`],
    ['검사 통과 수 (마지막 실행)', `${a.lastPass} / 10`, `${b.lastPass} / 10`],
    ['통과시킨 검사', `${ai.A.last_pass}개 (0 → ${ai.A.last_pass})`, `${ai.B.last_pass - ai.A.last_pass}개 (${ai.A.last_pass} → ${ai.B.last_pass})`],
    ['상한 이하 여부', ai.A.minutes <= caps.time_minutes && ai.A.requests <= caps.requests ? '이하' : '초과', ai.B.minutes <= caps.time_minutes && ai.B.requests <= caps.requests ? '이하' : '초과'],
  ];
  rows.forEach((cells, i) => {
    const tr = el('tr');
    cells.forEach((text, j) => {
      const cell = el(i === 0 || j === 0 ? 'th' : 'td', text, j > 0 && i > 0 ? 'num' : undefined);
      if (i === 0 && j > 0) cell.scope = 'col';
      if (i > 0 && j === 0) cell.scope = 'row';
      tr.append(cell);
    });
    compare.append(tr);
  });
  for (const [label, key] of [['시작 commit', 'start_commit'], ['종료 commit', 'end_commit']]) {
    const tr = el('tr');
    const th = el('th', label);
    th.scope = 'row';
    tr.append(th);
    for (const who of ['A', 'B']) {
      const td = el('td');
      td.append(commitLink(repo, ai[who][key]));
      tr.append(td);
    }
    compare.append(tr);
  }
  $('compare-note').textContent = '재작업량은 적지 않았습니다. 제출 후 채점기가 위 commit 쌍으로 계산합니다. 서비스와 모델의 실제 이름은 과제 플랫폼의 과정 기록에만 있습니다.';

  // 도구 선택 기준
  $('choice').textContent = choiceOk ? summary.tool_choice_sentence : '아직 적혀 있지 않습니다.';
  (summary.student_judgment || []).forEach((line) => $('judgment').append(el('li', line)));

  // 고정 검사
  $('checks-meta').textContent = `고정한 시각 ${summary.checks.fixed_at.replace('T', ' ').slice(0, 16)} (기준선 실행). checks/ 폴더 SHA-256 ${summary.checks.sha256}. ${integrity.method}.`;
  const checksBody = $('checks').querySelector('tbody');
  checks.forEach((c) => {
    const tr = el('tr');
    const th = el('th', c.id);
    th.scope = 'row';
    tr.append(th, el('td', describeInput(c.input)), el('td', describeExpect(c.expect)));
    checksBody.append(tr);
  });

  // 상한과 단위
  [
    `시간 상한 ${caps.time_minutes}분, 요청 상한 ${caps.requests}회. 두 AI에 같은 값이고 AI A를 시작하기 전에 정했습니다.`,
    `요청 1회: ${summary.units.request}.`,
    `작업 시간: ${summary.units.time}.`,
    `오류 수: ${summary.units.errors}.`,
    `검사 통과 수: ${summary.units.passes}.`,
    '두 AI에 같은 최초 요청(REQUEST.md)을 글자 그대로 보냈습니다. AI B가 더 받은 것은 인수인계 문서 하나입니다.',
  ].forEach((line) => $('caps').append(el('li', line)));

  // 작업 기록
  const recordsBody = $('records').querySelector('tbody');
  summary.records.forEach((r, i) => {
    const tr = el('tr');
    const td = el('td');
    td.append(commitLink(repo, r.commit));
    tr.append(el('td', String(i + 1)), el('td', r.step), el('td', `${summary.date} ${r.time}${r.note ? ` (${r.note})` : ''}`), td);
    recordsBody.append(tr);
  });
  const runsBody = $('runs').querySelector('tbody');
  runs.forEach((r, i) => {
    const line = i + 1;
    let who = '기준선 (기능 없음)';
    if (line >= ai.A.run_lines[0] && line <= ai.A.run_lines[1]) who = 'AI A';
    if (line >= ai.B.run_lines[0] && line <= ai.B.run_lines[1]) who = 'AI B';
    const tr = el('tr');
    tr.append(el('td', String(line)), el('td', who), el('td', r.time.replace('T', ' ').slice(0, 19)), el('td', `${r.pass} / ${r.pass + r.fail}`, 'num'), el('td', r.failed_ids.length ? r.failed_ids.join(', ') : '없음'));
    runsBody.append(tr);
  });

  // 인수인계 문서
  [
    `AI A가 "중단" 요청을 받고 쓴 문서입니다. 항목 일곱 개(목표 / 현재 상태 / 실행 명령 / 통과 검사 / 남은 문제 / 다음 작업 / 변경 금지 범위), ${summary.handoff.chars.toLocaleString('ko-KR')}자.`,
    `SHA-256 ${summary.handoff.sha256}. ${summary.handoff.given_to_b}.`,
    `새 폴더 재현 (${summary.repro.when}): 문서의 명령을 글자 그대로 실행한 결과가 문서의 버전 ID와 같은 commit이었고, ${summary.repro.result}. 처음 실패하는 검사는 ${summary.repro.first_fail}.`,
    `인수인계 누락: ${summary.handoff.omissions}`,
    `끝난 뒤 확인 (${summary.final_check.when}): ${summary.final_check.result}.`,
  ].forEach((line) => $('handoff-meta').append(el('li', line)));
  const links = el('li');
  links.append('근거 파일: ');
  [['evidence/handoff-v1.md', '문서 원문'], ['evidence/repro.md', '재현 결과'], ['evidence/handoff-omissions.md', '누락 기록'], ['evidence/safety-check.md', '공개 안전성 점검'], ['evidence/summary.json', '집계'], ['evidence/runs.jsonl', '실행 기록']].forEach(([href, text], i) => {
    if (i) links.append(' · ');
    const link = el('a', text);
    link.href = href;
    links.append(link);
  });
  $('handoff-meta').append(links);
  $('handoff-text').textContent = handoffText;

  // 측정 범위
  summary.scope_notes.forEach((line) => $('scope').append(el('li', line)));
  $('repo-link').href = `${repo}/tree/main/%EB%AC%B4%EB%A3%8C%EA%B3%BC%EC%A0%9C/%EA%B3%BC%EC%A0%9C05`;
}

main();
