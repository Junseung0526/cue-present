# 슬라이드 리모컨 프로토타입

PC 브라우저가 PDF를 직접 열고(pdf.js, 서버 업로드 없음), 폰이 Cloudflare Worker + Durable Object 중계로 넘김/블랙아웃을 조작한다.

## 실행

```sh
cd worker
npm i
npx wrangler dev                 # PC 한 대에서만: http://localhost:8787
npx wrangler dev --ip 0.0.0.0    # 같은 와이파이 폰 테스트
```

- 폰 테스트: PC 브라우저도 `http://<PC의 LAN IP>:8787` 로 열 것(localhost로 열면 QR 주소가 폰에서 안 열림). 주의: 폰의 `navigator.wakeLock`은 https/localhost에서만 되므로 http LAN 주소에서는 조용히 무시됨.
- 사용: `index.html`에서 PDF 선택 → "방 만들기" → QR을 폰으로 스캔. 방향키/PageUp/PageDown/Space, `b`(블랙아웃)도 동작. `?pdf=URL` 로 바로 열기도 가능.
- 테스트: wrangler dev를 띄운 상태에서 `node --test test/relay.test.mjs` (다른 주소면 `BASE=http://...`).

## 검증 결과 (로컬 wrangler dev, Node 26)

| # | 항목 | 결과 | 실제 출력 |
|---|------|------|-----------|
| 1 | 방 생성 | 통과 | `✔ 1. 방 생성: room 16hex, token 128비트(32hex)` |
| 2 | remote next → screen 수신, state → remote | 통과 | `✔ 2. remote next -> screen 수신, screen state -> remote 수신` |
| 3 | 잘못된 토큰 401 | 통과 | `✔ 3. 잘못된 토큰 401 (Worker 단계)` |
| 4 | 두 번째 remote 거절 | 통과 | `✔ 4. 두 번째 remote 거절` (close code 4009) |
| 5 | 허용 외 메시지 무시 | 통과 | `✔ 5. 허용 외 메시지 무시` |
| 6 | 초당 10개 초과 시 끊김 | 통과 | `✔ 6. 초당 10개 초과 시 연결 끊김` (close code 1008) |
| 7 | pdf.js 렌더링 (크롬 헤드리스, CDP 스크린샷) | 통과 | `test/pdf-render.png` ("Slide 1" 렌더) |

합계: 6 통과 / 0 실패 (node:test). 테스트 4는 서버가 즉시 닫아도 클라이언트 close 이벤트가 약 10초 뒤에 오는 현상이 있어 느림(동작은 정상, 원인 미조사).

## 아직 안 된 것

- 실제 Cloudflare 배포(로그인 필요해서 안 함). 배포 시 `wrangler secret put SECRET` 필요(현재 wrangler.toml의 개발용 값).
- 실제 폰+PC 브라우저 종단 테스트(index.html ↔ remote.html UI 연동은 직접 확인 안 함. 릴레이와 렌더링만 따로 검증).
- 재연결 UI, 블랙아웃 상태 동기화(토글이라 폰/PC 상태가 어긋날 수 있음), 썸네일 P2P(WebRTC) 미구현.
- 토큰이 screen/remote 공용. 방 만료/삭제 없음. 연결 자동 재시도는 2초 고정.
- PDF.js·QR 라이브러리는 CDN(jsdelivr) 의존 → 오프라인이면 안 됨.
