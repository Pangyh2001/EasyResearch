import tempfile
import os
import sys
import secrets
from pathlib import Path

base = Path.cwd()
sys.path.insert(0, str(base))
with tempfile.TemporaryDirectory() as tmp:
    os.chdir(tmp)
    Path(".session").write_bytes(secrets.token_bytes(48))
    import portal as p

    clients = [p.app.test_client() for _ in range(3)]
    headers = {"X-Lab": "1"}
    for i in range(2):
        with p.db() as c:
            code = (
                p.accounts.bootstrap(c)
                if i == 0
                else p.accounts.issue(c, "组员", "test0")
            )
        assert (
            clients[i]
            .post(
                "/api/register",
                headers=headers,
                json=dict(
                    name="test" + str(i), pw=secrets.token_urlsafe(22), code=code
                ),
            )
            .status_code
            == 200
        )

    def post(op, i=0, status=200, **kw):
        r = clients[i].post("/api/study", headers=headers, json=dict(op=op, **kw))
        assert r.status_code == status, (r.status_code, r.json)
        return r.json

    post("list", 2, 400)
    k = post("create", mode="conference", topic="模型可靠性")["id"]
    post("get", 1, 400, id=k)
    post("stop", 1, 400, id=k)
    post("stop", id=k)
    post("next", id=k)
    assert not post("list", 1)["rows"]
    print("PASS account isolation, stop/resume", flush=True)
    if "api" not in sys.argv:
        import scholar_worker as w

        p.papers = lambda: {
            str(i): dict(
                id=str(i),
                date=str(w.dt.date.today()),
                rank="A",
                venue="ACL",
                url="https://example.org/",
                title="reliability " + str(i),
                abstract="sample evidence",
            )
            for i in range(16)
        }

        def fake(j, msg, task, material):
            return dict(
                keep=list(range(1, 9)),
                mechanism="mechanism",
                controls="controls",
                pitfall="pitfall",
                critique="check",
                terms=["reliability"],
                search=["reliability"],
                draft="[1]",
                options=[
                    dict(
                        title="x",
                        text="paper [1]",
                        lead="L",
                        background="B",
                        landscape="P [1]",
                        gap="g",
                        reasoning="r",
                        question="why?",
                        audit=w.motivation({})[0]["audit"],
                    )
                ],
                plan="test [1]",
            )

        w.ask = fake
        import io
        import pypdf
        from pypdf.generic import (
            NameObject as N,
            DictionaryObject as D,
            DecodedStreamObject,
        )

        doc = pypdf.PdfWriter()
        for i in range(44):
            page = doc.add_blank_page(620, 800)
            font = D(
                {
                    N("/Type"): N("/Font"),
                    N("/Subtype"): N("/Type1"),
                    N("/BaseFont"): N("/Helvetica"),
                }
            )
            page[N("/Resources")] = D({N("/Font"): D({N("/F1"): font})})
            stream = DecodedStreamObject()
            stream.set_data(
                b"BT /F1 12 Tf 0 0 Td ("
                + b"Long research paper " * 70
                + str(i + 1).encode()
                + b") Tj ET"
            )
            page[N("/Contents")] = stream
        buf = io.BytesIO()
        doc.write(buf)
        buf.seek(0)
        resp = clients[0].post(
            "/api/material", headers=headers, data={"file": (buf, "long.pdf")}
        )
        assert (
            resp.status_code == 200
            and resp.json["text"].endswith("44")
            and len(resp.json["text"]) > 50000
        )
        print("PASS PDF 44 pages", len(resp.json["text"]))
        original = "研究材料" * 12515 + "ENDMARK"
        assert len(original) == 50067
        uid = post(
            "create",
            topic="帮我调研大模型集成",
            material=original,
            skill="auto",
            consent=True,
            mode="conference",
        )["id"]
        seen = []

        def ask(j, msg, task, m):
            if msg.startswith("长文阅读"):
                seen.append(m)
                return dict(note="note", quotes=[m[-10:], "invalid"])
            return fake(j, msg, task, m)

        w.ask = ask
        j = post("get", id=uid)
        assert j["data"]["skill"] == "research"
        w.read_long(j)
        j = post("get", id=uid)
        assert len(seen) == 3 and seen[-1].endswith("ENDMARK")
        w.graph().invoke(j)
        r = post("get", id=uid)
        assert (
            r["status"] == "wait"
            and len(seen) == 3
            and r["data"]["notesLong"][-1]["end"] == 50067
        )
        assert r["data"]["material"] == original
        post("get", 1, 400, id=uid)
        print("PASS 50067 characters, tail, resume, notes, isolation")
    import gc

    c.close()
    p.c.close()
    gc.collect()
    os.chdir(base)
