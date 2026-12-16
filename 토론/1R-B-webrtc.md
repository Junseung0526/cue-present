# 1R-B. WebRTC P2P + 최소 신호 서버 (지지 측)

## 결론 먼저

**"한도 없는 중계"를 원하면, 중계 자체를 거의 안 쓰는 게 답이다.**
폰과 발표 화면을 WebRTC 데이터 채널(기기끼리 직접 잇는 통로)로 한 번 연결하면, 그 뒤 "다음 장/이전 장" 메시지는 우리 서버를 **한 개도** 안 거친다. 서버가 하는 일은 연결할 때 주소를 교환해 주는 것(신호, 시그널링)뿐이고, 이건 **연결 1번당 메시지 2~4개**다.
직접 연결이 막히는 회사망은 Cloudflare TURN(막힐 때만 쓰는 중계 서버)의 TLS 443 포트로 뚫는다. 무료 한도가 **월 1,000GB**라 리모컨 트래픽으로는 사실상 못 채운다.

기존 기획(02-기술-아키텍처.md)은 "회사망에서 UDP가 막혀 결국 TURN을 거친다"며 WebRTC를 2차로 미뤘다. 맞는 관찰이지만 결론이 틀렸다. **TURN을 거쳐도 무료이고, 막히는 경우는 소수**이기 때문이다.

---

## 1. 메시지 한도가 사실상 0이 되는 이유

| 단계 | 서버 경유? | 메시지 수 |
|---|---|---|
| 연결(신호) | 예 | offer 1 + answer 1 (+ 주소 후보 몇 개). 주소 후보를 다 모은 뒤 한 번에 보내면 **총 2개**, 하나씩 보내도 보통 수십 개 이내 |
| 슬라이드 넘기기 | **아니오** | 1시간 발표 200번 넘겨도 서버 부담 0 |
| 끊김 후 재연결 | 예 | 다시 2~4개 |

- 지금 ntfy는 넘길 때마다 1개씩 세서 하루 250개에서 막힌다. P2P는 **발표 1번 = 신호 몇 개**라 구조적으로 한도에 안 걸린다.
- 신호 메시지는 offer, answer, ICE 후보(주소 후보) 정도이고, 한 방(room)에 몇십 개를 넘으면 악용으로 봐도 될 만큼 적다. ([dev.to – Cloudflare DO로 WebRTC 신호](https://dev.to/pinnadash/zero-install-p2p-file-transfer-webrtc-signalling-on-cloudflare-durable-objects-10ap), [Hesham – DO 웹소켓 휴면](https://www.hesham.us/cloudflare-field-manual/cloudflare-websockets-in-a-durable-object-with-hibernation))

## 2. 직접 연결 실패율과 TURN

- 일반 사용자 기준 **직접 연결 실패(TURN 필요)는 약 10~25%**. Kranky Geek 조사 인용 15~20%, 직결 성공 86%/TURN 14% 등. ([Ant Media](https://antmedia.io/how-to-create-webrtc-peer-to-peer-communication/), [Akash Sahani – Medium](https://akashsahani2001.medium.com/building-real-time-p2p-communication-a-deep-dive-into-webrtc-ice-stun-and-turn-e645492230c5))
- **회사망은 훨씬 나쁘다.** 60~70%가 TURN 필요하다는 업체 로그도 있다. ([CallSphere](https://callsphere.ai/blog/vw1e-webrtc-ice-turn-gotchas-scale)) → 기존 기획의 걱정은 사실이다. 다만 대부분 블로그·업체 수치라 1차 자료는 아니다.
- **해결: TURN over TLS 443.** 일반 HTTPS처럼 보여서 회사 방화벽을 가장 잘 통과하는 경로다. Cloudflare TURN은 `turns:turn.cloudflare.com:443?transport=tcp`를 지원한다. ([Cloudflare skills – TURN 패턴](https://github.com/cloudflare/skills/blob/main/skills/cloudflare/references/turn/patterns.md), [Daily 네트워크 가이드](https://docs.daily.co/docs/guides/privacy-and-security/corporate-firewalls-nats-allowed-ip-list), [WebRTC.wiki](https://www.webrtc.wiki/articles/turn-over-tls/))

**비용 비교**

| 선택지 | 비용 | 메모 |
|---|---|---|
| **Cloudflare Realtime TURN** | 월 1,000GB 무료, 초과 시 $0.05/GB ([공식 가격](https://developers.cloudflare.com/realtime/sfu/platform/pricing/)) | 추천. 서버 관리 0 |
| 자체 coturn | VPS 월 몇 달러~ + 관리 부담 | 443/TLS 인증서, 보안 패치를 직접 해야 함 ([Cello IP 가이드](https://celloip.com/blog/webrtc-turn-server-production-guide/)) |
| TURN 없음(STUN만) | 0원 | 회사망 사용자 일부는 연결 불가 |

리모컨 1번 = 수백 바이트. 발표 1번에 TURN을 써도 수십 KB 수준이라 **1,000GB면 수천만 번 발표**다. 대학생 예산으로 걱정할 단위가 아니다.

## 3. 같은 와이파이면 더 좋다

- 같은 망에서는 공유기 안에서 바로 연결된다(host 후보). 인터넷을 안 나가니 **지연이 몇 ms 수준**이고, ntfy처럼 해외 서버를 왕복하지 않는다.
- TURN을 쓰면 직결보다 20~80ms 늦어진다는 보고가 있다. 그래도 버튼 반응으로는 충분하다. ([Akash Sahani – Medium](https://akashsahani2001.medium.com/building-real-time-p2p-communication-a-deep-dive-into-webrtc-ice-stun-and-turn-e645492230c5))
- 발표장 인터넷이 느리거나 불안정해도 같은 와이파이에만 붙어 있으면 넘기기는 계속된다(연결 뒤에는 외부 서버가 필요 없음).

## 4. 신호 서버 위치 제안

**Cloudflare Workers + Durable Objects(무료 플랜)** — 기존 기획이 이미 추천한 것을 그대로 신호용으로만 쓴다.
- 무료: DO 요청 하루 10만 개. 웹소켓 **받는 메시지는 20개 = 요청 1개**로 계산하고, 보내는 메시지는 무료. ([Cloudflare DO 가격 문서](https://github.com/cloudflare/cloudflare-docs/blob/production/src/content/partials/durable-objects/durable-objects-pricing.mdx))
- 웹소켓 휴면(hibernation)을 쓰면 연결만 걸어 둔 방은 시간 요금이 안 나간다. 이미 이 구조로 0원에 운영하는 예제가 여럿 있다. ([websocket.org – Cloudflare](https://websocket.org/guides/infrastructure/cloudflare/), [parish.cv](https://parish.cv/blog/building-a-peer-to-peer-file-transfer-tool-with-webrtc-cloudflare-durable-object))
- 같은 Worker에서 Cloudflare TURN 임시 인증 정보도 발급한다(API 키를 브라우저에 노출하지 않기 위해).
- 계산: 연결 1번에 요청 몇 개 → **하루 수만 번 연결**까지 무료.

흐름: 화면에 QR(방 코드) 표시 → 폰이 스캔 → DO 방에서 offer/answer 교환 → 데이터 채널 열림 → 이후 서버와 무관.

## 5. 약점 (솔직히)

1. **회사망에서는 결국 중계(TURN)를 탄다.** "P2P라서 서버 0"은 회사망 사용자에겐 성립하지 않는다. 다만 무료 한도 안이고 사용량이 아니라 데이터 양(GB)으로 세서 메시지 한도 문제는 없다.
2. **구현이 더 복잡하다.** 연결 상태 관리, 폰 화면이 꺼지거나 앱이 백그라운드로 가면 데이터 채널이 끊기므로 자동 재연결이 필요하다. ntfy처럼 "HTTP 한 줄 보내기"보다 코드가 많다.
3. **일부 와이파이는 기기끼리 통신을 막는다(손님용·학교 와이파이의 단말 격리).** 그러면 같은 와이파이여도 직결이 안 되고 STUN/TURN 경로로 돌아간다. 동작은 하지만 "로컬 직결" 이점은 사라진다.

---

**한 줄 요약:** 넘기기 메시지는 기기끼리, 서버는 악수만, 막히면 무료 TURN(443). 메시지 한도라는 개념 자체가 사라진다.
