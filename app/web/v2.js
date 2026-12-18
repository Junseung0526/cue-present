// UI v2 시안 전용 장식: 원본 JS가 채우는 글자를 읽어 칸·링으로 보여 줄 뿐, 동작은 바꾸지 않음
(() => {
  const $ = (/** @type {string} */ id) => document.getElementById(id);
  const boxes = (/** @type {HTMLElement} */ w, /** @type {string} */ s, cur = -1) => {
    const old = w.children.length ? [...w.children].map((b) => b.textContent).join("") : "";
    w.replaceChildren(...[...Array(6)].map((_, i) => Object.assign(document.createElement("span"), {
      textContent: s[i] || "", className: (s[i] ? "on" : "") + (i === cur ? " cur" : "") + (s[i] && s[i] !== old[i] && i === s.length - 1 ? " pop" : ""),
    })));
  };
  // 폰: 6자리 연결 코드 입력칸을 6칸으로
  const ci = /** @type {HTMLInputElement | null} */ ($("ci")), cb = $("cibx");
  if (ci && cb) {
    const draw = () => boxes(cb, ci.value.replace(/\D/g, "").slice(0, 6), document.activeElement === ci ? Math.min(ci.value.length, 5) : -1);
    for (const e of ["input", "focus", "blur"]) ci.addEventListener(e, draw);
    draw();
  }
  // PC: QR 아래 코드("123 456")를 6칸으로
  const code = $("code"), kb = $("codebx");
  if (code && kb) new MutationObserver(() => boxes(kb, (code.textContent || "").replace(/\D/g, ""))).observe(code, { childList: true, characterData: true, subtree: true });
  // PC: 도구 막대의 장 번호("3 / 12")로 진행 링
  const info = $("info"), ring = $("ring");
  if (info && ring) new MutationObserver(() => {
    const [a, b] = (info.textContent || "").split("/").map(Number);
    ring.style.setProperty("--p", String(b ? Math.min(a / b, 1) : 0));
  }).observe(info, { childList: true, characterData: true, subtree: true });
})();
