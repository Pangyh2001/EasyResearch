import os
import sys
import tempfile
import secrets
import json
from pathlib import Path

root = Path.cwd()
sys.path.insert(0, str(root))
with tempfile.TemporaryDirectory() as tmp:
    os.chdir(tmp)
    Path(".session").write_bytes(secrets.token_bytes(48))
    import portal as p
    import scholar_worker as w

    client = p.app.test_client()
    headers = {"X-Lab": "1"}
    with p.db() as c:
        code = p.accounts.bootstrap(c)
    assert (
        client.post(
            "/api/register",
            headers=headers,
            json=dict(name="test0", pw=secrets.token_urlsafe(24), code=code),
        ).status_code
        == 200
    )

    def call(op, status=200, **kw):
        res = client.post("/api/study", headers=headers, json=dict(op=op, **kw))
        assert res.status_code == status, (res.status_code, res.json)
        return res.json

    i = call("create", topic="test research", mode="online")["id"]
    data = dict(
        skill="research",
        papers=[
            dict(title="Paper", venue="ACL", body="a", id="1"),
            dict(title="Study", venue="ACL", body="b", id="2"),
        ],
        motives=[dict(title="M", text="M [1]")],
        ideas=[dict(title="I", text="I [1]")],
        motivesPick=0,
        ideasPick=0,
        plan="P [1]",
        critique="check",
        ideasDraft={},
        terms=["ensemble"],
    )
    with p.db() as c:
        c.execute(
            "update studies set data=?,step=3,status='done' where id=?",
            (json.dumps(data), i),
        )

    def simulate(stage):
        job = call("get", id=i)

        def fake(j, msg, prompt, context):
            rev = [None, w.motivation(data)[0], w.brief_schema(False), None][
                stage
            ] or "修订 [1]"
            return dict(answer="回答 [1]", revision=rev)

        w.ask = fake
        w.discuss(job)

    def info(stage):
        return dict(id=i, version=call("get", id=i)["stamp"], stage=stage, choice=0)

    for stage in range(4):
        args = info(stage)
        call("chat", message="hello", edit=True, **args)
        call("chat", 400, message="bad", **args)
        simulate(stage)
        call("adopt", 400, turn=0, **args)
        j = call("get", id=i)
        assert j["status"] == "done" and j["data"]["threads"][f"{stage}-0"][0].get(
            "proposal"
        ), j
        new = call("adopt", turn=0, **info(stage))["id"]
        copy = call("get", id=new)
        if stage < 3:
            assert (
                new != i
                and "plan" not in copy["data"]
                and "ideasDraft" not in copy["data"]
            )
            assert call("get", id=i)["data"]["plan"] == "P [1]"
            if stage == 0:
                assert copy["status"] == "run" and copy["step"] == 1
            else:
                assert copy["status"] == "wait" and copy["step"] == stage
        else:
            assert new == i and copy["data"]["plan"] == "修订 [1]"
    call("chat", message="停止测试", **info(1))
    job = call("get", id=i)
    call("stop", id=i)
    try:
        w.discuss(job)
    except w.Stop:
        pass
    else:
        raise AssertionError("stale response")
    assert call("get", id=i)["status"] == "done"
    call("chat", 400, message="bad", **dict(info(1), choice=99))
    print(
        "PASS four discussions, branch isolation, stale writes, cancellation, adoption"
    )
    os.chdir(root)
