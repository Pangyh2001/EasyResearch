const $ = (id) => document.getElementById(id),
  esc = (s) =>
    String(s ?? "").replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";"),
  btn = (a, t, v = "", cl = "") =>
    `<button class="${cl}" data-a="${a}" data-v="${esc(v)}">${esc(t)}</button>`,
  link = (p) =>
    `<a target="_blank" rel="noopener" href="${esc(p.url)}">${esc(p.title)} ↗</a>`;
let d,
  tab = "新建研究",
  chosen = new Set(),
  page = 1,
  timer,
  byId,
  mine,
  results,
  filters = {},
  last = "";
function toast(t) {
  clearTimeout(timer);
  $("toast").textContent = t;
  timer = setTimeout(() => ($("toast").textContent = ""), 3500);
}
function popup(s) {
  $("modal").innerHTML =
    '<div class="line">' + btn("close", "关闭", "", "push") + "</div>" + s;
  $("modal").showModal();
  $("modal").scrollTop = 0;
}
async function api(a, data = {}) {
  let r = await fetch("/api/" + a, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Lab": "1" },
    body: JSON.stringify(data),
  });
  if (!r.headers.get("content-type")?.includes("json"))
    throw Error("服务暂不可用");
  let z = await r.json();
  if (!r.ok) throw Error(z.error);
  return z;
}
window.onunhandledrejection = (e) => {
  let msg = e.reason.message;
  if ($("modal").open) {
    let p = document.createElement("p");
    p.textContent = msg;
    $("modal").append(p);
  } else toast(msg);
};
function auth(code = "") {
  popup(
    '<h2>课题组账号</h2><input id="name" autocomplete="username" placeholder="昵称"><input id="pw" type="password" autocomplete="current-password" placeholder="密码，至少 10 位"><input id="code" placeholder="注册时填写一次性邀请码" value="' +
      esc(code) +
      '">' +
      btn("login", "登录", "", "solid") +
      " " +
      btn("register", "使用邀请码注册") +
      " " +
      btn("recover", "\u5fd8\u8bb0\u5bc6\u7801"),
  );
}
const opt = (id, txt, vals) =>
  `<select id="${id}"><option value="">${txt}</option>${[...new Set(vals)].map((v) => `<option ${filters[id] === v ? "selected" : ""}>${esc(v)}</option>`).join("")}</select>`;
const summaryLabels = {
  ready: "已生成",
  busy: "生成中",
  idle: "未生成",
  unavailable: "缺原文摘要",
};
let ready = new Set(),
  busy = new Set(),
  watchTimer;
function statusOf(p) {
  return ready.has(p.id)
    ? "ready"
    : busy.has(p.id)
      ? "busy"
      : p.abstract || p.poster
        ? "idle"
        : "unavailable";
}
function setStatus(s) {
  ready = new Set(s.ready);
  busy = new Set(s.busy);
  clearTimeout(watchTimer);
  watchTimer = setTimeout(refreshStatus, busy.size ? 3500 : 45000);
}
async function refreshStatus() {
  try {
    if (document.hidden) {
      clearTimeout(watchTimer);
      watchTimer = setTimeout(refreshStatus, 45000);
      return;
    }
    const s = await api("summary_status");
    if (!d) return;
    const changed =
      s.ready.length !== ready.size ||
      s.busy.length !== busy.size ||
      s.ready.some((i) => !ready.has(i)) ||
      s.busy.some((i) => !busy.has(i));
    setStatus(s);
    if (changed && $("cards")) draw();
  } catch {
    watchTimer = setTimeout(refreshStatus, 15000);
  }
}
window.addEventListener("focus", () => {
  if (d) refreshStatus();
});
function showBrief(el, answer) {
  let brief;
  try {
    brief = JSON.parse(answer);
  } catch {}
  if (
    !brief ||
    !["idea", "method", "result"].every(
      (k) => typeof brief[k] === "string" && brief[k].trim(),
    )
  ) {
    el.textContent = answer;
    return;
  }
  const paragraphs = (text) =>
    text
      .trim()
      .split(/\n+/)
      .map((line) => line.trim().replace(/^(?:[-•]|\d+[.、])\s+/, ""))
      .filter(Boolean)
      .map(
        (line) =>
          "<p>" +
          esc(line).replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>") +
          "</p>",
      )
      .join("");
  const sections = [
    ["problem", "解决什么问题？"],
    ["method", "核心贡献与方法"],
    ["result", "实验得到了什么结论？"],
  ];
  el.innerHTML =
    '<section class="idea"><h3>一句话总结</h3>' +
    paragraphs(brief.idea) +
    "</section>" +
    sections
      .filter(([k]) => typeof brief[k] === "string" && brief[k].trim())
      .map(
        ([k, title]) =>
          "<section><h3>" +
          title +
          "</h3>" +
          paragraphs(brief[k]) +
          "</section>",
      )
      .join("");
}
function summaryControl(p) {
  const state = statusOf(p);
  const badge =
    '<span class="badge ' +
    state +
    '">AI 总结 · ' +
    summaryLabels[state] +
    "</span>";
  if (state === "unavailable")
    return (
      badge +
      '<button disabled title="缺少可核验的原文摘要">生成总结</button><small>暂无可用摘要来源</small>'
    );
  return (
    badge +
    btn(
      "read",
      state === "ready"
        ? "查看总结"
        : state === "busy"
          ? "查看进度"
          : "生成总结",
      p.id,
      state === "ready"
        ? "readBrief"
        : state === "busy"
          ? "progressBrief"
          : "solid",
    ) +
    (!p.abstract && state === "idle"
      ? "<small>点击后先获取官方摘要</small>"
      : "")
  );
}
async function load() {
  const seq = ++loadSeq;
  const data = await api("state");
  if (seq !== loadSeq) return;

  if (seq !== loadSeq) return;
  d = data;
  if (sessionName !== d.name) {
    sessionName = d.name;
    tab = "新建研究";
    scope = 0;
    filters = {};
    chosen.clear();
    last = "";
    page = 1;
  }
  setStatus(d.summary);
  byId = new Map(d.papers.map((p) => [p.id, p]));
  mine = new Map(
    d.notes.filter((z) => z.name === d.name).map((z) => [z.id, z]),
  );
  $("who").textContent = d.name ? d.name : "公开浏览";
  $("auth").textContent = d.name ? "退出" : "登录 / 注册";
  render();
}
function render() {
  tabsLab();
  if (studioPages.includes(tab)) return showStudio();

  if (tab === "\u7ba1\u7406\u540e\u53f0") return management();
  if (tab === "\u8d26\u53f7\u5b89\u5168") return securityPanel();
  if (tab === "组内动态") {
    $("body").innerHTML =
      "<h1>组内动态</h1><p>共享笔记与组会安排</p>" +
      d.notes
        .filter((n) => n.shared && byId.has(n.id))
        .map(
          (n) =>
            `<article><small>${esc(n.name.replace("@meeting:", "Meeting / "))}　${new Date(n.stamp * 1000).toLocaleDateString()}</small><h2>${link(byId.get(n.id))}</h2><p>${esc(n.note)}</p></article>`,
        )
        .join("");
    if (!d.notes.some((n) => n.shared))
      $("body").innerHTML +=
        "<article>暂时没有共享内容。可从论文卡片分享一条笔记。</article>";
    return;
  }
  let ps = d.papers;
  $("body").innerHTML =
    `<h1>${tab === "论文库" ? "AI 安全论文库" : tab}</h1><p class="muted">收录 ${ps.length} 篇候选论文　覆盖 ${new Set(ps.map((p) => p.venue)).size} 个来源　其中 ${ps.filter((p) => p.abstract).length} 篇有原文摘要　<span id="readyCount"></span>　按标注日期排列</p><details class="box"><summary>查看各来源的年份、论文数量与摘要覆盖</summary><div class="scroll"><table><thead><tr><th>来源</th><th>CCF</th><th>年份</th><th>候选</th><th>原文摘要</th></tr></thead><tbody>${[
      ...new Set(ps.map((p) => p.venue)),
    ]
      .sort()
      .map((v) => {
        const rows = ps.filter((p) => p.venue === v);
        return `<tr><td>${btn("source", v, v)}</td><td>${esc(rows[0].rank)}</td><td>${[...new Set(rows.map((p) => p.date.slice(0, 4)))].sort().join(" / ")}</td><td>${rows.length}</td><td>${rows.filter((p) => p.abstract).length}</td></tr>`;
      })
      .join("")}</tbody></table></div></details>
 ${tab === "订阅周报" ? '<div class="box"><p>按关键词列出近七天入库的论文，暂无新增时显示历史匹配。用逗号分隔多个方向。</p><input id="topics" value="' + esc(d.topics) + '" placeholder="隐私保护, backdoor"> ' + btn("topics", "保存订阅") + "</div>" : ""}
 <div class="box line"><input type="search" placeholder="搜索标题、作者、标签和摘要" class="flex" id="q" value="${esc(filters.q)}">${opt(
   "venue",
   "全部来源",
   ps.map((p) => p.venue),
 )}${opt(
   "year",
   "全部年份",
   ps.map((p) => p.date.slice(0, 4)),
 )}${opt(
   "tags",
   "研究方向",
   ps.flatMap((p) => p.tags),
 )}${opt("coverage", "全部题录", ["有摘要", "仅题录", "可生成总结"])}${opt("ai", "AI 总结状态", Object.values(summaryLabels))}${btn("reset", "清空")}</div>
 <div class="grid"><section><div id="count"></div><div id="cards"></div><div id="pages" class="line"></div></section><aside><div class="box"><b>科研问答</b><p id="selection"></p><textarea rows="4" id="question" placeholder="例如，这几篇工作的评估条件有何不同？">${esc(last)}</textarea><div class="line">${btn("ask", "提问 / 对比", "", "solid")}${btn("clear", "取消选择")}</div><p><small>首次生成 AI 总结消耗 1 次模型调用，全组登录后可免费查看。自定义提问不会写入论文总结。仅向模型服务发送问题和公开题录、摘要。请勿输入未公开资料。</small></p><hr><small>${esc(d.model)}<br>${d.name ? "今日已调用 " + d.used + " 次" : "登录后可提问、收藏和写笔记"}</small></div></aside></div>`;
  for (let k of ["q", "venue", "year", "tags", "coverage", "ai"])
    $(k).oninput = () => {
      filters[k] = $(k).value;
      page = 1;
      draw();
    };
  $("question").oninput = () => (last = $("question").value);
  draw();
}
function selection() {
  $("selection").textContent = chosen.size
    ? "已选 " + chosen.size + " / 5 篇"
    : "可直接提问，或指定论文";
}
function draw() {
  $("readyCount").textContent = ready.size + " 篇已生成 AI 总结";
  let terms = (filters.q || "").toLowerCase().split(/\s+/).filter(Boolean),
    topics = d.topics
      .toLowerCase()
      .split(/[,，]/)
      .map((t) => t.trim())
      .filter(Boolean);
  results = d.papers.filter((p) => {
    if (tab === "我的收藏" && !mine.get(p.id)?.fav) return false;
    if (filters.ai && summaryLabels[statusOf(p)] !== filters.ai) return false;
    if (filters.coverage === "可生成总结") {
      if (statusOf(p) !== "idle") return false;
    } else if (
      filters.coverage &&
      (filters.coverage === "有摘要") !== !!p.abstract
    )
      return false;
    if (
      (filters.venue && filters.venue !== p.venue) ||
      (filters.year && !p.date.startsWith(filters.year)) ||
      (filters.tags && !p.tags.includes(filters.tags))
    )
      return false;
    let text = [p.title, p.authors, p.venue, ...p.tags, p.abstract]
      .join(" ")
      .toLowerCase();
    return (
      terms.every((t) => text.includes(t)) &&
      (tab !== "订阅周报" ||
        !topics.length ||
        topics.some((t) => text.includes(t)))
    );
  });
  let hint = "";
  if (tab === "订阅周报") {
    let recent = results.filter(
      (p) => Date.now() - Date.parse(p.added) < 604800000,
    );
    hint = recent.length ? "近七天新增 · " : "历史匹配 · ";
    if (recent.length) results = recent;
  }
  page = Math.min(page, Math.ceil(results.length / 12) || 1);
  selection();
  $("count").innerHTML =
    '<p class="muted">' +
    hint +
    results.length +
    " 篇结果　" +
    page +
    " / " +
    (Math.ceil(results.length / 12) || 1) +
    " 页</p>";
  $("cards").innerHTML =
    results
      .slice(12 * (page - 1), 12 * page)
      .map((p) => {
        const n = mine.get(p.id),
          i = p.id;
        return `<article><div class="line"><b>${esc(p.venue)}</b><span class="badge ccf">CCF ${esc(p.rank)}</span><small><a target="_blank" href="${esc(p.source)}">${esc(p.dateLabel || (p.venue === "ICML" ? "论文集出版" : "发表"))} ${p.date}${p.date.length === 4 ? "（仅年份）" : ""}</a></small><label class="push"><input type="checkbox" data-id="${i}" ${chosen.has(i) ? "checked" : ""}> 对比</label></div>
 <h2>${link(p)}</h2><small class="authors">${esc(p.authors)}</small><div class="line bottom">${p.tags.map((t) => '<span class="badge">' + t + "</span>").join("")}${summaryControl(p)}${btn("fav", n?.fav ? "★ 已收藏" : "☆ 收藏", i)}${btn("note", n?.note ? "编辑笔记" : "笔记", i)}</div>
 ${p.abstract ? "<details><summary>查看原文摘要</summary>" + (p.abstractSource ? '<a target="_blank" rel="noopener" href="' + esc(p.abstractSource) + '">会议官网 ↗</a>' : "") + "<p>" + esc(p.abstract) + "</p></details>" : ""}${n?.note ? "<p>" + esc(n.note) + "</p>" : ""}</article>`;
      })
      .join("") ||
    "<article>暂无匹配论文，试试英文关键词或清空筛选。</article>";
  $("pages").innerHTML =
    (page > 1 ? btn("prev", "上一页") : "") +
    (page * 12 < results.length ? btn("next", "下一页") : "");
}
document.onchange = (e) => {
  let i = e.target.dataset.id;
  if (!i) return;
  if (e.target.checked && chosen.size >= 5) {
    e.target.checked = false;
    return toast("最多选择 5 篇");
  }
  if (e.target.checked) chosen.add(i);
  else chosen.delete(i);
  selection();
};
$("auth").onclick = async () => {
  if (!d?.name) return auth();
  await api("logout");
  location.reload();
};
document.onclick = async (e) => {
  if (e.target.closest("#navBtn")) {
    document.body.classList.toggle("menuopen");
    return;
  }
  if (!e.target.closest("#tabs")) document.body.classList.remove("menuopen");
  const control = e.target.closest("button[data-a]");
  if (!control) return;
  let { a, v } = control.dataset;
  if (a === "guideLogin") return auth();
  if (a.startsWith("rs-")) return studyAction(a.slice(3), v, control);
  if (a === "confirmAccount") return confirmAccount(e.target);
  if (
    [
      "revoke",
      "invite",
      "role",
      "access",
      "password",
      "recovery",
      "recover",
      "issue_reset",
    ].includes(a)
  )
    return openAction(a, v);
  if (a === "close") return $("modal").close();
  if (a === "login" || a === "register") {
    await api(a, {
      name: $("name").value,
      pw: $("pw").value,
      code: $("code").value,
    });
    $("modal").close();
    $("modal").innerHTML = "";
    return load();
  }
  if (a === "source") {
    filters = { venue: v };
    page = 1;
    render();
    return;
  }
  if (a === "reset") {
    filters = {};
    page = 1;
    return render();
  }
  if (a === "clear") {
    chosen.clear();
    return draw();
  }
  if (a === "prev" || a === "next") {
    page += a === "prev" ? -1 : 1;
    draw();
    return window.scrollTo(0, 0);
  }
  if (
    !d.name &&
    !(a === "tab" && ["论文库", "功能指南", "新建研究"].includes(v))
  )
    return auth();
  if (a === "tab") {
    tab = v;
    page = 1;
    filters = {};
    scope = 0;
    searchLab = "";
    window.scrollTo(0, 0);

    if (tab === "管理后台" || tab === "账号安全") return load();
    render();
    return refreshStatus();
  }
  if (a === "topics") await api(a, { topics: $("topics").value });
  let n = mine.get(v) || { id: v, fav: false, note: "", shared: false };
  if (a === "fav") await api("note", { ...n, fav: !n.fav });
  if (a === "assign")
    return editItem("组会", null, {
      title: byId.get(v).title.slice(0, 140),
      data: { 关联论文: v },
    });
  if (a === "note")
    return popup(
      "<h2>" +
        esc(byId.get(v).title) +
        '</h2><textarea id="note" rows="7" maxlength="' +
        (a === "note" ? 4000 : 500) +
        '" placeholder="记录阅读思考">' +
        (a === "note" ? esc(n.note) : "") +
        "</textarea>" +
        (a === "note"
          ? '<label><input id="share" type="checkbox" ' +
            (n.shared ? "checked" : "") +
            "> 与全组共享</label> " +
            btn("save", "保存笔记", v, "solid")
          : btn("meeting", "发布给全组", v, "solid")),
    );
  if (a === "save" || a === "meeting") {
    await api(a === "save" ? "note" : "assign", {
      ...n,
      note: $("note").value,
      shared: !!$("share")?.checked,
    });
    $("modal").close();
  }
  if (a === "read" || a === "ask") {
    let question = a === "read" ? "" : last.trim(),
      ids = a === "read" ? [v] : [...chosen];
    if (!ids.length) {
      let terms = (question.toLowerCase().match(/[a-z0-9-]{3,}/g) || []).concat(
        Object.entries({
          隐私: "privacy",
          联邦: "federated",
          后门: "backdoor",
          越狱: "jailbreak",
          对抗: "adversarial",
          投毒: "poison",
          安全: "safety",
          遗忘: "unlearning",
          提示: "prompt",
          智能体: "agent",
          水印: "watermark",
        })
          .filter(([k]) => question.includes(k))
          .map((x) => x[1]),
      );
      ids = results
        .filter((p) => p.abstract)
        .map((p) => [
          p.id,
          terms.reduce(
            (s, t) =>
              s +
              (p.title.toLowerCase().includes(t)
                ? 4
                : p.abstract.toLowerCase().includes(t)
                  ? 1
                  : 0),
            0,
          ),
        ])
        .filter((z) => z[1] > 0)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 4)
        .map((z) => z[0]);
      if (!ids.length) return toast("请先勾选论文，或使用更具体的领域关键词");
    }
    const single = ids.length === 1 && !question;
    const id = ids[0],
      state = single ? statusOf(byId.get(id)) : "";
    if (single) {
      const paper = byId.get(id);
      popup(
        '<div class="brief"><div class="briefHeader"><b>论文解读</b><small>' +
          esc(paper.venue) +
          "　" +
          esc(paper.date) +
          '<span class="evidence">　·　基于原文摘要</span></small></div><div id="answer" aria-live="polite"></div><div class="briefSource">' +
          link(paper) +
          '</div><small id="summaryInfo"></small></div>',
      );
    } else
      popup(
        "<h2>摘要问答</h2>" +
          ids
            .map((i, k) => "<p>[" + (k + 1) + "] " + link(byId.get(i)) + "</p>")
            .join("") +
          '<hr><small id="summaryInfo"></small><p id="answer" aria-live="polite"></p>',
      );
    const el = $("answer"),
      info = $("summaryInfo");
    const viewOnly = state === "ready" || state === "busy";
    if (single && !viewOnly) {
      busy.add(id);
      draw();
    }
    el.textContent =
      state === "ready"
        ? "正在读取已保存的总结…"
        : single
          ? "正在生成，完成后将自动保存到组内。"
          : "正在阅读公开摘要…";
    try {
      if (
        single &&
        !viewOnly &&
        !byId.get(id).abstract &&
        byId.get(id).poster
      ) {
        el.textContent = "正在从会议官网获取原文摘要并核对标题…";
        await api("fetch_abstract", { id });
        el.textContent = "已获取原文摘要，正在生成组内总结…";
      }
      let r = await api("ask", { ids, question, readOnly: viewOnly });
      while (r.pending) {
        if (!el.isConnected) return;
        el.textContent = "该论文正在生成总结，无需重复提交。完成后自动显示。";
        await new Promise((resolve) => setTimeout(resolve, 3000));
        if (!el.isConnected) return;
        r = await api("ask", { ids, question, readOnly: true });
      }
      if (r.missing) {
        el.textContent = "未找到可用的总结，请关闭后重试。";
        return;
      }
      if (single) {
        info.textContent =
          "根据原文摘要整理 · " +
          (r.cached ? "组内共享，本次未调用模型" : "已保存到组内");
        showBrief(el, r.answer);
      } else el.textContent = r.answer;
    } catch (err) {
      if (el.isConnected) el.textContent = err.message;
      else toast(err.message);
    } finally {
      await load();
    }
  }
  await load();
};
// Account controls. Secrets are shown once and never placed in URLs.
const roles = ["组员", "负责人", "导师", "管理员"];
const securityFields =
  '<label>你的当前密码<input id="confirmPw" type="password" autocomplete="current-password"></label>';
const freshPw =
  '<label>新密码<input id="fresh" type="password" autocomplete="new-password" minlength="10" maxlength="128" placeholder="10–128 位"></label><label>重复新密码<input type="password" id="again" autocomplete="new-password"></label>';
const when = (s) =>
  new Date(s * 1000).toLocaleString("zh-CN", { hour12: false });
function securityPanel() {
  $("body").innerHTML =
    "<h1>账号安全</h1><p>" +
    esc(d.name) +
    "　" +
    d.role +
    "</p><article><h2>登录密码</h2><p>修改后其他设备将退出登录，已有恢复码失效。</p>" +
    btn("password", "修改密码") +
    "</article><article><h2>个人恢复码</h2><p>" +
    (d.hasRecovery
      ? "已设置。重新生成后旧码失效。"
      : "尚未设置。建议立即生成，尤其是唯一管理员。") +
    "有效期一年，仅显示一次。请保存在密码管理器中。</p>" +
    btn("recovery", "生成恢复码", "", "solid") +
    "</article>";
}
function management() {
  const count = d.members.filter((m) => m.active && m.role === "管理员").length;
  $("body").innerHTML =
    "<h1>成员与权限</h1><p>已启用管理员 " +
    count +
    " 人。每日调用量仅用于统计。管理员只能从已注册成员中授权。</p>" +
    "<article><h2>邀请成员</h2>" +
    opt("role", "选择角色", ["组员"]) +
    " " +
    btn("invite", "签发 24 小时邀请码", "", "solid") +
    d.invites
      .map(
        (i) =>
          '<div class="line bottom">' +
          esc(i.role) +
          "　" +
          esc(i.issuer) +
          "　" +
          when(i.expires) +
          " 到期 " +
          btn("revoke", "撤销", i.id) +
          "</div>",
      )
      .join("") +
    "</article>" +
    d.members
      .map((m) => {
        const last = m.role === "管理员" && m.active && count === 1;
        return (
          '<article><div class="line"><b>' +
          esc(m.name) +
          '</b><span class="badge">' +
          m.role +
          "</span>" +
          (m.active ? "已启用" : "已暂停") +
          '<small class="push">今日 ' +
          m.used +
          " 次，" +
          m.tokens +
          ' tokens</small></div><div class="line bottom">' +
          (last
            ? "<small>最后一位管理员，禁止降级或停用</small>"
            : (m.active ? btn("role", "更改角色", m.name) : "") +
              btn("access", m.active ? "暂停访问" : "恢复访问", m.name)) +
          (m.role !== "管理员" && m.active
            ? btn("issue_reset", "签发重置码", m.name)
            : "") +
          "</div></article>"
        );
      })
      .join("") +
    '<article><h2>安全审计 · 最近 100 条</h2><div class="scroll"><table><thead><tr><th>时间</th><th>操作人</th><th>事件</th><th>对象</th><th>变化</th></tr></thead><tbody>' +
    d.audit
      .map(
        (z) =>
          "<tr><td>" +
          when(z.stamp) +
          "</td><td>" +
          esc(z.actor) +
          "</td><td>" +
          esc(z.event) +
          "</td><td>" +
          esc(z.target) +
          "</td><td>" +
          esc(z.details) +
          "</td></tr>",
      )
      .join("") +
    "</tbody></table></div></article>";
}
let pending = null;
function openAction(a, v) {
  let data = {},
    title = "",
    desc = "",
    extra = "";
  if (a === "recover") {
    popup(
      '<h2>重置密码</h2><p>输入个人恢复码或管理员签发的临时重置码。管理员只能使用个人恢复码。</p><input id="recoverName" placeholder="昵称" autocomplete="username"><input id="recoverCode" placeholder="一次性代码" autocomplete="off">' +
        freshPw +
        btn("confirmAccount", "重置密码", "", "solid"),
    );
    pending = { a, data };
    return;
  }
  if (a === "password") {
    title = "修改密码";
    extra = freshPw;
    desc = "其他设备将退出，原恢复码失效。";
  }
  if (a === "recovery") {
    title = "生成个人恢复码";
    desc = "仅显示一次，新码会替换旧码。";
  }
  if (a === "invite") {
    data.role = $("role").value;
    if (!data.role) return toast("请先选择角色");
    title = "邀请" + data.role;
    desc = "邀请码仅可注册一个账号，24 小时后过期。";
  }
  if (a === "revoke") {
    title = "撤销邀请码";
    data.id = Number(v);
    desc = "未使用的邀请码将立即失效。";
  }
  if (["access", "issue_reset", "role"].includes(a)) {
    const m = d.members.find((z) => z.name === v);
    data.name = v;
    title =
      {
        access: m.active ? "暂停账号" : "启用账号",
        issue_reset: "签发临时重置码",
        role: "更改角色",
      }[a] +
      " · " +
      v;
    if (a === "access") data.active = !m.active;
    if (a === "role")
      extra = opt(
        "newRole",
        "请选择新角色",
        ["组员", "管理员"].filter((r) => r !== m.role),
      );
    desc =
      a === "issue_reset"
        ? "请先核实成员身份。临时码 30 分钟有效，替换该成员已有的恢复码。"
        : "当前角色为" +
          m.role +
          "。变更后该成员须重新登录。" +
          (a === "role"
            ? "授予管理员后，该成员可管理全组账号和授权其他管理员。"
            : "");
  }
  pending = { a, data };
  popup(
    "<h2>" +
      esc(title) +
      "</h2><p>" +
      esc(desc) +
      "</p>" +
      extra +
      securityFields +
      btn("confirmAccount", "确认", "", "solid"),
  );
}
async function confirmAccount(el) {
  if (!pending || el.disabled) return;
  const { a, data } = pending,
    body = { ...data };
  if (a !== "recover") body.pw = $("confirmPw").value;
  if (a === "role") {
    body.role = $("newRole").value;
    if (!body.role) throw Error("请选择新角色");
  }
  if (a === "password" || a === "recover") {
    if ($("fresh").value !== $("again").value)
      throw Error("两次输入的新密码不同");
    if (a === "recover") {
      body.name = $("recoverName").value;
      body.code = $("recoverCode").value;
      body.pw = $("fresh").value;
    } else body.new = $("fresh").value;
  }
  el.disabled = true;
  try {
    const r = await api(a, body);
    pending = null;
    if (a === "recover") {
      auth();
      return;
    }
    if (data.name === d.name && ["role", "access"].includes(a))
      return location.reload();
    if (r.code) {
      const info = {
        invite: "邀请码 · 24 小时有效",
        recovery: "个人恢复码 · 一年有效",
        issue_reset: "临时重置码 · 30 分钟有效",
      };
      popup(
        "<h2>" +
          info[a] +
          '</h2><p>仅显示一次，请立即复制并妥善保管。</p><input readonly id="issued" value="' +
          esc(r.code) +
          '">',
      );
      $("issued").select();
    } else {
      $("modal").close();
      toast("操作已完成");
    }
    await load();
  } finally {
    el.disabled = false;
  }
}
$("modal").addEventListener("close", () => {
  if (!$("modal").open) {
    pending = null;
    $("modal").replaceChildren();
  }
});

load().then(() => {
  if (location.hash.startsWith("#join=")) {
    let code = location.hash.slice(6);
    history.replaceState(null, "", "/");
    auth(code);
  }
});
