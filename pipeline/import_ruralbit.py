#!/usr/bin/env python3
"""Importa localmente fotografias Ruralbit (originais em --src/<id>.jpg) → WebP responsivo + créditos.

Uso:  python3 pipeline/import_ruralbit.py --src /caminho/originais [--dry-run]
- Sem hotlink: gera apps/web/public/img/<slug>-rb<id>-{sm,md,lg}.webp (480/900/1800 px; EXIF removido).
- Regista cada foto em apps/web/src/data/images.json (autor, fonte Ruralbit com ligação, licença, proveniência, data).
- A foto «principal» de cada raça passa a ser breeds/<slug>.yaml → photo / photo_kind: raça.
- Verifica dimensões contra data/registry/ruralbit_photos.json; falha se faltar um ficheiro.
Condições (https://autoctones.ruralbit.com/index.php?var=1): crédito de origem e autor; NÃO comercial.
"""
import argparse, json, pathlib, re, sys
from PIL import Image
ROOT = pathlib.Path(__file__).resolve().parents[1]
REG = ROOT / "data/registry/ruralbit_photos.json"
IMGS = ROOT / "apps/web/src/data/images.json"
OUT = ROOT / "apps/web/public/img"
NAMES = {"brava-de-lide": ("Brava de Lide",)*4, "brava-dos-acores": ("Brava dos Açores",)*4, "garvonesa": ("Garvonesa",)*4, "jarmelista": ("Jarmelista",)*4, "marinhoa": ("Marinhoa",)*4, "minhota": ("Minhota",)*4, "preta": ("Preta",)*4}
LIC = "Ruralbit — uso editorial não comercial, com crédito"
SIZES = {"sm": 480, "md": 900, "lg": 1800}

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--src", required=True); ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args(); src = pathlib.Path(a.src)
    reg = json.loads(REG.read_text()); imgs = json.loads(IMGS.read_text()); errs = []
    for p in reg["fotografias"]:
        f = src / f"{p['id']}.jpg"
        if not f.exists(): errs.append(f"falta {f} ({p['url']})"); continue
        with Image.open(f) as im:
            if im.size != (p["width"], p["height"]): errs.append(f"{f.name}: dimensões {im.size} != {(p['width'], p['height'])}")
    if errs: print("\n".join(errs), file=sys.stderr); sys.exit(1)
    for p in reg["fotografias"]:
        slug, nm = p["slug"], NAMES[p["slug"]][0]; iid = f"{slug}-rb{p['id']}"
        with Image.open(src / f"{p['id']}.jpg") as im:
            im = im.convert("RGB"); lg = None
            for k, w in SIZES.items():
                r = im.resize((w, round(im.height * w / im.width)), Image.LANCZOS) if im.width > w else im.copy()
                if k == "lg": lg = r.size
                if not a.dry_run: r.save(OUT / f"{iid}-{k}.webp", "WEBP", quality=80 if k != "lg" else 78, method=6)  # sem EXIF
        sub = {"brava-dos-acores": "bovino"}.get(slug, "bovino")
        imgs[iid] = {
            "alt": f"Bovino da raça {nm} (fotografia documental)", "alt_en": f"{nm} breed cattle (documentary photograph)", "alt_es": f"Bovino de raza {nm} (fotografía documental)", "alt_fr": f"Bovin de race {nm} (photographie documentaire)",
            "caption": f"Raça {nm}" + (f" — {p['nota']}" if p.get("nota") else ""), "caption_en": f"{nm} breed", "caption_es": f"Raza {nm}", "caption_fr": f"Race {nm}",
            "author": p["author"], "license": LIC, "source_page": "https://autoctones.ruralbit.com/", "subject": sub, "breed": slug,
            "verified_note": f"Ruralbit imagem {p['id']}" + (f", ficha {p['ficha']}" if p.get("ficha") else "") + f"; papel: {p['role']}; original {p['width']}×{p['height']}; importada 2026-12-29; termos {reg['termos_url']}; só uso editorial não comercial.",
            "width": lg[0], "height": lg[1]}
        if p["role"] == "principal" and not a.dry_run:
            y = ROOT / f"data/registry/breeds/{slug}.yaml"; t = y.read_text()
            t = re.sub(r"^photo:.*\n", "", t, flags=re.M); t = re.sub(r"^photo_kind:.*\n", "", t, flags=re.M)
            y.write_text(t.rstrip("\n") + f"\nphoto: {iid}\nphoto_kind: raça\n")
    if not a.dry_run: IMGS.write_text(json.dumps(imgs, ensure_ascii=False, indent=1) + "\n"); reg["descarregado"] = True; reg["estado"] = "IMPORTADO em 2026-12-29"; REG.write_text(json.dumps(reg, ensure_ascii=False, indent=1))
    print("ok", len(reg["fotografias"]), "fotografias")
if __name__ == "__main__": main()
