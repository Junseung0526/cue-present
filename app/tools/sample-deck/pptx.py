# cue-demo.pptx 와 같은 구조로 글자만 영어로 바꾼 cue-demo-en.pptx 를 만든다
import re, sys, zipfile
from xml.sax.saxutils import escape
sys.path.insert(0, sys.argv[3]); from tr import S, N
src, dst = sys.argv[1], sys.argv[2]
zi, zo = zipfile.ZipFile(src), zipfile.ZipFile(dst, 'w', zipfile.ZIP_DEFLATED)
for it in zi.infolist():
    d = zi.read(it.filename)
    m = re.match(r'ppt/(slides/slide|notesSlides/notesSlide)(\d+)\.xml$', it.filename)
    if m:
        s, n = d.decode(), int(m.group(2))
        old = [t for t in re.findall(r'<a:t>([^<]*)</a:t>', s) if re.search(r'[가-힣]|\d', t)] if m.group(1).startswith('notes') else None
        new = iter(S[n]) if not old else None
        if old: s = s.replace('<a:t>' + [t for t in old if re.search('[가-힣]', t)][0] + '</a:t>', '<a:t>' + escape(N[n]) + '</a:t>')
        else: s = re.sub(r'<a:t>[^<]*</a:t>', lambda _: '<a:t>' + escape(next(new)) + '</a:t>', s); assert next(new, None) is None
        s = s.replace('lang="ko-KR"', 'lang="en-US"')
        assert not re.search('[가-힣]', s), it.filename
        d = s.encode()
    zo.writestr(it, d)
zo.close()
