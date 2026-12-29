import tempfile
import os
import json
import secrets
import gc
import io
from pathlib import Path

root = Path.cwd()
with tempfile.TemporaryDirectory() as temp:
    os.chdir(temp)
    Path(".session").write_bytes(os.urandom(48))
    import portal as p

    p.app.testing = True
    clients = {
        n: p.app.test_client()
        for n in ("lead", "student", "teacher", "other", "admin", "guest")
    }

    def post(n, op, expected=200, file=False, **data):
        payload = dict(op=op, **data)
        args = (
            dict(
                data={
                    "record": json.dumps(payload),
                    "file": (io.BytesIO(b"demo"), "report.txt"),
                }
            )
            if file
            else dict(json=payload)
        )
        r = clients[n].post("/api/lab", headers={"X-Lab": "1"}, **args)
        assert r.status_code == expected, (op, r.status_code, r.json)
        return r.json

    for n, role in [
        ("admin", "管理员"),
        ("lead", "负责人"),
        ("teacher", "导师"),
        ("student", "组员"),
        ("other", "组员"),
    ]:
        with p.db() as c:
            code = (
                p.accounts.bootstrap(c)
                if role == "管理员"
                else p.accounts.issue(c, role, "admin")
            )
        assert (
            clients[n]
            .post(
                "/api/register",
                json=dict(name=n, pw=secrets.token_urlsafe(20), code=code),
                headers={"X-Lab": "1"},
            )
            .status_code
            == 200
        )
    post("guest", "metrics", 400)
    post("student", "project", 400, title="test", members=[])
    post("lead", "project", title="test", members=["student", "teacher"], goal="goal")
    assert not post("other", "view")["projects"]
    report = dict(
        kind="周报",
        project=1,
        person="teacher",
        title="week",
        stage="草稿",
        data={"本周进展": "done"},
    )
    post("student", "save", file=True, **report)

    def rows(n):
        return post(n, "view")["entries"]

    assert not any(rows(n) for n in ("admin", "lead", "other", "teacher"))
    assert clients["teacher"].get("/attachment/1").status_code == 400
    report.update(stage="待批阅", id=1, version=1)
    post("student", "save", **report)
    assert rows("teacher")[0]["data"]["本周进展"] == "done"
    assert not rows("lead") and not rows("admin")
    r = clients["teacher"].get("/attachment/1")
    assert r.status_code == 200 and r.data == b"demo"
    r.close()
    post("lead", "progress", 400, id=1, version=2, stage="已批阅", feedback="abc")
    post("teacher", "progress", id=1, version=2, stage="需修改", feedback="abc")
    report.update(version=3)
    post("student", "save", **report)
    post("teacher", "progress", id=1, version=4, stage="已批阅", feedback="good")
    assert rows("student")[0]["stage"] == "已批阅"
    post("student", "save", 400, kind="任务", project=1, person="teacher", title="a")
    post("lead", "save", kind="任务", project=1, person="student", title="a")
    for i, (n, stage) in enumerate(
        [("student", "进行中"), ("student", "待审核"), ("lead", "已完成")]
    ):
        post(n, "progress", id=2, version=i + 1, stage=stage)
    post(
        "teacher",
        "save",
        kind="组会",
        title="meeting",
        project=1,
        due="2027-12-15T15:00",
    )
    post("student", "save", kind="想法", title="private")
    assert not rows("other") and not rows("admin")
    post("lead", "project", id=1, title="test", goal="g", members=["student"])
    assert (
        not rows("teacher")
        and clients["teacher"].get("/attachment/1").status_code == 400
    )
    book = dict(
        host="A6000",
        gpu=3,
        start="2099-12-15T15:00",
        end="2099-12-15T17:00",
        note="test",
    )
    post("student", "book", **book)
    post("other", "book", 400, **book)
    post("other", "cancel", 400, id=1)
    post("student", "cancel", id=1)
    print(
        "PASS: isolated memberships, report approval, roles, draft privacy, attachments, tasks, calendar, reservation conflicts"
    )
    c.close()
    p.c.close()
    gc.collect()
    os.chdir(root)
