// 비밀값이 저장소에 하드코딩되지 않았는지 검사. CI와 git pre-commit 훅에서 돈다
// 사용: node app/tools/check-secrets.mjs          → 추적 중인 모든 파일
//       node app/tools/check-secrets.mjs --staged → 커밋하려는 변경분만(pre-commit)
// 금지 문자열 목록: 환경변수 SECRETS_DENY(쉼표 구분, CI는 GitHub secret) + 저장소 루트의 .secrets-deny(gitignore, 줄 단위)
// 목록 자체를 저장소에 두면 그게 곧 유출이라, 실제 주소·키는 저장소 밖에만 둔다
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
const gitRoot = execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).trim(); // 어느 폴더에서 돌려도 저장소 전체를 검사

const git = (...a) => execFileSync("git", ["-c", "core.quotePath=false", ...a], { encoding: "utf8", maxBuffer: 64 << 20, cwd: gitRoot });
const root = gitRoot;
const deny = [
  ...(process.env.SECRETS_DENY || "").split(","),
  ...(existsSync(`${root}/.secrets-deny`) ? readFileSync(`${root}/.secrets-deny`, "utf8").split("\n") : []),
].map((s) => s.trim()).filter((s) => s && !s.startsWith("#"));

// 값이 바로 붙은 비밀 설정, 흔한 키 모양. 이름만 적는 것(wrangler secret put AI_KEY, env.AI_KEY)은 통과
const RULES = [
  [/\b(AI_KEY|AI_BASE_URL|SECRET|CLOUDFLARE_API_TOKEN)\s*[:=]\s*["'`][^"'`\s$]{8,}["'`]/, "비밀 설정에 값이 직접 들어감"],
  [/\bBearer\s+[A-Za-z0-9._~+/-]{20,}/, "Bearer 토큰 값"],
  [/\bsk-[A-Za-z0-9_-]{20,}/, "OpenAI 형식 키"],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, "개인 키"],
];
const SKIP = /(^|\/)(node_modules|vendor)\/|\.(png|jpe?g|webp|gif|mp4|webm|pdf|pptx|woff2?|ico)$|package-lock\.json$|check-secrets\.mjs$/;

const staged = process.argv.includes("--staged");
const files = (staged ? git("diff", "--cached", "--name-only", "--diff-filter=ACMR") : git("ls-files")).split("\n").filter((f) => f && !SKIP.test(f));
const bad = [];
for (const f of files) {
  let text;
  try { text = staged ? git("show", `:${f}`) : readFileSync(`${root}/${f}`, "utf8"); } catch { bad.push(`${f} 읽지 못함`); continue; } // 못 읽은 파일을 조용히 넘기지 않음
  text.split("\n").forEach((line, i) => {
    for (const [re, why] of RULES) if (re.test(line)) bad.push(`${f}:${i + 1} ${why}`);
    for (const d of deny) if (line.includes(d)) bad.push(`${f}:${i + 1} 금지 목록의 값이 들어감`); // 값은 출력하지 않음
  });
}
if (bad.length) { console.error("비밀값 의심:\n" + bad.join("\n")); process.exit(1); }
console.log(`비밀값 검사 통과(파일 ${files.length}개, 금지 목록 ${deny.length}개)`);
