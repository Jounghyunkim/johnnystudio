#!/usr/bin/env python3
"""공유 미리보기 그림(web/public/og.png, 1200×630)과 favicon.ico 를 만든다.

  api/.venv/bin/python scripts/make_og_image.py      (Pillow 는 api 의 의존성이다)

로고·이름·한 줄 정의(content/profile.yaml 의 tagline)·주소만 넣는다. 색은 globals.css 의 어두운 테마 토큰과 같다.
로고나 한 줄 정의를 바꾸면 다시 돌리고 결과 파일을 커밋한다. TODO(design): 디자인을 정하면 이 그림을 바꾼다.
"""

from __future__ import annotations

import re
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
FONT = ROOT / "web/node_modules/pretendard/dist/public/variable/PretendardVariable.ttf"
LOGO = ROOT / "web/public/brand/johnny-logo.png"
ICON = ROOT / "web/src/app/icon.png"
CANVAS, LINE, FG, MUTED, ACCENT = "#09090b", "#27272a", "#fafafa", "#a1a1aa", "#bef264"
W, H = 1200, 630


def font(size: int, weight: int) -> ImageFont.FreeTypeFont:
    f = ImageFont.truetype(str(FONT), size)
    f.set_variation_by_axes([weight])
    return f


def profile_value(key: str) -> str:
    text = (ROOT / "content/profile.yaml").read_text(encoding="utf-8")
    m = re.search(rf"^{key}:\s*(.+)$", text, re.M)
    if not m:
        raise SystemExit(f"content/profile.yaml 에 {key} 가 없다")
    return m.group(1).strip()


def main() -> None:
    name, tagline = profile_value("name"), profile_value("tagline")
    site = re.search(r'SITE_URL = "https?://([^"]+)"', (ROOT / "web/src/lib/site-url.ts").read_text(encoding="utf-8"))
    if not site:
        raise SystemExit("web/src/lib/site-url.ts 에서 SITE_URL 을 찾지 못했다")

    img = Image.new("RGB", (W, H), CANVAS)
    d = ImageDraw.Draw(img)
    d.rectangle((0, 0, W - 1, H - 1), outline=LINE, width=2)
    d.rectangle((0, H - 10, W, H), fill=ACCENT)

    logo = Image.open(LOGO).convert("RGBA").resize((300, 300), Image.LANCZOS)
    img.paste(logo, (90, (H - 300) // 2 - 10), logo)

    x = 450
    d.text((x, 190), name, font=font(92, 800), fill=FG)
    d.text((x, 318), tagline, font=font(40, 500), fill=MUTED)
    d.text((x, 400), site.group(1), font=font(32, 600), fill=ACCENT)
    img.save(ROOT / "web/public/og.png", optimize=True)

    icon = Image.open(ICON).convert("RGBA")
    icon.save(ROOT / "web/src/app/favicon.ico", sizes=[(16, 16), (32, 32), (48, 48)])
    print("web/public/og.png, web/src/app/favicon.ico")


if __name__ == "__main__":
    main()
