"""Production build must carry no demo listings/forms, no trackers and no data-collection endpoints.
Skipped when dist is missing or was built with PUBLIC_MERCADO_DEMO=1 (the local demo)."""
import re
from pathlib import Path

import pytest

DIST = Path(__file__).resolve().parents[2] / "apps/web/dist"
pytestmark = pytest.mark.skipif(not DIST.exists(), reason="dist not built")
MARKET = [DIST / p / "index.html" for p in ("mercado", "en/mercado", "es/mercado", "fr/mercado")]


def _demo_build():
    return any("bpt-demo-mercado" in f.read_text(encoding="utf-8") for f in MARKET if f.exists())


def test_market_prod_has_no_demo_code_or_forms():
    if _demo_build():
        pytest.skip("demo build")
    for f in MARKET:
        h = f.read_text(encoding="utf-8")
        assert not re.search(r"<(form|input|textarea|select)\b", h), f
        for bad in ("bpt-demo", "FICT", "localStorage", "demo-", "DEMO", "seed("):
            assert bad not in h, (f, bad)


def test_no_trackers_or_collection_anywhere():
    if _demo_build():
        pytest.skip("demo build")
    pat = re.compile(r"googletagmanager|google-analytics|gtag\(|plausible|matomo|hotjar|facebook\.net|stripe\.com|paypal|<form\b", re.I)
    hits = []
    for f in DIST.rglob("*.html"):
        if "/lab/" in f.as_posix() or "/design-system/" in f.as_posix():
            continue
        m = pat.search(f.read_text(encoding="utf-8", errors="ignore"))
        if m:
            hits.append((f.relative_to(DIST).as_posix(), m.group(0)))
    assert not hits, hits[:5]
