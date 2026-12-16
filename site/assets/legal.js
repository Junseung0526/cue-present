// 점진적 향상: 없어도 문서는 읽힌다.
(function () {
  var root = document.documentElement;
  root.classList.add('js');
  var live = document.getElementById('live');

  var print = document.querySelector('[data-print]');
  if (print) { print.hidden = false; print.addEventListener('click', function () { window.print(); }); }

  // 맨 위로 버튼
  var top = document.querySelector('.totop');
  if (top) {
    var sync = function () { top.classList.toggle('on', window.scrollY > 600); };
    window.addEventListener('scroll', sync, { passive: true });
    sync();
  }

  // 제목 '#': 주소 복사
  function copy(text) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
    return new Promise(function (ok, fail) {
      var t = document.createElement('textarea');
      t.value = text; t.setAttribute('readonly', ''); t.style.position = 'fixed'; t.style.opacity = '0';
      document.body.appendChild(t); t.select();
      var done = false;
      try { done = document.execCommand('copy'); } catch (e) { /* 아래에서 처리 */ }
      document.body.removeChild(t);
      done ? ok() : fail();
    });
  }
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a.anchor');
    if (!a) return;
    var id = a.getAttribute('href').slice(1);
    var url = location.href.split('#')[0] + '#' + id;
    copy(url).then(function () {
      e.preventDefault();
      history.replaceState(null, '', '#' + id);
      a.classList.add('copied');
      if (live) live.textContent = '링크를 복사했습니다';
      setTimeout(function () { a.classList.remove('copied'); if (live) live.textContent = ''; }, 1800);
    }, function () { /* 복사 실패: 기본 동작(해당 위치로 이동)만 */ });
  });

  // 현재 읽는 조항 강조
  var heads = [].slice.call(document.querySelectorAll('.prose h2[id], .prose h3[id]'));
  var links = document.querySelectorAll('.toc-d a');
  if (heads.length && links.length && 'IntersectionObserver' in window) {
    var cur = null;
    var update = function () {
      var limit = window.innerHeight * 0.15 + 1, id = null;
      for (var i = 0; i < heads.length; i++) { if (heads[i].getBoundingClientRect().top <= limit) id = heads[i].id; else break; }
      if (id === cur) return;
      cur = id;
      [].forEach.call(links, function (l) {
        var on = id && l.getAttribute('href') === '#' + id;
        l.classList.toggle('current', !!on);
        if (on) {
          l.setAttribute('aria-current', 'location');
          var nav = l.closest('.toc-d'); // 페이지는 건드리지 않고 목차 안에서만 스크롤
          if (nav && (l.offsetTop < nav.scrollTop || l.offsetTop > nav.scrollTop + nav.clientHeight - 40)) nav.scrollTop = l.offsetTop - nav.clientHeight / 2;
        } else l.removeAttribute('aria-current');
      });
    };
    var io = new IntersectionObserver(update, { rootMargin: '0px 0px -85% 0px' });
    heads.forEach(function (h) { io.observe(h); });
    update();
  }

  // 접이식 목차: 항목을 누르면 닫는다
  var m = document.querySelector('.toc-m');
  if (m) m.addEventListener('click', function (e) { if (e.target.closest('a')) m.removeAttribute('open'); });
})();
