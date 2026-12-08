// 날씨 패킷: 실패 유형별 화면 문구 (CLAUDE.md 5절 카드 3 표의 기본 문구, 학생이 고칠 수 있음)

const FAILURES = {
  timeout: {
    title: '응답 지연',
    desc: (run, ctx) => `출처가 ${(ctx.deadline_ms ?? 1500) / 1000}초 안에 응답하지 않았습니다.`,
    action: () => '잠시 뒤 다시 시도해 주세요.',
  },
  auth: {
    title: '출처 접근 거부 (401/403)',
    desc: () => '데이터 출처가 요청을 거절했습니다. 사용자의 로그인 문제가 아닙니다.',
    action: () => '다시 시도해도 안 될 수 있습니다. 운영자가 출처 권한·이용 조건을 확인해야 합니다.',
  },
  rate_limit: {
    title: '호출 한도 초과 (429)',
    desc: () => '요청이 많아 출처가 잠시 막았습니다.',
    action: (run) => (run.retry_after_seconds ? `${run.retry_after_seconds}초 뒤 다시 시도해 주세요.` : '잠시 뒤 다시 시도해 주세요.'),
  },
  offline: {
    title: '오프라인',
    desc: (run) =>
      run.detail === 'network_error'
        ? '출처에 연결하지 못했습니다. 인터넷 연결이 끊겼거나 출처에 닿지 못했습니다.'
        : '이 기기가 인터넷에 연결되어 있지 않습니다.',
    action: () => '연결을 확인한 뒤 다시 시도해 주세요.',
  },
  schema_error: {
    title: '응답 형식 변경',
    desc: () => '응답 형식이 예상과 달라 값을 저장하지 않았습니다.',
    action: () => '다시 시도해도 같을 가능성이 큽니다. 운영자가 정규화 코드를 고쳐야 합니다.',
  },
};

// 계약에 없는 HTTP 오류 (저장 코드는 schema_error, 설명만 따로)
const SERVER_ERROR = {
  title: (run) => `출처 서버 오류 (HTTP ${run.http_status})`,
  desc: () => '출처가 정상 응답 대신 오류를 돌려주었습니다. 값을 저장하지 않았습니다.',
  action: () => '잠시 뒤 다시 시도해 주세요. 계속되면 출처 상태를 확인합니다.',
};

export function describeFailure(run, ctx = {}) {
  const status = run.http_status;
  if (run.error_code === 'schema_error' && status !== null && status !== undefined && (status < 200 || status >= 300)) {
    return { title: SERVER_ERROR.title(run), desc: SERVER_ERROR.desc(run, ctx), action: SERVER_ERROR.action(run, ctx) };
  }
  const f = FAILURES[run.error_code];
  if (!f) return { title: '알 수 없는 오류', desc: '', action: '다시 시도해 주세요.' };
  return { title: f.title, desc: f.desc(run, ctx), action: f.action(run, ctx) };
}
