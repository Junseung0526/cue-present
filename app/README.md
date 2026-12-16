# 슬라이드 리모컨 프로토타입

PC 브라우저가 PDF를 직접 열고(pdf.js, 서버 업로드 없음), 폰이 Cloudflare Worker + Durable Object 중계로 넘김/블랙아웃을 조작한다.

## 실행

```sh
cd app
cp .dev.vars.example .dev.vars   # SECRET= 값을 `openssl rand -hex 32` 결과(64자)로 채울 것(아니면 서버가 500)
npm ci
npx wrangler dev                 # PC 한 대에서만: http://localhost:8787
npx wrangler dev --ip 0.0.0.0    # 같은 와이파이 폰 테스트
```

- 배포 시: `npx wrangler secret put SECRET` (wrangler.toml에는 비밀값 없음, 셀프 호스팅은 Deploy to Cloudflare 설치 화면에서 SECRET 입력).
- 폰 테스트: PC 브라우저도 `http://<PC의 LAN IP>:8787` 로 열 것(localhost로 열면 QR 주소가 폰에서 안 열림). `navigator.wakeLock`은 https/localhost에서만 동작.
- 사용: `index.html`에서 PDF(+선택적으로 PPTX, 같이 다중 선택) 선택 → QR이 바로 뜸 → 폰으로 스캔. 세로 PDF는 노트 페이지로 감지(위 절반 표시, 아래 텍스트가 폰 노트). PPTX를 같이 고르면 PPTX 노트가 우선.
- 테스트: `npx wrangler dev --env test --port 8799`(방 생성 한도를 크게 한 테스트 환경, 1분 안 재실행 가능) 띄운 뒤 `BASE=http://127.0.0.1:8799 node --test test/relay.test.mjs`, 노트 추출 e2e는 `node test/e2e.mjs`(크롬 헤드리스, 서버 불필요, 약 8초), PC↔폰 UI 흐름은 같은 서버에서 `BASE=http://127.0.0.1:8799 node test/ui.mjs`. 방 생성 한도 테스트(11번)는 운영 설정 서버(`--env test` 없이)에서 `RATE_LIMIT_TEST=1`로만 돈다. 라이브러리(vendor) 갱신: `npm i -E pdfjs-dist@<버전> ...` 후 `npm run vendor`, 일치 검사는 `npm run vendor:check`(CI). 픽스처 재생성: `python3 test/make-fixtures.py`.
- 라이브러리는 `web/vendor/`(pdfjs-dist 4.10.38, qrcode-generator 1.4.4, jszip 3.10.1)에 포함, CDN 없음.

## 검증 결과 (로컬 wrangler dev, Node 26)

| # | 항목 | 결과 |
|---|------|------|
| 1 | 방 생성 | 통과 |
| 2 | remote next → screen, state → remote | 통과 |
| 3 | 잘못된 토큰 401 | 통과 |
| 4 | 두 번째 remote 접속 시 첫 번째 4009 종료, 두 번째 동작 | 통과 (client close 이벤트가 약 10초 걸림. webSocketClose 핸들러 삭제 후에도 동일) |
| 5 | 허용 외 메시지 무시 | 통과 |
| 6 | 초당 10개 초과 시 끊김(1008) | 통과 |
| 7 | black on boolean 검증 | 통과 |
| 8 | 잘못된 state(긴 notes/thumb/black 누락) 무시 | 통과 |
| 9 | 재접속 remote가 저장 state 수신, screen이 hello 수신 | 통과 |
| 10 | exp 조작·누락 토큰 401 | 통과 |
| e2e | 노트 PDF 감지·노트 추출, PPTX 장별 노트(슬라이드 순서), 썸네일 JPEG<60KB | 통과 (`e2e OK`) |

합계: 10 통과 / 0 실패 (node:test) + e2e OK + ui OK.

## 아직 안 된 것

- 실제 Cloudflare 배포(7단계), 실제 폰+PC 종단 테스트(index.html/remote.html UI의 타이머·진동·썸네일 표시·재연결 띠는 브라우저에서 직접 확인 안 함).
- 토큰은 역할별(screen/remote, 4시간 만료)이고 리모컨은 첫 연결 폰에 묶인다(PC의 "QR 다시 보기"로 해제). 토큰은 QR `#`에선 서버로 안 가지만 WebSocket 주소(`?t=`)에는 실리므로 Workers 로그를 켜면 남을 수 있다. 방 상태는 마지막 접속 6시간 뒤 알람으로 삭제.
- `POST /rooms`는 IP당 1분 30개 제한(Rate Limiting 바인딩 `ROOMS_LIMIT`)이지만 데이터센터별 근사치라 최선 노력이며, 이 요청은 아무것도 저장하지 않는다. 무료 플랜에서 바인딩이 안 되면 wrangler.toml의 `[[ratelimits]]`를 지우면 제한 없이 동작한다(코드가 바인딩 없음을 허용).
