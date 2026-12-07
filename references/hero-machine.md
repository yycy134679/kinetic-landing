# 首屏价值机器

本文件说明如何设计和实现首屏下半部分那台把主张“演出来”的机器。上级原则见 [design-dna.md](design-dna.md) 第 2 条，动效令牌见 [motion-system.md](motion-system.md)。

## 公式：输入 → 加工 → 产出 + 计量器

| 部件 | 问自己 | 画面 |
| --- | --- | --- |
| 输入 | 用户带着什么来？ | 一组小物件或小角色，从画面一侧进入，数量要“多”或“乱” |
| 加工 | 产品在中间做了什么？ | 画面中心的一个装置：屏幕、容器、工位、通道，带品牌色或标志 |
| 产出 | 用户最后拿到什么？ | 规整、有标签的成品，从另一侧送出或落进一个“收纳处” |
| 计量器 | 主张里的数字是多少？ | 底部的分段条或计数器，随产出增长，最后停在主张数字上 |

机器的主动作必须是主张句的动词。主张是“快”就演速度（同样时间产出更多），是“省”就演剩余（成本条缩短、省下的钱攒起来），是“准”就演筛选（乱的进来，对的出去）。

## 换个产品怎么想

以下示例只用来示范思路，不要直接套用到相似产品上：

| 产品 | 输入 | 加工 | 产出 | 计量器 |
| --- | --- | --- | --- | --- |
| 多语种翻译工具 | 各国文字的气泡从左侧涌入 | 中央的品牌“棱镜” | 同一句话分成 12 种语言卡片扇形展开 | 语言数 1 → 12 |
| 招聘筛选 SaaS | 一堆简历纸片 | 一个漏斗形扫描门 | 3 张高亮候选人卡片落进“面试”栏 | 筛选用时：3 天 → 20 分钟 |
| 健身 App | 散乱的日程块和零碎时间 | 日历网格把它们吸附排好 | 一周的训练色块排满 | 连续打卡天数 |
| 社区花店 | 一束束散花材进入画面 | 花艺师的工作台（品牌色桌布） | 包好的花束被系上丝带、贴上名字卡 | 今日送出的花束数 |

## 节奏与循环

一轮演出 8–14 秒，分成四个阶段，然后静止 1–2 秒再重来：

1. **静场**（0–0.3s）：等文字升起，机器保持空闲状态。
2. **涌入**（约 30%）：输入逐个出现，数量逐渐增多，速度逐渐加快。
3. **加工**（约 40%）：中心装置亮起或运转，产出开始成批送出，计量器同步增长。
4. **定格**（约 30%）：计量器达到主张数字，数字徽记弹一下，产出停在画面里供人看清。

右下角放 `.kl-replay` 按钮，可以重播一轮。产出物在悬停时可以弹出说明卡片：标题、一行等宽小字、打字机效果的说明。这是加分项，不是必需项。

## 选择实现方式

| 方式 | 适合 | 注意 |
| --- | --- | --- |
| DOM + CSS 动画 | 运动对象 ≤ 30，需要文字、标签、悬停 | 用 `transform` 移动，延迟由 `--i` 计算 |
| SVG | 线条、路径流动、图标化的物件 | `stroke-dashoffset` 做流动，`<animateMotion>` 慎用 |
| canvas 2D | 粒子、像素流、超过 50 个对象 | 文字标签叠一层 DOM，canvas 只画粒子 |

可以混用：例如 canvas 画流动粒子，DOM 画中心装置和产出卡片。

## canvas 骨架

骨架演示可见性控制、高清屏处理、阶段时间线和终态，具体画什么由产品决定：

```html
<div class="machine" aria-hidden="true"><canvas id="mc"></canvas></div>
<script>
KL.ready(() => {
  const hero = document.getElementById("hero");
  const cv = document.getElementById("mc"), ctx = cv.getContext("2d");
  let W = 0, H = 0;
  const fit = () => {
    const r = cv.parentElement.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
    W = r.width; H = r.height; cv.width = W * dpr; cv.height = H * dpr;
    cv.style.width = W + "px"; cv.style.height = H + "px"; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  new ResizeObserver(fit).observe(cv.parentElement); fit();

  const CYCLE = 12000;                    // 一轮演出时长
  const ease = (x) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);
  const loop = KL.loop(hero, (t) => {
    const p = (t % CYCLE) / CYCLE;        // 0 → 1；减少动效时 t 为 still，画终态
    ctx.clearRect(0, 0, W, H);
    const inflow = ease((p - .03) / .3);  // 涌入进度
    const work = ease((p - .3) / .4);     // 加工进度
    // drawInputs(inflow); drawCore(work); drawOutputs(work); drawMeter(work);
  }, { still: CYCLE * 0.99 });
  hero.addEventListener("kl:replay", () => loop.reset());
});
</script>
```

## 布局

- **桌面**：文字居中占上半部分，机器占剩余约 55% 高度。输入在左，加工居中，产出在右，形成从左到右的阅读流。
- **移动端**（≤ 720px）：机器放在文字下方，高度约 70vw；输入减少到 3–5 个，产出只保留 2–3 个；去掉悬停说明卡。
- 机器设置 `aria-hidden="true"`。主张句和副文案里已经说清的信息，不靠机器单独承载。

## 自检

1. 去掉所有文字，机器是否仍能让人猜出“产品把什么变成了什么”？
2. 计量器最终停在的数字，是否与主张句里的数字一致？
3. 一轮演出里是否有明显的静止定格，让人看清结果？
4. 滚出首屏后，CPU 占用是否回落（循环已暂停）？
