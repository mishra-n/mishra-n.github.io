/* The site's views: home <-> research / visualizations / software / CV transitions, scroll-spy,
   figure slideshows.  No libraries.
   Each view has its own address (/research/, /visualizations/, /software/, /cv/; sections as
   /research/#p-..., /visualizations/#v-..., /software/#s-..., /cv/#c-...).  tools/make_pages.py
   writes one page per address in which only that view is real content; the other views ride
   along as <template data-view="..."> and are mounted the first time they are opened, so each
   address is indexed with its own content.  Inside, views are keyed by the old hashes
   (#research, #p-..., #visualizations, ...); old links like /#research move to the new address. */
(function () {
  "use strict";

  const body = document.body;
  const content = document.getElementById("content");
  if (!content) return;
  const $ = (id) => document.getElementById(id);

  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  const narrow = window.matchMedia("(max-width: 860px)");
  const EASE = "cubic-bezier(.4, 0, .2, 1)";
  const isResearch = (h) => h === "#research" || /^#p-/.test(h);
  const icons = () => Array.from(document.querySelectorAll(".icons > li"));
  const rects = () => icons().map((li) => li.getBoundingClientRect());
  let token = 0; // cancels a transition when another one starts

  /* ---------- FLIP: animate each icon from its old position to its new one ---------- */
  function flipIcons(first) {
    const last = rects();
    icons().forEach((li, i) => {
      const f = first[i], l = last[i];
      if (!f || !l || !l.width) return;
      const dx = f.left + f.width / 2 - (l.left + l.width / 2);
      const dy = f.top + f.height / 2 - (l.top + l.height / 2);
      const s = f.width / l.width;
      li.animate(
        [{ transform: `translate(${dx}px, ${dy}px) scale(${s})` }, { transform: "none" }],
        { duration: 560, delay: i * 28, easing: EASE, fill: "backwards" }
      );
    });
  }

  /* ---------- the "⋯" menu: its icons slide out of the dots one after another, and back into them.
     It closes on a click anywhere else, on Escape, when the focus leaves it, and (at once, so it
     is out of the way of the page transition) on a link or back/forward ---------- */
  const moreIcons = document.querySelector(".more-icons details");
  const moreDots = moreIcons.querySelector("summary");
  const moreMenu = moreIcons.querySelector(".icon-menu");
  const moreItems = Array.from(moreMenu.children);
  let moreAnims = [];
  // one set of animations, played forward to open and backward to close, so a click halfway
  // through turns the icons around where they are
  function moreMotion() {
    const d = moreDots.getBoundingClientRect();
    const at = moreItems.map((li) => {
      const r = li.getBoundingClientRect();
      return { x: d.left + d.width / 2 - (r.left + r.width / 2), y: d.top + d.height / 2 - (r.top + r.height / 2) };
    });
    // the farthest one leads, so they follow each other out without crossing
    const order = at.map((p, i) => i).sort((a, b) => Math.hypot(at[b].x, at[b].y) - Math.hypot(at[a].x, at[a].y));
    const anims = order.map((i, k) => moreItems[i].animate([
      // (no pointer until it has all but landed, or the one under the mouse flashes its name)
      { opacity: 0, transform: `translate(${at[i].x}px, ${at[i].y}px) scale(.3)`, pointerEvents: "none" },
      { opacity: 1, offset: 0.55 },
      { pointerEvents: "none", offset: 0.95 },
      { opacity: 1, transform: "none", pointerEvents: "auto" }],
      { duration: 380, delay: k * 38, easing: "cubic-bezier(.2, .8, .2, 1)", fill: "both" }));
    // the column's rule grows down with them
    if (getComputedStyle(moreMenu, "::before").content !== "none") {
      anims.push(moreMenu.animate([{ transform: "scaleY(0)" }, { transform: "scaleY(1)" }],
        { duration: 480, easing: "cubic-bezier(.2, .8, .2, 1)", fill: "both", pseudoElement: "::before" }));
    }
    return anims;
  }
  function settleMore(open) {
    moreAnims.forEach((a) => a.cancel());
    moreAnims = [];
    moreIcons.classList.remove("closing");
    moreIcons.open = open;
  }
  function playMore(open) {
    const mine = moreAnims;
    moreIcons.classList.toggle("closing", !open);
    mine.forEach((a) => { a.updatePlaybackRate(open ? 1 : -1.5); a.play(); });
    Promise.all(mine.map((a) => a.finished)).then(() => {
      if (mine === moreAnims && moreIcons.classList.contains("closing") === !open) settleMore(open);
    }, () => {});
  }
  function openMore() {
    moreIcons.open = true;
    // on phones the second row can be below the screen's edge
    const below = moreMenu.getBoundingClientRect().bottom - window.innerHeight;
    if (reduce.matches) {
      if (below > 0) window.scrollBy(0, below);
      return;
    }
    if (!moreAnims.length) moreAnims = moreMotion();
    playMore(true);
    if (below > 0) window.scrollBy({ top: below, behavior: "smooth" });
  }
  function closeMore(animate) {
    if (!moreIcons.open) return;
    if (!animate || reduce.matches) { settleMore(false); return; }
    if (moreIcons.classList.contains("closing")) return;
    if (!moreAnims.length) {
      moreAnims = moreMotion();
      moreAnims.forEach((a) => a.finish());
    }
    playMore(false);
  }
  moreDots.addEventListener("click", (e) => {
    e.preventDefault();
    if (moreIcons.open && !moreIcons.classList.contains("closing")) closeMore(true);
    else openMore();
  });
  document.addEventListener("click", (e) => {
    if (!e.target.closest(".more-icons summary")) closeMore(!e.target.closest("a"));
  });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || !moreIcons.open) return;
    closeMore(true);
    moreDots.focus();
  });
  moreIcons.addEventListener("focusout", (e) => {
    if (e.relatedTarget && !moreIcons.contains(e.relatedTarget)) closeMore(true);
  });
  window.addEventListener("popstate", () => closeMore(false));

  function fade(el, frames, opts) {
    return el.animate(frames, Object.assign({ easing: EASE, fill: "both" }, opts));
  }
  // resolve when an animation ends.  The fallback timer (for a page that is not painting, e.g. a
  // background tab) restarts once the animation has really started, so a slow first frame (a big
  // view drawn for the first time, images decoding) can't end a flight before it lands.
  function done(anim, ms) {
    return new Promise((resolve) => {
      let timer = setTimeout(resolve, ms + 1500);
      anim.ready.then(() => { clearTimeout(timer); timer = setTimeout(resolve, ms + 60); }, () => {});
      anim.finished.then(resolve, resolve);
    });
  }
  function clearAnims(el) {
    el.getAnimations().forEach((a) => a.cancel());
  }

  /* ---------- rules: the home page's hairline travels to the contents' hairline, and the icon
     column's vertical rule grows down from a dot ---------- */
  const iconList = document.querySelector(".icons");
  const railLine = document.createElement("span");
  const railDot = document.createElement("span");
  railLine.className = "rail-line";
  railDot.className = "rail-dot";
  railLine.setAttribute("aria-hidden", "true");
  railDot.setAttribute("aria-hidden", "true");
  iconList.append(railLine, railDot);

  // where a hairline is drawn on screen: {x, y, w, el, side}, or null if it is not in view
  function ruleAt(el, side) {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    if (!r.width || r.bottom < 0 || r.top > window.innerHeight) return null;
    let o = 1;
    for (let e = el; e && e !== document.body; e = e.parentElement) o *= parseFloat(getComputedStyle(e).opacity);
    if (o < 0.5) return null;
    return { x: r.left, y: side === "top" ? r.top : r.bottom - 0.6, w: r.width, el, side };
  }
  const homeRule = () => ruleAt(iconList, "top");
  function contentsRule(t) {
    // the contents' rule, or the sidebar's title rule once the contents have docked there
    // (phones have no sidebar title: always the contents' rule, the same choice as contentsOf())
    const docked = body.classList.contains("toc-docked") && !narrow.matches;
    return (!docked && ruleAt(t.hero.querySelector(".toc-heading"), "bottom")) ||
      (narrow.matches ? null : ruleAt(t.side.querySelector(".nav-title"), "bottom"));
  }
  const hideRule = (r, on) => {
    if (r) r.el.style[r.side === "top" ? "borderTopColor" : "borderBottomColor"] = on ? "transparent" : "";
  };

  let flying = null; // the hairline in flight
  function stopFly() {
    if (!flying) return;
    flying.el.remove();
    hideRule(flying.from, false);
    hideRule(flying.to, false);
    flying = null;
  }
  // draw a hairline on top of rule `from` (which is hidden) until flyTo() moves it
  function liftRule(from) {
    stopFly();
    if (!from) return;
    const el = document.createElement("div");
    el.className = "rule-fly";
    el.style.width = from.w + "px";
    el.style.transform = `translate(${from.x}px, ${from.y}px)`;
    body.appendChild(el);
    hideRule(from, true);
    flying = { el, from, to: null };
  }
  function flyTo(to, my) {
    if (!flying) return;
    const { el, from } = flying;
    if (!to) { // nowhere to land: the line just fades
      done(fade(el, [{ opacity: 1 }, { opacity: 0 }], { duration: 260 }), 260).then(() => { if (my === token) stopFly(); });
      return;
    }
    flying.to = to;
    hideRule(to, true);
    el.style.width = to.w + "px";
    el.style.transform = `translate(${to.x}px, ${to.y}px)`;
    const anim = el.animate(
      [{ transform: `translate(${from.x}px, ${from.y}px) scaleX(${from.w / to.w})` },
        { transform: `translate(${to.x}px, ${to.y}px)` }],
      { duration: 620, easing: EASE });
    done(anim, 620).then(() => { if (my === token) stopFly(); });
  }

  function growRail() {
    if (narrow.matches) return;
    // a dot appears at the top of the column, the rule runs down from it, and the dot melts into it
    railDot.animate([
      { offset: 0, opacity: 0, transform: "scale(0)" },
      { offset: 0.18, opacity: 1, transform: "scale(1)" },
      { offset: 0.72, opacity: 1, transform: "scale(1)" },
      { offset: 1, opacity: 0, transform: "scale(.2)" }],
      { duration: 1000, delay: 120, easing: "ease-in-out" });
    railLine.animate([{ transform: "scaleY(0)" }, { transform: "scaleY(1)" }],
      { duration: 640, delay: 300, easing: "cubic-bezier(.5, 0, .2, 1)", fill: "backwards" });
  }
  function shrinkRail() {
    if (narrow.matches) return;
    railLine.animate([{ transform: "scaleY(1)" }, { transform: "scaleY(0)" }],
      { duration: 200, easing: EASE, fill: "forwards" });
  }
  const resetRail = () => [railLine, railDot].forEach(clearAnims);

  /* ---------- title block: a large table of contents at the top of each view ----------
     Built from the view's sidebar lists, so the contents only live in one place.  While it is in
     view the sidebar is hidden; once it scrolls away the entries shrink into the sidebar.
     The research view (#projects -> #toc-hero) and the visualizations view (#viz-nav ->
     #viz-hero) each get one; only the open view's is ever measured or moved. */
  function makeToc(view, side, article, title, heroId) {
    // tools/make_pages.py writes the block into the pages (so the first paint is already final);
    // it is only built here if a page comes without it
    let hero = $(heroId);
    if (!hero) {
      hero = document.createElement("header");
      hero.id = heroId;
      hero.innerHTML =
        '<div class="toc-inner">' +
        `<h1 class="toc-title">${title}</h1>` +
        '<p class="toc-byline"><a href="/" class="toc-home">Nishant Mishra</a></p>' +
        '<h2 class="toc-heading">Contents</h2>' +
        '<div class="toc-lists"></div>' +
        "</div>";
      const lists = hero.querySelector(".toc-lists");
      side.querySelectorAll(":scope > .nav-part, :scope > .nav-list").forEach((el) => lists.appendChild(el.cloneNode(true)));
      article.parentNode.insertBefore(hero, article);
    }
    const heroLists = hero.querySelector(".toc-lists");
    // each word of the contents' entries is its own box, so it can fly to its place in the
    // sidebar's (narrower, wrapped) lines
    heroLists.querySelectorAll(".nav-list a").forEach(splitWords);
    const links = Array.from(side.querySelectorAll('.nav-list a[href^="#"]'));
    // the hairline under "Contents": while the block docks, one line slides and shortens from the
    // contents' rule to the sidebar's (the two real borders are hidden meanwhile)
    const rule = document.createElement("div");
    rule.className = "rule-fly";
    rule.style.display = "none";
    body.appendChild(rule);
    return {
      rule,
      view, side, article, hero, heroLists, links,
      // elements that fly between the two lists: headings, part labels and every entry, in order
      sideFly: [side.querySelector(".nav-title")].concat(
        Array.from(side.querySelectorAll(":scope > .nav-part, .nav-list a"))),
      heroFly: [hero.querySelector(".toc-heading")].concat(
        Array.from(heroLists.querySelectorAll(":scope > .nav-part, .nav-list a"))),
      pin: hero.querySelector(".toc-inner"), // the part that stays on screen through the runway
      title: hero.querySelector(".toc-title"),
      byline: hero.querySelector(".toc-home"),
      sideName: side.querySelector(".home-link span"),
      avatar: side.querySelector(".home-link img"),
      pdf: hero.querySelector(".toc-pdf .cv-pdf"), // (CV) the PDF button under the byline
      anims: [], // the scroll-driven animations (see measure)
      heroLinks: Array.from(heroLists.querySelectorAll('.nav-list a[href^="#"]')),
      targets: links.map((a) => document.querySelector(a.hash)),
      geo: null,
    };
  }
  const TOCS = {}; // filled by setupView() for the views that have a contents block
  const activeToc = () => Object.values(TOCS).find((t) => body.classList.contains(t.view)) || null;

  /* The move is tied to the scroll position, not to a timer.  The block is a runway one screen
     taller than the window, and its contents stay pinned on screen (sticky, see main.css) while
     the page scrolls through it; progress p goes 0 -> 1 over that runway, so scrolling back
     reverses everything.  Over p:
       0    -> 0.4   the title flies up onto its word in the header (greyed while it waits);
       0    -> 0.38  "Nishant Mishra" flies onto the sidebar's name (the avatar fades in);
       0.14 -> 0.45  (CV) the PDF button flies onto the header's PDF icon;
       0.15 -> 1     "Contents", its rule and the entries fly into the sidebar as one block of
                     text that reflows, every word onto its own place in the sidebar's lines.
     Nothing cross-fades: each word is one box that moves and scales (its font grows or shrinks)
     until it lies exactly on its twin, which then takes its place.  On phones the pinned contents
     rise and fade while the top bar slides in.
     The moves are Web Animations driven by the page's scroll (ScrollTimeline), so the browser
     runs them in step with the scroll itself; without ScrollTimeline (or with reduced motion)
     the same animations are paused and applyDock() sets their time from the scroll. */
  const fontPx = (el) => parseFloat(getComputedStyle(el).fontSize) || 16;
  const clamp01 = (x) => Math.min(1, Math.max(0, x));
  const ENTRY_START = 0.15;
  // the name goes first, leftward to the sidebar, so the CV's PDF button (under it) can then rise
  // to the header without crossing it
  const NAME_MOVE = [0, 0.38];
  const PDF_MOVE = [0.14, 0.45]; // (CV) the PDF button's part of the runway
  const SMOOTH = "cubic-bezier(.45, 0, .55, 1)"; // close to smoothstep
  const pageTimeline = typeof ScrollTimeline === "function"
    ? new ScrollTimeline({ source: document.scrollingElement || document.documentElement }) : null;
  const tf = (dx, dy, k) => `translate(${dx.toFixed(2)}px, ${dy.toFixed(2)}px) scale(${k.toFixed(5)})`;
  // words, split after hyphens too (the sidebar may break "disk-halo" across lines); in the
  // contents each word box also holds the space after it, so an underline moves with its word
  const TOKEN = /[^\s-]+-?|-+/g;
  const TOKEN_SP = /(?:[^\s-]+-?|-+)\s*/g;
  function splitWords(a) {
    Array.from(a.childNodes).forEach((n) => {
      if (n.nodeType !== 3) return;
      const text = n.textContent, frag = document.createDocumentFragment();
      let last = 0, m;
      TOKEN_SP.lastIndex = 0;
      while ((m = TOKEN_SP.exec(text))) {
        if (m.index > last) frag.appendChild(document.createTextNode(text.slice(last, m.index)));
        const w = document.createElement("span");
        w.className = "w";
        w.textContent = m[0];
        frag.appendChild(w);
        last = m.index + m[0].length;
      }
      if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last)));
      a.replaceChild(frag, n);
    });
  }
  // the box of a text's glyphs (not of its element)
  function glyphs(node) {
    const g = document.createRange();
    g.selectNodeContents(node);
    const rs = g.getClientRects();
    return rs.length ? rs[0] : g.getBoundingClientRect();
  }
  // the glyph boxes of the same words in a plain (unsplit) entry, in order
  function wordGlyphs(a) {
    const out = [];
    const no = a.querySelector(".no");
    if (no) out.push(glyphs(no));
    const walk = document.createTreeWalker(a, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      if (no && no.contains(n)) continue;
      let m;
      TOKEN.lastIndex = 0;
      while ((m = TOKEN.exec(n.textContent))) {
        const g = document.createRange();
        g.setStart(n, m.index);
        g.setEnd(n, m.index + m[0].length);
        const rs = g.getClientRects();
        out.push(rs.length ? rs[0] : g.getBoundingClientRect());
      }
    }
    return out;
  }

  // one move, over the part [a, b] of the runway
  function addAnim(t, el, frames, a, b) {
    if (!el) return;
    const G = t.geo, start = G.y0 + a * G.runway, end = G.y0 + b * G.runway;
    const live = !!pageTimeline && !reduce.matches;
    // the motion eases (the first keyframe's easing)
    if (!frames[0].easing) frames[0].easing = SMOOTH;
    const opt = { fill: "both" };
    const anim = live
      ? el.animate(frames, Object.assign(opt, { timeline: pageTimeline, rangeStart: `${start.toFixed(1)}px`, rangeEnd: `${end.toFixed(1)}px` }))
      : el.animate(frames, Object.assign(opt, { duration: 1000 }));
    if (!live) anim.pause();
    t.anims.push({ anim, start, end, live });
  }
  // a box at rest (box: its element's box, from: its glyphs) flies until its glyphs lie on `to`,
  // scaled by k about the box's top-left corner
  function fly(t, el, box, from, to, k, a, b) {
    if (!el || !to) return;
    const dx = to.left - box.left - (from.left - box.left) * k;
    const dy = to.top - box.top - (from.top - box.top) * k;
    addAnim(t, el, [{ transform: tf(0, 0, 1) }, { transform: tf(dx, dy, k) }], a, b);
  }
  /* The contents block ("Contents", the part labels and every word of every entry) moves into
     the sidebar as one piece of text that reflows as it shrinks: the block moves and scales
     along its heading's path, and each word keeps its place in it, scaled; the layout changes
     from the contents' lines to the sidebar's (narrower, wrapped) ones once the block has shrunk
     part of the way (so the opened-up block still fits the window), the vertical part first
     (lines and entries open up together, so a word going down a line never meets the next
     entry) and the horizontal part after (so it never cuts through the words that stay).  Each
     word scales from its own size to its twin's.  The path is written out as keyframes. */
  const smoothstep = (x) => { x = clamp01(x); return x * x * (3 - 2 * x); };
  const DOWN = [0.4, 0.62], ACROSS = [0.58, 0.82]; // parts of the move for the two halves of the reflow
  function flyBlock(t, units, K, a, b) {
    units = units.filter((u) => u.to);
    if (!units.length) return;
    const A0 = units[0].from, A1 = units[0].to; // the heading: the block's anchor
    const N = 20;
    units.forEach((u) => {
      const R0 = { x: u.from.left - A0.left, y: u.from.top - A0.top };
      const R1 = { x: u.to.left - A1.left, y: u.to.top - A1.top };
      // the reflow beyond plain scaling, in the contents' own size (it scales with the block)
      const D = { x: R1.x / K - R0.x, y: R1.y / K - R0.y };
      const ox = u.from.left - u.box.left, oy = u.from.top - u.box.top; // glyphs within the box
      const frames = [];
      for (let j = 0; j <= N; j++) {
        const q = j / N, sq = smoothstep(q);
        const KK = 1 + (K - 1) * sq, kk = 1 + (u.k - 1) * sq;
        const sy = smoothstep((q - DOWN[0]) / (DOWN[1] - DOWN[0])), sx = smoothstep((q - ACROSS[0]) / (ACROSS[1] - ACROSS[0]));
        const gx = A0.left + (A1.left - A0.left) * sq + (R0.x + D.x * sx) * KK;
        const gy = A0.top + (A1.top - A0.top) * sq + (R0.y + D.y * sy) * KK;
        frames.push({ offset: q, easing: "linear", transform: tf(gx - u.box.left - ox * kk, gy - u.box.top - oy * kk, kk) });
      }
      addAnim(t, u.el, frames, a, b);
    });
  }
  // at the end of the move the twin underneath takes over (they coincide, so nothing changes)
  function handOver(t, h, s, a, b) {
    addAnim(t, h, [{ opacity: 1, easing: "step-end" }, { opacity: 0 }], a, b);
    addAnim(t, s, [{ opacity: 0, easing: "step-end" }, { opacity: 1 }], a, b);
  }

  function clearDockStyles(t) {
    t.anims.forEach((x) => x.anim.cancel());
    t.anims = [];
    t.title.style.transformOrigin = "";
    if (t.pdf) t.pdf.style.visibility = "";
    t.rule.style.display = "none";
    t.heroFly[0].style.borderBottomColor = t.sideFly[0].style.borderBottomColor = "";
  }
  function measure() {
    const t = activeToc();
    if (!t) return;
    clearDockStyles(t);
    const y = window.scrollY;
    // the runway: from the scroll at which the block's top reaches the window's top (y0) for as
    // long as the pinned part stays stuck (the block's height less the pinned part's)
    const y0 = Math.max(0, t.hero.getBoundingClientRect().top + y);
    const runway = Math.max(1, t.hero.offsetHeight - t.pin.offsetHeight);
    t.geo = { y0, runway, phone: narrow.matches, rule: null };
    if (narrow.matches) {
      addAnim(t, t.pin, [{ opacity: 1, transform: "translateY(0px)" }, { opacity: 0, transform: "translateY(-40px)" }], 0, 0.8);
      addAnim(t, t.side, [{ opacity: 0, transform: "translateY(-100%)" }, { opacity: 1, transform: "translateY(0%)" }], 0.45, 1);
      applyDock();
      return;
    }
    // every position is read before any animation is attached (they move things at once).
    // The block's: where they are while pinned; the sidebar's and the header's: on screen (fixed)
    const d = y - y0, lift = Math.max(0, d - runway) + Math.min(0, d);
    const pinned = (r) => ({ left: r.left, top: r.top + lift, width: r.width, height: r.height });
    const box = (el) => pinned(el.getBoundingClientRect());
    const navWord = navLink[t.view];
    const held = sitenav.style.transform; // (the header may be held over the home page's line mid-transition)
    sitenav.style.transform = "";
    const navG = navWord && glyphs(navWord);
    sitenav.style.transform = held;
    t.title.style.transformOrigin = "0 0";
    const title = { el: t.title, box: box(t.title), from: pinned(glyphs(t.title)), k: navWord ? fontPx(navWord) / fontPx(t.title) : 1 };
    const navPdf = sitenav.querySelector(".cv-dl");
    sitenav.style.transform = "";
    const navPdfR = t.pdf && navPdf && navPdf.querySelector("i").getBoundingClientRect();
    sitenav.style.transform = held;
    const pdf = navPdfR && {
      box: box(t.pdf), from: pinned(t.pdf.querySelector("i").getBoundingClientRect()), to: navPdfR,
      k: fontPx(navPdf.querySelector("i")) / fontPx(t.pdf.querySelector("i")), nav: navPdf,
      label: t.pdf.querySelector(".lbl"), border: getComputedStyle(t.pdf).borderTopColor,
      c0: getComputedStyle(t.pdf).color, c1: getComputedStyle(navPdf).color };
    const name = t.byline && t.sideName && {
      box: box(t.byline), from: pinned(glyphs(t.byline)), to: glyphs(t.sideName), k: fontPx(t.sideName) / fontPx(t.byline),
      c0: getComputedStyle(t.byline).color, c1: getComputedStyle(t.sideName).color };
    // the contents: heading, part labels and entries (word by word), each with its sidebar twin
    const items = t.heroFly.map((h, i) => {
      const s = t.sideFly[i];
      const a = ENTRY_START, b = 1;
      const k = fontPx(s) / fontPx(h);
      if (h.tagName !== "A") return { h, s, a, b, units: [{ el: h, box: box(h), from: pinned(glyphs(h)), to: glyphs(s), k }] };
      const els = Array.from(h.querySelectorAll(".no, .w")), to = wordGlyphs(s);
      return { h, s, a, b, units: els.map((el, j) => ({ el, box: box(el), from: pinned(glyphs(el)), to: to[j], k })) };
    });
    const ruleH = t.heroFly[0].getBoundingClientRect(), ruleS = t.sideFly[0].getBoundingClientRect();
    const heading = items[0].units[0];

    // the title: up onto its header word, which waits there in grey until it lands
    if (navG) {
      fly(t, t.title, title.box, title.from, navG, title.k, 0, 0.4);
      addAnim(t, t.title, [{ opacity: 1, easing: "step-end" }, { opacity: 0 }], 0, 0.4);
      addAnim(t, navWord, [{ opacity: 1, easing: "linear" }, { offset: 0.12, opacity: 0.35, easing: "step-end" }, { opacity: 1 }], 0, 0.4);
    }
    if (name) {
      fly(t, t.byline, name.box, name.from, name.to, name.k, ...NAME_MOVE);
      addAnim(t, t.byline, [{ color: name.c0 }, { color: name.c1 }], ...NAME_MOVE);
      handOver(t, t.byline, t.sideName, ...NAME_MOVE);
    }
    addAnim(t, t.avatar, [{ opacity: 0 }, { opacity: 1 }], 0.18, 0.38); // (in by the time the name lands beside it)
    // the CV's PDF button: up onto the PDF icon beside "CV" in the header (which waits there in
    // grey, like the title's word); its icon lands on that icon, while its label and frame, which
    // have no place there, fade as it goes
    if (pdf) {
      const [a, b] = PDF_MOVE;
      fly(t, t.pdf, pdf.box, pdf.from, pdf.to, pdf.k, a, b);
      addAnim(t, t.pdf, [{ opacity: 1, easing: "step-end" }, { opacity: 0 }], a, b);
      addAnim(t, t.pdf, [{ borderColor: pdf.border, easing: "linear" }, { offset: 0.6, borderColor: "transparent" }, { borderColor: "transparent" }], a, b);
      addAnim(t, pdf.label, [{ opacity: 1, easing: "linear" }, { offset: 0.6, opacity: 0 }, { opacity: 0 }], a, b);
      addAnim(t, t.pdf, [{ color: pdf.c0 }, { color: pdf.c1 }], a, b); // to the header icon's colour
      addAnim(t, pdf.nav, [{ opacity: 1, easing: "linear" }, { offset: 0.12, opacity: 0.35, easing: "step-end" }, { opacity: 1 }], a, b);
    }
    // (the block's own scale: its entries')
    const entry = items.find((it) => it.h.tagName === "A");
    flyBlock(t, [].concat(...items.map((it) => it.units)), entry ? entry.units[0].k : heading.k, ENTRY_START, 1);
    items.forEach(({ h, s, a, b }) => handOver(t, h, s, a, b));
    // the hairline under "Contents": one line on the heading's path, from the contents' width to
    // the sidebar's (scaleX, so the browser can run it); shown only while the heading moves
    const it0 = items[0];
    const r0 = { x: ruleH.left, y: heading.box.top + ruleH.height - 0.6 };
    const r1 = { x: ruleS.left, y: ruleS.top + ruleS.height - 0.6 };
    t.rule.style.width = ruleH.width.toFixed(1) + "px";
    // (sampled on the same curve as the block, so it stays exactly under the heading)
    const ruleFrames = [];
    for (let j = 0; j <= 20; j++) {
      const q = j / 20, sq = smoothstep(q);
      ruleFrames.push({ offset: q, easing: "linear", transform: `translate(${(r0.x + (r1.x - r0.x) * sq).toFixed(2)}px, ${(r0.y + (r1.y - r0.y) * sq).toFixed(2)}px) scaleX(${(1 + (ruleS.width / ruleH.width - 1) * sq).toFixed(5)})` });
    }
    addAnim(t, t.rule, ruleFrames, it0.a, it0.b);
    t.geo.rule = { start: y0 + it0.a * runway, end: y0 + it0.b * runway };
    applyDock();
  }
  // the scroll's other effects: the docked state, the hairline's hand-over, and (without
  // ScrollTimeline) the time of every move
  function applyDock() {
    const t = activeToc();
    if (!t) return;
    if (!t.geo) return measure();
    const G = t.geo, y = window.scrollY;
    t.anims.forEach((x) => {
      if (x.live) return;
      const q = reduce.matches ? (y >= (x.start + x.end) / 2 ? 1 : 0) : clamp01((y - x.start) / Math.max(1, x.end - x.start));
      x.anim.currentTime = q * 1000;
    });
    body.classList.toggle("toc-docked", (y - G.y0) / G.runway > 0.98);
    // (the CV's PDF button no longer takes clicks once it has landed on the header's icon)
    if (t.pdf) t.pdf.style.visibility = !G.phone && (y - G.y0) / G.runway >= PDF_MOVE[1] ? "hidden" : "";
    if (!G.rule) return;
    const moving = !reduce.matches && y > G.rule.start && y < G.rule.end;
    t.rule.style.display = moving ? "block" : "none";
    t.heroFly[0].style.borderBottomColor = t.sideFly[0].style.borderBottomColor = moving ? "transparent" : "";
  }
  function resetDock(t) {
    t.geo = null;
    clearDockStyles(t);
    body.classList.remove("toc-docked");
  }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => {
    const t = activeToc();
    if (t && t.geo) measure();
  });

  /* ---------- scrolling ---------- */
  function jump(hash, smooth) {
    if (!hash || ROOT_KEYS.includes(hash)) {
      window.scrollTo(0, 0);
      return;
    }
    const el = document.querySelector(hash);
    if (!el) return;
    const instant = !smooth || reduce.matches;
    el.scrollIntoView({ behavior: instant ? "auto" : "smooth", block: "start" });
    if (instant) { spy(); applyDock(); }
  }

  /* ---------- a word grows into a page title (and back) ----------
     Two copies make the trip: the word as it was (fading out) and as it will be (fading in).
     Several words can be in flight at once (switching views: the old title shrinks into the
     header while the clicked header word grows into the new title). */
  const WORD_CSS = ["fontFamily", "fontSize", "fontWeight", "fontStyle", "fontVariantCaps", "letterSpacing", "lineHeight", "color"];
  let flights = [];
  function visibleRect(el) {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    if (!r.width || r.bottom < 0 || r.top > window.innerHeight) return null;
    if (parseFloat(getComputedStyle(el).opacity) < 0.5) return null;
    return r;
  }
  // a word can only fly from where it is actually seen: its own opacity and every enclosing one
  // (a docked contents block keeps its words in place, faded out as a whole on phones)
  function seenRect(el) {
    const r = visibleRect(el);
    if (!r) return null;
    let o = 1;
    for (let e = el; e && e !== body; e = e.parentElement) o *= parseFloat(getComputedStyle(e).opacity);
    return o < 0.5 ? null : r;
  }
  // the box of the word itself (a heading's box can be much wider than its text, e.g. "Contents")
  function wordRect(el) {
    const range = document.createRange();
    range.selectNodeContents(el);
    const r = range.getBoundingClientRect();
    return r.width ? r : el.getBoundingClientRect();
  }
  function wordCopy(el, r, color) {
    const cs = getComputedStyle(el);
    const c = document.createElement("span");
    c.className = "word-fly";
    c.setAttribute("aria-hidden", "true");
    c.textContent = el.textContent.trim();
    WORD_CSS.forEach((k) => (c.style[k] = cs[k]));
    if (color) c.style.color = color;
    body.appendChild(c);
    const cr = c.getBoundingClientRect(); // centre the copy on the original
    c.style.left = r.left + r.width / 2 - cr.width / 2 + "px";
    c.style.top = r.top + r.height / 2 - cr.height / 2 + "px";
    return c;
  }
  // two words are set alike (so one can be scaled onto the other): same face, and letter
  // spacing in the same proportion to the size
  function sameFace(x, y) {
    const a = getComputedStyle(x), b = getComputedStyle(y);
    if (["fontFamily", "fontVariantCaps", "fontWeight", "fontStyle"].some((k) => a[k] !== b[k])) return false;
    const ls = (cs) => (parseFloat(cs.letterSpacing) || 0) / (parseFloat(cs.fontSize) || 16);
    return Math.abs(ls(a) - ls(b)) < 0.004;
  }
  // a word that stays in place hands over to its flying copy (never both drawn at full strength)
  const HAND_IN = [{ opacity: 0 }, { offset: 0.3, opacity: 0 }, { offset: 0.7, opacity: 1 }, { opacity: 1 }];
  const HAND_OUT = [{ opacity: 1 }, { offset: 0.3, opacity: 1 }, { offset: 0.7, opacity: 0 }, { opacity: 0 }];
  function endFlight(f) {
    (f.held || []).forEach((x) => x.cancel());
    [f.a, f.b].forEach((c) => c && c.remove());
    [f.from, f.to].forEach((el) => el && (el.style.visibility = ""));
    if (f.keepFrom) f.keepFrom.style.opacity = "";
    flights = flights.filter((x) => x !== f);
  }
  function stopWord() {
    flights.slice().forEach(endFlight);
  }
  // keep: the original stays in place (a header word) while its copy flies off
  function liftWord(from, keep) {
    if (!seenRect(from)) return null;
    const r = wordRect(from);
    const f = { from: keep ? null : from, keepFrom: keep ? from : null, held: [], r, a: wordCopy(from, r), b: null, to: null, px: fontPx(from) };
    if (keep) from.style.opacity = "0"; // until the copy leaves (see landWord)
    else from.style.visibility = "hidden";
    flights.push(f);
    return f;
  }
  // keep: the target stays visible (a header word) and the arriving copy settles onto it;
  // color: the colour the target will have when the copy arrives
  function landWord(f, to, my, opt) {
    if (!f) return;
    const o = opt || {};
    const end = () => { if (my === token) endFlight(f); };
    const t = visibleRect(to) && wordRect(to);
    if (!t) {
      if (f.keepFrom) f.keepFrom.style.opacity = "";
      done(fade(f.a, [{ opacity: 1 }, { opacity: 0 }], { duration: 260 }), 260).then(end);
      return;
    }
    const { a, r } = f;
    if (!o.keep) { to.style.visibility = "hidden"; f.to = to; }
    const dx = t.left + t.width / 2 - (r.left + r.width / 2);
    const dy = t.top + t.height / 2 - (r.top + r.height / 2);
    const k = fontPx(to) / f.px;
    const opts = { duration: 620, easing: EASE, fill: "forwards" };
    if (sameFace(a, to)) {
      // one copy: it moves, grows or shrinks and takes the target's colour until it lies exactly
      // on the target, which then takes its place.  A header word it leaves or lands on waits
      // there in grey.
      // (a word left behind dims as its copy leaves and comes back as the copy settles far away;
      // a word landed on dims as the copy comes and is covered by it at the end)
      if (f.keepFrom) {
        f.held.push(f.keepFrom.animate([{ opacity: 0 }, { offset: 0.25, opacity: 0.35 }, { offset: 0.7, opacity: 0.35 }, { opacity: 1 }], opts));
        f.keepFrom.style.opacity = "";
      }
      if (o.keep) f.held.push(to.animate([{ opacity: 1 }, { offset: 0.3, opacity: 0.35 }, { opacity: 0.35 }], opts));
      const c1 = o.color || getComputedStyle(to).color;
      done(a.animate([{ transform: "none", color: getComputedStyle(a).color },
        { transform: `translate(${dx}px, ${dy}px) scale(${k})`, color: c1 }], opts), 620).then(end);
      return;
    }
    const b = wordCopy(to, t, o.color);
    f.b = b;
    if (f.keepFrom) { f.held.push(f.keepFrom.animate(HAND_IN, opts)); f.keepFrom.style.opacity = ""; }
    if (o.keep) f.held.push(to.animate(HAND_OUT, opts));
    a.animate([{ transform: "none", opacity: 1 }, { offset: 0.3, opacity: 1 }, { offset: 0.7, opacity: 0 },
      { transform: `translate(${dx}px, ${dy}px) scale(${k})`, opacity: 0 }], opts);
    done(b.animate([{ transform: `translate(${-dx}px, ${-dy}px) scale(${1 / k})`, opacity: 0 }, { offset: 0.3, opacity: 0 },
      { offset: 0.7, opacity: 1 }, { transform: "none", opacity: 1 }], opts), 620).then(end);
  }

  /* ---------- the site header: the home page's link line, shrunk into the top-left corner ----------
     It is set like that line (small caps, em-based spacing), so a translate + scale lays it
     exactly over the line.  Entering a view, the line lifts off and shrinks into the corner as
     the header ("Home ·" fades in ahead of it); leaving, the header grows back into the line. */
  const sitenav = document.getElementById("sitenav");
  const navLink = {};
  sitenav.querySelectorAll("a[data-view]").forEach((a) => (navLink[a.dataset.view] = a));
  const navLead = [navLink.home, navLink.home.nextElementSibling]; // "Home ·" is not on the home line
  const moreLine = content.querySelector(".more");
  const homeWord = document.getElementById("to-research");
  const linkColor = () => getComputedStyle(body).getPropertyValue("--link").trim() || null;
  function markNav(name) {
    Object.keys(navLink).forEach((k) => {
      if (k === name) navLink[k].setAttribute("aria-current", "page");
      else navLink[k].removeAttribute("aria-current");
    });
  }
  // the transform that lays the header (at rest, displayed) exactly over the home page's link line
  function onLine() {
    const h = visibleRect(homeWord);
    const n = navLink.research.getBoundingClientRect();
    const box = sitenav.getBoundingClientRect();
    if (!h || !n.width) return null;
    const k = fontPx(homeWord) / fontPx(navLink.research);
    const tx = h.left - box.left - k * (n.left - box.left);
    const ty = h.top + h.height / 2 - box.top - k * (n.top + n.height / 2 - box.top);
    return `translate(${tx}px, ${ty}px) scale(${k})`;
  }
  function resetNav() {
    [sitenav, ...sitenav.children].forEach((el) => {
      clearAnims(el);
      el.style.transform = "";
      el.style.opacity = "";
    });
    body.classList.remove("nav-live");
    if (moreLine) moreLine.style.visibility = "";
  }
  // move the header between the line (`line`, from onLine()) and its corner
  function flyNav(line, toCorner, my) {
    const opts = { duration: 620, easing: EASE, fill: "both" };
    const frames = [{ transform: line }, { transform: "none" }];
    const lead = [{ opacity: 0 }, { offset: 0.45, opacity: 0 }, { opacity: 1 }];
    const anim = sitenav.animate(toCorner ? frames : frames.reverse(), opts);
    navLead.forEach((el) => el.animate(toCorner ? lead : [{ opacity: 1 }, { offset: 0.55, opacity: 0 }, { opacity: 0 }], opts));
    return done(anim, 620).then(() => my === token);
  }

  /* ---------- views: the home page, research (#research, #p-...), visualizations (#visualizations, #v-...)
     and software (#software, #s-...) ---------- */
  let vizVideos = []; // set when the visualizations view is set up
  const schemeDark = window.matchMedia("(prefers-color-scheme: dark)");
  const playVideo = (v) => { const p = v.play(); if (p) p.catch(() => {}); };
  /* Each video's <source>s are listed dark-first, each with a media query.  Browsers read them
     only once, so the first one that matches now is set as the video's src, and again when the
     colour scheme changes (keeping the playback position and play state). */
  function pickVideo(v) {
    const light = v.dataset.posterLight || (v.dataset.posterLight = v.getAttribute("poster"));
    v.poster = schemeDark.matches ? v.dataset.posterDark : light;
    const src = Array.from(v.querySelectorAll("source"))
      .find((x) => !x.media || window.matchMedia(x.media).matches);
    if (!src || v.getAttribute("src") === src.getAttribute("src")) return;
    const t = v.currentTime, playing = v.getAttribute("src") ? !v.paused : false;
    v.src = src.getAttribute("src");
    v.addEventListener("loadedmetadata", () => {
      if (t) v.currentTime = t;
    }, { once: true });
    if (playing && body.classList.contains("viz")) playVideo(v);
  }
  schemeDark.addEventListener("change", () => { if (body.classList.contains("viz")) vizVideos.forEach((v) => pickVideo(v)); });
  /* Only videos on screen play, so two 4K videos never decode at once. */
  const vizIO = "IntersectionObserver" in window && new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (e.isIntersecting && body.classList.contains("viz")) playVideo(e.target);
      else e.target.pause();
    });
  }, { threshold: 0.35 });
  /* addresses: each view's own path, and its key inside this script */
  const ROUTE = { research: "/research/", viz: "/visualizations/", sw: "/software/", cv: "/cv/" };
  const ROOT = { research: "#research", viz: "#visualizations", sw: "#software", cv: "#cv" };
  const ROOT_KEYS = Object.values(ROOT);
  const VIEW_EL = { research: "article", viz: "viz", sw: "sw", cv: "cv" }; // each view's main element
  // the browser-tab title of each address (the same titles tools/make_pages.py writes into the pages)
  const TITLE = { home: "Nishant Mishra | Astronomy, University of Michigan", research: "Research | Nishant Mishra",
    viz: "Visualizations | Nishant Mishra", sw: "Software | Nishant Mishra", cv: "CV | Nishant Mishra" };
  const isViz = (h) => h === "#visualizations" || /^#v-/.test(h);
  const isSw = (h) => h === "#software" || /^#s-/.test(h);
  const isCv = (h) => h === "#cv" || /^#c-/.test(h);
  const viewOfKey = (h) => (!h ? null : isViz(h) ? "viz" : isSw(h) ? "sw" : isCv(h) ? "cv" : isResearch(h) ? "research" : null);
  const VIEWS = {}; // filled by setupView() as each view is mounted
  // a view can be opened here if it is on this page, as content or as a template
  const available = (name) => !!name && !!(VIEWS[name] || $(VIEW_EL[name]) || document.querySelector(`template[data-view="${name}"]`));
  const viewOf = (h) => { const n = viewOfKey(h); return available(n) ? n : null; };
  const urlFor = (key) => { const n = viewOfKey(key); return n ? ROUTE[n] + (key === ROOT[n] ? "" : key) : "/"; };
  function routeFromLocation() {
    const path = location.pathname.replace(/index\.html$/, "");
    const h = location.hash;
    const n = Object.keys(ROUTE).find((k) => path.endsWith(ROUTE[k]));
    if (n) return h && viewOfKey(h) === n ? h : ROOT[n];
    if (h && viewOfKey(h)) { // an old link (/#research, /#p-dla): move to the real address
      history.replaceState(history.state, "", urlFor(h));
      return h;
    }
    return null;
  }

  /* mounting: a view that came as a template is put in place the first time it is opened, and
     every view is set up once (contents block, figures, toggles, paper marks, videos) */
  const ready = {};
  function mountView(name) {
    const t = document.querySelector(`template[data-view="${name}"]`);
    if (t) t.replaceWith(t.content.cloneNode(true));
    if (!ready[name]) {
      ready[name] = true;
      setupView(name);
    }
  }
  function watchToc(t) {
    t.side.addEventListener("click", jumpLink);
    t.hero.addEventListener("click", jumpLink);
  }
  function tocView(t, link, rootKey, extra) {
    return Object.assign({
      link,
      title: t.hero.querySelector(".toc-title"),
      rule: () => contentsRule(t),
      parts: () => [t.side, t.hero, t.article],
      // everything but the title, which arrives as the clicked word
      fadeIn: () => [...t.hero.querySelectorAll(".toc-inner > :not(.toc-title)"), t.article],
      shown(hash) {
        if (hash && hash !== rootKey) jump(hash, false);
        spy();
        measure();
      },
      hidden: () => resetDock(t),
    }, extra || {});
  }
  function setupView(name) {
    if (name === "research") {
      const nav = $("projects"), main = $("article");
      if (!nav || !main) return;
      const t = TOCS.research = makeToc("research", nav, main, "Research", "toc-hero");
      watchToc(t);
      initFigures(main);
      initRefs(main);
      initMeta(main);
      VIEWS.research = tocView(t, $("to-research"), "#research");
    } else if (name === "viz") {
      const side = $("viz-nav"), viz = $("viz");
      if (!side || !viz) return;
      const t = TOCS.viz = makeToc("viz", side, viz, "Visualizations", "viz-hero");
      watchToc(t);
      vizVideos = Array.from(viz.querySelectorAll("video"));
      const base = tocView(t, $("to-viz"), "#visualizations");
      VIEWS.viz = Object.assign(base, {
        shown(hash) {
          if (hash && hash !== "#visualizations") jump(hash, false);
          spy();
          measure();
          vizVideos.forEach((v, i) => {
            v.preload = i === 0 ? "auto" : "metadata";
            pickVideo(v);
            if (vizIO) vizIO.observe(v);
            else if (i === 0) playVideo(v);
          });
        },
        hidden() {
          resetDock(t);
          vizVideos.forEach((v) => {
            v.pause();
            if (vizIO) vizIO.unobserve(v); // re-observing on the next visit fires a fresh callback
          });
        },
      });
    } else if (name === "sw") {
      const sw = $("sw");
      if (!sw) return;
      VIEWS.sw = { // short page: no contents block or sidebar
        link: $("to-sw"),
        title: sw.querySelector(".toc-title"),
        // the travelling hairline lands on the rule under the first package's name
        rule: () => ruleAt(sw.querySelector(".sw-head .toc-heading"), "bottom"),
        parts: () => [sw],
        fadeIn: () => [sw.querySelector(".toc-byline"), ...Array.from(sw.children).filter((el) => el.tagName !== "HEADER")],
        shown(hash) {
          if (hash && hash !== "#software") jump(hash, false);
        },
        hidden() {},
      };
    } else if (name === "cv") {
      const side = $("cv-nav"), cv = $("cv");
      if (!side || !cv) return;
      const t = TOCS.cv = makeToc("cv", side, cv, "CV", "cv-hero");
      watchToc(t);
      VIEWS.cv = tocView(t, $("to-cv"), "#cv");
    }
  }
  const current = () => Object.keys(VIEWS).find((k) => body.classList.contains(k)) || null;
  function show(name, hash) {
    document.title = TITLE[name] || document.title;
    body.classList.add("away", name);
    markNav(name);
    window.scrollTo(0, 0);
    VIEWS[name].shown(hash);
  }
  function hide(name) {
    document.title = TITLE.home;
    body.classList.remove("away", name);
    VIEWS[name].hidden();
  }
  // the new view's text fades in; the byline waits until the title has passed through it.
  // skip: elements that arrive as flying words instead (and anything that holds them)
  function fadeInView(v, skip) {
    const away = (skip || []).filter(Boolean);
    v.fadeIn().filter((el) => el && !away.some((s) => el === s || el.contains(s)))
      .forEach((el, i) => fade(el, [{ opacity: 0 }, { opacity: 1 }], el.classList.contains("toc-byline")
        ? { duration: 380, delay: 560, fill: "backwards" }
        : { duration: 520, delay: 160 + Math.min(i, 3) * 40, fill: "backwards" }));
  }
  /* words every view has, which travel from one view to the next instead of fading: the
     "Nishant Mishra" byline under each title (the home page's name) and the "Contents" heading
     (the contents block's, or the sidebar's once it has docked) */
  const homeName = content.querySelector(".home-name");
  function bylineOf(name) {
    const t = TOCS[name];
    // once the contents have docked, the name sits in the sidebar
    if (t) return body.classList.contains("toc-docked") && !narrow.matches && body.classList.contains(name) ? t.sideName : t.byline;
    const el = name && $(VIEW_EL[name]);
    return el ? el.querySelector(".toc-byline .toc-home") : null;
  }
  function contentsOf(name) {
    const t = TOCS[name];
    if (!t) return null;
    return body.classList.contains("toc-docked") && !narrow.matches ? t.side.querySelector(".nav-title") : t.hero.querySelector(".toc-heading");
  }

  async function enter(animate, hash) {
    const name = viewOf(hash);
    if (!name) return;
    mountView(name);
    if (!VIEWS[name]) return;
    const my = ++token;
    const cur = current();
    if (cur === name) {
      jump(hash, animate);
      return;
    }
    const v = VIEWS[name];
    if (!animate || reduce.matches) {
      stopFly();
      stopWord();
      resetRail();
      resetNav();
      if (cur) {
        VIEWS[cur].parts().forEach(clearAnims);
        body.classList.remove(cur);
        VIEWS[cur].hidden();
      }
      show(name, hash);
      return;
    }
    if (cur) { // research <-> visualizations: the old title shrinks into its header word while the
      // clicked header word grows into the new title, and the contents' rule moves across
      stopWord();
      resetNav();
      applyDock(); // the docking state of this very scroll position (it is otherwise set on the next frame)
      const oldTitle = liftWord(VIEWS[cur].title);
      const newTitle = liftWord(navLink[name], true);
      const byline = liftWord(bylineOf(cur));
      const heading = liftWord(contentsOf(cur));
      liftRule(VIEWS[cur].rule());
      await Promise.all(VIEWS[cur].parts().map((el) => done(fade(el, [{ opacity: 1 }, { opacity: 0 }], { duration: 200 }), 200)));
      if (my !== token) return;
      VIEWS[cur].parts().forEach(clearAnims);
      body.classList.remove(cur);
      VIEWS[cur].hidden();
      show(name, hash);
      const toByline = byline && bylineOf(name), toHeading = heading && contentsOf(name);
      fadeInView(v, [toByline, toHeading]);
      flyTo(v.rule(), my);
      landWord(oldTitle, navLink[cur], my, { keep: true, color: linkColor() });
      landWord(newTitle, v.title, my);
      landWord(byline, toByline, my);
      landWord(heading, toHeading, my); // fades away if the new view has no contents block
      return;
    }
    // from the home page: the clicked word grows into the title, the link line shrinks into the header
    stopWord();
    resetNav();
    const first = rects();
    body.classList.add("nav-live");
    const line = onLine();
    if (line) { // hold the header over the line (without "Home ·" and the clicked word, which is lifted)
      sitenav.style.transform = line;
      navLead.forEach((el) => (el.style.opacity = "0"));
      navLink[name].style.opacity = "0";
      moreLine.style.visibility = "hidden";
    } else body.classList.remove("nav-live");
    liftRule(homeRule());
    const word = liftWord(v.link);
    const byline = liftWord(homeName); // the home page's name becomes the byline
    await done(fade(content, [{ opacity: 1 }, { opacity: 0, transform: "translateY(-10px)" }], { duration: 220 }), 220);
    if (my !== token) return;
    show(name, hash);
    clearAnims(content);
    flipIcons(first);
    resetRail();
    growRail();
    const toByline = byline && bylineOf(name);
    fadeInView(v, [toByline]);
    flyTo(v.rule(), my);
    landWord(word, v.title, my);
    landWord(byline, toByline, my);
    if (!line) {
      fade(sitenav, [{ opacity: 0 }, { opacity: 1 }], { duration: 520, delay: 160, fill: "backwards" });
      return;
    }
    sitenav.style.transform = "";
    navLead.forEach((el) => (el.style.opacity = ""));
    navLink[name].style.opacity = "";
    if (word) navLink[name].animate(HAND_IN, { duration: 620, easing: EASE, fill: "both" });
    if (await flyNav(line, true, my)) resetNav();
  }

  async function leave(animate) {
    const cur = current();
    if (!cur) return;
    const my = ++token;
    const v = VIEWS[cur];
    if (!animate || reduce.matches) {
      stopFly();
      stopWord();
      resetRail();
      resetNav();
      hide(cur);
      window.scrollTo(0, 0);
      return;
    }
    stopWord();
    resetNav();
    applyDock();
    const first = rects();
    const navShown = !!visibleRect(sitenav);
    liftRule(v.rule());
    const word = liftWord(v.title);
    const byline = liftWord(bylineOf(cur)); // the byline grows back into the home page's name
    shrinkRail();
    const parts = navShown ? v.parts() : v.parts().concat(sitenav);
    await Promise.all(parts.map((el) => done(fade(el, [{ opacity: 1 }, { opacity: 0 }], { duration: 200 }), 200)));
    if (my !== token) return;
    if (navShown) body.classList.add("nav-live"); // keep the header up while the home page appears
    hide(cur);
    resetRail();
    parts.forEach(clearAnims);
    window.scrollTo(0, 0);
    const line = navShown ? onLine() : null;
    if (line) {
      moreLine.style.visibility = "hidden";
      markNav(null);
    } else body.classList.remove("nav-live");
    flipIcons(first);
    flyTo(homeRule(), my);
    landWord(word, v.link, my);
    landWord(byline, homeName, my);
    if (line && word && word.b) navLink[cur].animate(HAND_OUT, { duration: 620, easing: EASE, fill: "both" });
    fade(content, [{ opacity: 0, transform: "translateY(10px)" }, { opacity: 1, transform: "none" }],
      { duration: 440, delay: 140, fill: "backwards" });
    if (line && await flyNav(line, false, my)) resetNav();
  }

  /* ---------- routing ---------- */
  function openView(hash) {
    return (e) => {
      e.preventDefault();
      history.pushState({ fromHome: true }, "", urlFor(hash));
      enter(true, hash);
    };
  }
  [["to-research", "#research"], ["to-viz", "#visualizations"], ["to-sw", "#software"], ["to-cv", "#cv"]].forEach(([id, key]) => {
    const a = $(id);
    if (a && available(viewOfKey(key))) a.addEventListener("click", openView(key));
  });
  function goHome(e) {
    e.preventDefault();
    history.pushState(null, "", "/");
    leave(true);
  }
  // home links live in views that may be mounted later, so listen on the document
  document.addEventListener("click", (e) => {
    if (e.target.closest(".home-link, .toc-home")) goHome(e);
  });
  sitenav.addEventListener("click", (e) => {
    const a = e.target.closest("a[data-view]");
    if (!a) return;
    e.preventDefault();
    if (a.hasAttribute("aria-current")) { // this page: back to its top
      window.scrollTo({ top: 0, behavior: reduce.matches ? "auto" : "smooth" });
      return;
    }
    if (a.dataset.view === "home") {
      // undo the step from the home page if that is where we came from (keeps the history tidy)
      if (history.state && history.state.fromHome) history.back();
      else goHome(e);
      return;
    }
    const key = ROOT[a.dataset.view];
    if (!available(a.dataset.view)) { location.href = a.href; return; }
    history.pushState({ fromHome: false }, "", urlFor(key));
    enter(true, key);
  });
  function jumpLink(e) {
    const a = e.target.closest('a[href^="#p-"], a[href^="#v-"], a[href^="#s-"], a[href^="#c-"]');
    if (!a) return;
    e.preventDefault();
    history.replaceState(null, "", urlFor(a.hash));
    jump(a.hash, true);
  }
  // a link in one view's text to a place in the other view (e.g. research -> an animation)
  document.addEventListener("click", (e) => {
    const a = e.target.closest('a[href*="#p-"], a[href*="#v-"], a[href*="#s-"], a[href*="#c-"]');
    if (!a || e.defaultPrevented || a.origin !== location.origin) return;
    const name = viewOf(a.hash);
    if (!name || name === current()) return;
    e.preventDefault();
    history.pushState({ fromHome: false }, "", urlFor(a.hash));
    enter(true, a.hash);
  });
  window.addEventListener("popstate", () => {
    const key = routeFromLocation();
    if (key && viewOf(key)) enter(true, key);
    else leave(true);
  });

  /* ---------- scroll-spy: mark the project (or visualization) in view ---------- */
  let ticking = false;
  function spy() {
    ticking = false;
    const toc = activeToc();
    if (!toc) return;
    const { links, heroLinks, targets } = toc, nav = toc.side;
    const line = window.innerHeight * 0.3;
    let cur = -1;
    targets.forEach((t, i) => {
      if (t && t.getBoundingClientRect().top <= line) cur = i;
    });
    // (nothing is marked until the first section reaches the line)
    // a sub-section counts only while its own top is above the line; otherwise its parent wins
    [links, heroLinks].forEach((list) => {
      list.forEach((x) => {
        x.removeAttribute("aria-current");
        x.classList.remove("in-path");
      });
      const a = list[cur];
      if (!a) return;
      a.setAttribute("aria-current", "true");
      const sub = a.closest("ol ol");
      if (sub) sub.closest("li").querySelector(":scope > a").classList.add("in-path");
    });
    const a = links[cur];
    const parent = a && a.closest("ol ol") && a.closest("ol ol").closest("li");
    if (narrow.matches && nav.scrollWidth > nav.clientWidth + 1) {
      if (!a) { nav.scrollTo({ left: 0, behavior: "smooth" }); return; }
      const target = (parent ? parent.querySelector(":scope > a") : a);
      // (the bar stays at its start, avatar in full, while the entry fits on the first screen)
      const fits = target.offsetLeft + target.offsetWidth <= nav.clientWidth - 8;
      nav.scrollTo({ left: fits ? 0 : Math.max(0, target.offsetLeft - 60), behavior: "smooth" });
    }
  }
  window.addEventListener("scroll", () => {
    if (!ticking) {
      ticking = true;
      requestAnimationFrame(() => { spy(); applyDock(); });
    }
  }, { passive: true });
  window.addEventListener("resize", () => { spy(); measure(); });

  /* ---------- figures ----------
     Each <figure class="slides"> holds .slide blocks (picture + caption).  The script moves
     the pictures into one frame of fixed aspect ratio (the widest slide's, kept between
     ASPECT_MIN and ASPECT_MAX), so flipping never moves the controls or the caption; taller
     slides are letterboxed inside the frame instead of stretching the column.  Figures are
     numbered down the page like a paper, and a click opens the full-screen viewer. */
  const darkMQ = window.matchMedia("(prefers-color-scheme: dark)");
  const ASPECT_MIN = 1.0, ASPECT_MAX = 1.6;
  const allFigs = []; // every slide on the page, in reading order

  function initFigures(root) {
  root.querySelectorAll("figure.slides").forEach((fig) => {
    const slides = Array.from(fig.querySelectorAll(":scope > .slide"));
    if (!slides.length) return;
    const frame = document.createElement("div");
    frame.className = "frame";
    frame.title = "Click to enlarge";
    const zoom = document.createElement("button");
    zoom.type = "button";
    zoom.className = "zoom-btn";
    zoom.setAttribute("aria-label", "Enlarge figure");
    // the "+" is drawn in CSS (two bars), so it sits exactly in the middle of the square
    frame.appendChild(zoom); // a click on it bubbles to the frame, which opens the viewer
    const caps = document.createElement("div");
    caps.className = "caps";
    const items = slides.map((s) => {
      const it = {
        pic: s.querySelector("picture"),
        img: s.querySelector("img"),
        cap: s.querySelector(".cap"),
      };
      it.aspect = (+it.img.getAttribute("width") || 4) / (+it.img.getAttribute("height") || 3);
      frame.appendChild(it.pic);
      caps.appendChild(it.cap);
      s.remove();
      return it;
    });
    const widest = Math.max(...items.map((it) => it.aspect));
    frame.style.aspectRatio = String(Math.min(ASPECT_MAX, Math.max(ASPECT_MIN, widest)));
    fig.appendChild(frame);

    // under the frame: a dot per slide; the arrows and the "1 / 3" count appear on hover
    let count = null, dots = [];
    if (items.length > 1) {
      const tools = document.createElement("div");
      tools.className = "fig-tools";
      tools.innerHTML =
        '<span class="fig-nav">' +
        '<button class="fig-arrow" type="button" aria-label="Previous figure">&lsaquo;</button>' +
        '<span class="fig-dots"></span>' +
        '<button class="fig-arrow" type="button" aria-label="Next figure">&rsaquo;</button>' +
        '<span class="count" aria-hidden="true"></span></span>';
      fig.appendChild(tools);
      const [prev, dotRow, next, cnt] = tools.firstChild.children;
      count = cnt;
      dots = items.map((_, j) => {
        const d = document.createElement("button");
        d.type = "button";
        d.className = "fig-dot";
        d.setAttribute("aria-label", `Slide ${j + 1} of ${items.length}`);
        d.addEventListener("click", () => show(j));
        dotRow.appendChild(d);
        return d;
      });
      prev.addEventListener("click", () => show(i - 1));
      next.addEventListener("click", () => show(i + 1));
    }
    fig.appendChild(caps);
    fig.tabIndex = 0;
    // beside the text only "Figure N · enlarge" shows; the caption itself is read in the viewer
    const label = document.createElement("button");
    label.type = "button";
    label.className = "fig-label";
    label.addEventListener("click", () => openViewer(items[i].global));
    fig.insertBefore(label, caps);

    let i = 0;
    function show(k, animate = true) {
      i = (k + items.length) % items.length;
      items.forEach((it, j) => {
        it.pic.classList.toggle("off", j !== i);
        it.cap.classList.toggle("off", j !== i);
        it.pic.setAttribute("aria-hidden", String(j !== i));
      });
      if (items[i].global !== undefined) {
        label.innerHTML = `Figure ${items[i].global + 1}<span class="sep" aria-hidden="true">·</span>enlarge`;
        label.setAttribute("aria-label", `Enlarge figure ${items[i].global + 1} and read its caption`);
      }
      if (count) count.textContent = `${i + 1} / ${items.length}`;
      dots.forEach((d, j) => (j === i ? d.setAttribute("aria-current", "true") : d.removeAttribute("aria-current")));
      if (animate && !reduce.matches) {
        items[i].pic.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: EASE });
      }
    }
    items.forEach((it, j) => {
      it.global = allFigs.length;
      it.select = () => show(j, false);
      allFigs.push(it);
      const b = it.cap.querySelector(".fignum");
      if (b) b.textContent = `Figure ${it.global + 1}.`;
    });

    let swiped = false; // a swipe also fires a click; don't open the viewer for it
    frame.addEventListener("click", () => {
      if (swiped) { swiped = false; return; }
      openViewer(items[i].global);
    });
    fig.addEventListener("keydown", (e) => {
      if (e.target !== fig) return;
      if (e.key === "ArrowLeft") { show(i - 1); e.preventDefault(); }
      if (e.key === "ArrowRight") { show(i + 1); e.preventDefault(); }
      if (e.key === "Enter" || e.key === " ") { openViewer(items[i].global); e.preventDefault(); }
    });
    let x0 = null;
    frame.addEventListener("pointerdown", (e) => { if (e.pointerType !== "mouse") x0 = e.clientX; });
    frame.addEventListener("pointerup", (e) => {
      if (x0 === null) return;
      const dx = e.clientX - x0;
      x0 = null;
      if (Math.abs(dx) > 40) { show(i + (dx < 0 ? 1 : -1)); swiped = true; }
    });
    show(0, false);
  });
  }

  /* ---------- collaborators, papers, talks: a row of toggles, one panel open at a time ----------
     Built from each project's .meta as written in the HTML (without JS the lists simply show in
     full).  "Related" papers go inside the Papers panel. */
  // first-author papers stand out in the lists (tools/make_refs.py writes them starting "Mishra, N.")
  function initRefs(root) {
  root.querySelectorAll("ul.refs > li").forEach((li) => {
    if (/^\s*Mishra,\s*N\./.test(li.textContent)) {
      li.classList.add("first-author");
      li.title = "First-author paper";
    }
  });
  }
  let metaN = 0;
  function initMeta(root) {
  root.querySelectorAll(".project > .meta, .sub > .meta").forEach((meta) => {
    const groups = [];
    Array.from(meta.children).forEach((el) => {
      const heading = el.matches("p.label");
      const inline = !heading && el.matches("p") && el.querySelector(":scope > .label");
      if (heading && el.textContent.trim() === "Related" && groups.length) {
        groups[groups.length - 1].nodes.push(el); // a sub-heading inside Papers
      } else if (heading) {
        groups.push({ label: el.textContent.trim(), nodes: [] });
      } else if (inline) {
        groups.push({ label: inline.textContent.trim(), nodes: [el] });
        inline.remove();
      } else if (groups.length) {
        groups[groups.length - 1].nodes.push(el);
      }
    });
    if (!groups.length) return;
    const bar = document.createElement("div");
    bar.className = "meta-bar";
    const box = document.createElement("div");
    box.className = "meta-body";
    let open = null;
    const tabs = groups.map((g) => {
      const panel = document.createElement("div");
      panel.className = "meta-panel";
      panel.id = `meta-${++metaN}`;
      panel.hidden = true;
      g.nodes.forEach((n) => panel.appendChild(n));
      const b = document.createElement("button");
      b.type = "button";
      b.className = "meta-toggle";
      b.setAttribute("aria-expanded", "false");
      b.setAttribute("aria-controls", panel.id);
      b.append(g.label);
      const chev = document.createElement("span");
      chev.className = "chev";
      chev.setAttribute("aria-hidden", "true");
      b.appendChild(chev);
      bar.appendChild(b);
      box.appendChild(panel);
      const t = { b, panel };
      b.addEventListener("click", () => toggle(t));
      return t;
    });
    meta.replaceChildren(bar, box);
    meta.classList.add("folded");

    // the box changes height smoothly; the new panel fades in, a closing one fades out
    let seq = 0;
    function toggle(t) {
      const my = ++seq;
      const prev = open;
      const h0 = box.offsetHeight;
      clearAnims(box);
      tabs.forEach((x) => clearAnims(x.panel));
      open = prev === t ? null : t;
      tabs.forEach((x) => {
        x.b.setAttribute("aria-expanded", String(x === open));
        x.panel.hidden = x !== open;
      });
      const closing = !open && prev;
      if (closing) prev.panel.hidden = false; // keep it up while it folds away
      const h1 = open ? box.scrollHeight : 0;
      const settle = () => {
        if (my !== seq) return;
        if (closing) { prev.panel.hidden = true; clearAnims(prev.panel); }
        box.style.overflow = "";
        measure();
      };
      if (reduce.matches) { settle(); return; }
      box.style.overflow = "hidden";
      const anim = box.animate([{ height: h0 + "px" }, { height: h1 + "px" }],
        { duration: open ? 300 : 240, easing: EASE, fill: "forwards" });
      if (open) fade(open.panel, [{ opacity: 0, transform: "translateY(-4px)" }, { opacity: 1, transform: "none" }],
        { duration: 220, delay: prev ? 60 : 90, fill: "backwards" });
      else fade(prev.panel, [{ opacity: 1 }, { opacity: 0 }], { duration: 180, fill: "forwards" });
      done(anim, 300).then(() => {
        if (my !== seq) return;
        settle();
        clearAnims(box); // back to its natural height (the same, now that the layout has settled)
      });
    }
  });
  }

  /* ---------- full-screen viewer: every figure on the page, on black ---------- */
  const viewer = document.createElement("div");
  viewer.id = "lightbox";
  viewer.hidden = true;
  viewer.setAttribute("role", "dialog");
  viewer.setAttribute("aria-modal", "true");
  viewer.setAttribute("aria-label", "Figure viewer");
  viewer.innerHTML =
    '<button class="lb-min" type="button" aria-label="Close the figure viewer" title="Close"></button>' +
    '<div class="lb-stage"><img alt="" /></div>' +
    '<div class="lb-bar">' +
    '<button class="btn" type="button" data-go="-1" aria-label="Previous figure">&lsaquo; prev</button>' +
    '<span class="lb-count" aria-live="polite"></span>' +
    '<button class="btn" type="button" data-go="1" aria-label="Next figure">next &rsaquo;</button>' +
    "</div>" +
    '<div class="lb-cap"></div>';
  document.body.appendChild(viewer);
  const vStage = viewer.querySelector(".lb-stage");
  const vImg = viewer.querySelector(".lb-stage img");
  const vCount = viewer.querySelector(".lb-count");
  const vCap = viewer.querySelector(".lb-cap");
  const vClose = viewer.querySelector(".lb-min");
  let cur = 0, lastFocus = null, vSwiped = false;
  let zoomed = false, dragged = false;

  /* second zoom level: 2x the fitted size (at most the PNG's own resolution), keeping the
     clicked point under the cursor; scroll or drag to pan; click or "−" to go back to fit */
  function zoomIn(cx, cy) {
    const r = vImg.getBoundingClientRect();
    if (!r.width) return;
    const fx = (cx - r.left) / r.width, fy = (cy - r.top) / r.height;
    const w = Math.min(r.width * 2, vImg.naturalWidth || r.width * 2);
    if (w <= r.width * 1.05) return; // nothing more to show
    zoomed = true;
    vStage.classList.add("zoomed");
    vImg.style.width = w + "px";
    const r2 = vImg.getBoundingClientRect();
    vStage.scrollLeft = r2.left - vStage.getBoundingClientRect().left + vStage.scrollLeft + fx * r2.width - (cx - vStage.getBoundingClientRect().left);
    vStage.scrollTop = r2.top - vStage.getBoundingClientRect().top + vStage.scrollTop + fy * r2.height - (cy - vStage.getBoundingClientRect().top);
  }
  function zoomOut() {
    zoomed = false;
    vStage.classList.remove("zoomed");
    vImg.style.width = "";
    vStage.scrollLeft = vStage.scrollTop = 0;
  }

  function srcFor(it) {
    const dark = it.pic.querySelector('source[media*="dark"]');
    return darkMQ.matches && dark ? dark.getAttribute("srcset") : it.img.getAttribute("src");
  }
  function viewShow(k, animate = true) {
    cur = (k + allFigs.length) % allFigs.length;
    zoomOut();
    const it = allFigs[cur];
    vImg.src = srcFor(it);
    vImg.alt = it.img.alt;
    vCap.innerHTML = it.cap.innerHTML;
    vCap.scrollTop = 0;
    vCount.textContent = `${cur + 1} / ${allFigs.length}`;
    if (animate && !reduce.matches) vImg.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: EASE });
  }
  function openViewer(k) {
    if (!allFigs.length) return;
    lastFocus = document.activeElement;
    viewShow(k, false);
    viewer.hidden = false;
    document.documentElement.classList.add("lb-open");
    if (!reduce.matches) viewer.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: EASE });
    vClose.focus();
  }
  function closeViewer() {
    if (viewer.hidden) return;
    viewer.hidden = true;
    zoomOut();
    document.documentElement.classList.remove("lb-open");
    allFigs[cur].select(); // leave the page's slideshow on the figure last viewed
    if (lastFocus) lastFocus.focus();
  }
  viewer.addEventListener("click", (e) => {
    const go = e.target.closest("[data-go]");
    if (go) return viewShow(cur + Number(go.dataset.go));
    if (vSwiped) { vSwiped = false; return; }
    if (e.target === vClose) return zoomed ? zoomOut() : closeViewer(); // "−" steps out one level
    if (e.target === vImg) {
      if (dragged) { dragged = false; return; }
      return zoomed ? zoomOut() : zoomIn(e.clientX, e.clientY);
    }
    if ((e.target === viewer || e.target === vStage) && !zoomed) closeViewer();
  });
  document.addEventListener("keydown", (e) => {
    if (viewer.hidden) return;
    if (e.key === "Escape") { closeViewer(); e.preventDefault(); }
    else if (e.key === "ArrowLeft") { viewShow(cur - 1); e.preventDefault(); }
    else if (e.key === "ArrowRight") { viewShow(cur + 1); e.preventDefault(); }
    else if (e.key === "Tab") {
      // keep keyboard focus inside the viewer
      const f = Array.from(viewer.querySelectorAll("button, a[href]"));
      const k = f.indexOf(document.activeElement);
      const next = e.shiftKey ? (k <= 0 ? f.length - 1 : k - 1) : (k + 1) % f.length;
      f[next].focus();
      e.preventDefault();
    }
  });
  let vx0 = null, drag = null;
  vStage.addEventListener("pointerdown", (e) => {
    if (zoomed && e.pointerType === "mouse" && e.button === 0) {
      drag = { x: e.clientX, y: e.clientY, sl: vStage.scrollLeft, st: vStage.scrollTop };
      dragged = false;
      e.preventDefault();
    } else if (!zoomed && e.pointerType !== "mouse") vx0 = e.clientX;
  });
  window.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 4) { dragged = true; vStage.classList.add("dragging"); }
    vStage.scrollLeft = drag.sl - dx;
    vStage.scrollTop = drag.st - dy;
  });
  window.addEventListener("pointerup", () => { drag = null; vStage.classList.remove("dragging"); });
  vStage.addEventListener("pointerup", (e) => {
    if (vx0 === null) return;
    const dx = e.clientX - vx0;
    vx0 = null;
    if (Math.abs(dx) > 40) { viewShow(cur + (dx < 0 ? 1 : -1)); vSwiped = true; }
  });
  darkMQ.addEventListener("change", () => { if (!viewer.hidden) viewShow(cur, false); });

  /* ---------- start: set up the views that are content on this page, then open the one the
     address asks for (a page's own view, or an old /#... link on the home page) ---------- */
  Object.keys(VIEW_EL).forEach((n) => { if ($(VIEW_EL[n])) mountView(n); });
  const startKey = routeFromLocation();
  // a page arrives already showing its own view (tools/make_pages.py sets the body's classes, so
  // nothing moves when this script runs): finish opening it in place, without taking them off
  const preset = current();
  if (preset && startKey && viewOf(startKey) === preset) show(preset, startKey);
  else {
    if (preset) body.classList.remove("away", preset);
    if (startKey && viewOf(startKey)) enter(false, startKey);
  }
})();
