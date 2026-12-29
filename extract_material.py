"""Isolated text extraction. Never run embedded content or resolve links."""

import sys
import io
import zipfile
import xml.etree.ElementTree as ET

if sys.platform == "linux":
    import resource

    resource.setrlimit(resource.RLIMIT_AS, (600000000, 600000000))
    resource.setrlimit(resource.RLIMIT_CPU, (30, 30))
data = sys.stdin.buffer.read(12582913)
ext = sys.argv[1]
if ext == "pdf":
    import pypdf

    doc = pypdf.PdfReader(io.BytesIO(data))
    chunks = []
    total = 0
    empty = []
    for i in range(len(doc.pages)):
        page = (doc.pages[i].extract_text() or "").strip()
        if not page:
            empty.append(i + 1)
            continue
        chunks.append("p." + str(i + 1) + " " + page)
        total += len(chunks[-1])
        if total > 180000:
            sys.exit(42)
    if empty:
        print(",".join(map(str, empty[:100])), file=sys.stderr)
    text = "\n".join(chunks)
elif ext == "docx":
    with zipfile.ZipFile(io.BytesIO(data)) as f:
        if f.getinfo("word/document.xml").file_size > 12000000:
            raise ValueError()
        xml = f.read("word/document.xml")
        if b"<!" in xml:
            raise ValueError()
        ns = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
        text = "\n".join(
            "".join(t.text or "" for t in p.iter(ns + "t"))
            for p in ET.fromstring(xml).iter(ns + "p")
        )
else:
    text = data.decode("utf-8-sig")
if "\x00" in text or len(text.strip()) < 10:
    raise ValueError()
if len(text.strip()) > 180000:
    sys.exit(42)
sys.stdout.buffer.write(text.strip().encode())
