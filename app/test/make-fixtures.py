# 노트 페이지 PDF와 노트 있는 최소 PPTX 생성: python3 test/make-fixtures.py
import zipfile, os
out = os.path.join(os.path.dirname(__file__), "fixtures")

def pdf():
    pages = [("Slide One", ["Note A1", "Note A2"]), ("Slide Two", ["Note B1"])]
    objs = ["<< /Type /Catalog /Pages 2 0 R >>",
            "<< /Type /Pages /Kids [%s] /Count 2 >>" % " ".join(f"{4+2*i} 0 R" for i in range(2)),
            "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"]
    for i, (title, notes) in enumerate(pages):
        txt = f"BT /F1 36 Tf 72 600 Td ({title}) Tj ET\n"
        for j, n in enumerate(notes):
            txt += f"BT /F1 14 Tf 72 {300-20*j} Td ({n}) Tj ET\n"
        objs.append(f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents {5+2*i} 0 R >>")
        objs.append(f"<< /Length {len(txt)} >>\nstream\n{txt}endstream")
    b = b"%PDF-1.4\n"; offs = []
    for i, o in enumerate(objs):
        offs.append(len(b)); b += f"{i+1} 0 obj\n{o}\nendobj\n".encode()
    x = len(b)
    b += f"xref\n0 {len(objs)+1}\n0000000000 65535 f \n".encode()
    for o in offs: b += f"{o:010d} 00000 n \n".encode()
    b += f"trailer\n<< /Size {len(objs)+1} /Root 1 0 R >>\nstartxref\n{x}\n%%EOF".encode()
    open(f"{out}/notes-page.pdf", "wb").write(b)

NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"'
REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
def rels(items):
    return '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + "".join(
        f'<Relationship Id="{i}" Type="{REL}/{t}" Target="{g}"/>' for i, t, g in items) + "</Relationships>"
def notes(paras):
    ps = "".join(f"<a:p><a:r><a:t>{p}</a:t></a:r></a:p>" for p in paras)
    sp = lambda ty, body: f'<p:sp><p:nvSpPr><p:cNvPr id="1" name="x"/><p:cNvSpPr/><p:nvPr><p:ph type="{ty}"/></p:nvPr></p:nvSpPr><p:txBody>{body}</p:txBody></p:sp>'
    return f'<?xml version="1.0"?><p:notes {NS}><p:cSld><p:spTree>{sp("sldImg","<a:p><a:r><a:t>IMG</a:t></a:r></a:p>")}{sp("body",ps)}{sp("sldNum","<a:p><a:r><a:t>9</a:t></a:r></a:p>")}</p:spTree></p:cSld></p:notes>'

def pptx():
    z = zipfile.ZipFile(f"{out}/notes.pptx", "w")
    # 표시 순서: slide2.xml이 1장, slide1.xml이 2장 (순서 해석 검증)
    z.writestr("ppt/presentation.xml", f'<?xml version="1.0"?><p:presentation {NS}><p:sldIdLst><p:sldId id="256" r:id="rId2"/><p:sldId id="257" r:id="rId1"/></p:sldIdLst></p:presentation>')
    z.writestr("ppt/_rels/presentation.xml.rels", rels([("rId1", "slide", "slides/slide1.xml"), ("rId2", "slide", "slides/slide2.xml")]))
    for n, paras in ((1, ["Second slide note"]), (2, ["First note line 1", "First note line 2"])):
        z.writestr(f"ppt/slides/slide{n}.xml", f'<?xml version="1.0"?><p:sld {NS}><p:cSld><p:spTree/></p:cSld></p:sld>')
        z.writestr(f"ppt/slides/_rels/slide{n}.xml.rels", rels([("rId1", "notesSlide", f"../notesSlides/notesSlide{n}.xml")]))
        z.writestr(f"ppt/notesSlides/notesSlide{n}.xml", notes(paras))
    z.close()
def simple_pdf(name, pages, w=800, h=450):
    """pages: [(글자, 링크 URL 또는 None)]. 슬라이드 크기 가로 PDF"""
    n = len(pages)
    objs = ["<< /Type /Catalog /Pages 2 0 R >>",
            "<< /Type /Pages /Kids [%s] /Count %d >>" % (" ".join(f"{4+3*i} 0 R" for i in range(n)), n),
            "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"]
    for i, (text, uri) in enumerate(pages):
        txt = f"BT /F1 36 Tf 72 200 Td ({text}) Tj ET\n"
        annot = f" /Annots [{6+3*i} 0 R]" if uri else ""
        objs.append(f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {w} {h}] /Resources << /Font << /F1 3 0 R >> >> /Contents {5+3*i} 0 R{annot} >>")
        objs.append(f"<< /Length {len(txt)} >>\nstream\n{txt}endstream")
        objs.append(f"<< /Type /Annot /Subtype /Link /Rect [72 180 400 250] /Border [0 0 0] /A << /S /URI /URI ({uri}) >> >>" if uri else "<< >>")
    b = b"%PDF-1.4\n"; offs = []
    for i, o in enumerate(objs):
        offs.append(len(b)); b += f"{i+1} 0 obj\n{o}\nendobj\n".encode()
    x = len(b)
    b += f"xref\n0 {len(objs)+1}\n0000000000 65535 f \n".encode()
    for o in offs: b += f"{o:010d} 00000 n \n".encode()
    b += f"trailer\n<< /Size {len(objs)+1} /Root 1 0 R >>\nstartxref\n{x}\n%%EOF".encode()
    open(f"{out}/{name}", "wb").write(b)

def shapes_pptx():
    """#95 blank.pdf와 짝: 노트 없이 슬라이드 도형 속 글자만. 2장 글자는 PDF에 없고 PPTX에만"""
    z = zipfile.ZipFile(f"{out}/shapes.pptx", "w")
    z.writestr("ppt/presentation.xml", f'<?xml version="1.0"?><p:presentation {NS}><p:sldIdLst><p:sldId id="256" r:id="rId1"/><p:sldId id="257" r:id="rId2"/></p:sldIdLst></p:presentation>')
    z.writestr("ppt/_rels/presentation.xml.rels", rels([("rId1", "slide", "slides/slide1.xml"), ("rId2", "slide", "slides/slide2.xml")]))
    for n, t in ((1, "Recycling plan overview"), (2, "Sorting rules inside a shape")):
        z.writestr(f"ppt/slides/slide{n}.xml", f'<?xml version="1.0"?><p:sld {NS}><p:cSld><p:spTree><p:sp><p:nvSpPr><p:cNvPr id="2" name="s"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:txBody><a:p><a:r><a:t>{t}</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>')
    z.close()

pdf(); pptx(); shapes_pptx()
simple_pdf("many.pdf", [(f"Long deck sample page {i}", None) for i in range(1, 121)]) # #33 120장 썸네일 스크롤. AI 대본 근거가 되게 10자 이상(#95), 접두가 겹쳐 묶이는 건 예전 "Page {i}"와 같음
simple_pdf("steps.pdf", [("Intro", "https://example.com/video"), ("Step", None), ("Step A", None)]) # #37 링크 1개, 2·3장은 같은 단계
simple_pdf("ai3.pdf", [("Why recycling matters", None), ("Sorting rules at home", None), ("Next steps for our team", None)]) # AI 대본: 장마다 글자 10자 이상(#95)
simple_pdf("blank.pdf", [("Recycling plan overview", None), ("", None)]) # #95 2장은 글자 없음: AI에 보내지 않고 비워 둠
