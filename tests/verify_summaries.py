"""Use a disposable database and a deterministic, offline model."""

import tempfile
import os
import secrets
import threading
import json
import io
import gc
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from unittest.mock import patch

root = Path.cwd()
with tempfile.TemporaryDirectory() as tmp:
    os.chdir(tmp)
    Path(".session").write_bytes(os.urandom(48))
    os.environ.update(
        EASYRESEARCH_API_KEY="offline",
        EASYRESEARCH_API_URL="https://example.invalid/v1/chat/completions",
        EASYRESEARCH_MODEL="test",
    )
    import portal as p

    p.app.testing = True
    p.papers = lambda: {
        i: dict(
            title=i,
            date="2026",
            venue="ACL",
            abstract="" if i == "none" else "public abstract",
        )
        for i in ("a", "b", "none")
    }
    a, b, guest = [p.app.test_client() for _ in range(3)]

    def api(client, action, status=200, **x):
        res = client.post("/api/" + action, json=x, headers={"X-Lab": "1"})
        assert res.status_code == status, (res.status_code, action)
        return res.json

    pw = secrets.token_urlsafe(15)
    with p.db() as c:
        code = p.accounts.bootstrap(c)
    api(a, "register", name="test1", pw=pw, code=code)
    api(
        b,
        "register",
        name="test2",
        pw=pw,
        code=api(a, "invite", role="组员", pw=pw)["code"],
    )
    api(guest, "ask", 400, ids=["a"])
    api(a, "ask", 400, ids=["none"])
    assert api(a, "ask", ids=["a"], readOnly=True)["missing"]
    start = threading.Event()
    release = threading.Event()

    class Model:
        count = 0

        def open(self, req, timeout):
            self.count += 1
            start.set()
            assert release.wait(8)
            return io.BytesIO(
                json.dumps(
                    dict(
                        choices=[
                            dict(
                                message=dict(
                                    content=json.dumps(
                                        dict(
                                            idea="shared " + str(self.count),
                                            problem="problem",
                                            method="method",
                                            result="result",
                                        )
                                    )
                                )
                            )
                        ],
                        usage=dict(total_tokens=31),
                    )
                ).encode()
            )

    model = Model()
    with patch.object(p.net, "build_opener", return_value=model):
        with ThreadPoolExecutor() as pool:
            first = pool.submit(api, a, "ask", ids=["a"])
            assert start.wait(8)
            assert api(b, "summary_status")["busy"] == ["a"]
            assert api(b, "ask", 202, ids=["a"])["pending"]
            release.set()
            first_answer = first.result()["answer"]
            assert json.loads(first_answer)["idea"] == "shared 1"
        assert api(b, "ask", ids=["a"], readOnly=True) == {
            "cached": True,
            "answer": first_answer,
        }
        assert (
            model.count == 1
            and api(b, "state")["used"] == 0
            and api(a, "state")["used"] == 1
        )
        api(b, "ask", ids=["a"], question="personal question")
        api(b, "ask", ids=["a", "b"])
        assert api(b, "state")["summary"] == dict(ready=["a"], busy=[])
        assert api(a, "ask", ids=["a"])["answer"] == first_answer
        with patch.object(model, "open", side_effect=TimeoutError):
            api(b, "ask", 502, ids=["b"])
        assert api(b, "state")["used"] == 2 and api(b, "summary_status")["busy"] == []
        api(a, "ask", ids=["b"])
        assert set(api(b, "summary_status")["ready"]) == {"a", "b"}
        with p.db() as c:
            for _ in range(100):
                c.execute(
                    "insert into calls(name,day) values(?,?)",
                    ("test2", str(p.dt.date.today())),
                )
        assert api(b, "ask", ids=["b"])["cached"]
        assert api(b, "state")["used"] == 102
        api(b, "ask", ids=["b"], question="personal")
        api(b, "writing", text="test", kind="实验", consent=True)
        import scholar_worker as w

        with patch.object(w, "persist"), patch.object(w, "timed", lambda _, fn: fn()):
            w.ask(dict(owner="test2", topic="sample", data={}), "test", "test", [])
        assert api(b, "state")["used"] == 105
    c.close()
    p.c.close()
    gc.collect()
    os.chdir(root)
    print(
        "PASS: concurrent readers, reuse, usage above previous daily limits, isolation, failure recovery, retry"
    )
