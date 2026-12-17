import re,sys
import os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # 한국어판 site/index.html 을 en_map 사전으로 옮겨 site/en/index.html 생성
from en_map import M
S = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..') + '/'
s=open(S+'index.html').read()
i=s.index('</style>')+len('</style>'); j=s.index('<style>')
pre,style,body=s[:j],s[j:i],s[i:]
miss=[]
def tr(text):
    t=text.strip()
    if not re.search('[가-힣]',t) or t.startswith('https://github.com'): return text
    if t not in M: miss.append(t); return text
    return text[:len(text)-len(text.lstrip())]+M[t]+text[len(text.rstrip()):]
def apply(x):
    x=x.replace('</b>개</dt>','</b></dt>').replace('</b>시간</dt>','</b>h</dt>')
    x=re.sub(r'[ \t]*<!--.*?-->\n?','',x,flags=re.S)
    x=re.sub(r'>([^<>]*[가-힣][^<>]*)<',lambda m:'>'+tr(m.group(1))+'<',x)
    x=re.sub(r'="([^"]*[가-힣][^"]*)"',lambda m:'="'+tr(m.group(1))+'"',x)
    return x
body=body.replace('<mark class="hl">교탁</mark>에서, <mark class="hl">무대</mark>에서, <mark class="hl">회의실</mark>에서.','At the <mark class="hl">podium</mark>, on <mark class="hl">stage</mark>, in the <mark class="hl">meeting room</mark>.')
body=body.replace('<li><code>SECRET</code> 칸에 아래 명령의 결과를 붙여 넣습니다. 32자보다 짧으면 서버가 요청을 거부합니다.','<li>Paste the output of the command below into the <code>SECRET</code> field. Anything shorter than 32 characters is rejected.')
s=apply(pre)+style+apply(body)
if miss: print('\n'.join(dict.fromkeys(miss))); sys.exit(1)
s=re.sub(r'</mark>\s+([.,])',r'</mark>\1',s)
s=s.replace('<html lang="ko">','<html lang="en">')
s=re.sub(r'(src|href|poster)="(assets|legal)/',r'\1="../\2/',s)
s=re.sub(r'(assets/shots/[\w-]+|assets/promo(?:-poster)?|assets/media/flow-video(?:-poster)?|assets/screens/0[23]-[a-z]+|assets/story/slide-\d|assets/sample/cue-demo)\.(webp|jpg|png|mp4|webm|pdf)"',r'\1-en.\2"',s)  # 영어 UI·영어 샘플 데크로 찍은 화면·영상
s=s.replace('<link rel="canonical" href="https://guide.cue-present.workers.dev/">','<link rel="canonical" href="https://guide.cue-present.workers.dev/en/">')
s=s.replace('<meta property="og:url" content="https://guide.cue-present.workers.dev/">','<meta property="og:url" content="https://guide.cue-present.workers.dev/en/">')
s=s.replace('<meta property="og:locale" content="ko_KR">\n<meta property="og:locale:alternate" content="en_US">','<meta property="og:locale" content="en_US">\n<meta property="og:locale:alternate" content="ko_KR">')
s=s.replace('<a class="lang" href="en/" hreflang="en" lang="en">EN</a>','<a class="lang" href="../" hreflang="ko" lang="ko">KO</a>')
s=s.replace('<a class="brand" href="./">','<a class="brand" href="./">')
s=s.replace('href="https://cue.cue-present.workers.dev/?lang=ko"','href="https://cue.cue-present.workers.dev/?lang=en"')
open(S+'en/index.html','w').write(s); print('ok')
