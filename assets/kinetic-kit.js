/* kinetic-kit.js：会动的产品论证 · 行为套件（由 scripts/inline_kit.py 内联进页面）
   提供：标题拆词、滚动入场、可见才动（is-live + kl:live/kl:idle 事件）、词槽轮换、标签滑块、
   重播、KL.loop（只在可见时跑的 rAF 循环）。不包含任何具体产品的动画。 */
(() => {
  "use strict";
  const KL = (window.KL = window.KL || {});
  const reduced = (KL.reduced = matchMedia("(prefers-reduced-motion: reduce)").matches);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const mk = (tag, cls) => Object.assign(document.createElement(tag), { className: cls || "" });
  const CJK = /[぀-ヿ㐀-鿿豈-﫿＀-￯]/;
  const UNIT = /(?:^|\s)kl-(?:w|blk|x|cycle)(?:\s|$)/;

  /* 1. 标题拆词：.kl-split 内的文本按词（拉丁）或按字（中日文）拆成 .kl-w，并写入 --i */
  function splitCJK(s) {
    const out = [];
    for (const ch of s) {
      if (/[，。、！？：；,.!?…」』）)]/.test(ch) && out.length) out[out.length - 1] += ch;
      else out.push(ch);
    }
    return out;
  }
  function split(el) {
    let i = +(el.dataset.klStart || 0);
    const walk = (node) => {
      [...node.childNodes].forEach((n) => {
        if (n.nodeType === 3) {
          const frag = document.createDocumentFragment();
          n.textContent.split(/(\s+)/).forEach((p) => {
            if (!p) return;
            if (/^\s+$/.test(p)) return frag.append(p);
            (CJK.test(p) ? splitCJK(p) : [p]).forEach((u) => {
              const s = mk("span", "kl-w");
              s.style.setProperty("--i", i++);
              s.textContent = u;
              frag.append(s);
            });
          });
          n.replaceWith(frag);
        } else if (n.nodeType === 1) {
          if (UNIT.test(n.className)) {
            n.classList.add("kl-w");
            n.style.setProperty("--i", i++);
          } else if (!n.classList.contains("kl-tag") && n.getAttribute("aria-hidden") !== "true") walk(n);
        }
      });
    };
    walk(el);
  }

  /* 2. 滚动入场：.kl-split / .kl-reveal 进入视口后加 is-in，只触发一次 */
  const revealIO = new IntersectionObserver(
    (es) => es.forEach((e) => {
      if (!e.isIntersecting) return;
      e.target.classList.add("is-in");
      e.target.dispatchEvent(new CustomEvent("kl:in", { bubbles: true }));
      revealIO.unobserve(e.target);
    }),
    { threshold: 0.2, rootMargin: "0px 0px -6% 0px" }
  );

  /* 3. 可见才动：[data-kl-live] 可见时加 is-live 并派发 kl:live，离开或标签页隐藏时派发 kl:idle */
  function setLive(el, on) {
    if (el.classList.contains("is-live") === on) return;
    el.classList.toggle("is-live", on);
    el.dispatchEvent(new CustomEvent(on ? "kl:live" : "kl:idle"));
  }
  const liveIO = new IntersectionObserver(
    (es) => es.forEach((e) => {
      e.target._klSeen = e.isIntersecting;
      if (!document.hidden) setLive(e.target, e.isIntersecting);
    }),
    { threshold: 0.18 }
  );
  document.addEventListener("visibilitychange", () => {
    $$("[data-kl-live]").forEach((el) => setLive(el, !document.hidden && !!el._klSeen));
  });

  /* KL.loop(host, fn, {still})：host 可见时用 rAF 调用 fn(t, dt)，t 为累计毫秒；
     减少动效时只调用一次 fn(still)，用来画终态。返回 {reset()}，可在重播时把 t 归零。 */
  KL.loop = (host, fn, opts = {}) => {
    let raf = 0, last = 0, t = 0;
    if (reduced) { fn(opts.still ?? 1e9, 0); return { reset() { fn(opts.still ?? 1e9, 0); } }; }
    const tick = (now) => {
      const dt = last ? Math.min(64, now - last) : 16;
      last = now; t += dt; fn(t, dt);
      raf = requestAnimationFrame(tick);
    };
    const start = () => { if (!raf) { last = 0; raf = requestAnimationFrame(tick); } };
    const stop = () => { cancelAnimationFrame(raf); raf = 0; };
    host.addEventListener("kl:live", start);
    host.addEventListener("kl:idle", stop);
    if (host.classList.contains("is-live")) start();
    return { reset() { t = 0; } };
  };

  /* KL.pop(el, cls)：重新触发一次性动画类，例如 KL.pop(x, "is-pop") */
  KL.pop = (el, cls = "is-pop") => { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); };

  /* KL.every(host, ms, fn)：host 可见时每 ms 调用一次 fn，不可见时暂停 */
  KL.every = (host, ms, fn) => {
    let id = 0;
    const start = () => { if (!id && !reduced) id = setInterval(fn, ms); };
    const stop = () => { clearInterval(id); id = 0; };
    if (host) {
      host.addEventListener("kl:live", start);
      host.addEventListener("kl:idle", stop);
      if (host.classList.contains("is-live")) start();
    } else start();
    return { start, stop, restart() { stop(); start(); } };
  };

  /* 4. 词槽轮换：<span class="kl-cycle" data-words="a|b" data-colors="#f00|#0a0" data-interval="2600"> */
  function cycler(el) {
    const words = (el.dataset.words || el.textContent).split("|").map((w) => w.trim()).filter(Boolean);
    const colors = (el.dataset.colors || "").split("|").filter(Boolean);
    const segs = +(el.dataset.segments || 8);
    let k = 0;
    el.textContent = "";
    el.setAttribute("aria-label", words[0]);
    const meas = mk("span", "kl-cycle-meas");
    const bar = mk("span", "kl-cycle-bar");
    let cur = mk("span", "kl-cycle-w");
    meas.setAttribute("aria-hidden", "true");
    bar.setAttribute("aria-hidden", "true");
    cur.setAttribute("aria-hidden", "true");
    cur.textContent = words[0];
    el.append(meas, cur, bar);
    const fit = (w) => { meas.textContent = w; el.style.width = meas.offsetWidth + "px"; };
    const paint = (j) => { bar.innerHTML = "<i></i>".repeat(segs); bar.style.setProperty("--c", colors[j % (colors.length || 1)] || "var(--kl-accent)"); };
    fit(words[0]); paint(0);
    document.fonts && document.fonts.ready.then(() => fit(words[k]));
    if (words.length < 2) return;
    const next = () => {
      k = (k + 1) % words.length;
      const nw = mk("span", "kl-cycle-w is-enter");
      nw.setAttribute("aria-hidden", "true");
      nw.textContent = words[k];
      el.insertBefore(nw, bar);
      el.setAttribute("aria-label", words[k]);
      fit(words[k]); paint(k);
      const old = cur; old.classList.add("is-leave");
      setTimeout(() => old.remove(), 460);
      requestAnimationFrame(() => requestAnimationFrame(() => nw.classList.remove("is-enter")));
      cur = nw;
      el.dispatchEvent(new CustomEvent("kl:cycle", { bubbles: true, detail: { index: k, word: words[k] } }));
    };
    const timer = KL.every(el.closest("[data-kl-live]"), +(el.dataset.interval || 2600), next);
    el.addEventListener("click", () => { next(); timer.restart(); });
  }

  /* 5. 标签滑块：.kl-tabset 内含 .kl-tabs>.kl-glider+.kl-tab*N，.kl-panel*N（可带 data-caption），
        可选 .kl-caption、.kl-arrow.is-prev/.is-next；data-auto="7000" 在可见时自动轮播 */
  function tabset(root) {
    const bar = root.querySelector(".kl-tabs");
    const tabs = $$(".kl-tab", root);
    const panels = $$(".kl-panel", root);
    const glider = root.querySelector(".kl-glider");
    const cap = root.querySelector(".kl-caption");
    if (!tabs.length || tabs.length !== panels.length) return console.warn("[kinetic-kit] .kl-tab 与 .kl-panel 数量不一致", root);
    let cur = Math.max(0, tabs.findIndex((t) => t.classList.contains("is-on")));
    bar.setAttribute("role", "tablist");
    tabs.forEach((t, j) => {
      t.setAttribute("role", "tab");
      t.type = "button";
      panels[j].setAttribute("role", "tabpanel");
    });
    const place = () => {
      const t = tabs[cur];
      if (!glider || !t.offsetWidth) return;
      glider.style.width = t.offsetWidth + "px";
      glider.style.height = t.offsetHeight + "px";
      glider.style.transform = `translate(${t.offsetLeft}px, ${t.offsetTop}px)`;
      bar.dataset.glider = "1";
    };
    const mark = (j) => tabs.forEach((t, x) => {
      t.classList.toggle("is-on", x === j);
      t.setAttribute("aria-selected", String(x === j));
      t.tabIndex = x === j ? 0 : -1;
    });
    const caption = (j) => {
      if (!cap || panels[j].dataset.caption == null) return;
      cap.textContent = panels[j].dataset.caption;
      KL.pop(cap, "kl-fade");
    };
    const show = (j, dir) => {
      j = (j + panels.length) % panels.length;
      if (j === cur) return;
      dir = dir ?? (j > cur ? 1 : -1);
      const prev = panels[cur];
      prev.classList.remove("is-on");
      if (!reduced) {
        prev.dataset.dir = dir;
        KL.pop(prev, "is-leaving");
        setTimeout(() => prev.classList.remove("is-leaving"), 260);
      }
      const p = panels[j];
      p.dataset.dir = dir;
      KL.pop(p, "is-on");
      cur = j;
      mark(j); caption(j); place();
      p.dispatchEvent(new CustomEvent("kl:show", { bubbles: true, detail: { index: j } }));
    };
    panels.forEach((p, x) => p.classList.toggle("is-on", x === cur));
    mark(cur); caption(cur);
    requestAnimationFrame(place);
    addEventListener("resize", place);
    document.fonts && document.fonts.ready.then(place);
    const auto = +(root.dataset.auto || 0);
    const timer = auto ? KL.every(root.closest("[data-kl-live]") || root, auto, () => show(cur + 1, 1)) : null;
    const user = (fn) => { fn(); timer && timer.restart(); };
    tabs.forEach((t, j) => t.addEventListener("click", () => user(() => show(j))));
    bar.addEventListener("keydown", (e) => {
      const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
      if (!d) return;
      e.preventDefault();
      user(() => show(cur + d, d));
      tabs[cur].focus();
    });
    const prevBtn = root.querySelector(".kl-arrow.is-prev");
    const nextBtn = root.querySelector(".kl-arrow.is-next");
    prevBtn && prevBtn.addEventListener("click", () => user(() => show(cur - 1, -1)));
    nextBtn && nextBtn.addEventListener("click", () => user(() => show(cur + 1, 1)));
    if (timer) {
      root.addEventListener("pointerenter", timer.stop);
      root.addEventListener("pointerleave", timer.start);
    }
    root._kl = { show, get index() { return cur; } };
  }

  /* 6. 重播：<button class="kl-replay" data-kl-replay="#hero">，向目标派发 kl:replay 并重放 .kl-rise */
  function replay(btn) {
    btn.addEventListener("click", () => {
      const host = document.querySelector(btn.dataset.klReplay);
      if (!host) return;
      $$(".kl-rise", host).forEach((el) => { el.style.animation = "none"; void el.offsetWidth; el.style.animation = ""; });
      host.dispatchEvent(new CustomEvent("kl:replay"));
    });
  }

  /* 7. 主题：<button data-kl-theme-toggle>，选择只保存在本页 localStorage */
  function themeToggle(btn) {
    btn.addEventListener("click", () => {
      const root = document.documentElement;
      const dark = root.dataset.theme ? root.dataset.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
      root.dataset.theme = dark ? "light" : "dark";
      try { localStorage.setItem("kl-theme", root.dataset.theme); } catch (_) {}
    });
  }
  try { const saved = localStorage.getItem("kl-theme"); if (saved && !document.documentElement.dataset.theme) document.documentElement.dataset.theme = saved; } catch (_) {}

  function init() {
    $$(".kl-split").forEach(split);
    $$(".kl-split, .kl-reveal").forEach((el) => (reduced ? el.classList.add("is-in") : revealIO.observe(el)));
    $$("[data-kl-live]").forEach((el) => liveIO.observe(el));
    $$(".kl-cycle").forEach(cycler);
    $$(".kl-tabset").forEach(tabset);
    $$("[data-kl-replay]").forEach(replay);
    $$("[data-kl-theme-toggle]").forEach(themeToggle);
    document.dispatchEvent(new CustomEvent("kl:ready"));
  }
  KL.ready = (fn) => (KL._ready ? fn() : document.addEventListener("kl:ready", fn, { once: true }));
  document.addEventListener("kl:ready", () => (KL._ready = true), { once: true });
  document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", init) : init();
})();
