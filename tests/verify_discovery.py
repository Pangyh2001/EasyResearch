"""Offline checks for cached translations, query coverage, rate limits and deduplication."""

import urllib.error
from unittest.mock import patch
import discovery as d


def test_search():
    terms = d.expand(
        "调研大模型集成相关工作",
        [
            "large language model integration",
            "LLM ensemble and fusion",
            "LLM system combination",
        ],
    )
    assert "LLM ensembling" in terms and not any("integration" in t for t in terms)
    assert d.expand("光伏研究", ["solar cells"]) == ["solar cells"]
    attempts = []

    def lookup(source, term, older):
        attempts.append((source, term))
        if source == "OpenAlex":
            raise urllib.error.HTTPError(
                "https://api.openalex.org", 429, "limit", {}, None
            )
        if term == "LLM ensembling":
            return [
                dict(id="1", title="Dynamic LLM Ensembling"),
                dict(id="2", title="Dynamic LLM Ensembling!"),
            ]
        return [dict(id="3", title="Smart grid integration")]

    with patch.object(d, "lookup", lookup):
        hits, log = d.discover(terms, False, [], lambda timeout, fn, *args: fn(*args))
    assert log[0][-1] == -429 and [s for s, t in attempts].count("OpenAlex") == 1
    assert [t for s, t in attempts if s == "Crossref"] == terms
    assert [x["id"] for x in hits] == ["1", "3"]
    assert d.combine(hits, hits, terms) == []


if __name__ == "__main__":
    test_search()
    print("PASS search terms, throttling, ranking, deduplication")
