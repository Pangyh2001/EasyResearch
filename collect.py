import re
import json
import sys
import datetime as dt
import urllib.request as net
import html
import time
import hashlib
from pathlib import Path

rules = {
    "模型安全": "jailbreak|prompt injection|safety|unsafe|red team|guardrail|harmful|toxicity|llm security|model stealing|model extraction",
    "隐私保护": "privac|private learning|membership inference|unlearning|data leakage|model inversion|gradient leakage",
    "投毒与后门": "poison|backdoor",
    "对抗鲁棒性": "adversarial attack|adversarial robust|adversarial example|adversarial training|certified robust|evasion attack|adversarial perturbation",
    "内容鉴伪": "deepfake|deep fake|generated text detection|watermarking.*(model|language|diffusion)",
}


def clean(t):
    return " ".join(html.unescape(re.sub("<[^>]*>", " ", t)).split())


def item(title, authors, url, date, v, abstract, src):
    tags = [k for k, r in rules.items() if re.search(r, title, re.I)]
    if not tags or not date or date > str(dt.date.today()):
        return
    return dict(
        added=str(dt.date.today()),
        id=hashlib.sha256(url.lower().encode()).hexdigest()[:20],
        title=title,
        authors=authors,
        url=url,
        date=date,
        venue=v,
        rank="A",
        tags=tags,
        abstract=clean(abstract)[:7000],
        source=src,
    )


def get(url):
    with net.urlopen(
        net.Request(
            url, headers={"User-Agent": "EasyResearch/1.0 (academic metadata)"}
        ),
        timeout=70,
    ) as r:
        return r.read(30000000).decode()


def icml(n, local=True):
    src = f"https://proceedings.mlr.press/v{n}/"
    page = (
        Path("icml.cache" if n == 267 else f"v{n}.cache").read_text(encoding="utf8")
        if local
        else get(src)
    )
    assert "International Conference on Machine Learning" in page[:2000]
    pub = re.search(
        r"Published as Volume \d+ by the Proceedings of Machine Learning Research on (\d+ \w+ \d{4})",
        page,
    )[1]
    date = dt.datetime.strptime(pub, "%d %B %Y").date().isoformat()
    bib = (
        Path(f"v{n}.bib").read_text(encoding="utf8")
        if local
        else get(src + "assets/bib/bibliography.bib")
    )
    for row in bib.split("@InProceedings")[1:]:
        fields = dict(re.findall(r"^\s*(\w+)\s*=\s*\{(.*)\},?\s*$", row, re.M))
        if not fields.get("url", "").startswith(src):
            continue
        yield item(
            fields["title"].replace("{", "").replace("}", ""),
            fields["author"].replace(" and ", " / "),
            fields["url"],
            date,
            "ICML",
            fields.get("abstract", ""),
            src,
        )


def journal(v, issn):
    sort = "created" if Path(v + ".json").exists() else "published"
    for offset in range(0, 100 if sort == "created" else 500, 100):
        u = f"https://api.crossref.org/journals/{issn}/works?sort={sort}&order=desc&rows=100&offset={offset}&filter=until-pub-date:{dt.date.today()}"
        for x in json.loads(get(u))["message"]["items"]:
            if not x.get("title") or x["type"] != "journal-article":
                continue
            date = x.get("published-online", x["published"])["date-parts"][0]
            authors = ", ".join(
                (a.get("given", "") + " " + a.get("family", "")).strip()
                for a in x.get("author", [])
            )
            yield item(
                clean(x["title"][0]),
                authors,
                "https://doi.org/" + x["DOI"],
                "-".join(str(z).zfill(2) for z in date),
                v,
                x.get("abstract", ""),
                "https://api.crossref.org/works/" + x["DOI"],
            )
        time.sleep(1)


def save(name, gen):
    f = Path(name + ".json")
    rows = json.loads(f.read_text(encoding="utf8")) if f.exists() else {}
    count = 0
    for t in gen:
        count += 1
        if t:
            t["added"] = rows.get(t["id"], {}).get("added", str(dt.date.today()))
            rows[t["id"]] = t
    if not count or not rows:
        raise ValueError("empty source")
    tmp = f.with_suffix(".tmp")
    tmp.write_text(json.dumps(rows, ensure_ascii=False), encoding="utf8")
    tmp.replace(f)
    print(
        name,
        count,
        len(rows),
        sum(bool(i["abstract"]) for i in rows.values()),
        flush=True,
    )


if __name__ == "__main__":
    if "seed" in sys.argv:
        for n in [306, 267, 235, 202]:
            if Path(f"v{n}.bib").exists():
                save("ICML" + str(n), icml(n))
    else:
        for v, i in [("TIFS", "1556-6013"), ("TDSC", "1545-5971")]:
            try:
                save(v, journal(v, i))
            except Exception as e:
                print(v, str(e)[:120], flush=True)
        try:
            vols = re.findall(
                r'href="(?:[^"]*/)?v(\d+)/?"[^>]*>.*?</a>\s*Proceedings of ICML \d{4}',
                get("https://proceedings.mlr.press/"),
                re.I,
            )
            if not vols:
                raise ValueError("PMLR index changed")
            for n in sorted(set(map(int, vols)), reverse=True)[:2]:
                if n >= 306 and not Path(f"ICML{n}.json").exists():
                    save("ICML" + str(n), icml(n, False))
        except Exception as e:
            print("PMLR", str(e)[:120])
