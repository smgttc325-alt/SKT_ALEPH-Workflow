// 입력 등록
//
// 리스너는 앱이 켜질 때 여기서 한 번만 등록한다. 재시작해도 다시 등록하지 않으므로
// 같은 입력이 두 번 처리되는 일이 없다. (T02-C06, C12)
//
// 키는 event.code(키보드의 물리적 위치)로 구분한다. 한글 입력 상태이거나
// 키보드 배열이 달라도 같은 자리의 키가 같은 레인이 된다.

let bound = false;

/**
 * @param {object} handlers
 * @param {(code:string, perfMs:number)=>boolean} handlers.onKeyDown 처리했으면 true
 * @param {(code:string)=>void} handlers.onKeyUp
 * @param {(reason:string)=>void} handlers.onLeave 창이 가려지거나 포커스를 잃었을 때
 */
export function bindInput(handlers) {
  if (bound) return; // 중복 등록 방지
  bound = true;

  window.addEventListener('keydown', (event) => {
    if (event.repeat) return; // 키를 누르고 있을 때 생기는 자동 반복은 무시
    if (event.ctrlKey || event.metaKey || event.altKey) return; // 브라우저 단축키는 건드리지 않음

    // 입력 시각: 이벤트가 실제로 발생한 순간. 값이 이상하면 지금 시각을 쓴다.
    const now = performance.now();
    const stamp = Math.abs(now - event.timeStamp) < 1000 ? event.timeStamp : now;

    if (handlers.onKeyDown(event.code, stamp)) event.preventDefault();
  });

  window.addEventListener('keyup', (event) => {
    handlers.onKeyUp(event.code);
  });

  window.addEventListener('blur', () => handlers.onLeave('blur'));

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) handlers.onLeave('blur');
  });
}
