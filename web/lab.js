let lab = null,
  scope = 0,
  group = "任务",
  searchLab = "",
  refreshLab,
  viewWeek = "",
  sessionName = "",
  loadSeq = 0;
const kinds = {
  任务: ["任务要求", "验收标准", "优先级", "关联论文", "链接"],
  周报: [
    "本周进展",
    "实验结果",
    "遇到的问题",
    "下周计划",
    "需要协助",
    "关联论文",
    "链接",
  ],
  组会: ["汇报人", "地点", "议程", "会议纪要", "后续任务", "关联论文", "链接"],
  公告: ["内容", "链接"],
  想法: ["研究问题", "创新点", "验证计划", "关联论文", "链接"],
  实验: [
    "模型与数据集",
    "参数与随机种子",
    "代码版本",
    "运行环境",
    "实验结果",
    "问题记录",
    "关联论文",
    "链接",
  ],
  成果: ["作者", "目标会议或期刊", "投稿进展", "关联论文", "链接"],
  资料: ["说明", "关联论文", "链接"],
};
const stages = {
  实验: ["准备中", "运行中", "已完成", "失败"],
  想法: ["待调研", "讨论中", "验证中", "已完成", "搁置"],
  成果: ["撰写中", "投稿中", "返修中", "已录用", "已发表", "已归档"],
};
const paths = {
  功能指南: "M12 2a10 10 0 1 0 .01 0 M9 9a3 3 0 1 1 4 2.8q-1 .4-1 2 M12 17v.1",
  工作台: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  论文库: "M12 6Q7 2 2 5v15q5-3 10 0 5-3 10 0V5q-5-3-10 1v14",
  我的收藏: "M6 3h12v18l-6-4-6 4z",
  订阅周报: "M4 4h16v16H4z M8 9h8 M8 13h5 M8 17h3",
  项目空间: "M2 6h7l2 2h11l-2 12H4L2 6z M3 6V4h7l2 2h8v2",
  科研任务: "M6 4h12a2 2 0 0 1 2 2v14H4V4z M8 12l3 3 5-6",
  工作周报: "M5 3h14v18H5z M9 8h6 M9 12h6 M9 16h3",
  组会日历: "M3 6h18v15H3z M3 10h18 M7 3v5 M17 3v5 M8 15h2 M14 15h2",
  科研档案: "M3 5h18v4H3z M5 9v11h14V9 M10 13h4",
  资源监控: "M2 12h5l3-8 4 16 3-8h5",
  成员目录:
    "M16 21v-2a6 6 0 0 0-12 0v2 M10 11a4 4 0 1 0 0-8 4 4 0 1 0 0 8 M17 4q6 3 0 7 M18 14q4 1 4 6",
  组内动态: "M4 4h16v14H9l-5 3z M8 9h8 M8 13h5",
  通知中心: "M4 17h16l-2-3V9a6 6 0 0 0-12 0v5z M10 20q2 2 4 0",
  账号安全: "M12 2l8 4v6q0 6-8 10-8-4-8-10V6z M9 12l2 2 4-5",
  管理后台: "M3 7h6 M15 7h6 M9 4h6v6H9z M3 17h10 M19 17h2 M13 14h6v6h-6z",
};
function icon(t) {
  return (
    '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="' +
    paths[t] +
    '"/></svg>'
  );
}
const teamTabs = [
  "工作台",
  "项目空间",
  "科研任务",
  "工作周报",
  "组会日历",
  "科研档案",
  "成员目录",
  "资源监控",
  "通知中心",
];
const titleMap = { 订阅周报: "文献订阅", 科研档案: "实验与成果" };
const leader = () => ["管理员", "导师", "负责人"].includes(d.role);
const labApi = (op = "view", data = {}) => api("lab", { ...data, op });
const labBtn = (action, label, id = "", cls = "") =>
  btn("lab-" + action, label, id, cls);
const nowCN = () => new Date(Date.now() + 28800000).toISOString().slice(0, 16);
function monday(day = nowCN().slice(0, 10)) {
  let t = new Date(day + "T00:00:00Z");
  t.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 6) % 7));
  return t.toISOString().slice(0, 10);
}
function tabsLab() {
  const labels = d.name
    ? [
        ["概览", "工作台", "功能指南", "通知中心"],
        ["研究", "论文库", "我的收藏", "订阅周报", "科研档案"],
        [
          "协作",
          "项目空间",
          "科研任务",
          "工作周报",
          "组会日历",
          "组内动态",
          "成员目录",
        ],
        [
          "系统",
          "资源监控",
          "账号安全",
          ...(d.role === "管理员" ? ["管理后台"] : []),
        ],
      ]
    : [
        ["概览", "功能指南"],
        ["文献", "论文库", "我的收藏", "订阅周报", "组内动态"],
      ];
  if (!labels.flat().includes(tab)) tab = "论文库";
  const unread = lab?.mail.filter((m) => !m.seen).length;
  $("tabs").innerHTML = labels
    .map(
      ([label, ...names]) =>
        '<div class="navtitle">' +
        label +
        "</div>" +
        names
          .map(
            (t) =>
              '<button data-a="tab" data-v="' +
              t +
              '" class="' +
              (t === tab ? "on" : "") +
              '">' +
              icon(t) +
              (titleMap[t] || t) +
              (t === "通知中心" && unread ? "<i>" + unread + "</i>" : "") +
              "</button>",
          )
          .join(""),
    )
    .join("");
  document.querySelector("footer").hidden =
    tab === "功能指南" || teamTabs.includes(tab);
  document.body.classList.remove("menuopen");
  document.title = (titleMap[tab] || tab) + " · EasyResearch";
}
function projectName(id) {
  return lab.projects.find((p) => p.id === id)?.title || "未关联项目";
}
function item(id) {
  return lab.entries.find((e) => e.id === Number(id));
}
function empty(t) {
  return '<div class="empty">' + esc(t) + "</div>";
}
function header(t, sub, more = "") {
  return (
    '<div class="line sectionHead"><div><h1>' +
    esc(t) +
    "</h1><small>" +
    esc(sub) +
    '</small></div><div class="line push">' +
    more +
    "</div></div>"
  );
}
function tag(t) {
  return '<span class="tag">' + esc(t) + "</span>";
}
function picker(name, values, val, attrs = "") {
  return (
    '<select id="' +
    name +
    '" ' +
    attrs +
    ">" +
    values
      .map(
        ([x, y]) =>
          '<option value="' +
          esc(x) +
          '" ' +
          (String(x) === String(val) ? "selected" : "") +
          ">" +
          esc(y) +
          "</option>",
      )
      .join("") +
    "</select>"
  );
}
function field(label, id, value = "", type = "text", max = 150) {
  return (
    "<label>" +
    esc(label) +
    (type === "area"
      ? '<textarea id="' +
        id +
        '" maxlength="5500" rows="3">' +
        esc(value) +
        "</textarea>"
      : '<input id="' +
        id +
        '" type="' +
        type +
        '" maxlength="' +
        max +
        '" value="' +
        esc(value) +
        '">') +
    "</label>"
  );
}
const label = (t, html) => "<label>" + esc(t) + html + "</label>";
const panel = (t, body, more = "") =>
  '<article class="panel"><div class="line"><h2>' +
  esc(t) +
  '</h2><div class="push">' +
  more +
  "</div></div>" +
  body +
  "</article>";
const projectPick = (id, initial, chosen, lock = false) =>
  picker(
    id,
    [[0, initial], ...lab.projects.map((p) => [p.id, p.title])],
    chosen,
    lock ? "disabled" : "",
  );
const entryList = (entries, msg = "暂无记录") =>
  entries
    .map(
      (e) =>
        '<button class="entryLine" data-a="lab-detail" data-v="' +
        e.id +
        '"><span><b>' +
        esc(e.title) +
        "</b><small>" +
        esc(
          [
            e.person || e.owner,
            e.project ? projectName(e.project) : "",
            e.due.replace("T", " "),
          ]
            .filter(Boolean)
            .join("　"),
        ) +
        "</small></span>" +
        tag(e.stage || e.kind) +
        "</button>",
    )
    .join("") || empty(msg);
function hardware(host, full) {
  const h = lab.hosts[host];
  if (!h?.gpus) return panel(host, empty("暂未收到采集数据"));
  const stale = h.failed || Math.abs(lab.now - h.stamp) > 75;
  const used = h.gpus.reduce((t, g) => t + (g.used || 0), 0),
    total = h.gpus.reduce((t, g) => t + (g.total || 0), 0);
  const avg = h.samples.at(-1)?.[1];
  const load = (n) => (n == null ? "—" : n + "%");
  const bar = (n, css = "") =>
    '<progress class="' +
    css +
    '" value="' +
    Math.min(100, Math.max(0, n || 0)) +
    '" max="100"></progress>';
  const gb = (n) => (n / 1073741824).toFixed(1) + " GiB";
  const util = h.samples
    .slice(-60)
    .map((p, i) => (p[1] == null ? "" : i * 5 + "," + (44 - p[1] * 0.4)))
    .filter(Boolean)
    .join(" ");
  const heat = h.disks.filter((m) => m.free / m.total < 0.05);
  const labelTime = new Date(h.stamp * 1000).toLocaleTimeString("zh-CN", {
    hour12: false,
  });
  let body =
    '<div class="metrics"><div><small>GPU 平均利用率</small><div class="number">' +
    load(avg) +
    '</div></div><svg viewBox="0 0 300 48" aria-label="近 60 次采样"><polyline points="' +
    util +
    '" fill="none" stroke="#0b887e" stroke-width="2" stroke-linecap="round" /></svg></div>' +
    '<div class="chipRow">' +
    h.gpus
      .map(
        (g) =>
          '<div title="GPU ' +
          g.id +
          '"><small>' +
          g.id +
          "</small>" +
          bar(g.util) +
          (g.util == null ? "—" : g.util + "%") +
          "</div>",
      )
      .join("") +
    "</div>" +
    '<div class="line footStats"><small>CPU ' +
    load(h.cpu) +
    "</small><small>内存 " +
    Math.round(100 * (1 - h.free / h.mem)) +
    "%</small><small>显存 " +
    (used / 1024).toFixed(1) +
    " / " +
    (total / 1024).toFixed(0) +
    " GiB</small></div>";
  if (heat.length)
    body +=
      '<div class="warning">磁盘空间紧张　' +
      heat.map((m) => esc(m.path) + " 剩余 " + gb(m.free)).join("　") +
      "</div>";
  if (full) {
    body +=
      '<div class="scroll"><table><thead><tr><th>卡号</th><th>型号</th><th>利用率</th><th>显存使用 / 总量</th><th>温度</th><th>功耗</th><th></th></tr></thead><tbody>' +
      h.gpus
        .map(
          (g) =>
            "<tr><td>" +
            g.id +
            "</td><td>" +
            esc(g.name) +
            "</td><td>" +
            load(g.util) +
            "</td><td>" +
            (g.used == null || !g.total
              ? "—"
              : (g.used / 1024).toFixed(1) +
                " / " +
                (g.total / 1024).toFixed(1) +
                " GiB" +
                bar((100 * g.used) / g.total)) +
            "</td><td>" +
            (g.temp ?? "—") +
            " °C</td><td>" +
            (g.power ?? "—") +
            " W</td><td>" +
            labBtn("book", "预约", host + ":" + g.id) +
            "</td></tr>",
        )
        .join("") +
      "</tbody></table></div>" +
      "<small>内存可用 " +
      gb(h.free) +
      " / " +
      gb(h.mem) +
      "</small>" +
      h.disks
        .map(
          (m) =>
            '<div class="line"><small>磁盘 ' +
            esc(m.path) +
            "　可用 " +
            gb(m.free) +
            " / " +
            gb(m.total) +
            "</small>" +
            bar(
              100 * (1 - m.free / m.total),
              m.free / m.total < 0.05 ? "low" : "",
            ) +
            "</div>",
        )
        .join("");
  }
  return panel(
    host + "　·　" + h.gpus.length + " 张卡",
    body,
    '<small class="' +
      (stale ? "warn" : "live") +
      '">' +
      (stale ? "历史快照，连接异常" : "● 已连接") +
      "　" +
      labelTime +
      "</small>",
  );
}
function hostsHTML(full) {
  return ["A100", "A6000"].map((h) => hardware(h, full)).join("");
}
function dashboard() {
  const pending = lab.entries.filter(
    (r) =>
      r.kind === "任务" &&
      r.stage !== "已完成" &&
      (r.person === d.name || r.stage === "待审核"),
  );
  const reviews = lab.entries.filter(
    (r) => r.kind === "周报" && r.person === d.name && r.stage === "待批阅",
  );
  const meetings = lab.entries
    .filter((r) => r.kind === "组会" && r.due >= nowCN())
    .sort((a, b) => a.due.localeCompare(b.due));
  const mine = lab.entries.filter(
    (r) => r.kind === "周报" && r.owner === d.name,
  );
  const stats = [
    ["我的待办", pending.length, "科研任务"],
    [
      leader() ? "待批阅周报" : "我的周报",
      leader() ? reviews.length : mine.length,
      "工作周报",
    ],
    ["参与项目", lab.projects.length, "项目空间"],
    ["即将开始的组会", meetings.length, "组会日历"],
  ];
  return (
    header(
      "你好，" + d.name,
      nowCN().slice(0, 10) + "　/　" + d.role + "工作台",
      labBtn("create", "写周报", "周报") +
        labBtn("create", "＋ 新建任务", "任务", "solid"),
    ) +
    '<div class="stats">' +
    stats
      .map(
        ([t, n, target]) =>
          '<button data-a="tab" data-v="' +
          target +
          '">' +
          icon(target) +
          "<small>" +
          t +
          "</small><b>" +
          n +
          "</b></button>",
      )
      .join("") +
    "</div>" +
    '<div class="pair">' +
    panel(
      "近期任务",
      entryList(pending.slice(0, 4), "当前没有待处理任务"),
      btn("tab", "全部任务", "科研任务"),
    ) +
    panel(
      leader() ? "周报批阅" : "我的周报",
      entryList((leader() ? reviews : mine).slice(0, 4), "暂无周报"),
      btn("tab", "查看周报", "工作周报"),
    ) +
    "</div>" +
    '<div class="line subHead"><h2>计算资源</h2>' +
    btn("tab", "监控详情 →", "资源监控", "push") +
    '</div><div class="pair" id="hosts">' +
    hostsHTML(false) +
    "</div>" +
    '<div class="pair">' +
    panel("近期组会", entryList(meetings.slice(0, 3), "暂无组会安排")) +
    panel(
      "课题组公告",
      entryList(lab.entries.filter((r) => r.kind === "公告").slice(0, 3)),
      leader() ? labBtn("create", "发布", "公告") : "",
    ) +
    "</div>"
  );
}
function resourcesPage() {
  return (
    header(
      "资源监控",
      "约 15 秒更新一次，折线显示最近 60 次 GPU 平均利用率采样。",
      labBtn("reload", "立即刷新"),
    ) +
    panel(
      "GPU 预约",
      lab.bookings
        .map(
          (r) =>
            '<div class="entryLine"><span><b>' +
            r.host +
            " / GPU " +
            r.gpu +
            "　" +
            esc(r.owner) +
            "</b><small>" +
            r.start.replace("T", " ") +
            " — " +
            r.end.replace("T", " ") +
            "　" +
            esc(r.note) +
            "</small></span>" +
            (r.owner === d.name ? labBtn("cancel", "取消预约", r.id) : "") +
            "</div>",
        )
        .join("") ||
        empty(
          "暂无预约。在下方选择卡号和时段，预约仅用于组内协调，不控制实际作业。",
        ),
    ) +
    '<div id="hosts">' +
    hostsHTML(true) +
    "</div>"
  );
}

function recordsHTML(k) {
  const all = lab.entries.filter(
    (e) =>
      e.kind === k &&
      (!scope || e.project === scope) &&
      (!searchLab ||
        [e.title, e.person, e.owner, e.stage, ...Object.values(e.data)]
          .join(" ")
          .toLowerCase()
          .includes(searchLab.toLowerCase())),
  );
  if (k === "任务")
    return (
      '<div class="board">' +
      ["待开始", "进行中", "待审核", "已完成"]
        .map((s) =>
          panel(
            s,
            entryList(
              all.filter((e) => e.stage === s),
              "暂无任务",
            ),
          ),
        )
        .join("") +
      "</div>"
    );
  if (k === "组会") return calendarPage(all);
  if (k === "周报") {
    const weekly = all.filter((e) => e.due === viewWeek && e.stage !== "草稿");
    return (
      panel(
        "本周进展汇总",
        (weekly.length ? labBtn("digest", "AI 汇总本周进展") : "") +
          weekly
            .map(
              (e) =>
                '<div class="digest"><b>' +
                esc(e.owner) +
                "</b>　" +
                tag(e.stage) +
                "<p>" +
                esc(e.data["本周进展"]) +
                "</p>" +
                (e.data["遇到的问题"]
                  ? '<p class="warning">遇到的问题　' +
                    esc(e.data["遇到的问题"]) +
                    "</p>"
                  : "") +
                labBtn("detail", "查看原周报", e.id) +
                "</div>",
            )
            .join("") || empty("本周暂无已提交的可见周报"),
      ) + panel("周报记录", entryList(all))
    );
  }
  return panel(k + "记录", entryList(all));
}
function workspace() {
  const k = {
    组会日历: "组会",
    工作周报: "周报",
    科研任务: "任务",
    科研档案: group,
  }[tab];
  const create =
    ["组会", "公告"].includes(k) && !leader()
      ? ""
      : labBtn("create", "＋ 新建" + k, k, "solid");
  const sub =
    {
      任务: "从任务分配到提交审核，按当前状态跟进。",
      周报: "草稿仅本人可见。提交后只对本人和指定批阅人可见。",
      组会: "查看汇报时间、材料和纪要，时间均为北京时间。",
    }[k] || "未选项目的记录仅本人可见，项目材料由项目成员共享。";
  return (
    header(titleMap[tab] || tab, sub, create) +
    (tab === "科研档案"
      ? '<div class="line subHead">' +
        ["实验", "成果", "想法", "资料"]
          .map((t) => labBtn("kind", t, t, k === t ? "on" : ""))
          .join("") +
        "</div>"
      : "") +
    '<div class="line filters">' +
    projectPick("projectFilter", "全部项目", scope) +
    '<input class="flex" type="search" id="labSearch" placeholder="搜索题目、成员、状态或内容" value="' +
    esc(searchLab) +
    '">' +
    (k === "周报"
      ? '<label>汇总周起始日 <input id="weekFilter" type="date" value="' +
        viewWeek +
        '"></label>'
      : "") +
    '</div><div id="records">' +
    recordsHTML(k) +
    "</div>"
  );
}
function teamPage() {
  if (tab === "工作台") return dashboard();
  if (tab === "资源监控") return resourcesPage();
  if (tab === "成员目录")
    return (
      header(
        "成员目录",
        "展示组内成员主动填写的公开档案。",
        labBtn("profile", "编辑我的档案", "", "solid"),
      ) +
      '<div class="pair">' +
      lab.people
        .map((u) =>
          panel(
            u.name,
            "<p>" +
              esc(
                [u.grade, u.field].filter(Boolean).join(" · ") ||
                  "暂未填写研究方向",
              ) +
              "</p><small>" +
              esc(u.bio) +
              "</small>",
            tag(u.role),
          ),
        )
        .join("") +
      "</div>"
    );
  if (tab === "通知中心")
    return (
      header(
        "通知中心",
        "任务变更、组会、周报反馈和公告",
        labBtn("seen", "全部标为已读"),
      ) +
      panel(
        "消息",
        lab.mail
          .map(
            (n) =>
              '<button class="entryLine" data-a="' +
              (n.entry ? "lab-detail" : "tab") +
              '" data-v="' +
              (n.entry || "项目空间") +
              '"><span>' +
              esc(n.body) +
              "<small>" +
              when(n.stamp) +
              "</small></span>" +
              (n.seen ? "" : tag("未读")) +
              "</button>",
          )
          .join("") || empty("暂无通知"),
      ) +
      panel(
        "所有公告",
        entryList(lab.entries.filter((r) => r.kind === "公告")),
        leader() ? labBtn("create", "发布公告", "公告") : "",
      )
    );
  if (tab === "项目空间")
    return (
      header(
        "项目空间",
        "仅展示你参与的项目。由项目创建人管理成员。",
        leader() ? labBtn("project", "＋ 新建项目", "", "solid") : "",
      ) +
      (lab.projects
        .map((p) =>
          panel(
            p.title,
            "<p>" +
              esc(p.goal) +
              "</p><small>负责人 " +
              esc(p.owner) +
              "　/　" +
              esc(p.members.join("、")) +
              "</small>" +
              entryList(
                lab.entries.filter((r) => r.project === p.id),
                "还没有关联记录",
              ) +
              '<div class="line bottom">' +
              [
                "任务",
                "实验",
                "资料",
                "想法",
                "成果",
                ...(leader() ? ["组会"] : []),
              ]
                .map((k) => labBtn("inproject", "＋ " + k, p.id + ":" + k))
                .join("") +
              "</div>",
            p.owner === d.name ? labBtn("project", "管理成员", p.id) : "",
          ),
        )
        .join("") ||
        panel("我的项目", empty("暂无参与的项目，请由导师或负责人添加你。")))
    );
  return workspace();
}
function paintLab() {
  if (!viewWeek) viewWeek = monday();
  if (!["想法", "成果", "实验", "资料"].includes(group)) group = "实验";
  $("body").innerHTML = teamPage();
  if ($("projectFilter"))
    $("projectFilter").onchange = (e) => {
      scope = Number(e.target.value);
      paintLab();
    };
  if ($("labSearch"))
    $("labSearch").oninput = (e) => {
      searchLab = e.target.value;
      $("records").innerHTML = recordsHTML(
        {
          组会日历: "组会",
          工作周报: "周报",
          科研任务: "任务",
          科研档案: group,
        }[tab],
      );
    };
  if ($("weekFilter"))
    $("weekFilter").onchange = (e) => {
      if (e.target.value) {
        viewWeek = monday(e.target.value);
        paintLab();
      }
    };
}
async function reloadLab() {
  const data = await labApi();
  lab = data;
  tabsLab();
  if (teamTabs.includes(tab)) paintLab();
}
setInterval(async () => {
  if (!lab || !d?.name || document.hidden || !$("hosts")) return;
  try {
    const v = await labApi("metrics");
    if (!lab || !$("hosts")) return;
    Object.assign(lab, v);
    $("hosts").innerHTML = hostsHTML(tab === "资源监控");
  } catch {
    if ($("hosts")) $("hosts").innerHTML = empty("连接中断，请刷新页面");
  }
}, 15000);
const val = (id) => $(id)?.value || "";
function form(title, body, button = "保存", op = "save") {
  popup(
    '<div class="editor"><h2>' +
      esc(title) +
      "</h2>" +
      body +
      '<div class="line bottom">' +
      labBtn(op, button, "", "solid") +
      '<small id="forminfo"></small></div></div>',
  );
}
let editing = null;
function editItem(kind, old = null, seed = {}) {
  const k = kind,
    t = old || seed;
  const pid = t.project ?? scope;
  const personal = ["想法", "成果", "实验", "资料"].includes(k);
  editing = { k, old };
  const type = k === "组会" ? "datetime-local" : "date";
  const dd = k === "周报" ? monday() : "";
  const value = t.due || dd;
  const target = k === "周报" ? "指定批阅人" : "执行人";
  const author = lab.people.filter((m) =>
    k === "周报"
      ? m.name !== d.name && m.role !== "组员"
      : leader() || m.name === d.name,
  );
  let selected = t.person || (!leader() && k === "任务" ? d.name : "");
  const people = () =>
    picker(
      "assignee",
      [
        ["", "请选择" + target],
        ...author
          .filter(
            (m) =>
              !Number(val("pid") || pid) ||
              lab.projects
                .find((p) => p.id === Number(val("pid") || pid))
                ?.members.includes(m.name),
          )
          .map((m) => [m.name, m.name + " · " + m.role]),
      ],
      selected,
      k === "任务" && old ? "disabled" : "",
    );
  let html =
    field(
      "标题",
      "subject",
      t.title || (k === "周报" ? d.name + " · " + dd + " 工作周报" : ""),
    ) +
    label(
      "所属项目",
      projectPick(
        "pid",
        personal
          ? "仅自己可见"
          : k === "任务" || k === "周报"
            ? "独立记录"
            : "全组可见",
        pid,
        !!old,
      ),
    );
  if (["任务", "周报"].includes(k))
    html += '<div id="personBox">' + label(target, people()) + "</div>";
  if (k !== "公告")
    html += field(
      k === "周报"
        ? "本周起始日"
        : k === "组会"
          ? "组会时间"
          : k === "任务"
            ? "截止日期"
            : "关联日期",
      "due",
      value,
      type,
    );
  if (stages[k])
    html += label(
      "状态",
      picker(
        "stage",
        stages[k].map((s) => [s, s]),
        t.stage,
      ),
    );
  html += kinds[k]
    .map((name, i) => {
      let v = t.data?.[name] || "";
      if (name === "优先级")
        return label(
          name,
          picker(
            "data" + i,
            ["普通", "高", "紧急"].map((n) => [n, n]),
            v,
          ),
        );
      if (name === "关联论文")
        return label(
          "关联论文（可从收藏中选取）",
          picker(
            "data" + i,
            [
              ["", "暂不关联"],
              ...d.papers
                .filter(
                  (r) => mine.get(r.id)?.fav || r.id === v || chosen.has(r.id),
                )
                .map((p) => [p.id, p.title]),
            ],
            v,
          ),
        );
      return field(
        name,
        "data" + i,
        v,
        name === "链接"
          ? "url"
          : name === "汇报人" || name === "地点"
            ? "text"
            : "area",
        1000,
      );
    })
    .join("");
  html +=
    '<label>添加附件（选填，每次一个，最大 15 MiB）<input id="upload" type="file" accept=".pdf,.png,.jpg,.jpeg,.docx,.pptx,.xlsx,.csv,.txt,.md"></label>';
  if (k === "周报")
    html +=
      "<p><small>草稿保存到服务器，仅本人可见。提交后仅指定批阅人可批阅。</small></p>" +
      labBtn("draft", "保存草稿");
  form((old ? "编辑" : "新建") + k, html, k === "周报" ? "提交批阅" : "保存");
  $("pid").onchange = () => {
    if ($("personBox")) {
      $("personBox").innerHTML = label(target, people());
    }
  };
}
function detail(e) {
  if (!e) return toast("内容已更新，请刷新");
  const reviewers =
    e.kind === "周报" &&
    leader() &&
    e.person === d.name &&
    e.stage === "待批阅";
  const task = e.kind === "任务";
  const mineEntry = e.owner === d.name;
  const transitions = reviewers
    ? ["已批阅", "需修改"]
    : task
      ? mineEntry && e.stage === "待审核"
        ? ["已完成", "进行中"]
        : e.person === d.name
          ? { 待开始: ["进行中"], 进行中: ["待审核"] }[e.stage] || []
          : []
      : [];
  const controls = transitions
    .map((t) =>
      labBtn(
        "move",
        {
          已批阅: "完成批阅",
          需修改: "退回修改",
          进行中: e.stage === "待审核" ? "退回继续" : "开始任务",
          待审核: "提交审核",
          已完成: "审核通过",
        }[t],
        e.id + ":" + t,
        "solid",
      ),
    )
    .join("");
  const files = e.files
    .map(
      (f) =>
        '<p><a href="/attachment/' +
        f.id +
        '" download>↓ ' +
        esc(f.label) +
        "　" +
        Math.ceil(f.size / 1024) +
        " KiB</a></p>",
    )
    .join("");
  const content = Object.entries(e.data)
    .filter(([k, v]) => v)
    .map(
      ([k, v]) =>
        "<h3>" +
        esc(k) +
        "</h3><p>" +
        (k === "关联论文" && byId.has(v)
          ? link(byId.get(v))
          : k === "链接" && v.startsWith("https://")
            ? '<a target="_blank" rel="noopener" href="' +
              esc(v) +
              '">打开资料 ↗</a>'
            : esc(v)) +
        "</p>",
    )
    .join("");
  popup(
    '<div class="editor"><h2>' +
      esc(e.title) +
      "</h2><small>" +
      esc(
        [
          e.kind,
          e.stage,
          e.owner,
          e.person ? "→ " + e.person : "",
          e.due.replace("T", " "),
          e.project ? projectName(e.project) : "",
        ]
          .filter(Boolean)
          .join("　"),
      ) +
      "</small>" +
      content +
      files +
      '<div class="line bottom">' +
      (mineEntry &&
      ["周报", "实验", "想法", "组会", "成果", "资料"].includes(e.kind)
        ? labBtn("ai", "AI 整理", e.id)
        : "") +
      (mineEntry && (e.kind !== "周报" || ["草稿", "需修改"].includes(e.stage))
        ? labBtn("edit", "编辑", e.id)
        : "") +
      (leader() && ["组会", "周报"].includes(e.kind) && e.stage !== "草稿"
        ? labBtn("followup", "创建跟进任务", e.id)
        : "") +
      "</div><hr><h3>评论与进展</h3>" +
      e.comments
        .map(
          (n) =>
            "<small>" +
            esc(n.author) +
            "　" +
            when(n.stamp) +
            "</small><p>" +
            esc(n.body) +
            "</p>",
        )
        .join("") +
      '<textarea rows="3" maxlength="2000" id="feedback" placeholder="输入评论、批阅意见或任务进展"></textarea><div class="line">' +
      controls +
      labBtn("reply", "评论", e.id) +
      "</div></div>",
  );
}
async function teamAction(op, v, el) {
  if (op === "month") {
    calMonth = new Date(
      Date.UTC(
        Number(calMonth.slice(0, 4)),
        Number(calMonth.slice(5, 7)) - 1 + Number(v),
        1,
      ),
    )
      .toISOString()
      .slice(0, 7);
    return paintLab();
  }
  if (op === "ai" || op === "digest") {
    const digest = op === "digest",
      rows = digest
        ? lab.entries.filter(
            (e) =>
              e.kind === "周报" &&
              e.stage !== "草稿" &&
              e.due === viewWeek &&
              (!scope || e.project === scope) &&
              (!searchLab ||
                [e.title, e.person, e.owner, e.stage, ...Object.values(e.data)]
                  .join(" ")
                  .toLowerCase()
                  .includes(searchLab.toLowerCase())),
          )
        : [item(v)];
    const raw = rows
      .map(
        (e) =>
          "记录 #" +
          e.id +
          "\n" +
          Object.entries(e.data)
            .filter(
              ([k, z]) =>
                z && !["关联论文", "链接", "汇报人", "地点"].includes(k),
            )
            .map(([k, z]) => k + "　" + z)
            .join("\n"),
      )
      .join("\n\n");
    const purpose = digest ? "汇总" : rows[0].kind;
    popup(
      '<div class="editor"><h2>AI 整理 · ' +
        purpose +
        "</h2><p>仅把下方文字发送到模型服务，会调用一次模型。请确认已获授权，删除敏感内容。不会自动分享或修改原记录。</p>" +
        field(
          "发送前可编辑" + (raw.length > 7000 ? "（仅选取前 7000 字）" : ""),
          "aiText",
          raw.slice(0, 7000),
          "area",
        ) +
        labBtn("write", "确认发送给模型服务", purpose, "solid") +
        '<p id="aiOut"></p></div>',
    );
    $("aiText").maxLength = 7000;
    $("aiText").rows = 9;
    return;
  }
  if (op === "write") {
    const out = $("aiOut");
    el.disabled = true;
    out.textContent = "正在整理…";
    try {
      out.textContent = (
        await api("writing", { text: val("aiText"), kind: v, consent: true })
      ).answer;
    } catch (err) {
      out.textContent = err.message;
    } finally {
      el.disabled = false;
    }
    return;
  }
  if (op === "create") return editItem(v);
  if (op === "edit") return editItem(item(v).kind, item(v));
  if (op === "inproject") {
    const [project, k] = v.split(":");
    return editItem(k, null, { project: Number(project) });
  }
  if (op === "followup") {
    const e = item(v);
    return editItem("任务", null, {
      title: "跟进 · " + e.title,
      project: e.project,
      person: e.owner,
      data: {
        任务要求: e.data["下周计划"] || e.data["后续任务"] || "",
        关联论文: e.data["关联论文"],
      },
    });
  }
  if (op === "detail") return detail(item(v));
  if (op === "kind") {
    group = v;
    paintLab();
    return;
  }
  if (op === "profile") {
    const p = lab.people.find((i) => i.name === d.name);
    return form(
      "个人档案",
      field("年级 / 身份", "grade", p.grade || "", "text", 60) +
        field("研究方向", "field", p.field || "") +
        field("组内简介", "bio", p.bio || "", "area"),
      "更新档案",
      "updateProfile",
    );
  }
  if (op === "project") {
    const p = lab.projects.find((p) => p.id === Number(v)) || { members: [] };
    editing = { pid: p.id };
    return form(
      "项目与成员",
      field("项目名称", "subject", p.title || "", "text", 80) +
        field("研究目标", "goal", p.goal || "", "area") +
        "<h3>项目成员</h3>" +
        lab.people
          .map(
            (u) =>
              '<label class="member"><input type="checkbox" name="member" value="' +
              esc(u.name) +
              '" ' +
              (u.name === d.name
                ? "checked disabled"
                : p.members.includes(u.name)
                  ? "checked"
                  : "") +
              "> " +
              esc(u.name) +
              "　" +
              u.role +
              "</label>",
          )
          .join(""),
      "保存项目",
      "saveProject",
    );
  }
  if (op === "book") {
    editing = { gpu: v };
    return form(
      "预约 " + v.replace(":", " / GPU "),
      "<small>北京时间。预约只记录使用计划，不会启动、停止或独占 GPU。</small>" +
        field("开始", "start", nowCN(), "datetime-local") +
        field("结束", "end", "", "datetime-local") +
        field("用途（组内可见）", "note"),
      "确认预约",
      "booking",
    );
  }
  el.disabled = true;
  try {
    if (op === "save" || op === "draft") {
      const { k, old } = editing,
        data = {};
      kinds[k].forEach((n, i) => (data[n] = val("data" + i)));
      const dataToSave = {
        op: "save",
        id: old?.id,
        version: old?.version,
        kind: k,
        project: Number(val("pid")),
        person: val("assignee"),
        title: val("subject"),
        stage:
          k === "周报" ? (op === "draft" ? "草稿" : "待批阅") : val("stage"),
        due: val("due"),
        data,
      };
      const file = $("upload").files[0];
      if (file) {
        if (file.size > 15 * 1024 * 1024) throw Error("附件超过 15 MiB");
        const fd = new FormData();
        fd.append("record", JSON.stringify(dataToSave));
        fd.append("file", file);
        const r = await fetch("/api/lab", {
          method: "POST",
          headers: { "X-Lab": "1" },
          body: fd,
        });
        if (!r.ok) throw Error((await r.json()).error || "上传失败");
      } else await labApi("save", dataToSave);
    }
    if (op === "booking") {
      const [host, gpu] = editing.gpu.split(":");
      await labApi("book", {
        host,
        gpu: Number(gpu),
        start: val("start"),
        end: val("end"),
        note: val("note"),
      });
    }
    if (op === "cancel") await labApi("cancel", { id: Number(v) });
    if (op === "updateProfile")
      await labApi("profile", {
        grade: val("grade"),
        field: val("field"),
        bio: val("bio"),
      });
    if (op === "saveProject")
      await labApi("project", {
        id: editing.pid,
        title: val("subject"),
        goal: val("goal"),
        members: [
          ...document.querySelectorAll("input[name=member]:checked"),
        ].map((n) => n.value),
      });
    if (op === "seen") await labApi("seen", { id: lab.mail[0]?.id || 0 });
    if (op === "reply")
      await labApi("comment", { id: Number(v), body: val("feedback") });
    if (op === "move") {
      const [id, stage] = v.split(":");
      await labApi("progress", {
        id: Number(id),
        version: item(id).version,
        stage,
        feedback: val("feedback"),
      });
    }
    $("modal").close();
    await reloadLab();
    if (op === "reply") detail(item(v));
    else if (op !== "reload") toast("已更新");
  } finally {
    el.disabled = false;
  }
}

let calMonth = nowCN().slice(0, 7);
function calendarPage(all) {
  const first = new Date(calMonth + "-01T00:00:00Z"),
    n = new Date(
      Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0),
    ).getUTCDate();
  const rows = all
    .filter((e) => e.due.startsWith(calMonth))
    .sort((a, b) => a.due.localeCompare(b.due));
  let cells =
    [..."一二三四五六日"].map((d) => "<small>" + d + "</small>").join("") +
    "<span></span>".repeat((first.getUTCDay() + 6) % 7);
  for (let i = 1; i <= n; i++) {
    const date = calMonth + "-" + String(i).padStart(2, "0"),
      day = rows.filter((e) => e.due.startsWith(date));
    cells +=
      '<div class="' +
      (date === nowCN().slice(0, 10) ? "today" : "") +
      '">' +
      i +
      (day.length
        ? '<button data-a="lab-detail" data-v="' +
          day[0].id +
          '" title="' +
          esc(day[0].title) +
          '">' +
          day.length +
          " 场</button>"
        : "") +
      "</div>";
  }
  return (
    panel(
      calMonth + " 组会",
      '<div class="calendar">' + cells + "</div>",
      labBtn("month", "上月", "-1") + labBtn("month", "下月", "1"),
    ) +
    panel("本月安排", entryList(rows, "本月暂无组会")) +
    "<details><summary>全部组会</summary>" +
    entryList(all) +
    "</details>"
  );
}

function showGuide() {
  const member = !!d.name,
    admin = d.role === "管理员";
  const go = (t) =>
    '<button data-a="tab" data-v="' +
    t +
    '">' +
    (titleMap[t] || t) +
    ' <span aria-hidden="true">→</span></button>';
  const blocks = [
    [
      "论文库",
      "查找和阅读论文",
      "按研究方向、会议或 CCF 等级筛选论文，勾选多篇进行对比。登录后可以收藏、写笔记，按关键词订阅新论文。",
      ["论文库", "我的收藏", "订阅周报"],
    ],
    [
      "项目空间",
      "跟进项目与任务",
      leader()
        ? "创建项目并添加成员，分配任务和截止日期，在看板中审核完成情况。"
        : "加入项目后查看团队目标，在任务看板中更新进度、提交审核，也可以给自己建任务。",
      ["项目空间", "科研任务"],
    ],
    [
      "科研档案",
      "记录实验与成果",
      "从研究想法开始，记录数据集、参数、代码版本和实验结果。关联论文、上传附件，持续跟踪投稿进度。",
      ["科研档案"],
    ],
    [
      "工作周报",
      "汇报与反馈",
      leader()
        ? "查看指定给你的周报，给出反馈或退回修改。可以汇总本周进展，并把需要跟进的事项转成任务。"
        : "填写本周进展、遇到的问题和下周计划。先保存草稿，选好批阅人再提交，在通知中心查看反馈。",
      ["工作周报", "通知中心"],
    ],
    [
      "组会日历",
      "参与组会与讨论",
      leader()
        ? "在月历中安排组会，填写汇报人、议程和关联论文。会后记录纪要，创建跟进任务。"
        : "按月查看组会时间、汇报人和议程，打开会议记录阅读纪要、参与评论。在组内动态查看共享笔记。",
      ["组会日历", "组内动态", "成员目录"],
    ],
    [
      "资源监控",
      "查看和预约 GPU",
      "查看 A100、A6000 的逐卡利用率、显存和磁盘余量。按北京时间预约，系统会检查预约冲突，实际用卡仍需组内协调。",
      ["资源监控"],
    ],
  ];
  if (admin)
    blocks.push([
      "管理后台",
      "管理组内账号",
      "按角色签发一次性邀请码，管理成员权限、账号状态和密码恢复。",
      ["管理后台"],
    ]);
  const intro = member
    ? leader()
      ? "从工作台查看待批阅周报和近期组会，或进入项目空间安排本周任务。"
      : "从工作台查看待办和近期组会。第一次使用时，可以先在成员目录完善研究方向。"
    : "可以先浏览论文库。向管理员领取一次性邀请码，注册后即可使用组内协作和计算资源功能。";
  $("body").innerHTML =
    '<section class="guide"><div class="guideTop"><small>EasyResearch　/　' +
    esc(d.role) +
    "</small><h1>功能指南</h1><p>" +
    intro +
    "</p>" +
    btn(
      "tab",
      member ? "打开工作台" : "浏览论文库",
      member ? "工作台" : "论文库",
      "solid",
    ) +
    (member ? go("账号安全") : btn("guideLogin", "登录或注册")) +
    '</div><div class="guideGrid">' +
    blocks
      .map(
        ([id, title, desc, tabs]) =>
          "<article><h2>" +
          icon(id) +
          title +
          "</h2><p>" +
          desc +
          "</p><div>" +
          (member
            ? tabs.map(go).join("")
            : id === "论文库"
              ? go(id)
              : "<small>登录后使用</small>") +
          "</div></article>",
      )
      .join("") +
    "</div><h2>常见问题</h2>" +
    [
      [
        "为什么有的论文没有 AI 总结？",
        "总结按需生成。登录后，点击「生成总结」即可基于原文摘要生成并保存，全组可复用。缺少原文摘要时暂时无法生成。关键结论请核对论文全文。",
      ],
      [
        "工作周报和文献订阅有什么区别？",
        "工作周报用于向指定批阅人汇报个人进展。草稿只有自己能看，提交后指定批阅人也可以查看。文献订阅按关键词筛选近期入库的论文。",
      ],
      [
        "AI 整理会发送哪些内容？",
        "使用 AI 整理时，先检查并删去敏感信息。确认后，预览框中的文本会发送至模型服务，附件不会自动发送。",
      ],
      [
        "为什么没有创建项目的按钮？",
        "管理员、导师和负责人可以创建项目、分配任务和安排组会。普通组员可以联系项目创建者加入项目。",
      ],
    ]
      .map(
        ([q, a]) =>
          "<details><summary>" + q + "</summary><p>" + a + "</p></details>",
      )
      .join("") +
    "</section>";
}
