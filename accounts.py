"""Account operations for EasyResearch. All mutations run inside BEGIN IMMEDIATE."""

import hashlib
import secrets
import time
from flask import abort, session, jsonify
from werkzeug.security import generate_password_hash, check_password_hash

ADMIN = "管理员"
ROLES = ("组员", "负责人", "导师", ADMIN)
ACTIONS = {
    "login",
    "register",
    "recover",
    "password",
    "recovery",
    "issue_reset",
    "invite",
    "role",
    "access",
    "revoke",
}


def require(ok, msg="权限不足"):
    if not ok:
        abort(400, description=msg)


def digest(token):
    return hashlib.sha256(token.strip().encode()).hexdigest()


def log(c, actor, event, target="", details=""):
    c.execute(
        "insert into audit(stamp,actor,event,target,details) values(?,?,?,?,?)",
        (int(time.time()), actor, event, target, details),
    )


def migrate(c):
    c.execute("begin immediate")
    if "version" not in {r[1] for r in c.execute("pragma table_info(users)")}:
        c.execute("alter table users add column version integer not null default 0")
    if "issuer" not in {r[1] for r in c.execute("pragma table_info(invites)")}:
        c.execute("alter table invites add column issuer text not null default ''")
    c.execute(
        "create table if not exists audit(id integer primary key,stamp integer,actor text,event text,target text,details text)"
    )
    c.execute(
        "create table if not exists recovery(name text primary key,code text not null,expires integer,issuer text)"
    )
    c.execute("create table if not exists attempts(name text,stamp integer)")
    c.execute("create table if not exists initialized(id integer primary key)")
    if c.execute("select 1 from users where role=?", (ADMIN,)).fetchone():
        seal(c)
    c.execute("""create trigger if not exists keep_admin before update of role,active on users
        when old.role='管理员' and old.active=1 and (new.role!='管理员' or new.active!=1)
        and (select count(*) from users where role='管理员' and active=1)<=1
        begin select raise(abort,'last admin'); end""")
    c.execute("""create trigger if not exists keep_admin_delete before delete on users
        when old.role='管理员' and old.active=1 and
        (select count(*) from users where role='管理员' and active=1)<=1
        begin select raise(abort,'last admin'); end""")


def seal(c):
    if c.execute("insert or ignore into initialized values(1)").rowcount:
        log(c, "系统", "关闭管理员初始化")
    c.execute("delete from invites where role=?", (ADMIN,))


def initialized(c):
    return bool(
        c.execute("select 1 from initialized").fetchone()
        or c.execute("select 1 from users where role=?", (ADMIN,)).fetchone()
    )


def issue(c, role, issuer):
    s = secrets.token_urlsafe(24)
    c.execute(
        "insert into invites(rowid,code,role,expires,issuer) values(?,?,?,?,?)",
        (secrets.randbits(52) + 1, digest(s), role, int(time.time()) + 86400, issuer),
    )
    log(c, issuer, "生成邀请码", role)
    return s


def bootstrap(c):
    c.execute("begin immediate")
    if initialized(c):
        log(c, "服务器命令", "拒绝重复初始化")
        return None
    c.execute("delete from invites where role=?", (ADMIN,))
    return issue(c, ADMIN, "服务器命令")


def current(c):
    return c.execute(
        "select * from users where active=1 and name=? and version=?",
        (session.get("user", ""), session.get("version", -1)),
    ).fetchone()


def identify(c, name):
    session.clear()
    session.update(
        user=name,
        version=c.execute("select version from users where name=?", (name,)).fetchone()[
            0
        ],
    )


def panel(c, result, user):
    name = user["name"]
    result["hasRecovery"] = bool(
        c.execute(
            "select 1 from recovery where name=? and issuer='' and expires>?",
            (name, time.time()),
        ).fetchone()
    )
    if user["role"] == ADMIN:
        result["audit"] = [
            dict(r) for r in c.execute("select * from audit order by id desc limit 100")
        ]
        result["invites"] = [
            dict(r)
            for r in c.execute(
                "select rowid as id,role,issuer,expires from invites where expires>? order by expires desc",
                (time.time(),),
            )
        ]


def check_limit(c, name):
    c.execute("delete from attempts where stamp<?", (time.time() - 300,))
    require(
        c.execute("select count(*) from attempts where name=?", (name,)).fetchone()[0]
        < 10,
        "验证次数过多，请五分钟后重试",
    )


def failed(c, name, msg):
    c.execute("insert into attempts values(?,?)", (name, int(time.time())))
    return jsonify(error=msg), 400


def password(pw):
    require(isinstance(pw, str) and 10 <= len(pw) <= 128, "密码须为 10–128 位")
    return generate_password_hash(pw)


def replace_password(c, name, pw):
    c.execute(
        "update users set pw=?,version=version+1 where name=?", (password(pw), name)
    )
    c.execute("delete from recovery where name=?", (name,))
    c.execute("delete from attempts where name=?", (name,))


def handle(c, a, x):
    q = c.execute
    q("begin immediate")
    name = x.get("name", "")
    pw = x.get("pw", "")
    require(
        isinstance(name, str)
        and isinstance(pw, str)
        and isinstance(x.get("code", ""), str),
        "输入格式错误",
    )
    name = name.strip()
    if a in ("login", "register", "recover"):
        require(
            1 <= len(name) <= 30 and not name.startswith("@"),
            "昵称须为 1–30 字，不能以 @ 开头",
        )
        if a == "register":
            code = digest(x["code"])
            inv = q(
                "select * from invites where code=? and expires>?", (code, time.time())
            ).fetchone()
            require(
                inv
                and inv["role"] in ROLES
                and not q("select 1 from users where name=?", (name,)).fetchone(),
                "邀请码无效、已过期或昵称已使用",
            )
            if inv["role"] == ADMIN:
                require(not initialized(c), "管理员初始化已关闭")
            q(
                "insert into users(name,pw,role) values(?,?,?)",
                (name, password(pw), inv["role"]),
            )
            q("delete from invites where code=?", (code,))
            if inv["role"] == ADMIN:
                seal(c)
            log(c, name, "注册", name, inv["role"])
        elif a == "recover":
            r = q(
                "select r.* from recovery r join users u on u.name=r.name where r.name=? and u.active=1 and r.expires>?",
                (name, time.time()),
            ).fetchone()
            require(
                r and secrets.compare_digest(r["code"], digest(x["code"])),
                "恢复码无效或已过期",
            )
            replace_password(c, name, pw)
            log(c, name, "使用一次性代码重置密码", name)
            session.clear()
            return {}
        else:
            check_limit(c, name)
            u = q("select * from users where name=? and active=1", (name,)).fetchone()
            if not u or not check_password_hash(u["pw"], pw):
                return failed(c, name, "登录失败")
            q("delete from attempts where name=?", (name,))
        identify(c, name)
        return {}

    u = current(c)
    require(u, "请重新登录")
    actor = u["name"]
    if a not in ("password", "recovery"):
        require(u["role"] == ADMIN)
    check_limit(c, actor)
    if not check_password_hash(u["pw"], pw):
        log(c, actor, "二次验证失败", actor)
        return failed(c, actor, "当前密码不正确")
    q("delete from attempts where name=?", (actor,))
    role = x.get("role")
    if a == "invite":
        require(role in ROLES[:-1], "管理员只能从已有成员中授权")
        return dict(code=issue(c, role, actor))
    if a == "revoke":
        require(
            isinstance(x.get("id"), int)
            and q("delete from invites where rowid=?", (x["id"],)).rowcount,
            "邀请码已失效",
        )
        log(c, actor, "撤销邀请码")
        return {}
    if a == "password":
        require(x.get("new") != pw, "新密码不能与原密码相同")
        replace_password(c, actor, x.get("new"))
        identify(c, actor)
        log(c, actor, "修改密码", actor)
        return {}
    if a == "recovery":
        name = actor
    target = q("select * from users where name=?", (name,)).fetchone()
    require(target, "成员不存在")
    if a in ("issue_reset", "recovery"):
        personal = a == "recovery"
        require(
            personal or (target["active"] and target["role"] != ADMIN),
            "管理员须使用自己的恢复码",
        )
        token = secrets.token_urlsafe(24)
        q(
            "insert or replace into recovery values(?,?,?,?)",
            (
                name,
                digest(token),
                int(time.time()) + (365 * 86400 if personal else 1800),
                "" if personal else actor,
            ),
        )
        log(c, actor, "生成个人恢复码" if personal else "签发临时重置码", name)
        return dict(code=token)
    require(a in ("role", "access"))
    old = target["role"]
    enabled = target["active"]
    if a == "role":
        require(
            role in ROLES and role != old and enabled,
            "请选择不同角色，且成员须处于启用状态",
        )
    else:
        role = old
        require(
            type(x.get("active")) is bool and x["active"] != enabled,
            "状态已变化，请刷新",
        )
        enabled = int(x["active"])
    if old == ADMIN and target["active"] and (role != ADMIN or not enabled):
        require(
            q(
                "select count(*) from users where role=? and active=1", (ADMIN,)
            ).fetchone()[0]
            > 1,
            "必须保留至少一名启用中的管理员",
        )
    q(
        "update users set role=?,active=?,version=version+1 where name=?",
        (role, enabled, name),
    )
    q("delete from recovery where (name=? or issuer=?) and issuer!=''", (name, name))
    if old == ADMIN:
        q("delete from invites where issuer=?", (name,))
    if actor == name:
        session.clear()
    log(
        c,
        actor,
        "变更角色" if a == "role" else ("启用账号" if enabled else "暂停账号"),
        name,
        old + " → " + role if a == "role" else role,
    )
    return {}
