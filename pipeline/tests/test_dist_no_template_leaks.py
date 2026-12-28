"""Regressão: nenhum HTML gerado pode mostrar código de template literal ('${') no texto (scripts ignorados)."""
import re
from pathlib import Path
import pytest

DIST = Path(__file__).resolve().parents[2] / "apps" / "web" / "dist"


@pytest.mark.skipif(not DIST.exists(), reason="dist não construído (corre astro build)")
def test_no_literal_interpolation():
    bad = [str(p.relative_to(DIST)) for p in DIST.rglob("*.html") if "${" in re.sub(r"<script\b.*?</script>", "", p.read_text(errors="ignore"), flags=re.S)]
    assert not bad, f"'${{' literal em: {bad[:10]}"
