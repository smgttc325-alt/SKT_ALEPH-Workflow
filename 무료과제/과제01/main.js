(() => {
  "use strict";

  const EVIDENCE_ITEMS = {
    pipeline: {
      badge: "실개발 14일 · v0.51 → v0.9",
      title: "SLA 3종 n8n 워크플로우 · AWS 인프라 및 SRS 진화 요약",
      imageSrc: "assets/evidence-n8n.svg",
      imageAlt:
        "3인 팀으로 14일간 개발·배포한 Skill Loop Agent의 3종 n8n 워크플로우와 AWS 인프라 구조, SRS v0.51에서 v0.9까지의 진화 요약도",
      summary:
        "실명·기관명·계정 정보를 배제한 SLA 아키텍처 및 버전 진화 요약입니다. SRS 문서로 3인 팀의 역할을 통합하고 상담 선처리·D+1/7/30 복습 루프·AI 호출 승인 3종 워크플로우와 AWS 백엔드 인프라를 연결해 1·2차 배포를 완료했습니다.",
      tags: ["PM · SRS v0.1–v0.9", "n8n 3종 워크플로우", "React · Figma UI", "PostgreSQL · MySQL", "AWS · RBAC · Worker"]
    },
    container: {
      badge: "8개월 완료 · Docker 패키징",
      title: "Medimate 의약품 이미지 검색·DUR 조회 입출력 처리 흐름 요약 카드",
      imageSrc: "assets/evidence-dur.svg",
      imageAlt:
        "경구약제 이미지 업로드부터 Linux 환경 Python Flask 서버와 CNN 모델 연동, 공개 데이터셋 매칭, 약품명과 DUR 병용금기 정보 반환까지의 Docker 컨테이너 처리 흐름",
      summary:
        "공개 경구약제 데이터셋과 테스트 데이터를 기준으로 정리한 Medimate 입출력 처리 흐름 카드입니다. Linux 환경에서 Python Flask API와 CNN 모델을 연동해 약품명·DUR 주의 정보를 반환하고 Docker 컨테이너로 실행 환경을 패키징했습니다.",
      tags: ["Python", "Flask", "CNN 모델 연동", "Linux · Docker", "DUR 데이터 처리"]
    },
    verification: {
      badge: "7단계 돌파 · 8단계 도달",
      title: "AI 보안 챌린지(Gandalf) 검증 전략 및 CS·ML 분석 기반 요약 카드",
      imageSrc: "assets/evidence-gandalf.svg",
      imageAlt:
        "LLM 프롬프트 방어 챌린지 7단계 돌파 및 8단계 도달 진행도와 정렬 알고리즘 구현, ML 실습, 필터 규칙 역추적 및 방어 설계 환원 절차를 나타낸 요약 카드",
      summary:
        "개인 식별 정보 없이 정리한 단계 돌파 및 검증 전략 요약 카드입니다. Dev C로 Heap·Quick·Merge Sort를 직접 구현하고 ML 회귀·시계열 분석을 실습하며 기른 분해 사고를 적용해, LLM 필터 규칙의 허점을 역추적하고 방어 설계 기준으로 환원했습니다.",
      tags: ["AI · 정보보안", "프롬프트 방어 검증", "C 알고리즘 구현", "ML·딥러닝·파인튜닝", "예외 케이스 설계"]
    }
  };

  const buttons = Array.from(document.querySelectorAll(".strength-item[data-strength-id]"));
  const badgeEl = document.getElementById("evidence-badge");
  const titleEl = document.getElementById("evidence-title");
  const imageEl = document.getElementById("evidence-image");
  const summaryEl = document.getElementById("evidence-summary");
  const tagsEl = document.getElementById("evidence-tags");

  if (!buttons.length || !badgeEl || !titleEl || !imageEl || !summaryEl || !tagsEl) {
    return;
  }

  function renderEvidence(itemId) {
    const data = EVIDENCE_ITEMS[itemId];
    if (!data) return;

    buttons.forEach((btn) => {
      const selected = btn.dataset.strengthId === itemId;
      btn.setAttribute("aria-pressed", selected ? "true" : "false");
      btn.classList.toggle("is-active", selected);
    });

    badgeEl.textContent = data.badge;
    titleEl.textContent = data.title;
    imageEl.src = data.imageSrc;
    imageEl.alt = data.imageAlt;
    summaryEl.textContent = data.summary;

    tagsEl.replaceChildren();
    data.tags.forEach((label) => {
      const li = document.createElement("li");
      li.textContent = label;
      tagsEl.appendChild(li);
    });
  }

  buttons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.strengthId;
      if (id) renderEvidence(id);
    });
  });

  renderEvidence("pipeline");
})();
