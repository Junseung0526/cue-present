// 생성물(site/legal, site/404.html)과 site/index.html 의 내부 링크가 실제 파일·앵커로 풀리는지 검사. 실패 시 종료코드 1.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SITE = fileURLToPath(new URL('../', import.meta.url));
const PREFIXES = ['https://junseung0526.github.io/cue-present/', '/cue-present/'];
const files = ['index.html', '404.html'];
const walk = (d) => readdirSync(join(SITE, d)).forEach((n) => {
  const rel = join(d, n);
  if (statSync(join(SITE, rel)).isDirectory()) walk(rel); else if (n.endsWith('.html')) files.push(rel);
});
walk('legal');

const idCache = new Map();
const idsOf = (f) => {
  if (!idCache.has(f)) idCache.set(f, new Set([...readFileSync(f, 'utf8').matchAll(/\sid="([^"]+)"/g)].map((m) => m[1])));
  return idCache.get(f);
};

let bad = 0, n = 0;
for (const rel of files) {
  const from = join(SITE, rel);
  const html = readFileSync(from, 'utf8');
  for (const [, , raw] of html.matchAll(/\s(href|src)="([^"]*)"/g)) {
    const url = raw.replace(/&amp;/g, '&');
    if (/^(mailto:|tel:|data:)/.test(url) || (/^[a-z][a-z0-9+.-]*:/i.test(url) && !url.startsWith(PREFIXES[0]))) continue;
    n++;
    let [path, hash = ''] = url.split('#');
    path = path.split('?')[0];
    let target;
    const pre = PREFIXES.find((p) => path.startsWith(p));
    if (pre) target = join(SITE, path.slice(pre.length));
    else if (path === '') target = from;
    else target = resolve(dirname(from), decodeURIComponent(path));
    if (!pre && path.startsWith('/')) { console.error(`${rel}: 루트 절대 경로 ${url}`); bad++; continue; }
    if (existsSync(target) && statSync(target).isDirectory()) target = join(target, 'index.html');
    if (!existsSync(target)) { console.error(`${rel}: 없는 파일 ${url}`); bad++; continue; }
    if (hash && target.endsWith('.html') && !idsOf(target).has(decodeURIComponent(hash))) { console.error(`${rel}: 없는 앵커 ${url}`); bad++; }
  }
}
if (bad) { console.error(`내부 링크 ${bad}개 깨짐`); process.exit(1); }
console.log(`내부 링크 ${n}개 확인(파일 ${files.length}개)`);
