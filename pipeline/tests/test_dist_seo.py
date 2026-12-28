"""SEO regression on the built site (skipped when apps/web/dist is missing): hreflang symmetric and only to
indexable pages, x-default present, unique titles/descriptions among indexable pages, sitemap lists only
canonical indexable pages that exist."""
import html
import re
from pathlib import Path

import pytest

DIST = Path(__file__).resolve().parents[2] / "apps/web/dist"
ORIGIN = "https://theaipulsehub.com/bovino-pt"
pytestmark = pytest.mark.skipif(not DIST.exists(), reason="dist not built")


def _pages():
    out = {}
    for f in DIST.rglob("index.html"):
        h = f.read_text(encoding="utf-8")
        rel = f.parent.relative_to(DIST).as_posix()
        url = ORIGIN + "/" + (rel + "/" if rel != "." else "")
        can = re.search(r'<link rel="canonical" href="([^"]+)"', h)
        out[url] = dict(
            redirect='http-equiv="refresh"' in h,
            noindex=bool(re.search(r'name="robots" content="[^"]*noindex', h)),
            canonical=can.group(1) if can else None,
            alts=dict(re.findall(r'<link rel="alternate" hreflang="([^"]+)" href="([^"]+)"', h)),
            title=(re.search(r"<title>(.*?)</title>", h, re.S) or [None, None])[1],
            desc=(re.search(r'<meta name="description" content="(.*?)"', h, re.S) or [None, None])[1],
        )
    return out


def _indexable():
    p = _pages()
    return {u: v for u, v in p.items() if not v["redirect"] and not v["noindex"] and v["canonical"] == u}


def test_hreflang_symmetric_and_indexable():
    ok = _indexable()
    bad = []
    for u, p in ok.items():
        assert "x-default" in p["alts"], u
        for hl, t in p["alts"].items():
            if hl == "x-default":
                continue
            if t not in ok or u not in ok[t]["alts"].values():
                bad.append((u, hl, t))
    assert not bad, bad[:5]


def test_unique_titles_and_descriptions():
    ok = _indexable()
    for key in ("title", "desc"):
        seen = {}
        for u, p in ok.items():
            assert p[key], (u, key)
            seen.setdefault(html.unescape(p[key]), []).append(u)
        dup = {k[:50]: v[:3] for k, v in seen.items() if len(v) > 1}
        assert not dup, dup


def test_sitemap_matches_indexable_pages():
    sm = DIST / "sitemap.xml"
    assert sm.exists()
    locs = set(re.findall(r"<loc>([^<]+)</loc>", sm.read_text(encoding="utf-8")))
    assert locs == set(_indexable()), (len(locs), len(_indexable()))
    assert not [u for u in locs if re.search(r"/(lab|design-system)/", u)]
