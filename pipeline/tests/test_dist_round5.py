"""Ronda 5: novas rotas existem nas 4 línguas, estão no sitemap, agenda só 2027 e glossário completo."""
import json, re
from pathlib import Path
import pytest

DIST = Path(__file__).resolve().parents[2] / "apps/web/dist"
pytestmark = pytest.mark.skipif(not DIST.exists(), reason="dist não construído")
ROUTES = ["comparar", "agenda", "glossario"]


def pages(r):
    return [DIST / r / "index.html"] + [DIST / lg / r / "index.html" for lg in ("en", "es", "fr")]


@pytest.mark.parametrize("r", ROUTES)
def test_routes_exist_in_4_languages(r):
    for p in pages(r):
        assert p.exists(), p


def test_sitemap_has_new_routes():
    sm = (DIST / "sitemap.xml").read_text(encoding="utf-8") if (DIST / "sitemap.xml").exists() else "".join(x.read_text(encoding="utf-8") for x in DIST.glob("sitemap*.xml"))
    for r in ROUTES:
        assert f"/{r}/" in sm


def test_agenda_only_confirmed_2027_with_sources():
    d = json.loads((Path(__file__).resolve().parents[2] / "data/registry/agenda.json").read_text(encoding="utf-8"))
    for e in d["eventos"]:
        assert e["data_inicio"].startswith("2027-") and e["data_fim"].startswith("2027-")
        assert e["url"].startswith("https://") and e["verificado_em"] and e["organizador"] and e["municipio"]
        assert e["pecuario"] in ("confirmado", "referido", "por_confirmar")
        if e["pecuario"] != "confirmado":
            assert all(e.get("nota_" + l) for l in ("en", "es", "fr"))


def test_glossary_terms_have_translations_and_no_github():
    for p in pages("glossario"):
        h = p.read_text(encoding="utf-8")
        assert h.count('class="gl-item"') >= 15
        assert "github.com" not in h


def test_menu_button_has_aria_expanded():
    h = (DIST / "index.html").read_text(encoding="utf-8")
    assert re.search(r'class="burger"[^>]*aria-expanded="false"', h) or re.search(r'aria-expanded="false"[^>]*class="burger"', h)


def test_agenda_watchlist_has_no_2027_dates_and_is_sourced():
    d = json.loads((Path(__file__).resolve().parents[2] / "data/registry/agenda.json").read_text(encoding="utf-8"))
    assert len(d["eventos"]) == 5 and len(d["acompanhar"]) == 18
    for e in d["acompanhar"]:
        assert "data_inicio" not in e and "data_fim" not in e and e["estado_data"] == "por_confirmar"
        assert 1 <= e["mes_indicativo"] <= 12 and e["fonte_lida"] in ("lida", "indicada")
        assert all(u.startswith("https://") for u in e["urls"]) and e["verificado_em"] == "2026-12-29"
    ids = [e["id"] for e in d["eventos"] + d["acompanhar"] + d["outros"]]
    assert len(ids) == len(set(ids))
    assert not any(d["acompanhar"][i].get("sintetico") for i in range(18))
    html = (DIST / "agenda" / "index.html").read_text(encoding="utf-8")
    assert html.count('class="ag-item"') + html.count('class="ag-item" ') >= 24 or html.count("ag-item") >= 24
    assert "Mercado privado" not in html and "FICTÍCIO" not in html
