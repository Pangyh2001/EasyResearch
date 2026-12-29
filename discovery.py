"""Public scholarly metadata search. No user documents or credentials here."""

import datetime as dt
import html
import json
import re
import urllib.request
import urllib.parse
import sqlite3
import time
import hashlib


class Fixed(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def fetch(url):
    key = hashlib.sha256(url.encode()).hexdigest()
    with sqlite3.connect("metadata.cache") as c:
        c.execute("create table if not exists results(k text primary key,t int,v text)")
        c.execute("delete from results where t<?", (time.time() - 86400,))
        row = c.execute("select v from results where k=?", (key,)).fetchone()
        if row:
            return json.loads(row[0])
    with urllib.request.build_opener(Fixed).open(
        urllib.request.Request(
            url, headers={"User-Agent": "EasyResearch/3.1 (academic metadata)"}
        ),
        timeout=12,
    ) as r:
        data = json.loads(r.read(4000000))
    with sqlite3.connect("metadata.cache") as c:
        c.execute(
            "insert or replace into results values(?,?,?)",
            (key, time.time(), json.dumps(data, ensure_ascii=False)),
        )
    return data


def clean(v):
    return " ".join(html.unescape(re.sub("<[^>]+>", " ", v or "")).split())


def lookup(provider, term, older):
    now = dt.date.today()
    start = (now.replace(day=1, year=now.year - 2) + dt.timedelta(days=32)).replace(
        day=1
    )
    if provider == "OpenAlex":
        args = dict(
            search=term,
            per_page=24,
            select="id,doi,title,publication_date,primary_location,abstract_inverted_index,type",
            filter="is_retracted:false,to_publication_date:"
            + str(now)
            + ("" if older else ",from_publication_date:" + str(start)),
        )
        raw = fetch("https://api.openalex.org/works?" + urllib.parse.urlencode(args))[
            "results"
        ]
    else:
        args = {
            "query.title": term,
            "rows": 40,
            "select": "DOI,title,container-title,published,abstract,type",
            "filter": "has-abstract:true"
            + ("" if older else ",from-pub-date:" + str(start)),
        }
        raw = fetch("https://api.crossref.org/works?" + urllib.parse.urlencode(args))[
            "message"
        ]["items"]
    out = []
    for x in raw:
        try:
            if provider == "OpenAlex":
                title = x["title"]
                date = x["publication_date"]
                doi = x.get("doi") or x["id"]
                abstract = " ".join(
                    w
                    for i, w in sorted(
                        (i, w)
                        for w, idx in (x.get("abstract_inverted_index") or {}).items()
                        for i in idx
                    )
                )
                venue = ((x.get("primary_location") or {}).get("source") or {}).get(
                    "display_name"
                )
            else:
                title = x["title"][0]
                date = "-".join(
                    str(v).zfill(2) for v in x["published"]["date-parts"][0]
                )
                doi = "https://doi.org/" + x["DOI"]
                abstract = x.get("abstract")
                venue = (x.get("container-title") or [""])[0]
            if (
                not title
                or len(clean(abstract)) < 100
                or not re.match("https://(doi.org/10\\.|openalex.org/W)", doi)
                or date > str(now)
                or (not older and date[:7] < str(start)[:7])
            ):
                continue
            out.append(
                dict(
                    id=doi.lower(),
                    title=clean(title),
                    venue=clean(venue) or provider,
                    date=date,
                    url=doi,
                    abstract=clean(abstract),
                    index=provider,
                    kind=x.get("type", ""),
                )
            )
        except (ValueError, TypeError, KeyError, IndexError):
            continue
    return out


def expand(topic, terms):
    # Also repair ambiguous cached translations on resume.
    if re.search(
        r"大(?:语言)?模型.{0,5}(集成|融合)|(?:llms?|large language models?).{0,10}ensembl",
        topic,
        re.I,
    ):
        terms = [
            "LLM ensemble",
            "LLM ensembling",
            "large language models ensemble",
            "LLM routing",
            "mixture of agents",
            "LLM fusion",
        ] + [
            w for w in terms if not re.search("integration|system combination", w, re.I)
        ]
    return list(
        dict.fromkeys(
            w.strip()
            for w in terms
            if isinstance(w, str) and 2 <= len(w.strip()) <= 100
        )
    )[:9]


def priority(x, words):
    title = x["title"].lower()
    body = (x.get("abstract") or "").lower()[:1400]
    keys = set(re.findall("[a-z0-9]{3,}", " ".join(words).lower())) - {
        "the",
        "and",
        "for",
        "from",
        "with",
        "using",
    }
    score = sum(3 if w in title else 1 if w in body else 0 for w in keys) + sum(
        6 for w in words if w.lower() in title
    )
    if "LLM ensemble" in words:
        if re.search(
            r"10\.(?:24963/ijcai|1609/aaai|18653/v1)|aclanthology\.org|proceedings.mlr.press|neurips.cc",
            x.get("url", ""),
            re.I,
        ):
            score += 16
        if re.search(
            r"survey|benchmark|dynamic ensembling|ensemble routing|multi.llm routing|llm routing|model selection",
            title,
        ):
            score += 10
        lm = r"\bllms?\b|language models?"
        method = r"ensembl|mixture.of.agents|multi.llm|rout(?:er|ing)|fusion|aggregat|collaborat|combin\w* (?:multiple |large )?language models"
        if re.search(lm, title) and re.search(method, title):
            score += 22
        if re.search(r"ensembl|mixture.of.agents", title) and re.search(
            lm, title + " " + body
        ):
            score += 16
        if re.search(
            r"multiple (?:large language models|llms)|across llms|different llms|heterogeneous llms",
            body,
        ):
            score += 12
    return score


def discover(terms, older, existing, timed):
    words = list(
        dict.fromkeys(
            w.strip()
            for w in terms
            if isinstance(w, str) and 2 <= len(w.strip()) <= 100
        )
    )
    hits = []
    log = []
    blocked = set()
    failures = {}
    for index, term in enumerate(words):
        for provider in ("OpenAlex", "Crossref"):
            if provider in blocked or (
                index >= 3
                and len(blocked) == 0
                and provider != ("OpenAlex" if index % 2 else "Crossref")
            ):
                continue
            try:
                rows = timed(14, lookup, provider, term, older)
                failures[provider] = 0
                log.append([provider, term, len(rows)])
            except Exception as exc:
                limited = getattr(exc, "code", None) == 429
                failures[provider] = failures.get(provider, 0) + 1
                if limited or failures[provider] >= 2:
                    blocked.add(provider)
                log.append([provider, term, -429 if limited else -1])
                continue
            hits.extend(rows)
    return combine(hits, existing, words), log


def combine(hits, existing, words):
    def key(x):
        return re.sub(r"\W", "", x["title"].lower())

    seen = {key(x) for x in existing}
    ids = {x["id"] for x in existing}
    out = []
    for x in hits:
        k = key(x)
        if k in seen or x["id"] in ids:
            continue
        seen.add(k)
        ids.add(x["id"])
        out.append(x)
    return sorted(out, key=lambda x: priority(x, words), reverse=True)
