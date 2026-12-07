#!/usr/bin/env python3
"""Mock-ups App Store de BoutiQ (iPhone 6,9 po : 1320 x 2868).

Usage : python3 store/appstore/compose.py
Lit les captures de store/appstore/raw/, écrit les pages dans store/appstore/html/
et les images finales dans store/appstore/final/ (rendu par Chrome sans fenêtre).
"""
import base64
import pathlib
import subprocess

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent.parent
RAW = HERE / "raw"
OUT_HTML = HERE / "html"
OUT = HERE / "final"
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
W, H = 1320, 2868


def data_uri(path: pathlib.Path) -> str:
    mime = "image/jpeg" if path.suffix in (".jpg", ".jpeg") else "image/png"
    return f"data:{mime};base64," + base64.b64encode(path.read_bytes()).decode()


def raw(name: str) -> str:
    return data_uri(RAW / f"{name}.jpg")


BAG = data_uri(ROOT / "assets/brand/source-bag-transparent.png")
WORDMARK = data_uri(ROOT / "assets/brand/source-wordmark-transparent.png")
PHOTO = data_uri(ROOT / "assets/auth/auth-bg.jpg")

CSS = f"""
@import url('https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,700;1,700&family=DM+Sans:wght@500;600&display=block');
*{{margin:0;padding:0;box-sizing:border-box}}
body{{width:{W}px;height:{H}px;overflow:hidden;position:relative;font-family:'DM Sans',sans-serif;color:#F7EBDD;
  background:
    radial-gradient(1300px 1000px at 85% 8%, rgba(214,160,84,.30), transparent 60%),
    radial-gradient(1100px 1100px at 0% 100%, rgba(150,82,40,.38), transparent 62%),
    linear-gradient(165deg,#2a170d 0%,#160b06 52%,#0b0503 100%)}}
.dust{{position:absolute;inset:0;pointer-events:none;background-image:
  radial-gradient(2px 2px at 12% 22%,#f3d9a888,transparent),radial-gradient(2.5px 2.5px at 78% 12%,#f3d9a8aa,transparent),
  radial-gradient(1.5px 1.5px at 36% 74%,#f3d9a866,transparent),radial-gradient(2px 2px at 88% 58%,#f3d9a877,transparent),
  radial-gradient(1.5px 1.5px at 8% 63%,#f3d9a866,transparent),radial-gradient(2px 2px at 62% 36%,#f3d9a855,transparent),
  radial-gradient(1.5px 1.5px at 24% 44%,#f3d9a855,transparent),radial-gradient(2.5px 2.5px at 93% 86%,#f3d9a866,transparent)}}
.brand{{display:flex;align-items:center;justify-content:center;gap:18px}}
.brand .bag{{height:104px}} .brand .wm{{height:84px}}
h1{{font-family:'Playfair Display',serif;font-weight:700;font-size:112px;line-height:1.06;text-align:center;letter-spacing:-1.5px}}
h1 em{{font-style:italic;background:linear-gradient(95deg,#F6DEB0 0%,#E2B271 45%,#C98A3E 100%);-webkit-background-clip:text;background-clip:text;color:transparent;padding-right:6px}}
.sub{{font-size:46px;line-height:1.38;color:#D9C6B2;text-align:center;margin-top:30px}}
.glow{{position:absolute;width:1200px;height:1200px;border-radius:50%;background:radial-gradient(circle,rgba(226,178,113,.30),transparent 64%)}}
.phone{{position:absolute;width:840px;height:1823px;border-radius:118px;padding:22px;
  background:linear-gradient(145deg,#6b5040 0%,#22150e 30%,#120a06 62%,#4a3427 100%);
  box-shadow:0 80px 160px rgba(0,0,0,.7),0 0 0 4px #8a6a52 inset,0 0 0 9px #1a0f09 inset,0 0 120px rgba(226,178,113,.20)}}
.phone .scr{{width:100%;height:100%;border-radius:98px;overflow:hidden;position:relative;background:#F7F3EE}}
.phone .scr img{{width:100%;display:block}}
.phone .isl{{position:absolute;top:30px;left:50%;transform:translateX(-50%);width:230px;height:66px;border-radius:40px;background:#000;z-index:3}}
.sb{{height:128px;display:flex;justify-content:space-between;align-items:center;padding:26px 82px 0;font:600 38px 'DM Sans';color:#191919;background:#F7F3EE}}
.sb .ic{{display:flex;gap:12px;align-items:center}}
.sb .bars{{display:flex;gap:5px;align-items:flex-end}} .sb .bars i{{display:block;width:8px;background:#191919;border-radius:2px}}
.sb .bat{{width:56px;height:27px;border:3px solid #191919;border-radius:8px;padding:3px}} .sb .bat i{{display:block;height:100%;background:#191919;border-radius:3px}}
.sb.dark{{background:transparent;color:#fff;position:absolute;left:0;right:0;top:0;z-index:2}}
.sb.dark .bars i,.sb.dark .bat i{{background:#fff}} .sb.dark .bat{{border-color:#fff}}
.chip{{display:inline-flex;align-items:center;gap:14px;padding:18px 36px;border-radius:999px;border:2px solid rgba(226,178,113,.55);color:#F3D9A8;font-size:36px;font-weight:600;background:rgba(226,178,113,.10)}}
"""

BRAND = f'<div class="brand"><img class="bag" src="{BAG}"><img class="wm" src="{WORDMARK}"></div>'


def status_bar(dark=False):
    bars = "".join(f'<i style="height:{h}px"></i>' for h in (12, 18, 24, 30))
    cls = "sb dark" if dark else "sb"
    return (f'<div class="{cls}"><span>9:41</span><span class="ic"><span class="bars">{bars}</span>'
            f'<span class="bat"><i></i></span></span></div>')


def phone(shot: str, style: str, overlay_bar: bool = False) -> str:
    """Téléphone avec la capture. overlay_bar : barre d'état blanche posée sur l'image (écrans à grande photo)."""
    bar = status_bar(dark=True) if overlay_bar else status_bar()
    return (f'<div class="phone" style="{style}"><div class="scr"><div class="isl"></div>{bar}'
            f'<img src="{raw(shot)}"></div></div>')


def top(title, sub, shot, overlay_bar=False):
    return (f'<div class="dust"></div><div style="position:absolute;top:150px;width:100%;padding:0 90px">{BRAND}'
            f'<h1 style="margin-top:80px">{title}</h1><div class="sub">{sub}</div></div>'
            f'<div class="glow" style="left:60px;top:1250px"></div>{phone(shot, "left:240px;top:1130px", overlay_bar)}')


def bottom(title, sub, shot, overlay_bar=False):
    return (f'<div class="dust"></div><div class="glow" style="left:60px;top:-220px"></div>'
            f'{phone(shot, "left:240px;top:-200px", overlay_bar)}'
            f'<div style="position:absolute;top:1790px;width:100%;padding:0 90px"><h1>{title}</h1>'
            f'<div class="sub">{sub}</div><div style="margin-top:150px">{BRAND}</div></div>')


def duo(title, sub, a, b, a_bar=False, b_bar=False):
    return (f'<div class="dust"></div><div style="position:absolute;top:150px;width:100%;padding:0 90px">{BRAND}'
            f'<h1 style="margin-top:80px">{title}</h1><div class="sub">{sub}</div></div>'
            f'<div class="glow" style="left:60px;top:1300px"></div>'
            f'{phone(a, "left:-40px;top:1300px;transform:rotate(-8deg) scale(.84)", a_bar)}'
            f'{phone(b, "left:520px;top:1220px;transform:rotate(7deg) scale(.84)", b_bar)}')


def hero(title, sub, shot):
    """Première image : la photo BoutiQ en grand, le titre, puis le téléphone qui monte du bas."""
    return (f'<div style="position:absolute;left:0;top:0;width:{W}px;height:1650px;background:url({PHOTO}) center 30%/cover"></div>'
            f'<div style="position:absolute;left:0;top:0;width:{W}px;height:1700px;background:'
            f'linear-gradient(180deg,rgba(22,11,6,.55) 0%,rgba(22,11,6,.05) 22%,rgba(22,11,6,.0) 45%,rgba(22,11,6,.85) 78%,#160b06 100%)"></div>'
            f'<div class="dust"></div><div style="position:absolute;top:120px;width:100%">{BRAND}</div>'
            f'<div style="position:absolute;top:1180px;width:100%;padding:0 90px"><h1>{title}</h1><div class="sub">{sub}</div></div>'
            f'<div class="glow" style="left:60px;top:1900px"></div>{phone(shot, "left:240px;top:1900px")}')


SHOTS = [
    ("01", hero("Votre boutique.<br><em>Votre univers.</em>",
                "Mode, beauté, maison, tech et produits frais, auprès de boutiques près de chez vous.", "home")),
    ("02", bottom("Achetez <em>en un toucher</em>",
                  "Photos, tailles, prix clairs en FCFA et livraison selon votre ville.", "product", overlay_bar=True)),
    ("03", duo("Tout ce que vous aimez, <em>au même endroit</em>",
               "Explorez les univers : mode, beauté, maison, électronique, produits frais…", "explore", "univers")),
    ("04", top("Payez par <em>Mobile Money</em> ou à la livraison",
               "Wave, Orange Money, MTN, Moov… Votre argent est protégé jusqu’à la réception.", "payment")),
    ("05", bottom("Des boutiques <em>vérifiées</em>",
                  "Chaque vendeur est contrôlé par BoutiQ avant de pouvoir vendre.", "storefront", overlay_bar=True)),
    ("06", duo("Vendeur ? Ouvrez <em>votre boutique</em>",
               "Votre vitrine, vos couleurs, vos clients. En quelques minutes.", "store-food", "storefront", False, True)),
]


# ---------------------------------------------------------------------------
# iPad 13 po (2064 x 2752) : même style, une tablette au lieu d'un téléphone.
# Les pages sont dessinées sur 1320 x 1760 puis agrandies (zoom) à 2064 x 2752.
# Captures : store/appstore/raw-ipad/*.jpg (site web en 1032 x 1376, échelle 2).
# ---------------------------------------------------------------------------
RAW_IPAD = HERE / "raw-ipad"
IW, IH = 1320, 1760

IPAD_CSS = CSS.replace(f"width:{W}px;height:{H}px", f"width:{IW}px;height:{IH}px") + """
.ipad{position:absolute;width:1000px;height:1381px;border-radius:64px;padding:24px;
  background:linear-gradient(145deg,#6b5040 0%,#22150e 30%,#120a06 62%,#4a3427 100%);
  box-shadow:0 70px 140px rgba(0,0,0,.7),0 0 0 4px #8a6a52 inset,0 0 0 9px #1a0f09 inset,0 0 110px rgba(226,178,113,.18)}
.ipad .scr{width:100%;height:100%;border-radius:42px;overflow:hidden;background:#F7F3EE}
.ipad .scr img{width:100%;display:block}
.ipad .cam{position:absolute;top:9px;left:50%;width:9px;height:9px;margin-left:-4px;border-radius:50%;background:#050302}
"""


def tablet(shot: str, style: str) -> str:
    return (f'<div class="ipad" style="{style}"><div class="cam"></div><div class="scr">'
            f'<img src="{data_uri(RAW_IPAD / f"{shot}.jpg")}"></div></div>')


def ipad_top(title, sub, shot):
    return (f'<div class="dust"></div><div style="position:absolute;top:90px;width:100%;padding:0 120px">{BRAND}'
            f'<h1 style="margin-top:60px">{title}</h1><div class="sub">{sub}</div></div>'
            f'<div class="glow" style="left:60px;top:700px"></div>{tablet(shot, "left:160px;top:640px")}')


def ipad_bottom(title, sub, shot):
    return (f'<div class="dust"></div><div class="glow" style="left:60px;top:-300px"></div>'
            f'{tablet(shot, "left:160px;top:-240px")}'
            f'<div style="position:absolute;top:1220px;width:100%;padding:0 120px"><h1>{title}</h1>'
            f'<div class="sub">{sub}</div><div style="margin-top:70px">{BRAND}</div></div>')


def ipad_hero(title, sub, shot):
    return (f'<div style="position:absolute;left:0;top:0;width:{IW}px;height:1000px;background:url({PHOTO}) center 30%/cover"></div>'
            f'<div style="position:absolute;left:0;top:0;width:{IW}px;height:1020px;background:'
            f'linear-gradient(180deg,rgba(22,11,6,.55) 0%,rgba(22,11,6,.05) 22%,rgba(22,11,6,0) 40%,rgba(22,11,6,.85) 75%,#160b06 100%)"></div>'
            f'<div class="dust"></div><div style="position:absolute;top:80px;width:100%">{BRAND}</div>'
            f'<div style="position:absolute;top:640px;width:100%;padding:0 120px"><h1>{title}</h1><div class="sub">{sub}</div></div>'
            f'<div class="glow" style="left:60px;top:1150px"></div>{tablet(shot, "left:160px;top:1120px")}')


SHOTS_IPAD = [
    ("01", ipad_hero("Votre boutique.<br><em>Votre univers.</em>",
                     "Mode, beauté, maison, tech et produits frais, auprès de boutiques près de chez vous.", "home")),
    ("02", ipad_top("Achetez <em>en un toucher</em>",
                    "Photos et prix clairs en FCFA. Payez par Mobile Money ou à la livraison.", "product")),
    ("03", ipad_bottom("Tout ce que vous aimez, <em>au même endroit</em>",
                       "Explorez les univers : mode, beauté, maison, électronique, produits frais…", "explore")),
    ("04", ipad_top("Des boutiques <em>vérifiées</em>",
                    "Chaque vendeur est contrôlé par BoutiQ avant de pouvoir vendre.", "storefront")),
    ("05", ipad_bottom("Vendeur ? Ouvrez <em>votre boutique</em>",
                       "Votre vitrine, vos couleurs, vos clients. En quelques minutes.", "store-food")),
]


# Tailles demandées par App Store Connect : 6,9 po (1320 x 2868) et 6,1 / 6,3 po (1206 x 2622).
# Même page, réduite avec le zoom CSS ; le fond sombre comble l'arrondi d'1 ou 2 pixels.
SIZES = [("6.9", 1320, 2868), ("6.3", 1206, 2622)]


# Google Play : captures téléphone en 9:16 (1080 x 1920). La page iPhone est posée, réduite,
# au centre d'un fond identique (Google refuse les images plus allongées que 16:9).
PW, PH = 1320, 2347


def play_page(body: str) -> str:
    scale = PH / H
    return (f'<div style="position:absolute;left:{(PW - W * scale) / 2:.0f}px;top:0;width:{W}px;height:{H}px;'
            f'transform:scale({scale:.4f});transform-origin:0 0;overflow:hidden">{body}</div>')


def main():
    OUT_HTML.mkdir(exist_ok=True)
    OUT.mkdir(exist_ok=True)
    for name, body in SHOTS:
        for label, w, h in SIZES:
            zoom = w / W
            html = OUT_HTML / f"capture-{name}-{label}.html"
            html.write_text(f"<!doctype html><html style='zoom:{zoom};background:#0b0503'><head><meta charset='utf-8'>"
                            f"<style>{CSS}</style></head><body>{body}</body></html>")
            png = OUT / f"iphone-{label}-{name}.png"
            subprocess.run([CHROME, "--headless=new", "--hide-scrollbars", "--force-device-scale-factor=1",
                            f"--window-size={w},{h}", "--virtual-time-budget=8000", f"--screenshot={png}", html.as_uri()],
                           check=True, capture_output=True)
            print(png.name)
    play_css = CSS.replace(f"width:{W}px;height:{H}px", f"width:{PW}px;height:{PH}px")
    for name, body in SHOTS:
        html = OUT_HTML / f"play-{name}.html"
        html.write_text(f"<!doctype html><html style='zoom:{1080 / PW};background:#0b0503'><head><meta charset='utf-8'>"
                        f"<style>{play_css}</style></head><body>{play_page(body)}</body></html>")
        png = OUT / f"play-{name}.png"
        subprocess.run([CHROME, "--headless=new", "--hide-scrollbars", "--force-device-scale-factor=1",
                        "--window-size=1080,1920", "--virtual-time-budget=8000", f"--screenshot={png}", html.as_uri()],
                       check=True, capture_output=True)
        print(png.name)
    if RAW_IPAD.exists():
        zoom = 2064 / IW
        for name, body in SHOTS_IPAD:
            html = OUT_HTML / f"ipad-{name}.html"
            html.write_text(f"<!doctype html><html style='zoom:{zoom};background:#0b0503'><head><meta charset='utf-8'>"
                            f"<style>{IPAD_CSS}</style></head><body>{body}</body></html>")
            png = OUT / f"ipad-13-{name}.png"
            subprocess.run([CHROME, "--headless=new", "--hide-scrollbars", "--force-device-scale-factor=1",
                            "--window-size=2064,2752", "--virtual-time-budget=8000", f"--screenshot={png}", html.as_uri()],
                           check=True, capture_output=True)
            print(png.name)


if __name__ == "__main__":
    main()
