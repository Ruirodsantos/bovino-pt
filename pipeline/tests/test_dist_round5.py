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
    assert len(d["eventos"]) == 5 and len(d["acompanhar"]) == 19
    for e in d["acompanhar"]:
        assert "data_inicio" not in e and "data_fim" not in e and e["estado_data"] == "por_confirmar"
        assert 1 <= e["mes_indicativo"] <= 12 and e["fonte_lida"] in ("lida", "indicada")
        assert all(u.startswith("https://") for u in e["urls"]) and e["verificado_em"] in ("2026-12-29", "2026-12-30", "2027-01-02")
    ids = [e["id"] for e in d["eventos"] + d["acompanhar"] + d["outros"]]
    assert len(ids) == len(set(ids))
    assert not any(d["acompanhar"][i].get("sintetico") for i in range(19))
    html = (DIST / "agenda" / "index.html").read_text(encoding="utf-8")
    assert html.count('class="ag-item"') + html.count('class="ag-item" ') >= 25 or html.count("ag-item") >= 25
    assert "Mercado privado" not in html and "FICTÍCIO" not in html


def test_agenda_round11_mirandesa_no_rotation_and_amarante_and_labels():
    root = Path(__file__).resolve().parents[2]
    d = json.loads((root / "data/registry/agenda.json").read_text(encoding="utf-8"))
    mir = next(e for e in d["acompanhar"] if e["id"] == "concurso-nacional-mirandesa")
    assert "rotativ" not in json.dumps(mir, ensure_ascii=False).lower() and "2027 por confirmar" in mir["municipio"]
    am = next(e for e in d["acompanhar"] if e["id"] == "concurso-pecuario-amarante")
    assert set(am["racas"]) == {"maronesa", "arouquesa", "minhota"} and "data_inicio" not in am
    assert "freguesia" not in am and all(u.startswith("https://www.cm-amarante.pt/") for u in am["urls"])
    html = (DIST / "agenda" / "index.html").read_text(encoding="utf-8")
    assert "Guia de mercado" in html and 'id="ag-none"' in html and "ag-sec" in html
    assert "ainda não verificada por nós" in html
    raças = (DIST / "racas" / "index.html").read_text(encoding="utf-8")
    assert "art-tag" in raças and "Ilustração" in raças


def test_round12_nine_breeds_without_own_photo_are_labelled_and_linked():
    for lang in ("", "en/", "es/", "fr/"):
        for s in ["catrina", "minhota", "marinhoa", "garvonesa", "algarvia", "preta", "jarmelista", "brava-de-lide", "brava-dos-acores"]:
            html = (DIST / lang / "racas" / s / "index.html").read_text(encoding="utf-8")
            assert 'class="land-tag"' in html, (lang, s)
            assert "dgav.pt" in html or "agricultura.azores.gov.pt" in html, (lang, s)
            low = html.lower()
            assert "fotografia documental identificada" not in low and "documentary photograph identified" not in low, (lang, s)


def test_round12_catrina_no_2019_and_joao_angelo():
    root = Path(__file__).resolve().parents[2]
    for f in (root / "content").glob("**/fichas/catrina.yaml"):
        t = f.read_text(encoding="utf-8")
        assert "2019" not in t and "João Ângelo" in t and "Port_06.pdf" in t, f


def test_round13_cuts_viewer_has_no_webgl_fallback():
    for u in ("anatomia-cortes", "viagem/cortes", "en/anatomia-cortes", "es/viagem/cortes", "fr/anatomia-cortes"):
        html = (DIST / u / "index.html").read_text(encoding="utf-8")
        assert html.count('class="cv-ficha"') == 14, u
        assert 'id="cv-ficha-lombo"' in html and 'id="cv-ficha-vazia"' in html, u
        assert "#cortes-tabela" in html, u
    t = (DIST / "viagem" / "cortes" / "index.html").read_text(encoding="utf-8")
    assert 'id="cortes-tabela"' in t
    assert "Este navegador não suporta WebGL" not in (DIST / "anatomia-cortes" / "index.html").read_text(encoding="utf-8")


def test_round14_translations_and_ponte_de_lima():
    root = Path(__file__).resolve().parents[2]
    for l in ("en", "es", "fr"):
        t = (root / f"content/{l}/descobertas/2027-01-01-abates-janeiro-outubro-2026.md").read_text(encoding="utf-8")
        assert re.search(r"286[ ,.\u00a0\u202f]?840", t) and "ec.europa.eu/eurostat" in t
        assert "2021" in (root / f"content/{l}/descobertas/2026-10-17-15-racas-autoctones.md").read_text(encoding="utf-8")
    d = json.loads((root / "data/registry/agenda.json").read_text(encoding="utf-8"))
    fn = [e for e in d["acompanhar"] if "feiras-novas" in e["id"]]
    assert len(fn) == 1 and fn[0]["estado_data"] == "por_confirmar" and "data_inicio" not in fn[0]
    assert any("altominho.tv" in u for u in fn[0]["urls"]) and any("feirasnovas.pt/sabado" in u for u in fn[0]["urls"])
