# app/web 구조

빌드 없이 그대로 배포되는 화면 파일. 페이지마다 필요한 CSS만 `<link>`로 부르고, JS는 ES 모듈(`// @ts-check`, JSDoc 타입).

## 페이지

| 파일 | 역할 |
|---|---|
| `index.html` | PC 발표 화면 |
| `remote.html` | 폰 리모컨(`<html class="remote">`) |

## CSS (`css/`)

| 파일 | 역할 | PC | 폰 |
|---|---|:-:|:-:|
| `tokens.css` | 색·글자 크기·간격·모서리·움직임 토큰. 색은 PC(시스템 밝음/어두움)와 폰(`.remote`, `.light`) 따로 | ○ | ○ |
| `base.css` | 리셋, 숨김, 포커스, 선택색, 스크롤바, 누르는 버튼 움직임 | ○ | ○ |
| `motion.css` | 공용 키프레임, 버튼 진행 변형(`.mph`) | ○ | ○ |
| `dialog.css` | 대화상자 틀(본문만 스크롤), 등장·퇴장 | ○ | ○ |
| `code.css` | 연결 코드 6칸 공용 배치와 숫자 안착 | ○ | ○ |
| `pc.css` | PC 바탕: 글자·버튼, 발표 캔버스와 위 층, PC 대화상자 내용 | ○ | |
| `toolbar.css` | 도구 막대(가장자리에 붙는 아이콘 막대, 접기, 진행 링) | ○ | |
| `home.css` | 첫 화면, 웹 슬라이드 주소, 동작 데모 | ○ | |
| `panels.css` | QR 창·서버 오류 창, 알림·경고·리허설 시간 | ○ | |
| `ai.css` | 장별 노트 확인: 노트 목록, AI 대본 칸 | ○ | |
| `remote.css` | 폰 화면 전체(큰 장 번호, 컨트롤 섬, 시트, 코드 입력, 가로·확대 배치) | | ○ |

## JS

| 파일 | 역할 |
|---|---|
| `i18n.js` | 한국어·영어 문구 사전(`data-i18n`), `tr()` 전역 |
| `app.js` | PC 발표: 문서 열기·그리기·키보드·레이저·웹 슬라이드 |
| `room.js` | PC 방 만들기·폰 연결·QR |
| `state.js` | PC 공유 상태 |
| `ai.js` · `rehearsal.js` · `notes.js` · `pptx-doc.js` · `img-doc.js` · `web-deck.js` · `embed.js` | AI 대본, 리허설, 노트 읽기, 문서 형식, 웹 슬라이드 |
| `remote.js` | 폰 리모컨 동작 |
| `motion.js` | 공용 움직임 헬퍼: 토큰 읽기, 줄인 움직임 확인, 칸 숫자 안착, 버튼 진행 변형, 장 번호 롤링, FLIP, 시트 끌어내리기, 대화상자 스크롤 구분선 |
| `drag.js` | 끌기·던지기, 가장자리에 붙기와 위치 기억(툴바·QR 창·알림 공용) |
| `toolbar.js` | 도구 막대 접기·펼치기(H), 진행 링 |
| `qr-panel.js` | QR 창 옮기기·접기, 코드 6칸, QR 등장·흡수 |
| `demo.js` | 첫 화면 동작 데모 |
| `ui-pc.js` | PC 장식 진입점(`app.js`보다 먼저): 위 모듈 + 알림 밀어 닫기, AI 버튼 진행, 화면 흐름, embed 한 줄 |
| `ui-remote.js` | 폰 장식 진입점(`remote.js` 다음): 코드 입력 칸, 장 넘김 롤링·노트 교체, 진행 막대, 시트, 접속 흐름 |

장식 모듈(`motion.js`~`ui-remote.js`)은 원본 JS가 채우는 글자·상태를 읽어 보여 주기만 하고, 동작은 바꾸지 않는다. import는 `motion.js` ← `drag.js` ← `toolbar.js`·`qr-panel.js` ← `ui-pc.js` 한 방향.
