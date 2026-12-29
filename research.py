import json
import time
from flask import abort
import accounts
import research_tools


def extract(f):
    import sys
    import subprocess
    import os
    from pathlib import Path

    ext = (f.filename or "").split(".")[-1].lower() if f else ""
    if ext not in ("pdf", "docx", "md", "txt", "csv"):
        abort(400, description="支持 PDF、DOCX、MD、TXT 和 CSV")
    data = f.read(12582913)
    if len(data) > 12582912:
        abort(400, description="单个文件最大 12 MB")
    try:
        r = subprocess.run(
            [
                sys.executable,
                "-I",
                str(Path(__file__).with_name("extract_material.py")),
                ext,
            ],
            input=data,
            timeout=40,
            capture_output=True,
            check=True,
            env={k: os.environ[k] for k in ("SystemRoot", "LANG") if k in os.environ},
        )
        missing = r.stderr.decode("utf8", "ignore").splitlines()
        return dict(
            text=r.stdout.decode("utf8"),
            missing=missing[-1]
            if ext == "pdf"
            and missing
            and all(v.isdigit() for v in missing[-1].split(","))
            else "",
        )
    except subprocess.CalledProcessError as e:
        if e.returncode == 42:
            abort(
                400,
                description="单份材料超过 18 万字符，请按章节分批上传。没有截取前文。",
            )
        abort(400, description="没有提取到可用文字，请检查文件格式或对扫描件做 OCR。")
    except Exception:
        abort(
            400,
            description="提取失败，请使用可复制文字的文档或 UTF-8 文本。扫描件请先做 OCR。",
        )


def init(c):
    c.execute("""create table if not exists studies(
 id integer primary key,owner text,topic text,step integer,status text,
 info text,data text,stamp integer)""")


def handle(c, x):
    user = accounts.current(c)
    if not user:
        abort(400, description="请登录")
    name = user["name"]
    op = x.get("op")
    q = c.execute
    if op == "list":
        return dict(
            rows=[
                dict(r)
                for r in q(
                    "select id,topic,step,status,info,json_extract(data,'$.parentStudy') as parentStudy from studies where owner=? order by stamp desc,id desc",
                    (name,),
                )
            ]
        )
    q("begin immediate")
    if op == "create":
        topic = x.get("topic")
        if not isinstance(topic, str) or not 2 <= len(topic.strip()) <= 300:
            abort(400, description="请输入 2–300 字研究方向")
        if (
            q(
                "select count(*) from studies where owner=? and status='run'", (name,)
            ).fetchone()[0]
            >= 2
        ):
            abort(400, description="已有两项研究在运行")
        material = x.get("material", "")
        docs = x.get("documents", [])
        if not isinstance(docs, list) or len(docs) > 20:
            abort(400, description="每项研究最多 20 份材料")
        files = []
        for doc in docs:
            if (
                not isinstance(doc, dict)
                or doc.get("role") not in ("own", "ref", "other")
                or not isinstance(doc.get("text"), str)
                or not doc["text"].strip()
            ):
                abort(400, description="请检查材料和用途")
            files.append(
                dict(
                    name=str(doc.get("name", ""))[:200],
                    role=doc["role"],
                    text=doc["text"].strip(),
                )
            )
        if files:
            material = "\n\n".join(f["text"] for f in files)
        mode = x.get("mode", "online")
        if (
            mode not in ("online", "conference")
            or not isinstance(material, str)
            or len(material) > 180000
        ):
            abort(400, description="每项研究最多 18 万字符，请按章节分批研究")
        if material and x.get("consent") is not True:
            abort(400, description="请先确认材料可发送至模型服务")
        task = x.get("skill", "research")
        if task not in ("auto", "data", "review", "research"):
            abort(400, description="未知工具")
        skill = research_tools.select(topic, material.strip(), task)
        if task == "auto" and (
            x.get("route", "auto") != "auto"
            or (
                files
                and skill == "review"
                and not any(
                    w in topic.lower() for w in ("审稿", "评审", "审阅", "review")
                )
            )
        ):
            skill = "research"
        if skill == "review" and len(material.strip()) < 100:
            abort(400, description="请上传或粘贴至少 100 字论文内容，或选择文献调研")
        if skill == "data":
            try:
                research_tools.analyze(material.strip())
            except research_tools.ToolError as e:
                abort(400, description=str(e))
        route = x.get("route", "auto")
        if route not in ("auto", "explore", "extend"):
            abort(400)
        own = any(f["role"] == "own" for f in files)
        if skill == "research" and route == "extend" and not own:
            abort(400, description="延续式研究需要标明至少一份「我的已有工作」")
        route = ("extend" if own else "explore") if route == "auto" else route
        data = dict(
            mode=mode, material=material.strip(), skill=skill, automatic=task == "auto"
        )
        if skill == "research":
            data["route"] = route
            data["documents"] = [
                dict(name=f["name"], role=f["role"], size=len(f["text"])) for f in files
            ]
        initial = json.dumps(data, ensure_ascii=False)
        return dict(
            id=q(
                "insert into studies values(null,?,?,0,'run','排队中',?,?)",
                (name, topic.strip(), initial, time.time()),
            ).lastrowid
        )
    row = q(
        "select * from studies where id=? and owner=?", (int(x.get("id") or 0), name)
    ).fetchone()
    if not row:
        abort(400, description="研究记录不存在")
    d = json.loads(row["data"])
    s = row["step"]
    if op == "delete":
        if row["status"] == "run":
            abort(400, description="请先暂停")
        q("delete from studies where owner=? and id=?", (name, row["id"]))
        return {}
    if op == "get":
        return dict(dict(row), data=d)
    if op == "stop" and row["status"] == "run" and "chatJob" in d:
        job = d.pop("chatJob")
        d["threads"][job["thread"]][-1]["error"] = "已停止回复"
        q(
            "update studies set status=?,info=?,data=?,stamp=? where id=?",
            (job["status"], job["info"], json.dumps(d), time.time(), row["id"]),
        )
        return {}
    if op in ("chat", "adopt"):
        if (
            row["status"] not in ("wait", "done", "error")
            or d.get("skill", "research") != "research"
            or "explainJob" in d
        ):
            abort(400, description="请等当前任务完成或先暂停")
        stage = x.get("stage")
        i = x.get("choice")
        if type(stage) != int or not 0 <= stage <= min(3, s) or type(i) != int:
            abort(400)
        key = ["reviewNote", "motives", "ideas", "plan"][stage]
        choices = max(1, len(d.get(key, []))) if stage in (1, 2) else 1
        if not 0 <= i < choices:
            abort(400)
        tid = f"{stage}-{i}"
        turns = d.setdefault("threads", {}).setdefault(tid, [])
        if x.get("version") != row["stamp"]:
            abort(400, description="研究内容已更新，请刷新后重试")
        if op == "chat":
            text = x.get("message")
            if not isinstance(text, str) or not 1 <= len(text.strip()) <= 6000:
                abort(400, description="请输入 1–6000 字")
            edit = x.get("edit") is True
            if edit and stage == 0 and len(d.get("papers", [])) < 2:
                abort(400, description="请先完成文献检索")
            if edit and not d.get("papers"):
                abort(400, description="尚无可引用文献，请先追问或继续检索")
            turns.append(dict(user=text.strip(), edit=edit))
            d["chatJob"] = dict(
                thread=tid,
                stage=stage,
                i=i,
                key=key,
                status=row["status"],
                info=row["info"],
            )
            q(
                "update studies set status='run',info='正在回复',data=?,stamp=? where id=?",
                (json.dumps(d, ensure_ascii=False), time.time(), row["id"]),
            )
            return {}
        n = x.get("turn")
        if type(n) != int or not 0 <= n < len(turns) or "proposal" not in turns[n]:
            abort(400)
        turn = turns[n]
        new = turn["proposal"]
        if turn.get("accepted"):
            abort(400, description="此版本已经采纳")
        old = d.get(key)
        if stage in (1, 2):
            if old:
                turn["previous"] = old[i]
                old[i] = new
            else:
                d[key] = [new]
        else:
            if old:
                turn["previous"] = old
            d[key] = new
        turn["accepted"] = True
        branch = stage < s
        if branch:
            d["threads"] = {
                k: v for k, v in d["threads"].items() if int(k.split("-")[0]) <= stage
            }
            d["events"] = [e for e in d.get("events", []) if e["stage"] <= stage]
            for label, level in [("motives", 1), ("ideas", 2)]:
                if level >= stage:
                    d.pop(label + "Pick", None)
                    d.pop(label + "Draft", None)
                if level > stage:
                    for suffix in ("", "Draft", "Check", "CheckLog"):
                        d.pop(label + suffix, None)
                    d.get("screened", {}).pop(label, None)
            for field in ("plan", "planDraft", "critique"):
                d.pop(field, None)
            d["parentStudy"] = row["id"]
        d.pop("insufficient", None)
        step = max(1, stage)
        status = ["run", "wait", "wait", "done"][stage]
        info = ["调研已更新 · 重新分析动机", "选择动机", "选择创新方案", "已完成"][
            stage
        ]
        args = (step, status, info, json.dumps(d, ensure_ascii=False), time.time())
        if branch:
            return dict(
                id=q(
                    "insert into studies values(null,?,?,?,?,?,?,?)",
                    (name, row["topic"], *args),
                ).lastrowid
            )
        q(
            "update studies set step=?,status=?,info=?,data=?,stamp=? where id=?",
            (*args, row["id"]),
        )
        return dict(id=row["id"])
    if op == "explain" and row["status"] in ("wait", "done"):
        key = x.get("key")
        i = x.get("choice")
        if (
            key not in ("motives", "ideas")
            or type(i) != int
            or not 0 <= i < len(d.get(key, []))
        ):
            abort(400)
        if d[key][i].get("intro") or (
            key == "ideas" and d[key][i].get("fields", {}).get("example")
        ):
            abort(400, description="已有详细解读，请刷新")
        d["explainJob"] = dict(key=key, i=i, status=row["status"], info=row["info"])
        q(
            "update studies set status='run',info='正在补充详细解读',data=?,stamp=? where id=?",
            (json.dumps(d), time.time(), row["id"]),
        )
        return {}
    if op == "stop" and row["status"] == "run" and "explainJob" in d:
        prev = d.pop("explainJob")
        q(
            "update studies set status=?,info=?,data=?,stamp=? where id=?",
            (prev["status"], prev["info"], json.dumps(d), time.time(), row["id"]),
        )
        return {}
    if op == "stop" and row["status"] == "run":
        q(
            "update studies set status='error',info='已暂停',stamp=? where id=?",
            (time.time(), row["id"]),
        )
        return {}
    if op == "next" and row["status"] in ("wait", "error"):
        if row["status"] == "wait":
            key = ["", "motives", "ideas"][s]
            i = x.get("choice")
            if type(i) != int or not 0 <= i < len(d[key]):
                abort(400)
            d[key + "Pick"] = i
            s += 1
        q(
            "update studies set status='run',info='排队中',step=?,data=?,stamp=? where id=?",
            (s, json.dumps(d), time.time(), row["id"]),
        )
        return {}
    abort(400, description="状态已改变，请重新打开研究")
