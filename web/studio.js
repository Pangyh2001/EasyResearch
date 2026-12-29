let scope = 0,
  searchLab = "",
  sessionName = "",
  loadSeq = 0,
  screen = 0,
  watchStudy,
  currentStudy;
const studioPages = ["新建研究", "我的研究", "功能指南"];
const phases = ["文献调研", "发现动机", "创新构思", "实验规划"];
const studyApi = (op, data = {}) => api("study", { op, ...data });
const rs = (a, t, v = "", c = "") => btn("rs-" + a, t, v, c);
function tabsLab() {
  screen++;
  clearTimeout(watchStudy);
  document.body.classList.remove("menuopen");
  document.title = tab + " · EasyResearch";
  document.querySelector("footer").hidden = !["论文库", "我的收藏"].includes(
    tab,
  );
  const nav = (t) => btn("tab", t, t, tab === t ? "on" : "");
  $("tabs").innerHTML =
    ["新建研究", "我的研究", "功能指南"].map(nav).join("") +
    (d.name
      ? "<hr>" +
        nav("论文库") +
        nav("我的收藏") +
        nav("账号安全") +
        (d.role === "管理员" ? nav("管理后台") : "")
      : "");
}
const guides = [
  "跨领域联网检索近 24 个月的论文，按标题或 DOI 去重，每轮联网初检最多筛查 72 篇，选读最多 12 篇。也可切换至已有 CCF A 类会议库。材料不满两篇时停止。",
  "从假设、泛化、成本和实验设计等角度比较论文，再扩大年份范围检索反例。点击候选动机，决定下一步研究问题。",
  "围绕所选问题构思不同方案，补查相似论文并模拟审稿。检索受数据源覆盖限制，不能证明首创。",
  "选择一个方案，生成最小验证实验、基线、消融和预算。只提供规划，不会启动训练。",
];
function showStudio() {
  const body = $("body");
  if (tab === "功能指南") {
    body.innerHTML =
      '<section class="studio"><h1>科研工具指南</h1><article><h2>自动选择</h2><p>自动模式按任务关键词和表格格式选择工具，可手动切换。无材料默认文献调研。数据分析与审稿不联网搜索文献。</p><h2>数据分析</h2><p>上传单份 CSV，首行为唯一表头，至少两行数据。支持逗号、分号、制表符。单位放在表头。可切换指标、下载 PNG。标准差为样本标准差。</p><h2>论文审稿</h2><p>上传稿件并确认预览。系统只保留能匹配原文的具体意见，不核实外部引用，不预测录用。</p></article><h2>从研究方向到实验计划</h2><p>登录后输入方向。任务在后台运行，关闭网页后可从「我的研究」继续。点击上方步骤回看结果。每步、每个方向的讨论单独保存。追问和修订会把问题、相关对话与材料发给模型服务，按次调用模型，不额外联网。采纳较早步骤的修订会保留原研究，另开一份继续。</p>' +
      guides
        .map(
          (g, i) =>
            "<article><h2>0" +
            (i + 1) +
            "　" +
            phases[i] +
            "</h2><p>" +
            g +
            "</p></article>",
        )
        .join("") +
      "<p>文献调研默认采用探索式研究。只有标为「我的已有工作」的材料才触发延续式研究，也可手动切换。参考文献不会被当作你的研究成果。上传材料先在服务器解析，原文件不入库。单文件上限 12 MB，每个任务可提交 18 万字符。长论文自动分段阅读，分段笔记会保存在任务里。扫描页请先做 OCR。开启联网检索时，主题扩展词会发送至学术数据库。上传材料只用于模型分析。完整调研通常调用 6 至 12 次（含联网筛选与延续式复核），超过 2 万字符的长文每段额外调用 1 次，重试可能额外计费。请勿填写敏感信息。引用编号指向阅读材料，结论需核对原文。</p>" +
      btn("tab", "开始研究", "新建研究", "solid") +
      "</section>";
    return;
  }
  if (tab === "我的研究") {
    body.innerHTML =
      '<section class="studio"><h1>我的研究</h1><div id="studies"></div></section>';
    return historyRows(screen);
  }
  body.innerHTML =
    '<section class="studio start"><div class="mark">✦</div><h1>今天想研究什么？</h1><p>调研文献、分析实验数据，或为论文做一次模拟评审。</p><div class="composer"><div class="skillbar" id="skillbar"><button data-a="rs-skill" data-v="auto" aria-pressed="true">自动选择</button><button data-a="rs-skill" data-v="research">文献调研</button><button data-a="rs-skill" data-v="data">数据分析</button><button data-a="rs-skill" data-v="review">论文审稿</button></div><textarea id="topic" maxlength="300" rows="3" placeholder="描述研究任务，或上传 CSV、论文，让系统选择工具"></textarea><small id="dropHint" role="status">可直接拖入文件 · PDF、DOCX、TXT、MD、CSV</small><div id="routeBox"><select id="route" aria-label="研究模式"><option value="auto">自动判断</option><option value="explore">探索式研究</option><option value="extend">延续式研究</option></select><small id="routeHint"></small></div><div id="materialBox" hidden><div id="fileRows"></div><div class="line"><small id="length"></small>' +
    rs("clear", "移除材料", "", "push") +
    '</div><label><input id="consent" type="checkbox"> 我有权保存上述材料，并按下方说明交由模型服务分析</label></div><div class="line"><select id="mode" aria-label="检索范围"><option value="online">联网 · 近两年</option><option value="conference">顶会库 · 近两年</option></select><input id="uploads" type="file" multiple hidden accept=".pdf,.docx,.txt,.md,.csv">' +
    rs("upload", "＋ 上传材料") +
    "" +
    rs("create", "开始任务 →", "", "solid push") +
    '</div></div><small id="toolHint"></small><div class="examples">' +
    ["大模型幻觉检测", "钙钛矿太阳能电池", "城市绿地与热岛效应"]
      .map((t) => rs("example", t, t))
      .join("") +
    "</div>" +
    flow(-1) +
    (d.name ? '<div id="studies"></div>' : "") +
    "</section>";
  addRow("粘贴材料", "");
  $("route").onchange = toolHint;
  $("uploads").onchange = (e) => {
    const files = Array.from(e.target.files);
    e.target.value = "";
    return addMaterials(files);
  };
  $("topic").oninput = toolHint;
  toolHint();

  if (d.name) historyRows(screen);
}
function flow(s) {
  return (
    '<div class="phases">' +
    phases
      .map(
        (t, i) =>
          '<span class="' +
          (i <= s ? "lit" : "") +
          '">0' +
          (i + 1) +
          "　" +
          t +
          "</span>",
      )
      .join("") +
    "</div>"
  );
}
async function historyRows(seq) {
  const { rows } = await studyApi("list");
  if (seq !== screen || !$("studies")) return;
  $("studies").innerHTML =
    (rows.length ? "<h2>最近研究</h2>" : "<p>还没有研究记录</p>") +
    rows
      .slice(0, tab === "新建研究" ? 3 : rows.length)
      .map(
        (r) =>
          '<button class="record" data-a="rs-open" data-v="' +
          r.id +
          '"><b>' +
          (r.parentStudy ? "[衍生研究 #" + r.id + "] " : "") +
          esc(r.topic) +
          "</b><small>" +
          esc(r.info) +
          "　›</small></button>",
      )
      .join("");
}
let stageView = null,
  viewSerial = 0;
const chatDrafts = new Map();
function stepsNav(step, at) {
  return (
    '<div role="navigation" class="stepRail" aria-label="研究步骤">' +
    phases
      .map(
        (t, i) =>
          '<button data-a="rs-stage" data-v="' +
          i +
          '" ' +
          (i > step ? "disabled" : i === at ? 'aria-current="step"' : "") +
          "><i>" +
          (i < step && i !== at ? "✓" : "0" + (i + 1)) +
          "</i>" +
          t +
          "</button>",
      )
      .join("") +
    "</div>"
  );
}
function threadBox(r, stage, n, cite) {
  const z = r.data,
    tid = stage + "-" + n,
    turns = z.threads?.[tid] || [],
    key = r.id + "-" + tid;
  const examples = [
    "比较这些论文在评测方式上的差异",
    "这个动机和已有工作到底差在哪里？",
    "能不能去掉最复杂的模块，保留核心创新？",
    "把实验调整到单卡能完成的规模",
  ];
  const preview = (v) =>
    typeof v === "string"
      ? cite(v)
      : "<strong>" +
        esc(v.title) +
        "</strong>" +
        optionSections(v, stage)
          .map(([t, x]) => "<h4>" + esc(t) + "</h4><p>" + cite(x) + "</p>")
          .join("");
  const busy = r.status === "run";
  return (
    '<section class="dialogue" data-thread="' +
    tid +
    '"><div class="threadHead"><b>' +
    phases[stage] +
    "讨论</b><small>" +
    (stage === 1 || stage === 2 ? "方向 " + (n + 1) + " · " : "") +
    turns.length +
    " 轮</small></div>" +
    turns
      .map(
        (t, i) =>
          '<div class="myMsg">' +
          esc(t.user) +
          '</div><div class="replyMsg"><b>科研助手</b><p>' +
          cite(t.answer || t.error || "正在组织回复…") +
          "</p>" +
          (t.previous
            ? "<details><summary>采纳前的内容</summary>" +
              preview(t.previous) +
              "</details>"
            : "") +
          (t.proposal
            ? '<details class="proposal"><summary>' +
              (t.accepted ? "已采纳 · 查看当时版本" : "预览修订稿") +
              "</summary>" +
              preview(t.proposal) +
              (!busy && !t.accepted
                ? rs(
                    "adopt",
                    stage < r.step ? "采纳并另开研究" : "采纳修订",
                    i,
                    "solid",
                  )
                : "") +
              "</details>"
            : "") +
          (t.error ? rs("rewrite", "重新编辑", i) : "") +
          "</div>",
      )
      .join("") +
    '<div class="chatField"><textarea rows="2" maxlength="6000" aria-label="' +
    phases[stage] +
    '讨论内容" placeholder="' +
    examples[stage] +
    '">' +
    esc(chatDrafts.get(key) || "") +
    "</textarea>" +
    '<div class="threadFoot"><small>' +
    (busy
      ? "任务运行中，可先起草，暂停或完成后发送"
      : "基于现有材料 · 发送给模型服务 · 修改可预览") +
    '</small><button data-a="rs-revise" ' +
    (busy || !z.papers?.length || (stage === 0 && z.papers.length < 2)
      ? "disabled"
      : "") +
    '>生成修订稿</button><button class="solid" data-a="rs-chat" ' +
    (busy ? "disabled" : "") +
    ">追问 ↑</button></div></div></section>"
  );
}
document.addEventListener("input", (e) => {
  const box = e.target.closest(".dialogue");
  if (box && e.target.matches("textarea"))
    chatDrafts.set(currentStudy.id + "-" + box.dataset.thread, e.target.value);
});
async function inspectStudy(id, seq, cached) {
  const serial = ++viewSerial;
  clearTimeout(watchStudy);
  const r = cached || (await studyApi("get", { id }));
  if (seq !== screen || serial !== viewSerial) return;
  const same =
    currentStudy?.id === r.id ? document.querySelector(".study") : null;
  currentStudy = r;
  const z = r.data,
    s = r.step,
    running = r.status === "run",
    at = stageView ?? s,
    research = !z.skill || z.skill === "research";
  const cite = (t) =>
    esc(t).replace(/\[(\d+)\]/g, (m, n) =>
      z.papers?.[n - 1]
        ? '<button class="ref" data-a="rs-source" data-v="' +
          n +
          '">' +
          m +
          "</button>"
        : m,
    );
  const log = [
    ...(z.queries || []),
    ...(z.motivesCheckLog || []),
    ...(z.ideasCheckLog || []),
  ];
  const html =
    '<div class="line">' +
    btn("tab", "‹ 我的研究", "我的研究") +
    rs("export", "导出 Markdown", "", "push") +
    (running ? "" : rs("delete", "删除研究")) +
    "</div><h1>" +
    esc(r.topic) +
    "</h1>" +
    (z.skill && z.skill !== "research"
      ? "<small>" +
        (z.automatic ? "自动选择 · " : "") +
        (z.skill === "data" ? "数据分析与绘图" : "模拟同行评审") +
        "</small>"
      : stepsNav(s, at));
  const status = esc(
    r.info.startsWith("近两年可读材料少于两篇") && z.mode === "online"
      ? "上次检索未获得足够相关摘要，点击继续重新检索，已读材料会保留"
      : r.info,
  );
  const sources = z.papers
    ? '<details id="sources"><summary>阅读材料 · ' +
      z.papers.length +
      " 篇　/　初检候选 " +
      (z.count ?? 0) +
      " 篇</summary>" +
      z.papers
        .map(
          (a, i) =>
            "<article><small>[" +
            (i + 1) +
            "] " +
            esc(a.venue + " · " + a.date + " · " + a.source) +
            (a.index ? " · " + esc(a.index + " / " + a.kind) : "") +
            (a.extra ? " · 补充检索" : "") +
            "</small><h3>" +
            link(a) +
            "</h3><details><summary>展开材料</summary><p>" +
            esc(a.body) +
            "</p></details></article>",
        )
        .join("") +
      "</details>"
    : "";
  const tools =
    (z.guard
      ? "<details><summary>已有工作核对 · 模型解读</summary><article>" +
        [
          ["各阶段分别使用什么信息", z.guard.mechanism],
          ["已经做过的对照", z.guard.controls],
          ["需要排除的误判", z.guard.pitfall],
        ]
          .map(([t, v]) => "<h3>" + t + "</h3><p>" + esc(v) + "</p>")
          .join("") +
        z.guard.quotes
          .map(
            (q) =>
              "<blockquote>材料 " +
              q.file +
              "　" +
              esc(q.quote) +
              "</blockquote>",
          )
          .join("") +
        "</article></details>"
      : "") +
    (z.screened
      ? "<details><summary>相关性筛选" +
        (z.screened.initial
          ? " · 初筛 " +
            z.screened.initial[0] +
            " 篇，保留 " +
            z.screened.initial[1] +
            " 篇"
          : "") +
        "</summary>" +
        Object.entries(z.screened)
          .map(
            ([k, pair]) =>
              "<p>" +
              { initial: "初次检索", motives: "动机复核", ideas: "创新点复核" }[
                k
              ] +
              " · 检查 " +
              pair[0] +
              " 篇，保留 " +
              pair[1] +
              " 篇</p>",
          )
          .join("") +
        "</details>"
      : "") +
    (z.notesLong
      ? "<details><summary>长文阅读笔记 · 已读 " +
        z.notesLong.length +
        " 段</summary>" +
        z.notesLong
          .map(
            (note) =>
              "<article><b>第 " +
              note.section +
              " 段　" +
              note.start +
              "–" +
              note.end +
              " 字符</b><p>" +
              esc(note.note) +
              "</p>" +
              note.quotes
                .map((q) => "<blockquote>" + esc(q) + "</blockquote>")
                .join("") +
              "</article>",
          )
          .join("") +
        "</details>"
      : "") +
    (z.route
      ? '<div class="modeLabel">' +
        (z.route === "extend" ? "延续式研究" : "探索式研究") +
        "</div>"
      : "") +
    (z.material
      ? "<details><summary>已确认的材料</summary>" +
        materialPreview(z) +
        "</details>"
      : "") +
    (log.length
      ? "<details><summary>检索记录 · " +
        log.length +
        " 次</summary>" +
        log
          .map(
            ([name, q, n]) =>
              '<div class="queryRow"><b>' +
              esc(name) +
              "</b><span>" +
              esc(q) +
              '</span><small class="' +
              (n < 0 ? "miss" : "") +
              '">' +
              esc(
                n === -429
                  ? "来源限流"
                  : n < 0
                    ? "连接失败或超时"
                    : n + " 篇有摘要",
              ) +
              "</small></div>",
          )
          .join("") +
        "</details>"
      : "") +
    (z.terms
      ? "<p>候选检索词（实际查询见记录）　" + esc(z.terms.join(" · ")) + "</p>"
      : "") +
    ["motivesCheck", "ideasCheck"]
      .map((k, i) =>
        z[k]
          ? '<small class="trace">' +
            (i ? "相似工作" : "反例检索") +
            " · 新增 " +
            z[k].count +
            " 篇　" +
            esc(z[k].terms.join(" / ")) +
            "</small>"
          : "",
      )
      .join("");
  const events = (z.events || [])
    .slice()
    .reverse()
    .map(
      (e) =>
        "<li><time>" +
        new Date(e.at * 1000).toLocaleTimeString("zh-CN", {
          hour: "2-digit",
          minute: "2-digit",
        }) +
        "</time><small>" +
        phases[e.stage] +
        "</small>" +
        esc(e.name) +
        "</li>",
    )
    .join("");
  const stats = [
    z.notesLong?.length ? z.notesLong.length + " 段笔记" : "",
    log.length ? log.length + " 次查询" : "",
    z.papers?.length ? z.papers.length + " 篇已读" : "",
  ]
    .filter(Boolean)
    .join("　·　");
  const actions =
    (research ? rs("jumpChat", "讨论此步") : "") +
    (at !== s ? rs("stage", "返回" + phases[s], s) : "") +
    (running
      ? rs("stop", z.chatJob ? "停止回复" : "暂停")
      : r.status === "error"
        ? rs("retry", "继续")
        : "");
  const panel =
    '<section class="activity ' +
    (running ? "working" : r.status === "error" ? "stalled" : "") +
    '"><div class="activityHead"><i aria-hidden="true"></i><div role="status"><small>' +
    (research ? phases[z.chatJob?.stage ?? s] + "　/　" : "") +
    (running
      ? "进行中"
      : r.status === "error"
        ? "待继续"
        : r.status === "wait"
          ? "等待选择"
          : "研究记录") +
    "</small><strong>" +
    status +
    '</strong></div><div class="actBtns">' +
    actions +
    "</div></div>" +
    (research
      ? '<details class="traceBox"><summary>工具记录<small>' +
        stats +
        "</small></summary>" +
        (events ? '<ol class="eventList">' + events + "</ol>" : "") +
        '<div class="toolDetails">' +
        (tools || "暂无工具记录") +
        "</div></details>"
      : "") +
    "</section>";
  const output =
    at === 0
      ? (z.reviewNote
          ? "<article><h3>调研综述</h3><p>" +
            cite(z.reviewNote) +
            "</p></article>"
          : "") + sources
      : at === 3
        ? (z.critique
            ? "<article><h2>方案反证与修正建议</h2><p>" +
              cite(z.critique) +
              "</p></article>"
            : "") +
          (z.plan
            ? "<article><h2>实验计划</h2><p>" + cite(z.plan) + "</p></article>"
            : "")
        : z.insufficient && at === 1
          ? "<article><h3>当前证据不足</h3><p>" +
            cite(z.insufficient) +
            "</p></article>"
          : "";
  const k = at === 1 ? "motives" : at === 2 ? "ideas" : null;
  const content =
    k && z[k]?.length
      ? readingDesk(r, k, at, cite)
      : output + threadBox(r, at, 0, cite);
  const view = r.id + "-" + at,
    keep = same && same.dataset.view === view;
  const opened = new Set(
    keep
      ? [...same.querySelectorAll("details[open]")].map(
          (el) => el.querySelector("summary")?.textContent,
        )
      : [],
  );
  const traceOpen = same?.querySelector(".traceBox")?.open;
  const traceScroll = same?.querySelector(".eventList")?.scrollTop;
  const focus =
    keep && document.activeElement.closest(".dialogue")?.dataset.thread;
  const pos = focus
    ? [
        document.activeElement.selectionStart,
        document.activeElement.selectionEnd,
      ]
    : [];
  $("body").innerHTML =
    '<section class="studio study" data-view="' +
    view +
    '">' +
    html +
    panel +
    (research
      ? (z.parentStudy
          ? "<small>衍生研究 · " +
            rs("open", "查看原研究", z.parentStudy) +
            "</small>"
          : "") +
        content +
        (at === 0 ? "" : sources)
      : tools + specialHTML(z)) +
    "</section>";
  if (z.analysis) installPlot(z.analysis);
  document.querySelectorAll(".study details").forEach((el) => {
    if (opened.has(el.querySelector("summary")?.textContent)) el.open = true;
  });
  if (traceOpen && document.querySelector(".traceBox"))
    document.querySelector(".traceBox").open = true;
  if (traceScroll && document.querySelector(".eventList"))
    document.querySelector(".eventList").scrollTop = traceScroll;
  if (focus) {
    const t = document.querySelector('[data-thread="' + focus + '"] textarea');
    if (t) {
      t.focus({ preventScroll: true });
      t.setSelectionRange(...pos);
    }
  }
  if (running) watchStudy = setTimeout(() => inspectStudy(id, seq), 3500);
}
async function studyAction(a, v, b) {
  if (a === "jumpChat") {
    const field = [...document.querySelectorAll(".dialogue textarea")].find(
      (t) => t.getClientRects().length,
    );
    field?.focus({ preventScroll: true });
    field?.scrollIntoView({ block: "center" });
    return;
  }
  if (a === "stage") {
    stageView = Number(v) === currentStudy.step ? null : Number(v);
    return inspectStudy(currentStudy.id, screen, currentStudy);
  }
  if (["chat", "revise", "adopt", "rewrite"].includes(a)) {
    const r = currentStudy,
      box = b.closest(".dialogue"),
      tid = box.dataset.thread,
      t = box.querySelector("textarea");
    const [stage, choice] = tid.split("-").map(Number),
      seq = screen;
    if (a === "rewrite") {
      t.value = r.data.threads[tid][Number(v)].user;
      t.dispatchEvent(new Event("input", { bubbles: true }));
      return t.focus();
    }
    const adopt = a === "adopt",
      message = t.value.trim();
    if (!adopt && !message) return t.focus();
    if (
      adopt &&
      !confirm(
        stage < r.step
          ? "将保留原研究，另开一份从此处继续。" +
              (stage === 0 ? "将调用模型重新分析动机。" : "")
          : "确认采用这份修订？旧内容仍可在讨论中查看。",
      )
    )
      return;
    b.disabled = true;
    try {
      const res = await studyApi(adopt ? "adopt" : "chat", {
        id: r.id,
        stage,
        choice,
        version: r.stamp,
        turn: Number(v),
        message,
        edit: a === "revise",
      });
      if (!adopt) chatDrafts.delete(r.id + "-" + tid);
      if (seq !== screen) return;
      if (adopt) {
        stageView = null;
        if (stage === 1 || stage === 2)
          activeDirection.set(
            res.id + "-" + (stage === 1 ? "motives" : "ideas"),
            choice,
          );
        window.scrollTo(0, 0);
      }
      await inspectStudy(res.id || r.id, seq);
      if (!adopt)
        document
          .querySelector('[data-thread="' + tid + '"] .chatField')
          ?.scrollIntoView({ block: "nearest" });
    } finally {
      b.disabled = false;
    }
    return;
  }
  if (a === "direction") {
    const area = b.closest(".directions"),
      buttons = area.querySelectorAll(".directionTabs button");
    buttons.forEach((el, n) =>
      el.setAttribute("aria-pressed", String(n === Number(v))),
    );
    area
      .querySelectorAll(".readingPage")
      .forEach((el, n) => (el.hidden = n !== Number(v)));
    activeDirection.set(area.dataset.index, Number(v));
    return;
  }
  if (a === "expandBrief") {
    const [key, choice] = v.split("-");
    if (
      !confirm(
        "使用已确认的研究材料和文献补充这个方向的详细解读？会调用模型 1 次，原文会保留。",
      )
    )
      return;
    const id = currentStudy.id,
      seq = screen;
    b.disabled = true;
    try {
      await studyApi("explain", { id, key, choice: Number(choice) });
      if (screen === seq) await inspectStudy(id, seq);
    } finally {
      b.disabled = false;
    }
    return;
  }
  if (a === "skill") {
    document
      .querySelectorAll("#skillbar button")
      .forEach((e) =>
        e.setAttribute("aria-pressed", String(e.dataset.v === v)),
      );
    toolHint();
    return;
  }
  if (a === "png") {
    const x = document.createElement("a");
    x.href = $("plot").toDataURL();
    x.download = "figure-" + currentStudy.id + ".png";
    x.click();
    return;
  }
  if (a === "example") {
    $("topic").value = v;
    toolHint();
    return $("topic").focus();
  }
  if (!d.name) return auth();
  if (a === "upload") return $("uploads").click();
  if (a === "clear") {
    $("dropHint").textContent = "可直接拖入文件 · PDF、DOCX、TXT、MD、CSV";
    $("fileRows").replaceChildren();
    addRow("粘贴材料", "");
    $("materialBox").hidden = true;
    refreshExtract();
    return;
  }
  if (a === "delete") {
    if (!confirm("删除此研究及随附文字？已经发送给模型的内容无法撤回。"))
      return;
    await studyApi("delete", { id: currentStudy.id });
    currentStudy = null;
    return render();
  }
  if (a === "source") {
    const item = currentStudy.data.papers[Number(v) - 1];
    return popup(
      "<h2>" +
        link(item) +
        "</h2><small>" +
        esc(item.venue + " · " + item.date + " · " + item.source) +
        "</small><p>" +
        esc(item.body) +
        "</p>",
    );
  }
  if (a === "export") {
    const z = currentStudy.data;
    let md =
      specialMarkdown(currentStudy) ||
      "# " +
        currentStudy.topic +
        "\n\n" +
        (z.insufficient || "") +
        ["motives", "ideas"]
          .map((k, i) =>
            z[k]
              ? "## " +
                phases[i + 1] +
                "\n\n" +
                z[k]
                  .map(
                    (o, n) =>
                      "### " +
                      o.title +
                      (z[k + "Pick"] === n ? "（已选）" : "") +
                      "\n\n" +
                      optionSections(o, i + 1)
                        .map(
                          ([label, value]) => "#### " + label + "\n\n" + value,
                        )
                        .join("\n\n"),
                  )
                  .join("\n\n")
              : "",
          )
          .join("\n\n") +
        (z.critique ? "\n\n## 方案反证与修正建议\n\n" + z.critique : "") +
        (z.plan ? "\n\n## 实验计划\n\n" + z.plan : "") +
        "\n\n## 阅读材料\n\n" +
        (z.papers || [])
          .map(
            (a, i) =>
              "[" +
              (i + 1) +
              "] " +
              a.title +
              " · " +
              a.venue +
              " " +
              a.date +
              " " +
              a.source +
              " " +
              a.url,
          )
          .join("\n\n");
    if (z.reviewNote) md += "\n\n## 调研综述\n\n" + z.reviewNote;
    for (const [tid, turns] of Object.entries(z.threads || {})) {
      const [stage, n] = tid.split("-").map(Number);
      md +=
        "\n\n## " +
        phases[stage] +
        "讨论 · " +
        (n + 1) +
        turns
          .map(
            (t) =>
              "\n\n**我** " +
              t.user +
              "\n\n**科研助手** " +
              (t.answer || t.error || "回复中") +
              (t.proposal
                ? "\n\n" +
                  (t.accepted ? "已采纳" : "修订稿") +
                  "\n\n" +
                  (t.proposal.text || t.proposal)
                : ""),
          )
          .join("");
    }
    const x = document.createElement("a");
    x.href = URL.createObjectURL(new Blob([md], { type: "text/plain" }));
    x.download = "study-" + currentStudy.id + ".md";
    x.click();
    setTimeout(() => URL.revokeObjectURL(x.href), 5000);
    return;
  }
  b.disabled = true;
  const n = screen;
  try {
    let id = currentStudy?.id;
    if (a === "create") {
      const documents = fileInputs(),
        material = documents.map((f) => f.text).join("\n\n"),
        consent = $("consent").checked;
      if ([...material].length > 180000)
        return toast("本次材料超过 18 万字符，请按章节分批研究");
      if (!material && $("route").value === "extend" && !$("mode").hidden)
        return toast("请先上传并标记你的已有工作");
      if (material && !consent) return toast("请先核对材料并勾选发送确认");
      id = (
        await studyApi("create", {
          topic:
            $("topic").value.trim() ||
            ($("mode").hidden
              ? $("topic").placeholder
              : material && chosenTool() === "auto"
                ? "分析自有材料"
                : ""),
          skill: chosenTool(),
          mode: $("mode").value,
          documents,
          route: $("mode").hidden ? "auto" : $("route").value,
          consent,
        })
      ).id;
    } else if (a === "open") id = Number(v);
    else
      await studyApi(a === "stop" ? "stop" : "next", { id, choice: Number(v) });
    if (n !== screen) return;
    if (!["stop", "retry"].includes(a)) stageView = null;
    tab = "我的研究";
    tabsLab();
    window.scrollTo(0, 0);
    await inspectStudy(id, screen);
  } finally {
    b.disabled = false;
  }
}
function fileInputs() {
  return [...$("fileRows").children]
    .map((el) => ({
      name: el.querySelector("b").textContent,
      role: el.querySelector("select").value,
      text: el.querySelector("textarea").value.trim(),
    }))
    .filter((x) => x.text);
}
function addRow(name, text) {
  const row = document.createElement("div");
  row.className = "paperRow";
  row.innerHTML =
    '<div class="line"><b></b><select aria-label="文件用途"><option value="ref">参考文献</option><option value="own">我的已有工作</option><option value="other">其他研究材料</option></select><button type="button" aria-label="移除此份材料">移除</button></div><textarea rows="4" aria-label="材料预览"></textarea>';
  row.querySelector("b").textContent = name;
  const area = row.querySelector("textarea");
  if (!$("fileRows").children.length) area.id = "extract";
  area.value = text;
  area.oninput = refreshExtract;
  row.querySelector("select").onchange = refreshExtract;
  row.querySelector("button").onclick = () => {
    row.remove();
    if (!$("fileRows").children.length) addRow("粘贴材料", "");
    $("fileRows").querySelector("textarea").id = "extract";
    refreshExtract();
  };
  $("fileRows").appendChild(row);
}
function refreshExtract() {
  $("consent").checked = false;
  toolHint();
  updateLength();
}
function updateLength() {
  const n = [
    ...fileInputs()
      .map((x) => x.text)
      .join("\n\n"),
  ].length;
  $("length").textContent =
    n.toLocaleString("zh-CN") +
    " 字符" +
    (n > 180000
      ? " · 超过 18 万字符上限"
      : n > 20000 && chosenTool() !== "data"
        ? " · 长文自动分 " +
          Math.ceil(n / 20000) +
          " 段阅读，每段额外调用 1 次模型"
        : "");
}
const dropLayer = document.createElement("div");
dropLayer.id = "dropLayer";
dropLayer.hidden = true;
document.body.appendChild(dropLayer);
function hideDrop() {
  dropLayer.hidden = true;
}
function fileDrag(e) {
  return Array.from(e.dataTransfer?.types || []).includes("Files");
}
function hintDrop(e) {
  if (!fileDrag(e)) return;
  e.preventDefault();
  if (!$("uploads") || $("modal").open) return;
  e.dataTransfer.dropEffect = "copy";
  if (dropLayer.hidden) {
    dropLayer.textContent = d?.name
      ? "松开即可上传并提取文字"
      : "登录后可拖入文件";
    dropLayer.hidden = false;
  }
}
document.addEventListener("dragenter", hintDrop);
document.addEventListener("dragover", hintDrop);
document.addEventListener("dragleave", (e) => {
  if (!e.relatedTarget) hideDrop();
});
document.addEventListener("dragend", hideDrop);
window.addEventListener("blur", hideDrop);
document.addEventListener("drop", (e) => {
  hideDrop();
  if (!fileDrag(e) && !e.dataTransfer?.files?.length) return;
  e.preventDefault();
  if ($("modal").open) return;
  if (!$("uploads")) return toast("请在「新建研究」页面拖入文件");
  if (!d?.name) return auth();
  return addMaterials(Array.from(e.dataTransfer.files));
});
async function addMaterials(files) {
  const seq = screen;
  if (!files.length) return toast("请拖入文件，暂不支持文件夹");
  if (files.length > 5) return toast("每次最多选择 5 个文件");
  const create = document.querySelector('[data-a="rs-create"]'),
    upload = document.querySelector('[data-a="rs-upload"]'),
    hint = $("dropHint");
  if (upload.disabled) return toast("上一批材料正在解析，请稍后再拖入");
  upload.disabled = create.disabled = true;
  const results = [];
  try {
    for (const [i, file] of files.entries()) {
      if (seq !== screen) return;
      hint.textContent =
        "正在上传并解析 " + (i + 1) + " / " + files.length + "　" + file.name;
      upload.textContent = "正在解析…";
      try {
        if (!/\.(pdf|docx|txt|md|csv)$/i.test(file.name))
          throw Error("不支持此格式");
        if (file.size > 12582912) throw Error("超过 12 MB");
        if (!file.size) throw Error("空文件或文件夹");
        const body = new FormData();
        body.append("file", file);
        const r = await fetch("/api/material", {
          method: "POST",
          body,
          headers: { "X-Lab": "1" },
        });
        if (!r.headers.get("content-type")?.includes("json"))
          throw Error("解析失败，请检查文件大小");
        const x = await r.json();
        if (seq !== screen) return;
        if (!r.ok) throw Error(x.error);
        $("materialBox").hidden = false;
        if (!fileInputs().length) $("fileRows").replaceChildren();
        addRow(file.name, x.text);
        refreshExtract();
        results.push(
          file.name +
            " 已提取" +
            (x.missing
              ? "，以下页无文字，请检查是否需要 OCR：" + x.missing
              : ""),
        );
      } catch (err) {
        results.push(file.name + " · " + err.message);
      }
    }
    hint.textContent = results.join("　/　");
  } finally {
    upload.disabled = create.disabled = false;
    upload.textContent = "＋ 上传材料";
  }
}

function chosenTool() {
  return document.querySelector("#skillbar [aria-pressed=true]").dataset.v;
}
function toolHint() {
  updateLength();
  const tool = chosenTool(),
    t = $("topic").value,
    m = fileInputs().length;
  $("mode").hidden = tool === "data" || tool === "review";
  $("routeBox").hidden = $("mode").hidden;
  const own = fileInputs().some((f) => f.role === "own"),
    route = $("route").value;
  $("routeHint").textContent =
    route === "extend" && !own
      ? "请上传并标记「我的已有工作」"
      : route === "extend" || (route === "auto" && own)
        ? "延续式研究 · 对照已有成果寻找新问题"
        : "探索式研究 · 从领域现状寻找研究空白";
  $("topic").placeholder =
    tool === "data"
      ? "分析实验结果并绘图"
      : tool === "review"
        ? "审阅论文，检查方法、证据与结论"
        : "输入研究问题，或上传 CSV、论文并描述任务";
  $("materialBox").hidden =
    !m &&
    tool !== "review" &&
    tool !== "data" &&
    document.activeElement !== $("extract");
  $("extract").placeholder =
    tool === "data"
      ? "粘贴带表头的 CSV 或点击下方「自有材料」上传"
      : "粘贴稿件，或使用「自有材料」上传，可在这里编辑";
  $("toolHint").textContent =
    tool === "data"
      ? "服务器计算统计量。任务说明和统计结果（含分组名）交给模型服务，不发送原始数据表。"
      : tool === "review"
        ? "任务说明和确认后的稿件发送至模型服务，仅依据所提供的内容评审。"
        : tool === "research"
          ? "主题与材料交给模型服务分析。联网模式仅将主题扩展词发给学术数据库。"
          : "系统按任务关键词和材料格式选择工具。模型服务分析任务及材料，文献调研可能联网检索主题。";
  document.querySelector(".start .examples").hidden = $("mode").hidden;
  document.querySelector(".start .phases").hidden = $("mode").hidden;
  $("consent").checked = false;
}
function fmt(v) {
  return v == null ? "—" : String(+v.toPrecision(6));
}
function reportTable(a) {
  return [
    [
      "指标",
      "有效数",
      "排除数",
      "均值",
      "中位数",
      "样本标准差",
      "最小值",
      "最大值",
    ],
    ...Object.entries(a.columns).map(([k, v]) => [
      k,
      v.n,
      v.excluded,
      ...[v.mean, v.median, v.sd, v.low, v.high].map(fmt),
    ]),
  ];
}
function specialMarkdown(r) {
  const a = r.data.analysis,
    v = r.data.review,
    head = "# " + r.topic + "\n\n";
  if (v)
    return (
      head +
      v.summary +
      "\n\n## 优点\n\n" +
      v.strengths +
      "\n\n" +
      v.comments
        .map(
          (c) =>
            "### " +
            c.priority +
            "意见 · 片段 " +
            c.section +
            "\n\n> " +
            c.quote.replaceAll("\n", "\n> ") +
            "\n\n" +
            c.problem +
            "\n\n建议　" +
            c.fix,
        )
        .join("\n\n") +
      "\n\n" +
      v.limits
    );
  if (a)
    return (
      head +
      reportTable(a)
        .map(
          (row, i) =>
            "| " +
            row.map((s) => String(s).replaceAll("|", "\\|")).join(" | ") +
            " |" +
            (i === 0 ? "\n|---|---|---|---|---|---|---|---|" : ""),
        )
        .join("\n") +
      "\n\n" +
      a.by
        .map(
          (b) =>
            b.label +
            " · " +
            a.metric +
            " 平均值 " +
            fmt(b.mean) +
            " (n=" +
            b.n +
            ")",
        )
        .join("\n\n") +
      "\n\n" +
      (r.data.interpretation || "")
    );
}
function specialHTML(z) {
  const a = z.analysis,
    v = z.review;
  if (v)
    return (
      "<article><small>模拟评审 · 仅针对确认稿件</small><h2>总体评价</h2><p>" +
      esc(v.summary) +
      "</p><h3>值得保留的部分</h3><p>" +
      esc(v.strengths) +
      "</p></article><h2>修改建议 · " +
      v.comments.length +
      "</h2>" +
      v.comments
        .map(
          (c) =>
            "<article><b>" +
            c.priority +
            "意见</b>　<small>片段 " +
            c.section +
            " · 原文已匹配</small><blockquote>" +
            esc(c.quote) +
            "</blockquote><p>" +
            esc(c.problem) +
            "</p><b>建议修改</b><p>" +
            esc(c.fix) +
            "</p></article>",
        )
        .join("") +
      "<p>" +
      esc(v.limits) +
      "</p>"
    );
  if (!a) return "";
  const keys = Object.keys(a.columns);
  return (
    '<article><div class="line"><h2>实验数据 · ' +
    a.rows +
    " 行</h2>" +
    rs("png", "下载 PNG", "", "push") +
    '</div><div class="line"><select id="chartMode" aria-label="图表类型">' +
    (a.by.length ? '<option value="group">分组均值</option>' : "") +
    '<option value="line">折线图</option><option value="dots">散点图</option></select><select id="axisX" aria-label="横轴"><option value="-1">行号</option>' +
    keys
      .map((k, i) => '<option value="' + i + '">X · ' + esc(k) + "</option>")
      .join("") +
    '</select><select id="axisY" aria-label="纵轴">' +
    keys
      .map(
        (k, i) =>
          '<option value="' +
          i +
          '" ' +
          (k === a.metric ? "selected" : "") +
          ">Y · " +
          esc(k) +
          "</option>",
      )
      .join("") +
    '</select></div><canvas id="plot" width="1440" height="760"></canvas><small id="plotNote"></small></article><article><h2>描述统计</h2><div class="scroll"><table>' +
    reportTable(a)
      .map(
        (row) =>
          "<tr>" + row.map((s) => "<td>" + esc(s) + "</td>").join("") + "</tr>",
      )
      .join("") +
    "</table></div><small>每列单独排除空白和非数值项。至少两个有效数值才展示该列。</small></article>" +
    (z.interpretation
      ? "<article><h2>结果解读</h2><p>" +
        esc(z.interpretation) +
        "</p></article>"
      : "")
  );
}
function installPlot(a) {
  const keys = Object.keys(a.columns),
    c = $("plot").getContext("2d");
  function paint() {
    const mode = $("chartMode").value,
      g = mode === "group",
      x = keys[+$("axisX").value],
      y = g ? a.metric : keys[+$("axisY").value];
    $("axisX").hidden = $("axisY").hidden = g;
    const pts = g
      ? a.by.map((b, i) => [i, b.mean])
      : a.columns[y].values.map((v, i) => [
          x ? a.columns[x].values[i] : i + 1,
          v,
        ]);
    const valid = pts.filter(([u, v]) => u != null && v != null);
    c.fillStyle = "#fff";
    c.fillRect(0, 0, 1440, 760);
    c.fillStyle = "#163649";
    c.textAlign = "left";
    c.font = "bold 32px sans-serif";
    c.fillText(y + (g ? " · 按 " + a.group + " 分组均值" : ""), 130, 50, 1250);
    $("plotNote").textContent = g
      ? a.by
          .map((b) => b.label + "  " + fmt(b.mean) + " (n=" + b.n + ")")
          .join("　")
      : valid.length + " 个有效配对 · 按表格行序显示";
    if (!valid.length) {
      c.fillText("没有有效配对", 440, 380);
      return;
    }
    const xs = valid.map((r) => r[0]),
      ys = valid.map((r) => r[1]);
    let l = Math.min(...xs),
      r = Math.max(...xs),
      lo = Math.min(...ys),
      hi = Math.max(...ys);
    if (g) {
      l -= 0.5;
      r += 0.5;
      lo = Math.min(lo, 0);
      hi = Math.max(hi, 0);
    }
    if (lo === hi) {
      const pad = Math.abs(lo) * 0.1 || 1;
      lo -= pad;
      hi += pad;
    }
    if (l === r) {
      const pad = Math.abs(l) * 0.1 || 1;
      l -= pad;
      r += pad;
    }
    const X = (u) => 165 + 1200 * ((u - l) / (r - l)),
      Y = (v) => 630 - 520 * ((v - lo) / (hi - lo));
    c.font = "24px sans-serif";
    c.textAlign = "right";
    for (let i = 0; i <= 5; i++) {
      let n = lo + ((hi - lo) * i) / 5;
      c.fillStyle = "#526678";
      c.fillText(fmt(n), 148, Y(n) + 8, 136);
      c.fillStyle = "#e3eaef";
      c.fillRect(165, Y(n), 1200, 2);
    }
    c.textAlign = "center";
    c.fillStyle = "#426078";
    if (!g)
      for (let i = 0; i <= 5; i++)
        c.fillText(fmt(l + ((r - l) * i) / 5), 165 + 240 * i, 671, 143);
    c.fillText(g ? a.group : x || "行号", 760, 735, 1180);
    c.lineWidth = 4;
    c.strokeStyle = "#008477";
    c.beginPath();
    let gap = true;
    pts.forEach(([u, v], i) => {
      if (u == null || v == null) {
        gap = true;
        return;
      }
      const px = X(u),
        py = Y(v);
      c.fillStyle = "#078476";
      if (g) {
        const w = Math.min(160, 800 / pts.length);
        c.fillRect(px - w / 2, Y(0), w, py - Y(0));
        c.fillStyle = "#274558";
        c.fillText(a.by[i].label, px, 678, 1140 / pts.length);
        c.fillText(fmt(v), px, py + (v >= 0 ? -10 : 26), 1120 / pts.length);
      } else if (mode === "line") {
        gap ? c.moveTo(px, py) : c.lineTo(px, py);
        gap = false;
      }
    });
    c.stroke();
    if (!g)
      for (const [u, v] of valid) {
        c.beginPath();
        c.arc(X(u), Y(v), 6, 0, Math.PI * 2);
        c.fill();
      }
  }
  for (const id of ["chartMode", "axisX", "axisY"]) $(id).onchange = paint;
  paint();
}

function materialPreview(z) {
  if (!z.documents?.length) return "<p>" + esc(z.material) + "</p>";
  const chars = [...z.material];
  let offset = 0;
  return z.documents
    .map((f, i) => {
      const text = chars.slice(offset, offset + f.size).join("");
      offset += f.size + 2;
      return (
        "<h4>材料" +
        (i + 1) +
        "　" +
        esc(f.name) +
        " · " +
        { own: "我的已有工作", ref: "参考文献", other: "其他研究材料" }[
          f.role
        ] +
        "</h4><p>" +
        esc(text) +
        "</p>"
      );
    })
    .join("");
}
const auditNames = {
  evidence: "证据真实性",
  novelty: "新颖性",
  value: "重要性",
  independence: "独立性",
  logic: "逻辑性",
};
function optionSections(o, i) {
  if (o.intro) {
    const f = o.intro,
      own = o.route === "extend";
    return [
      ["一句话概括", f.lead],
      [own ? "已有工作的理解" : "研究背景", f.background],
      [own ? "最新相关研究" : "研究现状", f.landscape],
      [own ? "已有工作与最新研究的差距" : "现有工作的不足", f.gap],
      [own ? "新的研究动机" : "核心观察与研究动机", f.reasoning],
      ["核心科学问题", f.question],
      ...Object.entries(auditNames).map(([k, title]) => [title, o.audit[k]]),
    ];
  }
  const f = o.fields;
  if (i === 1 && f)
    return [
      ["研究问题", f.focus],
      ["背景示例", f.example],
      ["已有工作", f.link],
      ["研究依据", f.evidence],
      ["不确定性", f.risk],
    ].filter((x) => x[1]);
  if (f)
    return [
      [i === 1 ? "研究问题" : "核心思路", f.focus],
      ["举个例子", f.example],
      ["研究切入点", f.link],
      ["文献依据", f.evidence],
      ["准备数据", f.setup],
      ["设置对照", f.test],
      ["判断结果", f.decision],
      ["容易误判的地方", f.risk],
    ].filter((x) => x[1]);
  // Keep the original wording for stored free-text answers.
  const labels =
    /^(?:最低成本验证(?:方式)?|最小(?:可行)?(?:验证|实验)(?:方案)?|验证方式|实验设计|反例(?:或不确定性)?|不确定性|潜在风险|研究动机|核心思路|研究问题|已有证据|下一步)[：:]/;
  const parts = [];
  for (const chunk of o.text.split(/(?<=[。！？；])|\n+/u)) {
    let t = chunk.trim();
    if (!t) continue;
    let label = t.match(labels)?.[0];
    if (label) {
      t = t.slice(label.length).trim();
      label = label.slice(0, -1);
    } else if (/^(由此|因此|据此|可以提出|值得研究|可验证的)/.test(t))
      label = i === 1 ? "研究切入点" : "方案思路";
    else if (/^(若|如果|需先核对|需要核对|尚无|目前尚)/.test(t))
      label = "待核实";
    else if (/^(公开|相关文献|已有研究|文献\[)/.test(t)) label = "相关工作";
    else if (/^【自有材料】/.test(t)) label = "已有工作";
    if (!label && !parts.length) label = "背景与分析";
    if (label && label !== parts.at(-1)?.[0]) parts.push([label, ""]);
    const last = parts.at(-1);
    last[1] += (last[1].length > 100 ? "\n" : "") + t;
  }
  return parts;
}

const activeDirection = new Map();
function readingDesk(r, k, i, cite) {
  const z = r.data,
    index = r.id + "-" + k,
    pick = z[k + "Pick"],
    current = activeDirection.get(index) ?? pick ?? 0;
  const num = (n) => String(n + 1).padStart(2, "0");
  const tabs = z[k]
    .map(
      (o, n) =>
        '<button data-a="rs-direction" data-v="' +
        n +
        '" aria-pressed="' +
        (n === current) +
        '"><span>' +
        num(n) +
        (pick === n ? "　已选" : "") +
        "</span>" +
        esc(o.title) +
        "</button>",
    )
    .join("");
  const paint = (t) =>
    cite(t).replaceAll(
      "【自有材料】",
      '<strong class="ownSource">自有材料</strong> ',
    );
  const pages = z[k]
    .map((o, n) => {
      const f = o.fields,
        rich = i === 1 ? !!o.intro : !!f?.example;
      const entry = (label, text) =>
        text
          ? '<section class="readingPart"><h4>' +
            label +
            "</h4><p>" +
            paint(text) +
            "</p></section>"
          : "";
      const experiment = f
        ? [
            ["准备数据", f.setup],
            ["设置对照", f.test],
            ["判断结果", f.decision],
          ].filter((x) => x[1])
        : [];
      const test = experiment.length
        ? '<section class="pilot"><h4>第一轮实验怎么做？</h4><ol>' +
          experiment
            .map(
              ([t, x]) =>
                "<li>" +
                (experiment.length > 1 ? "<b>" + t + "</b>" : "") +
                "<p>" +
                paint(x) +
                "</p></li>",
            )
            .join("") +
          "</ol></section>"
        : "";
      const rows = optionSections(o, i);
      const intro = o.intro
        ? '<p class="lede">' +
          paint(o.intro.lead) +
          "</p>" +
          rows
            .slice(1, 5)
            .map(([label, value], ix) =>
              entry(
                '<span class="introIndex">0' + (ix + 1) + "</span>" + label,
                value,
              ),
            )
            .join("") +
          '<aside class="scenario"><b>核心科学问题</b><p>' +
          paint(o.intro.question) +
          '</p></aside><details class="auditBox"><summary>可信度审查 · 模型自评</summary>' +
          rows
            .slice(6)
            .map(([label, value]) => entry(label, value))
            .join("") +
          "</details>"
        : "";
      const main =
        i === 1
          ? intro ||
            rows
              .filter(([label]) => !/验证|实验|对照|判断结果/.test(label))
              .map(([label, value]) => entry(esc(label), value))
              .join("")
          : f
            ? '<p class="lede">' +
              paint(f.focus) +
              "</p>" +
              (f.example
                ? '<aside class="scenario"><b>举个例子</b><p>' +
                  paint(f.example) +
                  "</p></aside>"
                : "") +
              entry(
                i === 1 ? "现有工作还差哪一步？" : "这个改动为什么可能有效？",
                f.link,
              ) +
              entry("论文能支持哪些判断？", f.evidence) +
              test +
              entry("什么情况下要重新考虑？", f.risk)
            : optionSections(o, i)
                .map(([label, value]) => entry(esc(label), value))
                .join("");
      const expand =
        !rich && ["wait", "done"].includes(r.status)
          ? '<div class="briefUpsell">' +
            rs("expandBrief", "补充详细解读", k + "-" + n) +
            "<small>" +
            (i === 1 ? "按五段结构梳理研究动机" : "补充具体例子与创新思路") +
            " · 1 次模型调用</small></div>"
          : "";
      const choose =
        r.step === i && r.status === "wait"
          ? '<div class="briefNext">' +
            rs(
              "pick",
              i === 1 ? "沿此动机构思方案 →" : "据此规划实验 →",
              n,
              "solid",
            ) +
            "</div>"
          : "";
      return (
        '<article class="readingPage" ' +
        (current === n ? "" : "hidden") +
        '><div class="readingLabel">' +
        (i === 1 ? "研究动机" : "创新方案") +
        "　" +
        num(n) +
        " / " +
        num(z[k].length - 1) +
        "</div><h3>" +
        esc(o.title) +
        "</h3>" +
        main +
        (o.original
          ? "<details><summary>查看原始简版</summary><p>" +
            paint(o.original) +
            "</p></details>"
          : "") +
        expand +
        threadBox(r, i, n, cite) +
        choose +
        "</article>"
      );
    })
    .join("");
  const desk =
    '<section class="directions" data-index="' +
    index +
    '"><div class="directionTabs">' +
    tabs +
    "</div>" +
    pages +
    "</section>";
  return desk;
}
