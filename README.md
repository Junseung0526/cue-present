<div align="center">

<!-- 로고는 Antigravity 담당(#13): app/web/assets/logo.png -->
# Cue

**PDF 끌어다 놓고 QR 한 번. 설치 없이 폰이 발표 리모컨이 됩니다.**
노트 · 다음 장 · 타이머까지. 발표 파일은 서버에 올라가지 않습니다.

![status](https://img.shields.io/badge/상태-베타-blue)
![relay](https://img.shields.io/badge/중계-Cloudflare_Durable_Objects-F38020?logo=cloudflare&logoColor=white)
![pdf](https://img.shields.io/badge/렌더-pdf.js-red)
![install](https://img.shields.io/badge/설치-필요_없음-brightgreen)
![ci](https://github.com/Junseung0526/cue-present/actions/workflows/ci.yml/badge.svg)

[바로 쓰기](https://cue.cue-present.workers.dev/) · [사용법 안내](https://junseung0526.github.io/cue-present/) · [기능](#기능) · [동작 방식](#동작-방식) · [실행](#로컬-실행) · [기획 문서](#기획-문서) · [로드맵](#로드맵) · [보안](SECURITY.md)

</div>

---

## 왜 만들었나
AWS 발표에서 ntfy.sh로 폰을 리모컨 삼아 발표해 봤다. 편했지만 공개 서버는 **하루 메시지 약 250개 한도**, **방 코드만 알면 누구나 조작**, **내 웹 슬라이드에서만 동작**이라는 벽이 있었다. 이걸 누구나 쓸 수 있는 제품으로 만든다.

## 기능
| 기능 | 상태 |
|---|---|
| PDF를 PC 브라우저에서 바로 열기 (업로드 없음) | 완료 |
| QR 한 번으로 폰 연결, 128비트 토큰 | 완료 |
| 폰으로 넘기기 · PC 방향키 동시 지원 | 완료 |
| 끊겨도 안 멈춤 — 자동 재연결, PC 방향키 안내 | 개발 중 |
| 발표자 노트 — 노트 페이지 PDF 자동 분리 / PPTX 노트 추출 | 개발 중 |
| 폰에 다음 장 미리보기 | 개발 중 |
| 타이머 · 목표 시간 진동 알림 · 블랙아웃 | 개발 중 |

## 지원 환경 — 설치 없이 브라우저만
| 역할 | 환경 | 비고 |
|---|---|---|
| 발표 PC | Windows · macOS · Linux (Chrome · Edge · Safari · Firefox 최신) | 전체 화면은 버튼 또는 F11 |
| 리모컨 | iPhone · iPad (Safari, iOS 16.4+) | 진동 미지원 → 화면 깜빡임으로 대체 |
| 리모컨 | Android (Chrome · 삼성 인터넷) | 진동·화면 꺼짐 방지 지원 |

> 실기 확인은 배포 후 베타에서 기기별로 진행 (#7). 지금은 PC 크롬 헤드리스로만 검증.

## 동작 방식
```mermaid
flowchart LR
  PC["발표 PC<br/>PDF를 브라우저에서만 렌더"] <-- "WebSocket<br/>장 번호·노트·썸네일" --> DO["Cloudflare<br/>Durable Object<br/>(방 1개 = 객체 1개)"]
  Phone["폰 리모컨<br/>QR로 접속"] <-- "WebSocket<br/>next / prev / go / black" --> DO
```
- **파일은 PC 밖으로 안 나감** — 서버는 장 번호와 작은 썸네일만 전달하고 저장하지 않는다.
- **한도 걱정 없음** — 한도가 IP별이 아니라 계정 전체 기준. 무료 플랜으로 하루 발표 수백 회.
- **아무나 못 넘김** — HMAC 서명 토큰, 리모컨 방당 1대, 초당 10개 속도 제한, 허용 명령 외 차단.

## 로컬 실행
```bash
cd app/worker
npm i
cp .dev.vars.example .dev.vars   # SECRET에 `openssl rand -hex 32` 값 넣기
npx wrangler dev --ip 0.0.0.0    # 같은 와이파이 폰에서 http://<PC IP>:8787
```
테스트: `BASE=http://127.0.0.1:8787 node --test app/test/relay.test.mjs` · 자세한 건 [app/README.md](app/README.md)

## 기획 문서
| 문서 | 내용 |
|---|---|
| [01 시장·사업모델](01-시장-사업모델.md) | 경쟁 제품(PDF 리모컨 포함), 타깃(강사·학생 → 기업), 가격(무료 + Pro 월 4,900원) |
| [02 기술 아키텍처](02-기술-아키텍처.md) | DO 중계, PDF 브라우저 처리, 토큰·속도 제한 |
| [03 기능·UX 명세](03-기능-UX-명세.md) | "PDF 올리기 → QR → 발표" 흐름, 화면 와이어프레임 |
| [04 로드맵·리스크](04-로드맵-리스크.md) | 단계별 목표, 리스크 표, 법·운영 체크리스트 |
| [05 개발 계획](05-개발계획.md) | MVP 7단계, 메시지 형식 |
| [토론 기록](토론/) | 서브에이전트 토론 3라운드 → [최종 판정](토론/3R-최종판정.md) |

### 핵심 결정
1. **중계는 Cloudflare DO** — 베타는 무료, 공개 출시일(또는 무료 한도 30% 첫 초과일)에 $5/월. ntfy.sh 비상 대체는 안 넣음.
2. **MVP는 PDF 방식** — 설치·서버 변환 없음. 노트는 PPTX 동시 선택 또는 노트 페이지 PDF.
3. **보안 연결은 무료 기본 기능** — 유료는 노트 고급 기능·리허설 기록·로고 제거.
4. **경쟁사(Slidect 등)가 있다** — 한국어·노트·파일 안 올림·끊겨도 안 멈춤으로 차별화.

## 로드맵
- [x] 토론으로 구조 확정 · 프로토타입(릴레이 테스트 6/6)
- [x] **MVP** — 재연결 · 노트 · 썸네일 · 타이머 · workers.dev 배포 ([마일스톤](../../milestone/1))
- [ ] **베타** — 실제 발표 10회 · 연결 성공률 90% · 미확인 항목 검증 ([마일스톤](../../milestone/2))
- [ ] 정식 출시 — 도메인 · 결제 · 크롬 확장(수요 확인 후)

## 확인 안 된 것
비용·가격·목표 숫자는 추정치 · 국내 경쟁 제품 미조사 · 재연결 시간·WebRTC 실패율 실측 없음 → [최종 판정 4절](토론/3R-최종판정.md)
