# tr.py 문구로 샘플 데크 PDF용 HTML(960x540 설계, 1280x720 페이지)을 만든다
import sys, html; sys.path.insert(0, sys.argv[1]); from tr import S
e = lambda t: html.escape(t).replace('\n', '<br>')
def page(n, body):
    s = S[n]
    return f'''<section><div class="hd"><span>{e(s[0])}</span><span>{e(s[1])}</span></div><h1>{e(s[2])}</h1><p class="sub">{e(s[3])}</p>{body}</section>'''
s1, s2, s3, s4, s5, s6 = (S[i] for i in range(1, 7))
phone_mini = '<div class="pm"><div class="pm-s"></div><i class="l" style="width:44px"></i><i class="l" style="width:32px"></i><b>%s</b></div>'
P = [
page(1, f'''<div class="row1">
 <div class="card c1"><div class="bar"><i></i><i></i><i></i></div><div class="pdf">{e(s1[4])}</div><div class="cap">{e(s1[5])}</div></div>
 <div class="arr"></div>
 <div class="card c2"><div class="qr"><i style="left:8px;top:8px"></i><i style="left:42px;top:8px"></i><i style="left:25px;top:25px;width:10px;height:10px"></i><i style="left:8px;top:42px"></i><i class="b" style="left:42px;top:42px"></i></div><div class="cap">{e(s1[7])}</div></div>
 <div class="arr blue"></div>
 <div class="card c3"><div class="ph"><div class="ph-s"></div><i class="l" style="width:46px"></i><i class="l" style="width:34px"></i><b>{e(s1[8])}</b></div><div class="cap blue">{e(s1[9])}</div></div>
</div>'''),
page(2, f'''<div class="d2">
 <div class="phone"><div class="notch"></div><div class="pg">{e(s2[4])}</div><div class="scr"><i style="width:76px;height:3px;background:#111"></i><i style="width:98px"></i><i style="width:60px"></i></div><div class="sw">{e(s2[5])}</div><div class="btns"><span>{e(s2[6])}</span><span class="nx">{e(s2[7])}</span></div></div>
 <div class="sync"><span>{e(s2[8])}</span><div class="arr blue"></div></div>
 <div class="mon"><div class="mon-s"><i style="width:134px;height:4px;background:#111"></i><i style="width:194px"></i><i style="width:164px"></i><em>{e(s2[9])}</em></div><div class="stand"></div><div class="cap">{e(s2[10])}</div></div>
</div>'''),
page(3, f'''<div class="d3">
 <div class="col"><div class="lab">{e(s3[4])}</div><div class="pcbox"><div class="pcin"><i style="width:142px;height:4px;background:#111"></i><i style="width:210px"></i><i style="width:172px"></i><div class="cap">{e(s3[5])}</div></div></div></div>
 <div class="vr"></div>
 <div class="col"><div class="lab blue">{e(s3[6])}</div><div class="bigph"><div class="top"><i style="width:74px;height:3px;background:#111"></i><i style="width:110px"></i></div><div class="nt"><div class="nth"><span>{e(s3[7].split(chr(10))[0])}</span><em>A+</em></div><i style="width:128px;height:2px;background:#333"></i><i style="width:118px;height:2px;background:#555"></i><i style="width:128px;height:2px;background:#555"></i><i style="width:82px;height:2px;background:#555"></i></div></div></div>
</div>'''),
page(4, f'''<div class="d2 d4">
 <div class="phone"><div class="pl">{e(s4[4])}</div><div class="scr"><i style="width:76px;height:2px;background:#111"></i><i style="width:98px"></i></div><div class="bk">{e(s4[5])}</div><div class="sc">{e(s4[6])}</div></div>
 <div class="sync"><span class="dk">{e(s4[7])}</span><div class="arr"></div></div>
 <div class="mon"><div class="mon-s black"><b>{e(s4[8].split(chr(10))[0])}</b><small>{e(s4[8].split(chr(10))[1])}</small></div><div class="stand"></div><div class="cap">{e(s4[9])}</div></div>
</div>'''),
page(5, f'''<div class="d5"><div class="tm">
 <div class="r"><span>{e(s5[4])}</span><span>{e(s5[5])}</span></div>
 <div class="r big"><span><b>{e(s5[6].split(' / ')[0])}</b><small>/ {e(s5[6].split(' / ')[1])}</small></span><span class="pill">{e(s5[7])}</span></div>
 <div class="prog"><i></i></div>
 <div class="r ticks"><span>{e(s5[8])}</span><span>{e(s5[9])}</span><span>{e(s5[10])}</span></div>
</div></div>'''),
page(6, '<div class="d6">' + ''.join(f'<div class="fc"><i></i><em>{e(s6[k])}</em><b>{e(s6[k+1])}</b><p>{e(s6[k+2])}</p></div>' for k in (4, 7, 10)) + '</div>'),
]
css = open(sys.argv[1] + '/deck.css').read()
open(sys.argv[1] + '/deck.html', 'w').write(f'<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Learn Cue in one minute</title><style>{css}</style></head><body>{"".join(P)}</body></html>')
