# 1R-C. 자체 서버 운영안: "ntfy를 내 서버에 직접 띄우자"

## 결론 먼저
- **Oracle Cloud Always Free VM 1대에 ntfy를 Docker로 띄우고, Caddy로 HTTPS를 붙인다.** 월 0원.
- 한도는 **내가 정한다.** ntfy에는 하루 메시지 한도가 원래 꺼져 있고, 남는 건 "초당 요청 수" 제한뿐인데 이것도 설정 한 줄로 늘리거나 풀 수 있다.
- **코드 수정은 주소 바꾸기 3곳이 전부다.** 지금 코드가 이미 ntfy 형식(SSE 구독 + POST 전송)이라 프로토콜을 새로 짤 필요가 없다. 오늘 밤에 끝나는 일이다.
- 서버가 1대라 죽으면 끝이라는 약점은 "ntfy.sh로 자동 전환" 한 줄로 막는다.

## 1. 한도를 직접 정할 수 있나? → 그렇다
ntfy 설정 파일(`server.yml`)에 있는 항목들이다 ([ntfy 설정 문서](https://docs.ntfy.sh/config/)).

| 설정 항목 | 기본값 | 우리 설정 |
|---|---|---|
| `visitor-message-daily-limit` | **없음(꺼짐)** | 그대로 둔다 → 하루 한도 없음 |
| `visitor-request-limit-burst` | 60번 | 1000 |
| `visitor-request-limit-replenish` | 5초에 1번 | `1s` 정도 |
| `visitor-subscription-limit` | IP당 연결 30개 | 강당 대비 300 |
| `visitor-request-limit-exempt-hosts` | 비어 있음 | 필요하면 특정 IP는 제한 완전 해제 |
| `behind-proxy` | false | **true** (안 하면 모든 사람이 IP 하나로 묶여 같이 제한됨) |

ntfy.sh 공개 서버의 "하루 250개"는 공용 서버라서 운영자가 걸어 둔 정책일 뿐이고, 프로그램 자체의 한계가 아니다. 슬라이드 넘김은 사람 손가락 속도(초당 1~2번)라 위처럼만 풀어도 사실상 무제한이다.

**동시 접속은?** ntfy는 "열 수 있는 파일 수(`LimitNOFILE`)"만큼 연결을 유지한다. 기본 1만 개, 설정 한 줄로 2만 개까지 올리는 예시가 공식 문서에 있다 ([같은 문서, Tuning for scale](https://docs.ntfy.sh/config/)). 연결 하나는 "PC 한 대가 방 하나를 구독"하는 것이고, 메시지는 몇십 바이트짜리다. Oracle 무료 VM(Arm 2코어·12GB)이면 수천 개 동시 발표도 남는다. 초기 사용자 규모(수십~수백 명)에선 걱정할 단계가 아니다.

## 2. 어디에 띄우나? (2026년 12월 기준)

| 선택지 | 월 비용 | 트래픽 | 위험 |
|---|---|---|---|
| **Oracle Always Free (추천)** | 0원 | 월 10TB 무료 | 7일간 CPU·네트워크·메모리가 모두 20% 미만이면 "놀고 있다"며 회수될 수 있음. Arm 무료량이 올해 2코어·12GB로 줄었음. 가입 시 카드 필요, 서울·춘천 리전은 Arm 자리가 자주 모자람 ([Oracle 공식](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm), [회수 기준 정리](https://www.epifive.com/blog/oracle-cloud-always-free-tier-what-you-get)) |
| Google Cloud e2-micro | 0원~약 5천 원 | 월 1GB만 무료(초과 GB당 약 $0.12) | 미국 리전만 무료라 한국에서 지연 +150ms 정도. 공인 IP 요금이 붙는다는 글도 있음 ([GCP 공식](https://cloud.google.com/free/docs/compute-getting-started), [IP 요금 주장](https://yangworks.dev/guides/google-cloud-free-tier-e2-micro)) |
| AWS (새 계정) | 크레딧 $100~200, **최대 6개월** | — | 2025년 7월부터 12개월 무료가 없어졌고 6개월 뒤엔 무료 계정이 자동으로 닫힘 ([AWS 공지](https://aws.amazon.com/about-aws/whats-new/2025/07/aws-free-tier-credits-month-free-plan/)). 수업용으로는 좋지만 오래 쓸 집은 아님 |
| Fly.io | 256MB 기계 약 $2.19(약 3천 원) | 소량 | 무료 혜택은 2024년 10월에 없어졌고, 요즘 월 $5 크레딧 무료 플랜이 다시 생겼다는 말이 있지만 아직 확인 필요 ([Fly 가격](https://fly.io/docs/about/pricing/)) |

트래픽 계산: 넘김 1번 = 약 0.5KB. 하루 10만 번 넘겨도 월 1.5GB 정도다. **어느 곳이든 트래픽 요금은 사실상 0원**이고, 결정 기준은 "공짜가 오래 가느냐"뿐이다. 그래서 Oracle이 1순위, 회수되면 Fly.io(월 3천 원)로 옮긴다. Docker 이미지 하나라 이사는 10분이면 된다.

**회수 대비:** 우리 서버는 실제로 놀고 있을 때가 많아 20% 기준에 걸릴 수 있다. 메모리 기준은 Arm 기계에만 적용되고 세 조건이 **모두** 참이어야 회수되므로, 가벼운 작업을 주기적으로 돌리거나 유료 계정(Pay As You Go, 무료 범위 안이면 0원)으로 바꾸면 회수 대상에서 빠지는 방법이 흔히 쓰인다.

## 3. 코드에서 바꿀 곳 → 주소 3곳
`vod-encoding-slides/index.html` 기준.

1. 535행 `new EventSource('https://ntfy.sh/'+...+'/sse')` → `https://내도메인/...`
2. 633행 `fetch('https://ntfy.sh/'+..., {method:'POST'})` → 같은 주소
3. 630행 남은 횟수 표시(`/v1/account`) → 하루 한도가 없으니 지우거나 숨긴다.

`const RELAY='https://...'` 상수 하나로 묶으면 다음 이사 때도 한 줄만 바뀐다. ntfy는 기본으로 다른 도메인 접근(CORS)을 허용해서 웹페이지 쪽 추가 작업은 없다.

**HTTPS/도메인:** 웹페이지가 https라서 중계도 https여야 한다. Caddy는 Let's Encrypt 인증서를 알아서 받아 오고 갱신까지 한다. 설정 파일은 `내이름.duckdns.org { reverse_proxy ntfy:80 }` 한 줄이다. 도메인은 DuckDNS나 sslip.io 무료 주소로 시작하고, 나중에 1년 1~2만 원짜리 도메인을 사면 된다 ([Caddy 자동 HTTPS](https://caddyserver.com/docs/automatic-https), [DuckDNS+Caddy 예시](https://meshmonitor.org/configuration/duckdns-https.html)). 이렇게 내 도메인을 쓰면 학교망이 `ntfy.sh`를 막는 문제도 함께 피한다.

## 4. "1대라 죽으면 끝" 대책
- **자동 재시작:** Docker `restart: unless-stopped`. 프로그램이 죽어도 몇 초 안에 다시 뜬다.
- **ntfy.sh로 자동 전환:** 두 서버가 같은 형식이라, 내 서버 연결이 실패하면 코드가 `https://ntfy.sh`로 바꿔 다시 시도하게 하면 된다(몇 줄). 한도가 걸리긴 해도 발표 중간에 아예 멈추는 일은 없다.
- **감시:** UptimeRobot 같은 무료 감시 서비스로 `/v1/health`를 5분마다 확인하고, 죽으면 폰으로 알림을 받는다.
- **이사 준비:** `docker-compose.yml`과 `server.yml` 두 파일만 깃에 넣어 두면 다른 VM에서 10분 안에 다시 띄울 수 있다. 저장할 데이터가 없는 중계 서버라 백업할 것도 없다.

## 5. 약점 (솔직히)
1. **서버 관리를 내가 한다.** 보안 업데이트, 회수 대응, 인증서 문제가 터지면 시험 기간에도 내가 고쳐야 한다. Cloudflare 같은 관리형 서비스보다 손이 많이 간다.
2. **한도만 풀릴 뿐 보안은 그대로다.** 방 코드만 알면 누구나 넘길 수 있는 구조는 ntfy를 내 서버로 옮겨도 똑같다. ntfy의 접근 제어(`auth-file`, 토큰)를 쓸 수는 있지만 사용자별 토큰을 나눠 주려면 결국 별도 로직이 필요하다. 기존 기획 문서의 말처럼 "임시방편"이 맞다.
3. **무료 VM은 약속이 아니다.** Oracle은 올해 Arm 무료량을 이미 한 번 줄였다. 언제든 조건이 바뀔 수 있으니 "옮기기 쉬운 구조"가 필수다.

## 한 줄 정리
지금 당장 막힌 "하루 250개" 문제를 **0원, 코드 3줄**로 가장 빨리 푸는 길이다. 길게 보면 Worker 같은 구조로 옮기더라도, 그때까지 제품이 멈추지 않게 버텨 주는 다리 역할은 이 안이 제일 싸다.
