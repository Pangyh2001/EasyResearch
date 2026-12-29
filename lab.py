"""Team workflows. A project is an explicit membership boundary."""

import datetime as dt
import json
import time
from pathlib import Path
from flask import abort, request, send_file
import secrets
import shutil
import accounts


def init(c):
    c.executescript("""
    create table if not exists profiles(name text primary key,grade text,field text,bio text);
    create table if not exists projects(id integer primary key,title text,owner text,members text,goal text,updated integer);
    create table if not exists entries(id integer primary key,kind text,project integer,owner text,person text,title text,stage text,due text,data text,updated integer,version integer default 1);
    create table if not exists replies(id integer primary key,entry integer,author text,body text,stamp integer);
    create table if not exists inbox(id integer primary key,recipient text,entry integer,body text,stamp integer,seen integer default 0);
    create index if not exists inbox_for on inbox(recipient,id);
    create table if not exists attachments(id integer primary key,entry integer,author text,label text,filename text,size integer);
    create table if not exists bookings(id integer primary key,owner text,host text,gpu integer,start text,end text,note text);
    """)


def check(cond, msg="当前账号没有此权限"):
    if not cond:
        abort(400, description=msg)


def clean(value, n=200):
    check(isinstance(value, str) and len(value) <= n, "内容为空或超出长度限制")
    return value.strip()


def date(v, clock=False):
    try:
        fmt = "%Y-%m-%dT%H:%M" if clock else "%Y-%m-%d"
        check(dt.datetime.strptime(v, fmt).strftime(fmt) == v, "请检查日期格式")
    except (TypeError, ValueError):
        check(False, "请填写日期")
    return v


def resources():
    f = Path("resources.json")
    return dict(
        hosts=json.loads(f.read_text()) if f.exists() else {}, now=int(time.time())
    )


def handle(c, x):
    action = x.get("op", "view")
    q = c.execute
    q("begin" if action in ("view", "metrics") else "begin immediate")
    u = accounts.current(c)
    check(u, "请先登录")
    me, role = u["name"], u["role"]
    if action == "metrics":
        return resources()
    manager = role in ("管理员", "导师", "负责人")
    now = int(time.time())
    people = {
        r["name"]: dict(r)
        for r in q(
            "select u.name,u.role,p.grade,p.field,p.bio from users u left join profiles p on u.name=p.name where u.active=1"
        )
    }
    projects = {}
    for r in q("select * from projects order by updated desc"):
        p = dict(r)
        p["members"] = json.loads(p["members"])
        if me in p["members"]:
            projects[p["id"]] = p

    def notify(names, msg, entry=None):
        qmany = [(n, entry, msg, now) for n in set(names) if n != me and n in people]
        c.executemany(
            "insert into inbox(recipient,entry,body,stamp) values(?,?,?,?)", qmany
        )

    def can_read(r):
        if r["project"] and r["project"] not in projects:
            return False
        if r["owner"] == me:
            return True
        k = r["kind"]
        if k == "周报":
            return r["stage"] != "草稿" and me == r["person"] and manager
        if k == "任务":
            return me == r["person"]
        if k in ("想法", "实验", "成果", "资料") and not r["project"]:
            return False
        return True

    def entry(i):
        r = q("select * from entries where id=?", (i,)).fetchone()
        check(r and can_read(r), "内容已不可见")
        return r

    if action == "download":
        f = q("select * from attachments where id=?", (x["id"],)).fetchone()
        check(f, "附件不存在")
        entry(f["entry"])
        path = Path("uploads") / f["filename"]
        check(path.is_file(), "文件暂不可用")
        response = send_file(
            path.resolve(),
            as_attachment=True,
            download_name=f["label"],
            mimetype="application/octet-stream",
        )
        response.headers["X-Content-Type-Options"] = "nosniff"
        return response
    if action == "view":
        rows = []
        idx = {}
        for r in q("select * from entries order by updated desc,id desc"):
            if can_read(r):
                z = dict(r)
                z.update(data=json.loads(z["data"]), comments=[], files=[])
                idx[r["id"]] = z
                rows.append(z)
        for r in q("select id,entry,label,size from attachments order by id"):
            if r["entry"] in idx:
                idx[r["entry"]]["files"].append(dict(r))
        for r in q("select * from replies order by id"):
            if r["entry"] in idx:
                idx[r["entry"]]["comments"].append(dict(r))
        mail = [
            dict(r)
            for r in q(
                "select * from inbox where recipient=? order by id desc limit 100",
                (me,),
            )
            if not r["entry"] or r["entry"] in idx
        ]
        bookings = [
            dict(z)
            for z in q(
                "select * from bookings where end>? order by start",
                (dt.datetime.now().strftime("%Y-%m-%dT%H:%M"),),
            )
        ]
        return dict(
            people=list(people.values()),
            projects=list(projects.values()),
            entries=rows,
            mail=mail,
            bookings=bookings,
            **resources(),
        )
    if action == "profile":
        q(
            "insert or replace into profiles values(?,?,?,?)",
            (me, clean(x["grade"], 60), clean(x["field"]), clean(x["bio"], 500)),
        )
    elif action == "seen":
        q("update inbox set seen=1 where recipient=? and id<=?", (me, x["id"]))
    elif action == "project":
        check(manager)
        pid = x.get("id", 0)
        check(not pid or (pid in projects and projects[pid]["owner"] == me))
        title = clean(x["title"], 80)
        check(
            title
            and isinstance(x["members"], list)
            and all(n in people for n in x["members"]),
            "请检查项目名称和成员",
        )
        members = sorted(set(x["members"] + [me]))
        vals = (title, me, json.dumps(members), clean(x["goal"], 2000), now)
        if pid:
            q(
                "update projects set title=?,owner=?,members=?,goal=?,updated=? where id=?",
                (*vals, pid),
            )
        else:
            q(
                "insert into projects(title,owner,members,goal,updated) values(?,?,?,?,?)",
                vals,
            )
        notify(members, "项目更新 · " + title)
    elif action == "book":
        host, g = x["host"], x["gpu"]
        check(host in ("A100", "A6000") and type(g) == int and 0 <= g < 8)
        start, end = date(x["start"], True), date(x["end"], True)
        check(
            start < end and end > dt.datetime.now().strftime("%Y-%m-%dT%H:%M"),
            "结束时间须晚于当前时间及开始时间",
        )
        check(
            not q(
                "select 1 from bookings where host=? and gpu=? and start<? and end>?",
                (host, g, end, start),
            ).fetchone(),
            "所选时段已有预约，请换一个时间",
        )
        q(
            "insert into bookings(owner,host,gpu,start,end,note) values(?,?,?,?,?,?)",
            (me, host, g, start, end, clean(x["note"])),
        )
    elif action == "cancel":
        check(q("delete from bookings where id=? and owner=?", (x["id"], me)).rowcount)
    elif action == "comment":
        r = entry(x["id"])
        body = clean(x["body"], 2000)
        check(body, "请输入评论")
        q(
            "insert into replies(entry,author,body,stamp) values(?,?,?,?)",
            (r["id"], me, body, now),
        )
        notify([r["owner"], r["person"]], "收到评论 · " + r["title"], r["id"])
    elif action == "progress":
        r = entry(x["id"])
        check(x.get("version") == r["version"], "内容有更新，请刷新")
        stage = clean(x["stage"])
        comment = clean(x.get("feedback", ""), 4000)
        if r["kind"] == "周报":
            check(
                manager
                and r["person"] == me
                and r["stage"] == "待批阅"
                and stage in ("已批阅", "需修改")
            )
            check(comment, "请填写批阅意见")
        elif r["kind"] == "任务":
            check(
                (
                    r["person"] == me
                    and (r["stage"], stage)
                    in [("待开始", "进行中"), ("进行中", "待审核")]
                )
                or (
                    r["owner"] == me
                    and r["stage"] == "待审核"
                    and stage in ("已完成", "进行中")
                )
            )
        else:
            check(False)
        q(
            "update entries set stage=?,updated=?,version=version+1 where id=?",
            (stage, now, r["id"]),
        )
        q(
            "insert into replies(entry,author,body,stamp) values(?,?,?,?)",
            (r["id"], me, stage + "　" + comment, now),
        )
        notify([r["person"], r["owner"]], stage + " · " + r["title"], r["id"])
    elif action == "save":
        k = x["kind"]
        check(k in ("任务", "周报", "组会", "公告", "实验", "想法", "成果", "资料"))
        pid = x.get("project", 0)
        check(type(pid) == int and (not pid or pid in projects))
        prev = entry(x["id"]) if x.get("id") else None
        if prev:
            check(prev["owner"] == me and prev["kind"] == k and prev["project"] == pid)
            check(prev["version"] == x.get("version"), "内容已更新，请刷新")
        audience = projects[pid]["members"] if pid else list(people)
        person = clean(x.get("person", ""), 30)
        title = clean(x["title"], 150)
        check(title, "请填写标题")
        due = clean(x.get("due", ""), 32)
        if due:
            date(due, k == "组会")
        stage = clean(x.get("stage", ""), 25)
        data = x.get("data", {})
        check(isinstance(data, dict) and len(data) <= 15)
        data = {clean(a, 32): clean(b, 5500) for a, b in data.items()}
        check(
            not data.get("链接") or data["链接"].startswith("https://"),
            "请使用 https 链接",
        )
        if k in ("任务", "组会", "公告"):
            check(manager or (k == "任务" and person == me))
        if k in ("周报", "任务"):
            if k != "周报" or stage != "草稿" or person:
                check(person in audience and person in people, "请选择有效成员")
            if k == "周报":
                if person:
                    check(
                        person != me
                        and people[person]["role"] in ("导师", "负责人", "管理员"),
                        "请选择其他批阅人",
                    )
                check(
                    stage in ("草稿", "待批阅")
                    and (not prev or prev["stage"] in ("草稿", "需修改"))
                )
                check(stage == "草稿" or data.get("本周进展"), "请填写本周进展")
            else:
                stage = prev["stage"] if prev else "待开始"
                check(not prev or prev["person"] == person)
            audience = [person] if stage != "草稿" else []
        elif k in ("组会", "公告"):
            if k == "组会":
                check(due, "请填写组会时间")
            stage = "已发布"
        else:
            if not pid:
                audience = []
        if k not in ("任务", "周报"):
            person = ""
        vals = (
            k,
            pid,
            me,
            person,
            title,
            stage,
            due,
            json.dumps(data, ensure_ascii=False),
            now,
        )
        if prev:
            eid = prev["id"]
            q(
                "update entries set kind=?,project=?,owner=?,person=?,title=?,stage=?,due=?,data=?,updated=?,version=version+1 where id=?",
                (*vals, eid),
            )
        else:
            eid = q(
                "insert into entries(kind,project,owner,person,title,stage,due,data,updated) values(?,?,?,?,?,?,?,?,?)",
                vals,
            ).lastrowid
        if request.mimetype == "multipart/form-data":
            upload = request.files.get("file")
            check(upload and upload.filename, "请先选择附件")
            filename = Path(upload.filename.replace(chr(92), "/")).name
            check(
                len(filename) <= 150
                and not any(ord(i) < 32 for i in filename)
                and Path(filename).suffix.lower()
                in (
                    ".pdf",
                    ".png",
                    ".jpg",
                    ".jpeg",
                    ".pptx",
                    ".docx",
                    ".xlsx",
                    ".csv",
                    ".txt",
                    ".md",
                ),
                "仅支持 PDF、常用图片、Office 文档、CSV 和文本",
            )
            buf = upload.read(15 * 1024 * 1024 + 1)
            check(0 < len(buf) <= 15 * 1024 * 1024, "单个附件需在 15 MiB 以内")
            used = q(
                "select coalesce(sum(size),0) from attachments where author=?", (me,)
            ).fetchone()[0]
            check(used + len(buf) <= 250 * 1024 * 1024, "个人附件已达 250 MiB 上限")
            check(shutil.disk_usage(".").free > 20 * 1024**3, "服务器存储空间不足")
            folder = Path("uploads")
            folder.mkdir(mode=0o700, exist_ok=True)
            path = folder / secrets.token_hex(24)
            with path.open("xb") as out:
                out.write(buf)
            q(
                "insert into attachments(entry,author,label,filename,size) values(?,?,?,?,?)",
                (eid, me, filename, path.name, len(buf)),
            )
        notify(audience, k + " · " + title, eid)
        return dict(id=eid)
    else:
        check(False)
    return {}
