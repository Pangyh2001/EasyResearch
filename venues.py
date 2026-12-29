"""Curated conference sources. Cache inputs are only used by --local."""

from pathlib import Path
from bs4 import BeautifulSoup
from urllib.parse import quote
from collections import Counter
import datetime as dt
import json
import re
import sys
from collect import item, get, rules

rules.update(
    {
        "智能体安全": r"agent.{0,25}(safety|secur|attack|trust|defen|hijack)|(?:safe|secur|attack|hijack).{0,20}agent|indirect prompt|tool poisoning",
        "大模型风险": r"(?:llm|language model|generative ai|chatgpt|vision.language).{0,45}(?:attack|defen|risks?|misuse|bias|align|guard|vulnerab|security|hallucinat|refusal|detect|toxic|leak)|(?:attack|defen|secur|hallucinat|guard|align|refusal|toxic|watermark).{0,45}(?:llm|language model|chatgpt|vision.language)",
        "联邦学习安全": r"federated.{0,35}(?:robust|attack|secur|defen|byzantine|malicious|private)|(?:robust|attack|secur|defen|byzantine|malicious|private).{0,35}federated",
    }
)
local = "--local" in sys.argv


def text(el):
    return " ".join(el.get_text(" ", strip=True).split()) if el else ""


def key(t):
    return re.sub(r"[\W_]", "", t.casefold())


def records(k, y, raw, src):
    short = str(y)[-2:]
    if k in ("iclr", "neur"):
        v = "ICLR" if k == "iclr" else "NeurIPS"
        for x in json.loads(raw)["results"]:
            if (
                x.get("sourceurl")
                != f"https://openreview.net/group?id={v}.cc/{y}/Conference"
            ):
                continue
            if not (x.get("decision") or "").lower().startswith("accept"):
                continue
            url = x.get("paper_url") or ""
            if not url.startswith(
                (
                    "https://openreview.net/forum?id=",
                    "https://proceedings.neurips.cc/paper_files/paper/",
                )
            ):
                continue
            when = (x.get("starttime") or "")[:7]
            if not when.startswith(str(y)):
                when = {
                    ("iclr", 2024): "2024-05",
                    ("neur", 2024): "2024-12",
                    ("neur", 2025): "2025-12",
                    ("neur", 2026): "2026-12",
                    ("iclr", 2025): "2025-04",
                    ("iclr", 2026): "2026-04",
                }.get((k, y), str(y))
            yield (
                v,
                x["name"],
                ", ".join(i["fullname"] for i in x["authors"]),
                url,
                when,
                x.get("abstract") or "",
                "会议时间",
            )
    elif k in ("ndssdata", "ccsdata"):
        for x in json.loads(raw)["message"]["items"]:
            doi = x["DOI"]
            v = "NDSS" if k == "ndssdata" else "CCS"
            if v == "NDSS" and not doi.startswith("10.14722/ndss."):
                continue
            if v == "CCS" and not re.fullmatch(
                rf"Proceedings of the {y} (?:on )?ACM SIGSAC Conference on Computer and Communications Security",
                " ".join(x.get("container-title", [])),
            ):
                continue
            title = re.sub("<[^>]*>", "", x["title"][0])
            if re.search(
                r"\b(?:poster|demo|tutorial|keynote|panel|workshop|short paper|extended abstract)\b",
                title,
                re.I,
            ):
                continue
            authors = ", ".join(
                (a.get("given", "") + " " + a.get("family", "")).strip()
                for a in x.get("author", [])
            )
            when = "-".join(str(i).zfill(2) for i in x["published"]["date-parts"][0])
            if v == "NDSS" and len(when) == 4 and when in ("2024", "2025", "2026"):
                when += "-02"
                kind = "会议时间"
            else:
                kind = "发表"
            yield v, title, authors, "https://doi.org/" + doi, when, "", kind
    else:
        b = BeautifulSoup(raw, "html.parser")
        if k == "acl":
            for a in b.select("strong a.align-middle"):
                link = a.get("href", "")
                if not re.fullmatch(rf"/{y}\.acl-long\.[1-9]\d*/", link):
                    continue
                block = a.parent.parent
                abstract = block.parent.find_next_sibling("div")
                if not abstract or "abstract-collapse" not in abstract.get("class", []):
                    abstract = None
                yield (
                    "ACL",
                    a.get_text(strip=False).strip(),
                    ", ".join(text(j) for j in block.select('a[href^="/people/"]')),
                    "https://aclanthology.org" + link,
                    {2024: "2024-08", 2025: "2025-07", 2026: "2026-07"}.get(y, str(y)),
                    text(abstract),
                    "论文集出版",
                )
        if k == "usenix":
            for tag in b.select("article.node-paper"):
                a = tag.select_one("h2 a")
                if not a or not a["href"].startswith(
                    f"/conference/usenixsecurity{short}/presentation/"
                ):
                    continue
                yield (
                    "USENIX Security",
                    text(a),
                    text(tag.select_one(".field-name-field-paper-people-text")),
                    "https://www.usenix.org" + a["href"],
                    str(y) + ("-08" if y <= 2026 else ""),
                    text(tag.select_one(".field-name-field-paper-description-long")),
                    "会议时间",
                )
        if k == "ieee":
            for z in b.select(".list-group-item"):
                if not z.b:
                    continue
                title = text(z.b)
                authors = (
                    text(z.select_one(".authorlist")) or text(z)[len(title) :].strip()
                )
                yield (
                    "S&P",
                    title,
                    authors,
                    src + "#:~:text=" + quote(title, safe=""),
                    str(y) + ("-05" if y <= 2026 else ""),
                    "",
                    "会议时间",
                )


def sources(y):
    return dict(
        acl=f"https://aclanthology.org/volumes/{y}.acl-long/",
        ieee=f"https://sp{y}.ieee-security.org/accepted-papers.html",
        usenix=f"https://www.usenix.org/conference/usenixsecurity{str(y)[2:]}/technical-sessions",
        iclr=f"https://iclr.cc/static/virtual/data/iclr-{y}-orals-posters.json",
        neur=f"https://neurips.cc/static/virtual/data/neurips-{y}-orals-posters.json",
        ccsdata=f"https://api.crossref.org/works?query.container-title=Proceedings%20of%20the%20{y}%20ACM%20SIGSAC%20Conference%20on%20Computer%20and%20Communications%20Security&filter=from-pub-date:{y}-01-01,until-pub-date:{y}-12-31,prefix:10.1145&rows=600&select=DOI,title,author,published,container-title",
        ndssdata=f"https://api.crossref.org/prefixes/10.14722/works?filter=from-pub-date:{y}-01-01&rows=1000&select=DOI,title,author,published,container-title",
    )


def main():
    today = dt.date.today()
    master = Path("venues.json")
    rows = json.loads(master.read_text(encoding="utf8")) if master.exists() else {}
    existing = {
        key(t["title"])
        for f in [*Path(".").glob("ICML*.json"), Path("TIFS.json"), Path("TDSC.json")]
        if f.exists()
        for t in json.loads(f.read_text(encoding="utf8")).values()
    }
    known = {key(t["title"]): i for i, t in rows.items()}
    for y in range(2024, 2027) if local else [today.year]:
        for k, src in sources(y).items():
            if local and k == "ndssdata" and y != 2026:
                continue
            suffix = (
                str(y)
                if k == "ccsdata"
                else ""
                if y == 2025 or k == "ndssdata"
                else str(y)[2:]
            )
            if k == "ieee":
                suffix = str(y)[2:]
            try:
                cache = Path(k + suffix + ".cache")
                if local and not cache.exists():
                    continue
                raw = cache.read_text(encoding="utf8") if local else get(src)
                parsed = list(records(k, y, raw, src))
                if len(parsed) < 40:
                    raise ValueError("incomplete or unsupported programme")
                for v, title, authors, url, date, abstract, kind in parsed:
                    title = " ".join(title.split())
                    if not authors or not title or key(title) in existing:
                        continue
                    if v in ("S&P", "USENIX Security", "CCS", "NDSS") and not re.search(
                        r"\bai\b|model|learn|neural|deepfake|deep fake|gpt|llm|classifier|federated|vision|image|diffusion|chatbot|jailbreak|prompt|unlearning|membership inference|adversarial example|machine intelligence|chatgpt|generative|\.ml\b|robot|transformer|agent|embedding|dataset|multimodal|classification|detector|gradient|training data|speech|facial|face recognition",
                        title,
                        re.I,
                    ):
                        continue
                    source = (
                        "https://api.crossref.org/works/" + url[16:]
                        if url.startswith("https://doi.org/")
                        else url
                        if k in ("neur", "iclr")
                        else src
                    )
                    p = item(title, authors, url, date, v, abstract, source)
                    if not p:
                        continue
                    ident = known.setdefault(key(title), p["id"])
                    if ident in rows and rows[ident]["venue"] != v:
                        continue
                    old = rows.get(ident, {})
                    if old.get("abstract") and not p["abstract"]:
                        continue
                    p.update(
                        id=ident, added=old.get("added", str(today)), dateLabel=kind
                    )
                    rows[ident] = p
                print(y, k, len(parsed), len(rows), flush=True)
            except Exception as e:
                print("source failed", k, y, str(e)[:100], flush=True)
    if not rows:
        raise ValueError("no new sources")
    tmp = master.with_suffix(".tmp")
    tmp.write_text(json.dumps(rows, ensure_ascii=False), encoding="utf8")
    tmp.replace(master)
    print(Counter((p["venue"], bool(p["abstract"])) for p in rows.values()))


if __name__ == "__main__":
    main()
