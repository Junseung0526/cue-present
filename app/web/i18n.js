// 한국어/영어 문구 사전. 언어: ?lang=ko|en(폰은 #lang=, 고르면 저장) → localStorage.lang(전환 버튼) → navigator.language(ko로 시작하면 한국어) → 영어
(() => {
  const D = {
    ko: {
      studioTitle: "폰 하나로, 자유롭게 발표하세요.", scriptHint: "TXT·MD·DOCX 대본을 함께 고르면 발표 노트로 열려요.",
      currentSlide: "현재 장", startClock: "시간 시작", elapsed: "경과 시간",
      project: "발표 준비", duration: "목표 시간(분)", recheck: "다시 점검", saveCue: ".cue 저장",
      saveHint: "발표 자료, 노트, 목표 시간과 최근 리허설 10회를 한 파일로 저장해요. 다른 PC에서 .cue를 열면 그대로 이어갈 수 있어요. 수정 후에는 다시 저장하세요.",
      storageFull: "브라우저에 저장하지 못했어요. 창을 닫기 전에 발표 준비에서 .cue 파일로 저장하세요.",
      saveError: "저장할 수 없어요. 자료와 기록을 합쳐 256MB 이내인지 확인하세요.",
      cueInvalid: "프로젝트를 열 수 없어요. Cue에서 저장한 256MB 이하의 .cue 파일 하나를 선택하세요.",
      title: "Cue — 발표", rtitle: "Cue 리모컨", kr: "", guideHow: "https://guide.cue-present.workers.dev/#how", otherLang: "English", langRow: "언어 / Language",
      npm: "노트 페이지 모드", peerOff: "폰 연결 안 됨", peerOn: "폰 연결됨",
      qrAgain: "QR 다시 보기", qrAgainTip: "새 폰이 찍으면 지금 폰은 풀려요", mine: "내 PDF로 하기", nc: "노트 확인", rb: "리허설", eb: "발표 끝내기", full: "전체화면", fullExit: "전체화면 끝내기",
      pick: "발표 자료 열기", lede: "대본과 다음 장, 남은 시간을 폰에서 확인하세요.", steps: "자료를 열고 QR을 찍으면 폰이 리모컨이 돼요.",
      drop: "발표 자료를 여기에 놓으세요", dropSub: "PDF · PPTX · .cue · PNG · JPG · WebP", dropBtn: "파일 고르기",
      demo: "샘플로 해 보기", quick: "1분 사용법",
      privacy: "개인정보처리방침", terms: "이용약관",
      qrt: "폰으로 찍기", qrtNew: "새 폰으로 찍기",
      qrd: "아이폰은 기본 카메라, 안드로이드는 카메라나 QR 앱으로 찍으세요.", qrdNew: "새 폰이 찍으면 지금 폰은 풀려요. 그 전까지는 지금 폰으로 계속 넘길 수 있어요.",
      codeL: "QR이 안 찍히면 폰 브라우저에서", codeA: "주소 열기", codeC: "코드 입력",
      cfT: "연결 코드 입력", cfP: "PC 화면의 QR 아래에 있는 6자리 코드를 입력하세요", cfGo: "연결하기", cfBad: "코드가 맞지 않거나 만료됐어요. PC에 보이는 코드를 다시 확인하세요",
      cfMany: "시도가 너무 많아요. 10분 뒤 다시 하거나 QR을 찍어 주세요", cfPaired: "이미 다른 폰이 연결됐어요. PC에서 QR 다시 보기를 누른 뒤 새 코드를 입력하세요", cfNet: "서버에 연결하지 못했어요. 인터넷을 확인하세요",
      qrAlt: "리모컨 연결 QR 코드", exp: "4시간 뒤 자동 만료", wait: "폰 기다리는 중", copy: "주소 복사", copied: "복사됨", copyFail: "복사 실패",
      qrclose: "리모컨 없이 시작", qrcloseKeep: "닫기(지금 폰 유지)",
      rerrT: "서버에 연결하지 못했어요", rerrP: "회사·학교망이면 폰 핫스팟에 연결하거나, 리모컨 없이 방향키로 발표하세요.", retry: "다시 시도",
      ndt: "장별 노트 확인", close: "닫기", rdt: "리허설", rdP: "혼자 연습하며 장별 시간을 재요. 장별 목표 시간(분)은 적지 않아도 돼요. .cue로 열었다면 연습 후 다시 저장하세요.",
      rds: "리허설 시작", cancel: "취소", edt: "발표를 끝낼까요?", edP: "폰 연결이 닫히고 장별 시간 요약이 떠요.", edPRh: "이번 리허설 기록을 저장하고 장별 시간 요약을 보여 줘요. 폰 연결은 그대로예요.", edy: "끝내기", edn: "계속 발표하기",
      adt: "새 폰이 연결하려 해요", adP: "직접 찍은 폰이면 허용하세요. 허용하면 지금 폰은 풀려요. 30초 안에 답하지 않으면 거부돼요.", ady: "허용", adn: "거부",
      sdt: "장별 시간 요약", sdP: "시간 기록은 이 PC 화면에만 있고 서버에 저장되지 않아요.", csv: "CSV 내려받기",
      warnOff: "연결이 끊겼어요. 방향키로 넘기세요", warnOther: "다른 창에서 연결됐어요", warnExp: "연결이 4시간이 지나 만료됐어요. 'QR 다시 보기'로 폰을 다시 연결하세요",
      errPre: "오류: ", nopdf: "PDF, PPTX, .cue, 이미지(PNG·JPG·WebP)만 열 수 있어요. KEY·ODP·HWP 같은 다른 형식은 PDF로 내보내서 올려 주세요", imgFail: "이미지를 읽지 못했어요. PNG·JPG·WebP 파일인지 확인해 주세요", scriptFail: "대본 파일을 읽지 못했어요. TXT·MD·DOCX 파일인지 확인해 주세요",
      pptxFail: "PPTX를 읽지 못했어요. 손상됐거나 암호가 걸린 파일일 수 있어요. PDF로 저장해서 골라 주세요", pptxLossy: "차트·SmartArt·동영상·애니메이션 같은 일부 요소는 PDF로 저장하면 더 정확해요",
      readFail: "PDF를 읽지 못했어요. 손상됐거나 암호가 걸린 파일일 수 있어요. 다른 PDF를 골라 주세요", opening: "여는 중…",
      webT: "웹 슬라이드 주소로 열기", webSub: "reveal.js·Marp·Slidev로 만든 슬라이드는 알아서 알아봐요. 주소와 페이지는 이 브라우저가 직접 불러오고 Cue 서버는 거치지 않아요.", webGo: "열기",
      webHttps: "https://로 시작하는 다른 사이트 주소만 열 수 있어요", webFail: "사이트가 다른 곳에 띄우는 걸 막았거나, Cue가 알아보지 못한 슬라이드일 수 있어요. 직접 만든 HTML이면 아래 연결 스크립트 한 줄을 넣어 주세요.",
      embT: "그 밖의 슬라이드는 HTML에 이 한 줄을 넣어 주세요", embCopy: "스크립트 복사",
      mismatch: "노트는 {a}장, 발표는 {b}장이에요. 노트가 다른 장에 붙을 수 있어요", mismatchLong: "노트는 {a}장, 발표는 {b}장이에요. 노트가 다른 장에 붙을 수 있어요. 같은 발표의 파일인지 확인하세요.",
      linkOpen: "링크 열기: {h}", swapped: "새 폰 연결됨 · 이전 폰은 풀렸어요",
      toastOn: "폰 연결됨 · 전체화면은 {k}, 툴바는 마우스를 움직이면 나와요", toastOff: "리모컨이 끊겼어요. 방향키로 넘기세요",
      goal: "{n}장 목표", min: "분", rhud: "리허설 {n}장 {t}",
      hSlide: "장", hTime: "시간", hGoal: "목표", hDiff: "차이", hPrev: "지난 리허설", slideN: "{n}장", total: "합계",
      totalTime: "총 시간 {t}", runN: " · 리허설 {n}번째", noRec: " · 아직 시간 기록이 없어요",
      cSlide: "장", cTime: "시간(초)", cGoal: "목표(초)", cPrev: "지난 리허설(초)", csvName: "cue-장별시간.csv",
      reading: "읽는 중…", aiBtn: "AI로 대본 만들기", aiNoPhone: "AI 대본은 폰을 연결한 뒤에 만들 수 있어요. QR을 폰으로 찍어 주세요.", aiOk: "슬라이드 글자와 노트가 학과 AI 서버로 보내져 대본을 만들어요. 서버는 저장하지 않아요.", aiHint: "고친 대본은 폰에 바로 반영돼요. .cue로 열었다면 다시 저장하세요.", aiAll: "전체 다시 만들기", aiLine: "{n}장 AI 대본", aiEmpty: "대본이 없어요. 직접 쓰거나 다시 만들기를 누르세요", aiOne: "다시 만들기", aiOneL: "{n}장 대본 다시 만들기", aiOneDone: "{n}장 대본을 다시 만들었어요.", aiPart: "{a}장에 AI 대본을 넣었어요. {b}장은 만들지 못했어요.", aiRe: "못 만든 {b}장 다시 만들기", aiCopy: "대본 복사", aiTxt: "텍스트 파일로 저장", aiClr: "AI 대본 지우기", aiClrY: "한 번 더 누르면 지워져요", txtName: "cue-대본.txt", aiGo: "동의하고 만들기", aiWait: "AI가 대본을 쓰는 중이에요. 1분쯤 걸려요…", aiRun: "대본 만드는 중…", aiSec: "({s}초)", aiDone: "{a}장에 AI 대본을 넣었어요. 노트가 있던 장은 그대로예요.", aiFail: "대본을 만들지 못했어요. 잠시 뒤 다시 해 보세요.", aiBusy: "요청이 많아요. 1분 뒤 다시 해 보세요.", aiMany: "AI 대본은 120장까지만 만들 수 있어요.", aiNoText: "슬라이드에 글자가 없어(그림으로 된 PDF) 대본을 만들 수 없어요. 글자가 살아 있는 PDF나 노트용 PPTX로 해 보세요.", aiOff: "지금은 AI 대본을 쓸 수 없어요.", aiBlank: "{c}장은 글자를 읽지 못해 비워 뒀어요.", aiOcr: "글자 읽는 중 {a}/{b}", aiMark: "[AI 초안] ", noNotesAll: "노트가 없어요. 노트용 PPTX를 PDF와 함께 고르거나 노트 페이지 PDF를 쓰세요.", notesCount: "노트가 있는 장 {a} / {b}", noteLine: "{n}장: {x}", noNote: "노트 없음",
      matchAsk: "AI로 장에 맞춰 나눌까요?", matchTo: "AI로 나누기", matchBtn: "AI로 장에 맞춰 나누기", matchGo: "동의하고 나누기", matchRun: "장에 맞춰 나누는 중이에요…", matchOk: "대본 원문과 슬라이드 글자가 학과 AI 서버로 보내져 장 경계만 정해요. 대본 글자는 바뀌지 않고, 서버는 저장하지 않아요.", matchDone: "대본을 {b}장에 맞춰 나눴어요. 각 장의 버튼으로 경계를 옮길 수 있어요.", matchEven: "AI가 경계를 정하지 못해 문단 수대로 고르게 나눴어요. 각 장의 버튼으로 경계를 옮겨 주세요.", matchLong: "대본이 너무 길어요. 문단 400개, 2만 자까지 나눌 수 있어요.", paraSend: "첫 문단을 앞 장으로", paraSendL: "{n}장 첫 문단을 {m}장으로 보내기", paraTake: "앞 장 끝 문단 가져오기", paraTakeL: "{m}장 끝 문단을 {n}장으로 가져오기",
      // 리모컨
      expired: "링크가 만료됐어요. PC의 QR을 다시 찍어 주세요", connecting: "연결 중…", late: "전달 늦음", black: "화면 가리기", unblack: "가림 풀기", progress: "진행", connectingS: "연결 중",
      reconBand: "다시 연결하는 중이에요. 그동안 누른 것은 전달되지 않아요", rcBtn: "지금 다시 연결", notesLabel: "발표 노트", hv: "누르고 있는 동안만 노트가 보여요", stp: "멈춤",
      thumbAlt: "다음 장 미리보기", nextSlide: "다음 장", lastMsg: "마지막 장이에요", bandk: "청중 화면을 가리는 중",
      list: "장 목록", fm: "작게", fp: "크게", fmL: "노트 글자 작게", fpL: "노트 글자 크게", more: "더보기", prev: "이전", next: "다음",
      laser: "레이저 포인터", laserS: "레이저", noteSize: "노트 글자", autoScroll: "노트 자동으로 내리기", off: "끔", on: "켬", speed: "자동으로 내리는 속도", peekMode: "누를 때만 노트 보기",
      dur: "발표 시간", resetT: "시간 0부터 다시", light: "밝은 화면으로 보기", vibOff: "진동 끄기", handoff: "다른 폰에 넘겨주기",
      ldP: "누르면 PC가 그 장으로 가요", pdP: "누르고 있는 동안 PC 화면에 표시가 보여요", fxL: "레이저 효과", fxDot: "점", fxSpot: "스포트라이트", fxTrail: "잔상", piAlt: "현재 장 미리보기", air: "누른 채 움직이기 · 짧게 탭하면 계속 켜기", airL: "누르고 폰을 움직여 가리키기", airOff: "동작 센서가 꺼져 있어요", airAsk: "한 번 눌러 동작 센서 허용하기", airAim: "화면 가운데를 가리키고 누르기", airRe: "다시 맞추기", airHold: "켜져 있어요 · 탭하면 끄기",
      hiAlt: "넘겨받을 폰이 찍을 QR 코드", hn: "QR 새로 만들기", edP2: "PC에 장별 시간 요약이 떠요. 이 폰 연결은 닫혀요.", edn2: "계속 발표하기",
      waiting: "연결 대기", locked: "잠김", first: "첫 장", last: "마지막 장", prevNone: "이전 (첫 장이라 없음)", nextNone: "다음 (마지막 장이라 없음)",
      offline: "끊김", ended: "종료", reconn: "재연결 중", connected: "연결됨",
      l4003: "이미 연결된 폰이 있어요(같은 폰이면 예전 창에서 쓰세요). 바꾸려면 발표 PC에서 'QR 다시 보기'를 누르세요", l4010: "발표가 끝났어요. 수고하셨어요", lMoved: "연결 시간이 다 돼 가서 PC가 새 QR을 만들었어요. PC 화면의 새 QR을 찍으면 이어서 넘길 수 있어요",
      lRepair: "발표자가 새 폰으로 바꿨어요", lHand: "리모컨을 다른 폰에 넘겼어요", lTab: "이 폰이 다른 탭에서 다시 연결됐어요",
      lWait: "PC에서 허용을 기다리는 중이에요. 발표 PC 화면에서 '허용'을 누르세요", lDenied: "PC에서 연결을 허용하지 않았어요. 다시 하려면 발표 PC에서 'QR 다시 보기'를 누르고 새 QR을 찍으세요", lBusy: "다른 폰이 먼저 PC의 허용을 기다리고 있어요. 30초쯤 뒤 PC 화면의 QR을 다시 찍으세요",
      reconnected: "다시 연결됐어요", lPc: "PC 화면이 닫혔거나 인터넷이 끊겼어요. 같은 창에서 PDF를 다시 열면 이어지고, 창을 닫았다면 PC의 새 QR을 찍어야 해요. 급하면 PC 방향키로 넘기세요",
      stepN: "단계 {a}/{b}", noteEmpty: "이 장은 노트가 없어요", noNotesYet: "노트 없음 (PC에서 PDF를 고를 때 .pptx도 함께 고르면 보여요)",
      m5: "5분 남았어요", m1: "1분 남았어요", mOver: "발표 시간이 지났어요", left: "남음 {t}", over: "+{t} 초과", pace: "진도 {p}", fast: "빠름", slow: "느림", fine: "알맞음",
      thisSlide: "이 장 {a} / {b}", goalOver: "이 장 목표 시간이 지났어요", resetDone: "시간을 0으로 돌렸어요", undo: "되돌리기",
      slideLbl: "{n}장", wentTo: "{n}장으로 갔어요", backTo: "{n}장으로 돌아가기",
      hText: "받을 사람 폰 카메라로 찍게 하세요. 2분 동안 한 번만 쓸 수 있어요. 넘기면 이 폰은 잠겨요.", hExp: "만료됐어요", hMaking: "만드는 중…",
      // 첫 화면 안내·동작 데모(#112)
      tipPpt: "PPT는 PDF로 내보내면 돼요", tipHow: "방법", tipLocal: "파일은 이 PC 밖으로 안 나가요", tipMore: "자세히", webHelp: "주소와 페이지는 이 브라우저가 직접 불러와요. Cue 서버는 거치지 않아요.", webMore: "다른 도구로 만든 슬라이드라면",
      d1a: "주민 발표회", d1b: "우리 동네 분리수거 개선안", d1c: "2026 · 3팀", d2a: "현재 재활용률", d2b: "전국 평균보다 9%p 낮아요", d3a: "배출 시간대별 혼입률", d3b: "아침", d3c: "낮", d3d: "밤", dlive: "연결됨", d4a: "제안", d4b: "밤 수거함 1곳 추가", d4c: "질문 받겠습니다", dn1: "인사하고 오늘 주제를 한 문장으로", dn2: "32%를 먼저 말하고 잠깐 멈추기", dn3: "밤 막대를 레이저로 짚으며 설명", dn4: "제안 한 줄 읽고 질문 받기",
    },
    en: {
      studioTitle: "Present from anywhere in the room.", scriptHint: "Add a TXT, MD or DOCX script to include speaker notes.",
      currentSlide: "Current slide", startClock: "Start timer", elapsed: "Elapsed",
      project: "Presentation setup", duration: "Target time (minutes)", recheck: "Check again", saveCue: "Save .cue",
      saveHint: "Keep slides, notes, timing and up to 10 rehearsals together. Open the .cue file on another PC to resume. Save again after editing.",
      storageFull: "Browser storage unavailable. Save a .cue file in Presentation setup before closing.",
      saveError: "Could not save. Check that the project fits within 256 MB.",
      cueInvalid: "Choose a single valid .cue file saved by Cue, up to 256 MB.",
      title: "Cue — Present", rtitle: "Cue Remote", kr: " (Korean)", guideHow: "https://guide.cue-present.workers.dev/en/#how", otherLang: "한국어", langRow: "언어 / Language",
      npm: "Notes page mode", peerOff: "Phone not connected", peerOn: "Phone connected",
      qrAgain: "Show QR again", qrAgainTip: "Scanning with a new phone disconnects the current one", mine: "Use my PDF", nc: "Check notes", rb: "Rehearse", eb: "End talk", full: "Full screen", fullExit: "Exit full screen",
      pick: "Open a presentation", lede: "See your notes, the next slide and time left on your phone.", steps: "Open your slides and scan the QR code to turn your phone into a remote.",
      drop: "Drop your presentation here", dropSub: "PDF · PPTX · .cue · PNG · JPG · WebP", dropBtn: "Choose file",
      demo: "Try the sample", quick: "1-minute guide",
      privacy: "Privacy Policy", terms: "Terms of Use",
      qrt: "Scan with your phone", qrtNew: "Scan with the new phone",
      qrd: "iPhone: use the default Camera app. Android: use Camera or a QR app.", qrdNew: "Scanning with a new phone disconnects the current one. Until then you can keep using the current phone.",
      codeL: "Can't scan the QR? On your phone's browser", codeA: "Open", codeC: "Enter code",
      cfT: "Enter connection code", cfP: "Enter the 6-digit code shown below the QR on the PC.", cfGo: "Connect", cfBad: "Wrong or expired code. Check the code on the PC again.",
      cfMany: "Too many attempts. Try again in 10 minutes or scan the QR.", cfPaired: "Another phone is already connected. Press Show QR again on the PC, then enter the new code.", cfNet: "Couldn't reach the server. Check your internet connection.",
      qrAlt: "QR code to connect the remote", exp: "Expires automatically in 4 hours", wait: "Waiting for phone", copy: "Copy link", copied: "Copied", copyFail: "Copy failed",
      qrclose: "Start without remote", qrcloseKeep: "Close (keep current phone)",
      rerrT: "Couldn't reach the server", rerrP: "On a work or school network, connect to your phone's hotspot, or present with the arrow keys.", retry: "Try again",
      ndt: "Notes by slide", close: "Close", rdt: "Rehearse", rdP: "Practice alone and time each slide. Per-slide goals (minutes) are optional. Save your .cue file again after rehearsal.",
      rds: "Start rehearsal", cancel: "Cancel", edt: "End the talk?", edP: "The phone connection will close and a per-slide time summary will appear.", edPRh: "Saves this rehearsal and shows the time per slide. The phone stays connected.", edy: "End", edn: "Keep presenting",
      adt: "A new phone wants to connect", adP: "Allow it only if you scanned with it yourself. Allowing it disconnects the current phone. If you don't answer within 30 seconds, it's denied.", ady: "Allow", adn: "Deny",
      sdt: "Time per slide", sdP: "Timing stays on this PC screen and is not saved on a server.", csv: "Download CSV",
      warnOff: "Disconnected. Use the arrow keys.", warnOther: "Connected in another window", warnExp: "The connection expired after 4 hours. Press 'Show QR again' to reconnect your phone.",
      errPre: "Error: ", nopdf: "Only PDF, PPTX, .cue or images (PNG, JPG, WebP) can be opened. For other formats such as KEY, ODP or HWP, export to PDF and upload that.", imgFail: "Couldn't read the images. Check that they are PNG, JPG or WebP files.", scriptFail: "Couldn't read the script file. Check that it is a TXT, MD or DOCX file.",
      pptxFail: "Couldn't read the PPTX. It may be damaged or password-protected. Save it as a PDF and choose that instead.", pptxLossy: "Some elements such as charts, SmartArt, video and animations look more accurate if you save as PDF.",
      readFail: "Couldn't read the PDF. It may be damaged or password-protected. Please choose another PDF.", opening: "Opening…",
      webT: "Open web slides by link", webSub: "Slides made with reveal.js, Marp or Slidev are recognized automatically. Your browser loads the link directly; it doesn't pass through Cue's server.", webGo: "Open",
      webHttps: "Only https:// links to another site can be opened", webFail: "The site may block being shown inside another page, or Cue didn't recognize the slides. If you made the HTML yourself, add the one-line script below.",
      embT: "For other slides, add this one line to the HTML", embCopy: "Copy script",
      mismatch: "The notes have {a} slides but the deck has {b}. Notes may attach to the wrong slides.", mismatchLong: "The notes have {a} slides but the deck has {b}. Notes may attach to the wrong slides. Check that both files come from the same talk.",
      linkOpen: "Open link: {h}", swapped: "New phone connected · the previous phone was disconnected",
      toastOn: "Phone connected · {k} for full screen, move the mouse to show the toolbar", toastOff: "Remote disconnected. Use the arrow keys.",
      goal: "Slide {n} goal", min: "min", rhud: "Rehearsal · Slide {n} {t}",
      hSlide: "Slide", hTime: "Time", hGoal: "Goal", hDiff: "Diff", hPrev: "Last rehearsal", slideN: "Slide {n}", total: "Total",
      totalTime: "Total time {t}", runN: " · Rehearsal #{n}", noRec: " · No timing recorded yet",
      cSlide: "Slide", cTime: "Time (s)", cGoal: "Goal (s)", cPrev: "Last rehearsal (s)", csvName: "cue-slide-times.csv",
      reading: "Reading…", aiBtn: "Write script with AI", aiNoPhone: "Connect your phone first to write an AI script. Scan the QR code with your phone.", aiOk: "Your slide text and notes are sent to the department AI server to write a script. The server stores nothing.", aiHint: "Edits appear on your phone immediately. Save your .cue file again to keep them.", aiAll: "Rewrite all", aiLine: "Slide {n} AI script", aiEmpty: "No script yet. Type one or choose Rewrite.", aiOne: "Rewrite", aiOneL: "Rewrite the script for slide {n}", aiOneDone: "Rewrote the script for slide {n}.", aiPart: "Added AI scripts to {a} slides. {b} slides couldn't be written.", aiRe: "Retry {b} missing slides", aiCopy: "Copy script", aiTxt: "Save as text file", aiClr: "Delete AI scripts", aiClrY: "Click again to delete", txtName: "cue-script.txt", aiGo: "Agree and write", aiWait: "The AI is writing your script. This takes about a minute…", aiRun: "Writing script…", aiSec: "({s}s)", aiDone: "Added AI scripts to {a} slides. Slides that had notes are unchanged.", aiFail: "Couldn't write the script. Please try again shortly.", aiBusy: "Too many requests. Try again in a minute.", aiMany: "AI scripts work for up to 120 slides.", aiNoText: "These slides have no text (image-only PDF), so no script can be written. Try a PDF with selectable text or a PPTX with notes.", aiOff: "AI scripts aren't available right now.", aiBlank: "{c} slides were left blank because no text could be read.", aiOcr: "Reading text {a}/{b}", aiMark: "[AI draft] ", noNotesAll: "No notes found. Choose a notes PPTX together with the PDF, or use a notes-page PDF.", notesCount: "Slides with notes {a} / {b}", noteLine: "Slide {n}: {x}", noNote: "No notes",
      matchAsk: "Split it to fit the slides with AI?", matchTo: "Split with AI", matchBtn: "Split to fit slides with AI", matchGo: "Agree and split", matchRun: "Splitting the script across slides…", matchOk: "Your script and slide text are sent to the department AI server only to decide where each slide starts. Your script text isn't changed, and the server stores nothing.", matchDone: "Split the script across {b} slides. Use the buttons on each slide to move the breaks.", matchEven: "The AI couldn't place the breaks, so the script was split evenly by paragraph count. Use the buttons on each slide to move the breaks.", matchLong: "The script is too long. Up to 400 paragraphs and 20,000 characters can be split.", paraSend: "Move first paragraph back", paraSendL: "Move the first paragraph of slide {n} to slide {m}", paraTake: "Pull last paragraph forward", paraTakeL: "Move the last paragraph of slide {m} to slide {n}",
      expired: "This link has expired. Scan the QR on the PC again.", connecting: "Connecting…", late: "Delayed", black: "Blank screen", unblack: "Show screen", progress: "Progress", connectingS: "Connecting",
      reconBand: "Reconnecting. Taps in the meantime won't be sent.", rcBtn: "Reconnect now", notesLabel: "Speaker notes", hv: "Notes show only while you hold", stp: "Stop",
      thumbAlt: "Next slide preview", nextSlide: "Next slide", lastMsg: "This is the last slide", bandk: "Audience screen is blank",
      list: "Slides", fm: "Smaller", fp: "Larger", fmL: "Smaller notes text", fpL: "Larger notes text", more: "More", prev: "Previous", next: "Next",
      laser: "Laser pointer", laserS: "Laser", noteSize: "Notes text", autoScroll: "Auto-scroll notes", off: "Off", on: "On", speed: "Auto-scroll speed", peekMode: "Show notes only on press",
      dur: "Talk length", resetT: "Restart timer from 0", light: "Light mode", vibOff: "Turn off vibration", handoff: "Hand off to another phone",
      ldP: "Tap a slide to jump the PC to it", pdP: "A marker shows on the PC screen while you press", fxL: "Laser effect", fxDot: "Dot", fxSpot: "Spotlight", fxTrail: "Trail", piAlt: "Current slide preview", air: "Hold and move · tap to keep it on", airL: "Hold and move your phone to point", airOff: "Motion sensor is off", airAsk: "Tap once to allow the motion sensor", airAim: "Aim at the screen center and hold", airRe: "Recalibrate", airHold: "On · tap to turn off",
      hiAlt: "QR code for the receiving phone to scan", hn: "Make a new QR", edP2: "A per-slide time summary appears on the PC. This phone will disconnect.", edn2: "Keep presenting",
      waiting: "Waiting", locked: "Locked", first: "First slide", last: "Last slide", prevNone: "Previous (none, this is the first slide)", nextNone: "Next (none, this is the last slide)",
      offline: "Offline", ended: "Ended", reconn: "Reconnecting", connected: "Connected",
      l4003: "Another phone is already connected (if it's this phone, use the older window). To switch, tap 'Show QR again' on the presenting PC.", l4010: "The talk has ended. Great job!", lMoved: "This connection was about to expire, so the PC made a new QR. Scan the new QR on the PC screen to keep presenting.",
      lRepair: "The presenter switched to a new phone", lHand: "The remote was handed to another phone", lTab: "This phone reconnected in another tab",
      lWait: "Waiting for the PC to allow this phone. Click 'Allow' on the presenting PC", lDenied: "The PC didn't allow this phone. To try again, click 'Show QR again' on the presenting PC and scan the new QR", lBusy: "Another phone is already waiting for the PC to allow it. Scan the QR on the PC screen again in about 30 seconds",
      reconnected: "Reconnected", lPc: "The PC screen closed or its internet dropped. Reopening the PDF in the same window resumes; if the window was closed, scan the new QR on the PC. If urgent, use the PC arrow keys.",
      stepN: "Step {a}/{b}", noteEmpty: "No notes for this slide", noNotesYet: "No notes (choose a .pptx along with the PDF on the PC to see them)",
      m5: "5 min left", m1: "1 min left", mOver: "Time's up", left: "{t} left", over: "+{t} over", pace: "Pace: {p}", fast: "fast", slow: "slow", fine: "on track",
      thisSlide: "This slide {a} / {b}", goalOver: "Slide goal time passed", resetDone: "Timer reset to 0", undo: "Undo",
      slideLbl: "Slide {n}", wentTo: "Went to slide {n}", backTo: "Back to slide {n}",
      hText: "Have the receiving phone scan this with its camera. Works once, within 2 minutes. This phone will lock after handoff.", hExp: "Expired", hMaking: "Creating…",
      // 첫 화면 안내·동작 데모(#112)
      tipPpt: "Export PowerPoint as PDF", tipHow: "How", tipLocal: "Files never leave this PC", tipMore: "Details", webHelp: "This browser loads the deck directly, not through Cue's server.", webMore: "Slides made with other tools",
      d1a: "Town meeting", d1b: "Fixing recycling on our street", d1c: "2026 · Team 3", d2a: "Recycling rate today", d2b: "9 points below the national average", d3a: "Contamination by drop-off time", d3b: "AM", d3c: "Noon", d3d: "Night", dlive: "Connected", d4a: "Proposal", d4b: "Add one night bin", d4c: "Questions?", dn1: "Greet, then state the topic in one line", dn2: "Say 32% first, then pause", dn3: "Point at the night bar with the laser", dn4: "Read the proposal, take questions",
    },
  };
  const ok = (v) => v === "ko" || v === "en";
  const q = new URLSearchParams(location.search).get("lang") || new URLSearchParams(location.hash.slice(1)).get("lang"), saved = (() => { try { return localStorage.lang; } catch {} })();
  let L = ok(q) ? q : ok(saved) ? saved : navigator.language?.startsWith("ko") ? "ko" : "en";
  if (ok(q)) try { localStorage.lang = q; } catch {} // 안내 사이트·PC QR에서 정한 언어를 샘플·새로고침에도 유지
  document.documentElement.lang = L;
  window.tr = (k, v) => (D[L][k] ?? D.ko[k] ?? k).replace(/\{(\w+)\}/g, (_, n) => v?.[n] ?? "");
  const apply = (first) => {
    const set = (attr, fn) => document.querySelectorAll(`[${attr}]`).forEach((e) => (first || !e.hasAttribute("data-i18n-js")) && fn(e, window.tr(e.getAttribute(attr))));
    set("data-i18n", (e, s) => (e.textContent = s)); // data-i18n-js: JS가 글자를 바꾸는 요소는 첫 적용만, 전환 때는 langchange 처리기가 다시 씀
    set("data-i18n-aria", (e, s) => e.setAttribute("aria-label", s));
    set("data-i18n-title", (e, s) => e.setAttribute("title", s));
    set("data-i18n-ph", (e, s) => e.setAttribute("placeholder", s));
    set("data-i18n-alt", (e, s) => e.setAttribute("alt", s));
    set("data-i18n-href", (e, s) => e.setAttribute("href", s));
  };
  window.lang = () => L;
  window.setLang = (l) => {
    if (!ok(l) || l === L) return;
    L = l; try { localStorage.lang = l; } catch {}
    document.documentElement.lang = l; apply(false); dispatchEvent(new Event("langchange"));
  };
  apply(true);
})();
