"""Supplement missing abstracts from matched public conference pages."""

import json
import re
import sqlite3
import time
import urllib.request
import sys
from pathlib import Path
from bs4 import BeautifulSoup


def links():
    f = Path("poster_links.json")
    return json.loads(f.read_text(encoding="utf8")) if f.exists() else {}


def database():
    c = sqlite3.connect("posters.db", timeout=8)
    c.execute(
        "create table if not exists abstracts(id text primary key, title text, url text, body text)"
    )
    return c


def normalized(t):
    return re.sub(r"[\W_]+", "", t.casefold())


def enrich(papers):
    for pid, url in links().items():
        if pid in papers and not papers[pid].get("abstract"):
            papers[pid]["poster"] = url
    if not Path("posters.db").exists():
        return
    with database() as c:
        for pid, title, url, body in c.execute("select * from abstracts"):
            p = papers.get(pid)
            if (
                p
                and not p.get("abstract")
                and normalized(p["title"]) == normalized(title)
            ):
                p.update(abstract=body, abstractSource=url)


def parse(raw, title):
    page = BeautifulSoup(raw, "html.parser")
    if not any(
        normalized(h.get_text()) == normalized(title)
        for h in page.select("h1,h2,h3,.card-title")
    ):
        raise ValueError("title mismatch")
    node = page.select_one(
        ".abstract-text-inner, #abstractText, .abstract-text, #abstractExample .card-body, #abstractExample"
    )
    if not node:
        raise ValueError("abstract absent")
    text = " ".join(node.get_text(" ", strip=True).split())
    if len(text) < 100:
        raise ValueError("abstract incomplete")
    return text[:7000]


def fetch(p, timeout=18):
    if p.get("abstract"):
        return p["abstract"]
    url = p.get("poster", "")
    if not re.fullmatch(
        r"https://(?:neurips|iclr)\.cc/virtual/20\d\d/(?:poster|oral)/\d+", url
    ):
        raise ValueError("no conference link")

    class ConferenceRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, req, fp, code, msg, headers, newurl):
            prefix, kind, pid = url.rsplit("/", 2)
            if re.fullmatch(
                re.escape(prefix) + r"/loc/[a-zA-Z0-9_-]+/" + kind + "/" + pid + "/?",
                newurl,
            ):
                return super().redirect_request(req, fp, code, msg, headers, newurl)
            return None

    req = urllib.request.Request(
        url, headers={"User-Agent": "EasyResearch/1.0 (academic metadata)"}
    )
    with urllib.request.build_opener(ConferenceRedirect).open(
        req, timeout=timeout
    ) as r:
        text = parse(r.read(1800000).decode("utf8"), p["title"])
    with database() as c:
        c.execute(
            "insert or replace into abstracts values(?,?,?,?)",
            (p["id"], p["title"], url, text),
        )
    return text


if __name__ == "__main__":
    papers = json.loads(Path("venues.json").read_text(encoding="utf8"))
    enrich(papers)
    candidates = [p for p in papers.values() if p.get("poster") and not p["abstract"]]
    candidates.sort(key=lambda p: p["date"], reverse=True)
    for p in candidates[: int(sys.argv[1])]:
        try:
            print(p["id"], len(fetch(p, timeout=25)), flush=True)
        except Exception as e:
            print(p["id"], str(e)[:75], flush=True)
        time.sleep(1)
