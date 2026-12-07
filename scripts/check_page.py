#!/usr/bin/env python3
"""静态检查 kinetic-landing 产出的单文件落地页。

用法：
  python3 check_page.py <index.html> [--allow-term 词] [--json]

FAIL 必须修复；WARN 需要人工判断。退出码：有 FAIL 为 1，否则为 0。
浏览器里的表现（首屏动画、375px 横向滚动、控制台报错）不在本脚本范围内。
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

FONT_HOSTS = ("fonts.googleapis.com", "fonts.gstatic.com", "fonts.loli.net", "gstatic.loli.net", "fonts.bunny.net", "rsms.me")
REFERENCE_TERMS = (r"\bmira\b", r"mirasim", r"100x\s+throughput", r"build anything with anyone")
KIT_BLOCK = re.compile(r"<(style|script) data-kl-kit>.*?</\1>", re.S)


def strip_kit(html: str) -> str:
    return KIT_BLOCK.sub("", html)


def check(html: str, allow: set[str]) -> list[dict]:
    res: list[dict] = []
    own = strip_kit(html)
    own_lower = own.lower()

    def add(level: str, code: str, msg: str) -> None:
        res.append({"level": level, "code": code, "message": msg})

    # 结构与可离线
    if "<!-- kl:" in html:
        add("FAIL", "kit-not-inlined", "仍有 <!-- kl:css/js --> 标记，先运行 inline_kit.py")
    if "data-kl-kit" not in html:
        add("WARN", "kit-missing", "没有内联 kinetic-kit；确认是否有意不用套件")
    holes = re.findall(r"\{\{[^}]{0,40}\}\}", own)
    if holes:
        add("FAIL", "placeholder", f"残留骨架占位 {len(holes)} 处，例如 {holes[0]}")
    for src in re.findall(r"<script[^>]+src=[\"']([^\"']+)", own, re.I):
        if re.match(r"(https?:)?//", src):
            add("FAIL", "external-js", f"引用了外部脚本 {src}；改为内联或删除")
    for href in re.findall(r"<link[^>]+rel=[\"']?stylesheet[^>]*>", own, re.I):
        m = re.search(r"href=[\"']([^\"']+)", href)
        if m and re.match(r"(https?:)?//", m.group(1)) and not any(h in m.group(1) for h in FONT_HOSTS):
            add("FAIL", "external-css", f"引用了外部样式 {m.group(1)}；只允许字体服务")
    imgs = [u for u in re.findall(r"<img[^>]+src=[\"']([^\"']+)", own, re.I) if re.match(r"(https?:)?//", u)]
    if imgs:
        add("WARN", "external-img", f"{len(imgs)} 张外链图片，离线或链接失效时会空白")
    if not re.search(r"<html[^>]*\bdata-theme=[\"'](?:light|dark)[\"']", html, re.I):
        add("WARN", "theme-unpinned", "<html> 没有写死 data-theme，首屏主题会随访客系统变化；确认是否用户要求跟随系统")
    if not re.search(r"<meta[^>]+name=[\"']viewport", html, re.I):
        add("FAIL", "viewport", "缺少 viewport meta，移动端会缩放错误")

    # 动效纪律
    if "prefers-reduced-motion" not in html:
        add("FAIL", "reduced-motion", "没有处理 prefers-reduced-motion")
    if "IntersectionObserver" not in html:
        add("FAIL", "live-gate", "没有用 IntersectionObserver 让动画只在可见时运行")
    own_motion = len(re.findall(r"@keyframes", own)) + own.count("KL.loop") + own.count("requestAnimationFrame") + own.count("KL.every")
    if own_motion == 0:
        add("FAIL", "no-own-motion", "页面没有自己的动效（keyframes / KL.loop / rAF），首屏机器可能缺失")
    raw_loops = len(re.findall(r"\bsetInterval\(|\brequestAnimationFrame\(", own))
    gated = own.count("KL.loop") + own.count("KL.every") + own.count("kl:live") + own.count("kl:idle")
    if raw_loops and not gated:
        add("WARN", "ungated-loop", f"页面自带 {raw_loops} 处循环但没接 KL.loop/KL.every/kl:live，离屏时可能仍在运行")
    if "data-kl-live" not in own and "kl-loop" not in own:
        add("WARN", "no-live-section", "没有任何 [data-kl-live] 区块，循环动效无法按可见性暂停")

    # 版式纪律
    for h in re.findall(r"<h[12][^>]*>.*?</h[12]>", own, re.S | re.I):
        if len(re.findall(r"class=[\"'][^\"']*\bkl-blk\b", h)) > 1:
            add("WARN", "multi-highlight", "有标题使用了多个高亮块；每个标题只高亮一个结论词")
            break
    sections = len(re.findall(r"<section\b", own, re.I))
    if sections > 7:
        add("WARN", "too-many-sections", f"共 {sections} 个 section；一主张三论据通常 4–6 屏")
    if re.search(r"lorem ipsum|\bTODO\b|示例文字|此处填写", own, re.I):
        add("WARN", "filler", "存在占位文案（lorem / TODO / 示例文字）")

    # 参考站泄漏
    for pat in REFERENCE_TERMS:
        m = re.search(pat, own_lower)
        if m and m.group(0).strip() not in allow:
            add("FAIL", "reference-leak", f"出现参考站元素“{m.group(0)}”；换成本产品自己的内容（是产品本名时用 --allow-term）")

    size_kb = len(html.encode("utf-8")) / 1024
    if size_kb > 600:
        add("WARN", "size", f"文件 {size_kb:.0f} KB，偏大，检查是否内嵌了大图")
    return res


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("page")
    ap.add_argument("--allow-term", action="append", default=[], help="允许出现的参考站词（小写）")
    ap.add_argument("--json", action="store_true")
    args = ap.parse_args()

    p = Path(args.page)
    if not p.is_file():
        print(f"状态：失败\n原因：找不到 {p}")
        return 2
    res = check(p.read_text(encoding="utf-8"), {t.lower() for t in args.allow_term})
    fails = [r for r in res if r["level"] == "FAIL"]
    if args.json:
        print(json.dumps({"page": str(p), "fail": len(fails), "results": res}, ensure_ascii=False, indent=2))
    else:
        print("状态：" + ("未通过" if fails else "通过"))
        for r in res:
            print(f"- [{r['level']}] {r['message']}")
        if not res:
            print("- 静态检查全部通过")
        print("下一步：" + ("修复 FAIL 后重跑" if fails else "在浏览器里检查首屏动画、375px 宽度和控制台"))
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
