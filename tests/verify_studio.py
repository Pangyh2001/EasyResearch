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

        z = dict(
            material="document body",
            documents=[dict(role="own", size=13)],
            notesLong=[
                dict(start=1, end=8, note="A", quotes=[]),
                dict(start=9, end=13, note="B", quotes=[]),
            ],
        )
        assert (
            len(w.material_context(z)) == 1
            and len(w.material_context(z)[0]["notes"]) == 2
        )
        for bad in ["【材料2】", "用户工作[1]"]:
            try:
                w.check_refs(z, bad)
            except w.Issue:
                pass
            else:
                raise AssertionError(bad)
        w.check_refs(z, "【材料1】和公开论文[2]")
        w.ask = lambda *args: dict(keep=[2, 2, 0, 999])
        assert w.screen_hits(
            {"data": {}}, [{"title": "mural"}, {"title": "LLM"}], "ideas", 3
        ) == [{"title": "LLM"}]
        w.ask = fake
        print("PASS single-document attribution and relevance selection")
        post("create", route="extend", topic="研究", status=400)
        for roles, expected in [
            (["ref"], "explore"),
            (["other"], "explore"),
            (["own", "ref"], "extend"),
        ]:
            docs = [dict(name=role, role=role, text="资料" + role) for role in roles]
            idx = post(
                "create", topic="研究", skill="auto", documents=docs, consent=True
            )["id"]
            obj = post("get", id=idx)["data"]
            assert obj["route"] == expected and [
                r["content"] for r in w.labeled(obj)
            ] == [r["text"] for r in docs]
            post("stop", id=idx)
            post("delete", id=idx)
        print("PASS research modes, provenance")

        for stage in [1, 2, 3]:
            j = post("get", id=k)
            w.graph().invoke(j)
            r = post("get", id=k)
            assert r["step"] == stage and r["status"] == (
                "done" if stage == 3 else "wait"
            )
            if stage < 3:
                post("next", 1, 400, id=k, choice=0)
                post("next", 0, 400, id=k, choice=5)
                post("next", id=k, choice=0)
        assert r["data"]["plan"] == "test [1]" and len(r["data"]["papers"]) == 14
        print("PASS LangGraph reading, counter-search, selections, planning")
        post("create", topic="solar cells", material="private", status=400)
        uid = post("create", topic="solar cells", material="private", consent=True)[
            "id"
        ]
        post("get", 1, 400, id=uid)
        import io
        import zipfile

        def upload(i, f, b, code):
            resp = clients[i].post(
                "/api/material", headers=headers, data={"file": (io.BytesIO(b), f)}
            )
            assert resp.status_code == code, (resp.status_code, resp.json)
            return resp.json

        upload(2, "demo.txt", b"hello world", 400)
        upload(0, "demo.exe", b"hello world", 400)
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w") as z:
            z.writestr(
                "word/document.xml",
                '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:t>hello world</w:t></w:p></w:document>',
            )
        assert upload(0, "test.docx", buf.getvalue(), 200)["text"] == "hello world"
        for ext in ["txt", "md", "csv"]:
            assert (
                upload(0, "demo." + ext, b"hello world", 200)["text"] == "hello world"
            )
        logs = []

        def lookup(provider, term, older):
            logs.append(term)
            if provider == "Crossref":
                raise TimeoutError()
            return list(p.papers().values())

        w.discovery.lookup = lookup
        w.ask = lambda *a: dict(fake(*a), search=["private"])
        w.graph().invoke(post("get", id=uid))
        result = post("get", id=uid)
        assert (
            result["status"] == "wait"
            and "private" not in logs
            and result["data"]["queries"][1][-1] == -1
        )
        post("delete", 1, 400, id=uid)
        post("delete", id=uid)
        post("get", 0, 400, id=uid)
        print(
            "PASS materials, consent, cross-provider fallback, query isolation, deletion"
        )
    import gc

    c.close()
    p.c.close()
    gc.collect()
    os.chdir(base)
