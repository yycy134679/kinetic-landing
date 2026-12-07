#!/usr/bin/env python3
"""把 kinetic-kit 的 CSS/JS 内联进页面，得到可离线打开的单文件 HTML。

用法：
  python3 inline_kit.py <page.html> [-o <out.html>]

页面中的 <!-- kl:css --> 和 <!-- kl:js --> 标记会被替换为带 data-kl-kit 的
<style>/<script> 块；页面里已有 data-kl-kit 块时，用当前套件版本原位替换，
因此可以重复运行。不写 -o 时原地更新。
"""
from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path

ASSETS = Path(__file__).resolve().parent.parent / "assets"
CSS_MARK = "<!-- kl:css -->"
JS_MARK = "<!-- kl:js -->"
CSS_BLOCK = re.compile(r"<style data-kl-kit>.*?</style>", re.S)
JS_BLOCK = re.compile(r"<script data-kl-kit>.*?</script>", re.S)


def build(html: str) -> tuple[str, list[str]]:
    css = (ASSETS / "kinetic-kit.css").read_text(encoding="utf-8")
    js = (ASSETS / "kinetic-kit.js").read_text(encoding="utf-8")
    style = f"<style data-kl-kit>\n{css}\n</style>"
    script = f"<script data-kl-kit>\n{js}\n</script>"
    notes: list[str] = []

    for mark, block_re, block, name in (
        (CSS_MARK, CSS_BLOCK, style, "CSS"),
        (JS_MARK, JS_BLOCK, script, "JS"),
    ):
        if mark in html:
            html = html.replace(mark, block, 1)
            notes.append(f"已内联套件 {name}")
        elif block_re.search(html):
            html = block_re.sub(lambda _m: block, html, count=1)
            notes.append(f"已更新套件 {name}")
        else:
            notes.append(f"未找到 {mark} 标记或已有套件块，{name} 未写入")
    return html, notes


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("page")
    ap.add_argument("-o", "--output")
    args = ap.parse_args()

    src = Path(args.page)
    if not src.is_file():
        print(f"状态：失败\n原因：找不到页面 {src}")
        return 2
    html, notes = build(src.read_text(encoding="utf-8"))
    missing = [n for n in notes if n.startswith("未找到")]
    out = Path(args.output) if args.output else src
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(html, encoding="utf-8")
    print("状态：" + ("部分完成" if missing else "完成"))
    for n in notes:
        print("- " + n)
    print(f"输出：{out}")
    if missing:
        print("下一步：在 </head> 前放 <!-- kl:css -->，在页面脚本前放 <!-- kl:js --> 后重跑")
        return 1
    print("下一步：运行 check_page.py 检查页面")
    return 0


if __name__ == "__main__":
    sys.exit(main())
