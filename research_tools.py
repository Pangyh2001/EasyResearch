"""Bounded research tools. All statistical values come from the supplied table."""

import csv
import io
import math
import re
import statistics as stats
from collections import Counter


class ToolError(Exception):
    pass


def parse(text):
    first = text.splitlines()[0] if text else ""
    sep = max([",", "\t", ";"], key=first.count)
    if sep not in first:
        return
    try:
        rows = [
            row
            for row in csv.reader(io.StringIO(text), delimiter=sep, strict=True)
            if any(x.strip() for x in row)
        ]
    except csv.Error:
        return
    if len(rows) < 3 or any(len(r) != len(rows[0]) for r in rows):
        return
    return [[c.strip() for c in row] for row in rows]


def select(topic, body, skill):
    if skill != "auto":
        return skill
    if re.search(r"审稿|评审|审阅|peer.review|review my", topic, re.I):
        return "review"
    if parse(body) or re.search(
        r"画图|绘图|数据分析|分析数据|分析实验结果|csv|plot|统计分析", topic, re.I
    ):
        return "data"
    if body and not re.search(
        r"调研|文献|检索|研究方向|查找|搜[索集]|创新|动机|literature|survey",
        topic,
        re.I,
    ):
        return "review"
    return "research"


def number(s):
    try:
        n = float(s)
        if math.isfinite(n) and abs(n) <= 1e100:
            return n
    except ValueError:
        pass


def describe(v):
    return dict(
        n=len(v),
        mean=stats.mean(v),
        median=stats.median(v),
        sd=stats.stdev(v) if len(v) > 1 else None,
        low=min(v),
        high=max(v),
    )


def analyze(text):
    table = parse(text)
    if not table:
        raise ToolError(
            "需要一张带表头、至少两行记录且列数一致的 CSV 表格，请新建任务并检查分隔符。"
        )
    names, *rows = table
    if len(names) > 50 or len(set(names)) != len(names) or not all(names):
        raise ToolError("表头不能为空或重复，最多 50 列。")
    columns = {}
    groups = []
    for name, col in zip(names, zip(*rows)):
        values = [number(c) for c in col]
        valid = [v for v in values if v is not None]
        labels = Counter(c for c in col if c)
        if 2 <= len(labels) <= 16 and (not valid or max(labels.values()) > 1):
            groups.append(name)
        if len(valid) < 2:
            continue
        columns[name] = dict(
            **describe(valid), excluded=len(rows) - len(valid), values=values
        )
    if not columns:
        raise ToolError("未找到至少含两个有效数字的列，请把单位放到表头，保留纯数字。")
    group = next((k for k in groups if k not in columns), None)
    y = next(
        (
            k
            for k in columns
            if not re.fullmatch(r"id|seed|epoch|step|time|序号|轮次", k, re.I)
        ),
        next(iter(columns)),
    )
    by = []
    if group:
        ix = names.index(group)
        for label in dict.fromkeys(r[ix] for r in rows if r[ix]):
            v = [
                z
                for r, z in zip(rows, columns[y]["values"])
                if r[ix] == label and z is not None
            ]
            if v:
                by.append(dict(label=label, **describe(v)))
    return dict(rows=len(rows), columns=columns, metric=y, group=group, by=by)


def validate_review(obj, passages):
    points = []
    for item in obj.get("comments", [])[:9]:
        if not isinstance(item, dict):
            continue
        quote = item.get("quote")
        if not isinstance(quote, str) or not 6 <= len(quote) <= 240:
            continue
        idx = next((i for i, p in enumerate(passages) if quote in p), None)
        if idx is None or any(p["quote"] == quote for p in points):
            continue
        if all(
            isinstance(item.get(k), str) and item[k].strip() for k in ("problem", "fix")
        ):
            points.append(
                dict(
                    section=idx + 1,
                    quote=quote,
                    problem=item["problem"],
                    fix=item["fix"],
                    priority="主要" if item.get("major") is True else "次要",
                )
            )
    if len(points) < 2:
        raise ToolError("审稿引用未能与原稿逐字匹配，请检查提取内容或重试。")
    return dict(
        summary=str(obj.get("summary", "")),
        strengths=str(obj.get("strengths", "")),
        comments=points,
        limits=str(obj.get("limits", "")),
    )


def run(j, ask, persist):
    d = j["data"]
    text = d["material"]
    if d["skill"] == "data":
        persist(j, "统计 · 核对列与缺失值")
        result = d["analysis"] = analyze(text)
        payload = dict(
            rows=result["rows"],
            metrics={
                k: {a: b for a, b in v.items() if a != "values"}
                for k, v in result["columns"].items()
            },
            group=result["group"],
            metric=result["metric"],
            by=result["by"],
        )
        response = ask(
            j,
            "分析 · 解读统计结果",
            '只根据统计工具返回的结果，解释观察到的差异、样本量与缺失、可能偏差、下一步验证。说明分组均值对应哪项指标。不要推断显著性、因果或编造列和数字。返回 {"analysis":"简明中文分段"}',
            payload,
        )
        if not isinstance(response.get("analysis"), str):
            raise ToolError("统计完成，解读格式异常，可重试")
        d["interpretation"] = response["analysis"]
    else:
        parts = [text[i : i + 1500] for i in range(0, len(text), 1500)]
        source = parts
        if d.get("notesLong"):
            source = []
            for item in d["notesLong"]:
                start = item["start"] - 1
                excerpts = [
                    text[max(0, start - 100) : start + 450],
                    text[max(0, item["end"] - 450) : item["end"]],
                ]
                source.append(
                    dict(note=item["note"], original=item["quotes"] + excerpts)
                )
        response = ask(
            j,
            "审稿 · 检查论证、方法和证据",
            '模拟严格但建设性的同行评审，仅评用户提供的文本，区分未提供和确实缺失。结合研究领域与用户重点，检查贡献、设计、对照、统计、可复现性、结论边界及表达。返回 {"summary":"贡献与总体判断","strengths":"具体优点","comments":[{"major":true,"quote":"在单个片段中连续逐字摘录原语言原文，保留空格和标点，不加省略号，10至60字","problem":"问题与影响","fix":"具体修订或补充验证办法"}],"limits":"评审范围及未核实事项"}。给出4到6条不同原文的意见，不预测录用，不虚构文献。若输入为分段笔记，引用只能从 original 中逐字选取，优先覆盖不同部分。',
            source,
        )
        if d.get("notesLong"):
            parts = [text[i : i + 1740] for i in range(0, len(text), 1500)]
        d["review"] = validate_review(response, parts)
    persist(j, "已完成", "done")
    return j
