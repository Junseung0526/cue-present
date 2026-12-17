// legal/*.md, SECURITY.md -> site/legal/<slug>/index.html, site/legal/index.html, site/404.html
// 원본은 건드리지 않는다. 출력은 입력(md 내용 + git 날짜)에만 의존한다(결정적).
import { Marked } from 'marked';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { posix } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = fileURLToPath(new URL('../../', import.meta.url));
const SITE = fileURLToPath(new URL('../', import.meta.url));
const ORIGIN = 'https://guide.cue-present.workers.dev';
const BASE = '/'; // 404.html 만 절대 경로를 쓴다(어느 깊이에서도 뜨므로)
const GH = 'https://github.com/Junseung0526/cue-present';
const APP = 'https://cue.cue-present.workers.dev/';
const NOTE = '요약은 이해를 돕기 위한 것이며, 본문과 다르면 본문이 우선합니다.';

// 요약은 본문에 있는 내용만. ref 는 근거가 되는 제목 id(조항은 art-N). privacy 는 원문의 "한눈에 보기"를 그대로 쓴다.
const DOCS = [
  { slug: 'terms', src: 'legal/이용약관.md',
    desc: '무료 서비스의 이용 조건, 금지 행위, 책임의 한계, 약관 변경과 분쟁 해결 방법을 정합니다.',
    summary: [
      ['회원가입 없이 쓸 수 있습니다.', 'art-3'],
      ['현재 서비스는 무료입니다. 유료 기능을 도입하면 유료서비스약관을 함께 적용합니다.', 'art-2'],
      ['발표 파일은 내 PC 브라우저에서만 열리고 서버로 올라가지 않습니다. 파일과 노트 내용의 권리와 책임은 이용자에게 있습니다.', 'art-4'],
      ['접속 주소(QR 코드)의 토큰은 4시간 뒤 무효가 되고, 리모컨은 방마다 1대만 연결됩니다.', 'art-3'],
      ['다른 사람의 발표를 허락 없이 조작하거나 서버에 과도한 요청을 보내는 행위는 금지됩니다.', 'art-5'],
      ['약관을 바꿀 때는 시행 7일 전부터 알리고, 이용자에게 불리한 변경은 30일 전에 알립니다.', 'art-10'],
    ] },
  { slug: 'privacy', src: 'legal/개인정보처리방침.md',
    desc: '처리하는 항목과 보유 기간, 처리 위탁, 국외 이전(Cloudflare·GitHub), 정보주체의 권리와 행사 방법을 안내합니다.',
    summary: 'source' },
  { slug: 'paid-terms', src: 'legal/유료서비스약관.md',
    desc: '유료 요금제의 요금, 자동결제, 청약철회, 환불, 미성년자 결제를 정합니다. 유료화 때 시행하며 지금은 효력이 없습니다.',
    summary: [
      ['유료화 때 시행하는 약관이며, 지금은 효력이 없습니다.', null],
      ['개인 Pro는 월 4,900원(월간) 또는 연 39,000원(연간)이며 둘 다 자동결제입니다. 팀 요금제는 아직 정해지지 않았습니다.', 'art-3'],
      ['무료 체험이 유료로 바뀌거나 정기결제 금액이 오를 때는 바뀌기 전 30일 이내에 알리고 동의를 받습니다.', 'art-5'],
      ['설정 화면에서 언제든 간단하게 해지할 수 있고, 이미 결제한 기간이 끝날 때까지 유료 기능을 쓸 수 있습니다.', 'art-6'],
      ['계약 내용을 안내받은 날부터 7일 이내 청약을 철회할 수 있습니다. 유료 기능을 이미 쓰기 시작했다면 제한될 수 있습니다.', 'art-7'],
    ] },
  { slug: 'open-source', src: 'legal/오픈소스-라이선스.md',
    desc: '웹 앱에 포함된 PDF.js, JSZip, pako, QR Code Generator for JavaScript의 라이선스를 고지합니다.',
    summary: [
      ['Cue 웹 앱은 PDF.js, JSZip(pako 포함), QR Code Generator for JavaScript를 수정 없이 포함해 배포합니다.', null],
      ['라이선스는 PDF.js가 Apache License 2.0, JSZip·pako·QR Code Generator가 MIT입니다.', null],
      ['JSZip은 MIT 또는 GPLv3 이중 라이선스 중 MIT를 선택했습니다.', null],
      ['라이선스 전문은 저장소의 app/web/vendor/LICENSES/ 에 있고, 배포된 앱에서는 /vendor/LICENSES/ 주소로 볼 수 있습니다.', null],
      ['"QR Code"는 DENSO WAVE INCORPORATED의 등록상표입니다.', '상표-고지'],
    ] },
  { slug: 'security', src: 'SECURITY.md',
    desc: '지키는 원칙, 취약점 신고 방법, 알려진 한계를 안내합니다.',
    summary: [
      ['발표 파일은 서버에 올리지 않습니다. 서버로는 장 번호·노트 글자·작은 썸네일만 지나가고 저장하지 않습니다.', '지키는-원칙'],
      ['방마다 128비트 토큰(HMAC 서명)을 역할별로 따로 발급하고, 리모컨은 첫 연결 폰에 묶입니다.', '지키는-원칙'],
      ['취약점은 공개 이슈로 올리지 말고 GitHub의 Security → Report a vulnerability(비공개 신고)로 알려 주세요. 7일 안에 답합니다.', '취약점-신고'],
      ['종단간 암호화는 하지 않습니다. 노트 글자는 중계 서버 메모리를 거칩니다(저장은 하지 않습니다).', '알려진-한계'],
      ['방 생성 제한은 Cloudflare 데이터센터별 근사 제한이라 정확히 막지 못합니다(최선 노력).', '알려진-한계'],
    ] },
];
const BY_SRC = new Map(DOCS.map((d) => [d.src, d]));
const UNPUBLISHED = new Set(['legal/출시-법무-체크리스트.md', 'legal/README.md']);

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const plain = (html) => html.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
const slugify = (t) => t.replace(/^\d+\.\s*/, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
const kdate = (d) => { const [y, m, dd] = d.split('-').map(Number); return `${y}년 ${m}월 ${dd}일`; };
const time = (d) => `<time datetime="${d}">${kdate(d)}</time>`;

function lastChanged(src) {
  const git = (...a) => execFileSync('git', a, { cwd: REPO, encoding: 'utf8' }).trim();
  const dirty = git('status', '--porcelain', '--', src) !== '';
  const d = dirty ? '' : git('log', '-1', '--format=%cs', '--', src);
  if (d) return d;
  const n = new Date(); // 아직 커밋 전이면 오늘(같은 날 커밋하면 같은 값)
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
}

// 대괄호 빈칸 -> "미정" 표시. `[ ]` 자체를 설명하는 코드 조각은 그대로 둔다.
function blanks(html) {
  const chip = (inner) => {
    const v = inner.trim();
    return `<mark class="blank" title="원문: [${inner}]">${v ? `<span class="blank-val">${v}</span>` : ''}<span class="blank-tag">미정</span></mark>`;
  };
  html = html.replace(/<code>\[([^\]]*)\]<\/code>/g, (m, i) => (i.trim() ? chip(i) : m));
  let inCode = false;
  return html.split(/(<[^>]+>)/).map((s) => {
    if (s.startsWith('<')) { if (s === '<code>') inCode = true; else if (s === '</code>') inCode = false; return s; }
    return inCode ? s : s.replace(/\[([^[\]]*)\]/g, (m, i) => chip(i));
  }).join('');
}

// ---- 문서 읽기 ----
function parseDoc(doc) {
  const md = readFileSync(REPO + doc.src, 'utf8');
  const cur = doc.src;
  const marked = new Marked({ gfm: true, renderer: {
    heading(t) {
      const inner = this.parser.parseInline(t.tokens);
      if (t.depth < 2) return `<h${t.depth}>${inner}</h${t.depth}>`;
      return `<h${t.depth} id="${t.id}">${inner}<a class="anchor" href="#${t.id}" aria-label="‘${esc(t.text)}’ 링크"><span aria-hidden="true">#</span></a></h${t.depth}>`;
    },
    link({ href, title, tokens }) {
      const text = this.parser.parseInline(tokens);
      const bare = tokens.length === 1 && tokens[0].raw === href;
      const t = title ? ` title="${esc(title)}"` : '';
      if (href.startsWith('#')) return `<a href="${esc(href)}"${t}>${text}</a>`;
      if (/^https?:/.test(href)) return ext(href, text, t, bare);
      const [path, hash = ''] = href.split('#');
      const full = posix.normalize(posix.join(posix.dirname(cur), path));
      if (UNPUBLISHED.has(full)) return `<span class="unpub">${text}</span>`;
      const d = BY_SRC.get(full);
      if (d) return `<a href="../${d.slug}/${hash ? '#' + hash : ''}" data-url="${ORIGIN}${BASE}legal/${d.slug}/${hash ? '#' + esc(hash) : ''}"${t}>${text}</a>`;
      return ext(`${GH}/blob/main/${encodeURI(full)}${hash ? '#' + hash : ''}`, text, t, false);
    },
  } });
  const ext = (href, text, t, bare) => {
    const external = new URL(href).host !== 'guide.cue-present.workers.dev';
    return `<a class="${external ? 'ext' : ''}${bare ? ' bare' : ''}" href="${esc(href)}" data-url="${esc(href)}"${t}${external ? ' rel="noopener"' : ''}>${text}${external ? '<span class="ext-mark" aria-hidden="true"></span><span class="sr"> (외부 사이트)</span>' : ''}</a>`;
  };

  const toks = marked.lexer(md).filter((t) => t.type !== 'space');
  const h1 = toks.shift();
  if (h1?.type !== 'heading' || h1.depth !== 1) throw new Error(`${doc.src}: 첫 줄이 # 제목이어야 함`);
  const name = h1.text.replace(/^Cue\s+/, '');
  let band = null;
  if (toks[0]?.type === 'blockquote') band = toks.shift().text.split('\n').map((l) => `<p>${blanks(marked.parseInline(l))}</p>`).join('');
  let effective = null;
  const ei = toks.findIndex((t) => t.type === 'paragraph' && /^시행일:/.test(t.text));
  if (ei >= 0) effective = blanks(marked.parseInline(toks.splice(ei, 1)[0].text.replace(/^시행일:\s*/, '')));

  // 제목 id
  const ids = new Set();
  const toc = [];
  for (const t of toks) {
    if (t.type !== 'heading') continue;
    const m = t.text.match(/^제(\d+)조\s*\(/);
    let id = m ? `art-${m[1]}` : slugify(t.text);
    if (!id) throw new Error(`${doc.src}: 빈 제목 id (${t.text})`);
    for (let n = 2; ids.has(id); n++) id = `${slugify(t.text)}-${n}`;
    ids.add(id);
    t.id = id;
  }

  // 요약 박스
  let summary = '';
  let skip = new Set();
  if (doc.summary === 'source') {
    const i = toks.findIndex((t) => t.type === 'heading' && t.depth === 2 && t.text === '한눈에 보기');
    if (i < 0) throw new Error(`${doc.src}: "한눈에 보기" 없음`);
    if (toks[i + 1]?.type !== 'list') throw new Error(`${doc.src}: "한눈에 보기" 다음이 목록이 아님`);
    summary = blanks(marked.parser([toks[i + 1]])); // 목록만 요약 박스로, 뒤따르는 문단은 본문에 남긴다
    skip.add(toks[i]); skip.add(toks[i + 1]);
  } else {
    const titles = new Map(toks.filter((t) => t.type === 'heading').map((t) => [t.id, t.text]));
    summary = '<ul>' + doc.summary.map(([s, ref]) => {
      if (ref && !titles.has(ref)) throw new Error(`${doc.src}: 요약 근거 id 없음 (${ref})`);
      return `<li>${esc(s)}${ref ? ` <a class="basis" href="#${ref}">근거: ${esc(titles.get(ref))}</a>` : ''}</li>`;
    }).join('') + '</ul>';
  }

  // 본문: h2 단위로 <section>
  let body = '', open = false, tables = 0;
  const close = () => { if (open) body += '</section>\n'; open = false; };
  for (const t of toks) {
    if (skip.has(t)) continue;
    if (t.type === 'heading') {
      if (t.depth === 2) { close(); body += `<section class="art" aria-labelledby="${t.id}">\n`; open = true; }
      toc.push({ id: t.id, text: t.text, depth: t.depth });
    } else if (t.type === 'hr') { close(); body += '<hr>\n'; continue; }
    let h = marked.parser([t]);
    if (t.type === 'table') {
      h = h.replace(/<th(?=[ >])/g, '<th scope="col"');
      h = `<div class="table-wrap c${t.header.length}" tabindex="0" role="region" aria-label="표 ${++tables}">${h}</div>`;
    }
    if (t.type === 'blockquote') h = h.replace('<blockquote>', '<blockquote class="memo">');
    body += blanks(h) + '\n';
  }
  close();
  if (!toc.length) throw new Error(`${doc.src}: 제목 없음`);
  return { ...doc, name, band, effective, summary, body, toc, changed: lastChanged(doc.src),
    minutes: Math.max(1, Math.ceil(plain(body).replace(/\s+/g, '').length / 500)) };
}

// ---- 공통 틀 ----
const page = ({ ctx, title, desc, path, ogType = 'article', robots = '', main, extra = '' }) => `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<meta name="color-scheme" content="light dark">
<meta name="theme-color" content="#ffffff" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#111111" media="(prefers-color-scheme: dark)">
${robots ? `<meta name="robots" content="${robots}">\n` : ''}<link rel="canonical" href="${ORIGIN}${BASE}${path}">
<meta property="og:type" content="${ogType}">
<meta property="og:site_name" content="Cue">
<meta property="og:locale" content="ko_KR">
<meta property="og:url" content="${ORIGIN}${BASE}${path}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:image" content="${ORIGIN}${BASE}assets/og.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(desc)}">
<meta name="twitter:image" content="${ORIGIN}${BASE}assets/og.png">
<link rel="icon" href="${ctx.root}assets/favicon.svg" type="image/svg+xml">
<link rel="icon" href="${ctx.root}assets/favicon-32.png" sizes="32x32">
<link rel="apple-touch-icon" href="${ctx.root}assets/apple-touch-icon.png">
<link rel="stylesheet" href="${ctx.root}assets/legal.css">
<script src="${ctx.root}assets/legal.js" defer></script>
</head>
<body id="top">
<a class="skip" href="#main">본문으로 건너뛰기</a>
<header class="top">
  <div class="wrap">
    <a class="brand" href="${ctx.root}"><img src="${ctx.root}assets/logo.svg" alt="" width="22" height="22">Cue</a>
    <a class="hub-link" href="${ctx.legal}">법적 문서</a>
    <a class="btn sm" href="${APP}">서비스 열기</a>
  </div>
</header>
${main}
<footer>
  <div class="wrap">
    <span>Cue · © 2026 김준승 · <a href="${GH}/blob/main/LICENSE">GNU AGPL-3.0</a></span>
    <a href="${ctx.legal}privacy/"><b>개인정보처리방침</b></a>
    <a href="${ctx.legal}terms/">이용약관</a>
    <a href="${ctx.legal}paid-terms/">유료서비스약관</a>
    <a href="${ctx.legal}open-source/">오픈소스 라이선스</a>
    <a href="${ctx.legal}security/">보안 정책</a>
    <a href="${GH}">GitHub</a>
    <a href="${GH}/issues/new/choose">버그 신고</a>
  </div>
</footer>
<a class="totop" href="#top">맨 위로</a>
<div id="live" class="sr" role="status" aria-live="polite"></div>
${extra}</body>
</html>
`;

const draftBand = (inner) => `<div class="band" role="note">${inner}</div>`;
const metaRow = (k, v) => `<div><dt>${k}</dt><dd>${v}</dd></div>`;

function docPage(d, i, all) {
  const ctx = { root: '../../', legal: '../' };
  const toc = `<ol>${d.toc.map((t) => `<li class="d${t.depth}"><a href="#${t.id}">${esc(t.text)}</a></li>`).join('')}</ol>`;
  const hist = `${GH}/commits/main/${encodeURI(d.src)}`;
  const prev = all[i - 1], next = all[i + 1];
  const contact = d.slug === 'security'
    ? `<p>취약점은 공개 이슈로 올리지 말고 GitHub의 <a class="ext" href="${GH}/security/advisories/new" rel="noopener">Security → Report a vulnerability<span class="ext-mark" aria-hidden="true"></span><span class="sr"> (외부 사이트)</span></a>(비공개 신고)로 알려 주세요. 신고 절차는 <a href="#취약점-신고">취약점 신고</a>에 있습니다.</p>
<p>그 밖의 문의는 <a class="ext" href="${GH}/issues/new/choose" rel="noopener">GitHub 이슈<span class="ext-mark" aria-hidden="true"></span><span class="sr"> (외부 사이트)</span></a>로 남겨 주세요.</p>`
    : `<p>이 문서에 대한 문의와 정정 요청은 <a class="ext" href="${GH}/issues/new/choose" rel="noopener">GitHub 이슈<span class="ext-mark" aria-hidden="true"></span><span class="sr"> (외부 사이트)</span></a>로 남겨 주세요. 이슈는 공개 게시판이므로 개인정보는 쓰지 마세요.${d.slug === 'privacy' ? ' 개인정보 보호책임자 연락처는 <a href="#개인정보-보호책임자">개인정보 보호책임자</a> 항에 있습니다.' : ''}</p>
<p>보안 취약점은 이슈 대신 <a href="../security/#취약점-신고">보안 정책의 신고 절차</a>를 따라 주세요.</p>`;
  const pn = (x, label) => x ? `<a href="../${x.slug}/"><small>${label}</small><span>${esc(x.name)}</span></a>` : '<span></span>';
  const main = `<div class="wrap page">
  <nav class="toc-d" aria-label="이 문서의 목차"><p class="toc-title">목차</p>${toc}</nav>
  <main id="main">
  <article>
    <p class="crumb"><a href="../">법적 문서</a></p>
    <header class="doc-head">
      <h1>${esc(d.name)}</h1>
      <dl class="meta">${d.effective ? metaRow('시행일', d.effective) : ''}${metaRow('최근 변경일', time(d.changed))}${metaRow('읽는 시간', `약 ${d.minutes}분`)}</dl>
      <p class="head-links"><a class="ext" href="${hist}" rel="noopener">변경 이력<span class="ext-mark" aria-hidden="true"></span><span class="sr"> (외부 사이트)</span></a><a class="ext" href="${GH}/blob/main/${encodeURI(d.src)}" rel="noopener">GitHub에서 원문 보기<span class="ext-mark" aria-hidden="true"></span><span class="sr"> (외부 사이트)</span></a><button type="button" class="linkbtn" data-print hidden>인쇄 / PDF로 저장</button></p>
    </header>
    ${d.band ? draftBand(d.band) : ''}
    <details class="toc-m"><summary>목차</summary>${toc}</details>
    <aside class="summary" aria-label="한눈에 보기"><p class="summary-title">한눈에 보기</p>${d.summary}<p class="summary-note">${NOTE}</p></aside>
    <div class="prose">
${d.body}    </div>
    <section class="contact" aria-labelledby="contact-h"><h2 id="contact-h">문의</h2>
${contact}
    </section>
    <nav class="pager" aria-label="이전·다음 문서">${pn(prev, '이전 문서')}${pn(next, '다음 문서')}</nav>
  </article>
  </main>
</div>`;
  return page({ ctx, title: `${d.name} · Cue`, desc: d.desc, path: `legal/${d.slug}/`, main });
}

function hubPage(all) {
  const ctx = { root: '../', legal: './' };
  const items = all.map((d) => `<li>
      <h2><a href="${d.slug}/">${esc(d.name)}</a>${d.band ? '<span class="tag">초안</span>' : ''}</h2>
      <p>${esc(d.desc)}</p>
      <p class="meta-line">${d.effective ? `시행일 ${d.effective} · ` : ''}최근 변경일 ${time(d.changed)}</p>
    </li>`).join('\n    ');
  const main = `<div class="wrap page hub">
  <main id="main">
    <h1>법적 문서</h1>
    <p class="lead">Cue의 이용 조건, 개인정보 처리, 보안 정책을 문서별로 볼 수 있습니다. 원문은 GitHub 저장소의 문서이고, 이 페이지는 그 원문을 읽기 쉽게 옮긴 것입니다.</p>
    ${draftBand('<p><strong>초안 — 출시 전 전문가 검토 필요.</strong> 모두 한국 법 기준입니다. 빈칸은 &ldquo;미정&rdquo;으로 표시했습니다.</p>')}
    <ol class="doclist">
    ${items}
    </ol>
    <p class="contact-line">문의는 <a class="ext" href="${GH}/issues/new/choose" rel="noopener">GitHub 이슈<span class="ext-mark" aria-hidden="true"></span><span class="sr"> (외부 사이트)</span></a>로 남겨 주세요. 보안 취약점은 <a href="security/#취약점-신고">보안 정책의 신고 절차</a>를 따라 주세요.</p>
  </main>
</div>`;
  return page({ ctx, title: '법적 문서 · Cue', desc: 'Cue의 이용약관, 개인정보처리방침, 유료서비스약관, 오픈소스 라이선스 고지, 보안 정책을 문서별로 봅니다.', path: 'legal/', ogType: 'website', main });
}

function notFoundPage() {
  const ctx = { root: BASE, legal: `${BASE}legal/` };
  const main = `<div class="wrap page hub">
  <main id="main">
    <h1>페이지를 찾을 수 없습니다</h1>
    <p class="lead">주소가 바뀌었거나 없는 페이지입니다.</p>
    <p class="head-links"><a href="${BASE}">안내 사이트 홈</a><a href="${BASE}legal/">법적 문서 목록</a></p>
  </main>
</div>`;
  return page({ ctx, title: '페이지를 찾을 수 없습니다 · Cue', desc: '요청한 페이지를 찾을 수 없습니다.', path: '404.html', ogType: 'website', robots: 'noindex', main });
}

const docs = DOCS.map(parseDoc);
const out = (rel, html) => { const p = SITE + rel; mkdirSync(posix.dirname(p), { recursive: true }); writeFileSync(p, html); };
docs.forEach((d, i) => out(`legal/${d.slug}/index.html`, docPage(d, i, docs)));
out('legal/index.html', hubPage(docs));
out('404.html', notFoundPage());
console.log(`법적 문서 페이지 ${docs.length}개 + 허브 + 404 생성`);
