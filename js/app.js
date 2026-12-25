/* Page wiring: state, controls, rankings, charts. */
(() => {
  "use strict";
  const { DIALS, MEASURES, FAMILIES, SYSTEMS } = GovData;
  const Model = GovModel;
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const family = id => FAMILIES.find(f => f.id === id);
  const color = sys => family(sys.family).color;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const behavior = reduced ? "auto" : "smooth";
  const SERIES = ["var(--s1)", "var(--s2)", "var(--s3)", "var(--s4)", "var(--s5)", "var(--s6)"];
  const css = v => getComputedStyle(document.documentElement).getPropertyValue(v.replace(/var\(|\)/g, "")).trim();

  const PRESETS = [
    ["Balanced", [5, 5, 5, 5, 5, 5]],
    ["Freedom first", [4, 3, 2, 10, 4, 2]],
    ["Fairness first", [3, 7, 10, 4, 4, 3]],
    ["Green future", [1, 4, 3, 3, 5, 10]],
    ["Get rich", [10, 3, 0, 3, 3, 0]],
    ["Order above all", [4, 3, 1, 0, 10, 1]]
  ];

  const systems = SYSTEMS.map(s => ({ ...s, dials: s.dials.slice() }));
  let weights = PRESETS[0][1].slice();
  let seed = 0x16a2026, sim = Model.simulate(systems, seed);
  let year = 0, playing = false, speed = 4, selected = 0, compare = [-1, -1], filter = null, chartMode = "score", hover = null;
  let scene = null, focused = -1, shownYear = -1, order = [], lastTime = 0;

  const at = (i, y = Math.round(year)) => sim.runs[i].history[y];
  const scoreOf = (i, y) => Model.score(at(i, y), weights);
  const eventAt = y => { for (let b = 0; b < 3; b++) { const e = sim.events[y - b]; if (e) return b < e.years ? { ...e, began: y - b } : null; } return null; };

  // ---- 3D ------------------------------------------------------------------
  function initScene() {
    const host = $("world");
    const fail = msg => { host.innerHTML = `<div class="fallback" role="status">${msg}</div>`; };
    if (!window.THREE) return fail("The 3D library couldn’t load. Everything below still works.");
    try {
      scene = GovScene.create(host, GovData, { rng: Model.rng, onSelect: i => select(i, true), onHover: i => peek(i) });
    } catch (error) {
      console.error(error);
      fail("3D isn’t available in this browser. Everything below still works.");
    }
  }
  function islandValues() {
    const t = Math.floor(year), a = year - t;
    return sim.runs.map(r => {
      const x = r.history[t], y = r.history[Math.min(100, t + 1)], v = {};
      for (const [k] of MEASURES) v[k] = x[k] + (y[k] - x[k]) * a;
      return v;
    });
  }

  // ---- rankings ------------------------------------------------------------
  const rows = systems.map((s, i) => {
    const li = document.createElement("li");
    li.innerHTML = `<button type="button" style="--family:${color(s)}"><span class="num"></span><span class="dot"></span><span class="name">${esc(s.name)}</span><svg viewBox="0 0 90 24" preserveAspectRatio="none" aria-hidden="true"><path/></svg><span class="meter"><i></i></span><span class="val"></span></button>`;
    li.querySelector("button").addEventListener("click", () => select(i, true));
    const q = c => li.querySelector(c);
    return { li, button: q("button"), num: q(".num"), path: q("path"), meter: q(".meter i"), val: q(".val") };
  });
  // The same five buttons serve the whole century, so a click or the keyboard focus survives the change of year.
  const leaders = Array.from({ length: 5 }, () => {
    const li = document.createElement("li");
    li.innerHTML = `<button type="button"><i class="dot"></i><span></span><b></b></button>`;
    $("leaders").append(li);
    return { li, button: li.querySelector("button"), name: li.querySelector("span"), val: li.querySelector("b") };
  });

  function sparklines() {
    rows.forEach((row, i) => {
      row.path.setAttribute("d", sim.runs[i].history.filter((_, y) => y % 2 === 0).map((st, n) => `${n ? "L" : "M"}${(n * 1.8).toFixed(1)} ${Math.max(1, Math.min(23, 23 - (Model.score(st, weights) - 12) * .34)).toFixed(1)}`).join(""));
    });
  }

  function rank() {
    const scores = systems.map((_, i) => scoreOf(i));
    order = systems.map((_, i) => i).sort((a, b) => scores[b] - scores[a] || a - b);
    const list = $("rank-list");
    order.forEach((i, pos) => {
      const row = rows[i];
      row.num.textContent = String(pos + 1).padStart(2, "0");
      row.meter.style.width = scores[i] + "%";
      row.val.textContent = scores[i].toFixed(1);
      row.button.setAttribute("aria-current", i === selected);
      row.li.hidden = !!filter && systems[i].family !== filter;
      // The row with the keyboard focus stays put and the others move past it: lifting it out would drop the focus.
      if (row.button === document.activeElement) while (list.children[pos] !== row.li) list.append(list.children[pos]);
      else if (list.children[pos] !== row.li) list.insertBefore(row.li, list.children[pos] || null);
    });
    const level = Math.round(year) === 0;
    $("level").hidden = !level;
    leaders.forEach((row, pos) => {
      const i = order[pos];
      row.li.hidden = level;
      row.button.dataset.i = i;
      row.button.style.setProperty("--family", color(systems[i]));
      row.name.textContent = systems[i].name;
      row.val.textContent = scores[i].toFixed(0);
    });
    scene && scene.setRanks(level ? [] : order);
  }
  $("leaders").addEventListener("click", e => { const b = e.target.closest("button"); if (b) select(+b.dataset.i, true); });

  // ---- year ----------------------------------------------------------------
  function bars(i) {
    const st = at(i);
    return MEASURES.map(([k, label]) => `<div><span>${label}</span><i><b style="width:${st[k]}%"></b></i><span>${Math.round(st[k])}</span></div>`).join("");
  }
  let hovering = -1;
  function peek(i = hovering) {
    hovering = i;
    const shown = i >= 0 ? i : focused;
    const box = $("peek");
    if (shown < 0) { box.hidden = true; return; }
    box.hidden = false;
    // With no island chosen the card is only a readout. The mouse goes through it, or it would blink over the islands under it.
    box.style.pointerEvents = focused < 0 ? "none" : "";
    $("peek-name").textContent = systems[shown].name;
    $("peek-bars").innerHTML = bars(shown);
    $("peek-more").hidden = i >= 0;
  }
  $("peek-more").addEventListener("click", () => $("selected").scrollIntoView({ behavior }));

  function ticker() {
    const y = Math.round(year), event = eventAt(y);
    const fell = y ? systems.map((_, i) => i).filter(i => at(i, y).collapses > at(i, y - 1).collapses) : [];
    const total = systems.reduce((n, _, i) => n + at(i, y).collapses, 0);
    $("year-count").textContent = y;
    $("event-note").textContent = y === 0 ? "A shared starting point." : event ? `${event.icon} ${event.name}${event.began < y ? " continues" : ""}` : "A quiet year.";
    $("event-sub").textContent = y === 0 ? "Press play to begin."
      : fell.length ? `💥 Collapse: ${fell.slice(0, 2).map(i => systems[i].name).join(", ")}${fell.length > 2 ? ` and ${fell.length - 2} more` : ""}`
      : `${total} collapse${total === 1 ? "" : "s"} so far across all islands.`;
    if (scene) { scene.setWeather(event && event.id); fell.forEach(i => scene.collapse(i)); }
  }

  // Hold the year on screen while a name is pressed. A name that moves before the release loses the click or passes it on.
  let pressed = false, letGo = 0;
  function release() { clearTimeout(letGo); if (pressed) { pressed = false; setYear(year); } }
  function press(e) { clearTimeout(letGo); if (e.target.closest("#leaders, #rank-list, .labels")) pressed = true; else release(); }
  function lift() { clearTimeout(letGo); letGo = setTimeout(release, 300); } // a touch screen sends the click a little later
  addEventListener("pointerdown", press);
  addEventListener("pointerup", lift);
  // The space bar clicks on release too.
  addEventListener("keydown", e => { if (e.key === " ") press(e); });
  addEventListener("keyup", e => { if (e.key === " ") lift(); });
  // Nothing more to wait for. A window that loses the focus never hears of the release.
  ["click", "pointercancel", "contextmenu", "blur"].forEach(type => addEventListener(type, release));

  function setYear(value) {
    year = Math.max(0, Math.min(100, value));
    scene && scene.update(islandValues());
    const y = Math.round(year);
    if (y === shownYear || pressed) return;
    shownYear = y;
    $("year").value = y;
    ticker(); rank(); peek(); details(); drawChart();
  }

  function setPlaying(on) {
    playing = on;
    $("play").textContent = on ? "❚❚ Pause" : year >= 100 ? "↺ Replay" : "▶ Play";
    document.querySelector(".stage").classList.toggle("running", on || year > 0);
  }

  function tick(now) {
    requestAnimationFrame(tick);
    const dt = Math.min(.1, (now - lastTime) / 1000 || 0); lastTime = now;
    if (!playing) return;
    setYear(year + dt * speed);
    if (year >= 100) setPlaying(false);
  }

  function refresh() {
    shownYear = -1;
    ticks(); sparklines(); luckNote(); setYear(year);
  }

  function ticks() {
    $("ticks").innerHTML = sim.events.map((e, y) => e ? `<span style="left:${y}%" title="Year ${y}: ${e.name}">${e.icon}</span>` : "").join("");
  }

  // ---- selected system -----------------------------------------------------
  function chosen() { return [selected, ...compare.filter((c, n) => c >= 0 && c !== selected && compare.indexOf(c) === n)]; }

  function select(i, fly) {
    selected = i;
    focused = fly ? i : -1;
    document.querySelector(".stage").classList.toggle("focused", !!fly);
    const s = systems[i];
    $("selected-family").innerHTML = `<i class="dot" style="--family:${color(s)}"></i>${family(s.family).name}`;
    $("selected-name").textContent = s.name;
    $("selected-description").textContent = s.description;
    $("selected-risk").innerHTML = `<b>Main risk:</b> ${esc(s.risk)}`;
    dials(); rank(); peek(); details(); drawChart();
    scene && scene.select(i, fly);
  }

  function radar() {
    const ids = chosen(), cx = 210, cy = 160, r = 118;
    const point = (k, v) => { const a = -Math.PI / 2 + k * Math.PI / 3; return [cx + Math.cos(a) * r * v / 100, cy + Math.sin(a) * r * v / 100]; };
    const poly = fn => MEASURES.map((m, k) => point(k, fn(m[0])).map(n => n.toFixed(1)).join(",")).join(" ");
    let svg = `<svg viewBox="0 0 420 320" role="img" aria-label="Radar chart of the six scores">`;
    for (const v of [25, 50, 75, 100]) svg += `<polygon class="web" points="${poly(() => v)}"/>`;
    MEASURES.forEach(([, label], k) => {
      const [x, y] = point(k, 100), [tx, ty] = point(k, 119);
      svg += `<line class="web" x1="${cx}" y1="${cy}" x2="${x}" y2="${y}"/><text x="${tx}" y="${ty + 4}" text-anchor="${Math.abs(tx - cx) < 5 ? "middle" : tx > cx ? "start" : "end"}">${label}</text>`;
    });
    ids.forEach((i, n) => {
      const st = at(i);
      svg += `<polygon points="${poly(k => st[k])}" style="fill:${SERIES[n]};fill-opacity:${n ? .08 : .22};stroke:${SERIES[n]};stroke-width:2.5;stroke-linejoin:round"><title>${esc(systems[i].name)}: ${MEASURES.map(([k, l]) => `${l} ${Math.round(st[k])}`).join(", ")}</title></polygon>`;
    });
    $("radar").innerHTML = svg + "</svg>";
    $("radar-year").textContent = `year ${Math.round(year)}`;
    $("radar-legend").innerHTML = ids.map((i, n) => `<span><i style="background:${SERIES[n]}"></i>${esc(systems[i].name)} <b>${scoreOf(i).toFixed(0)}</b></span>`).join("");
  }

  function details() {
    radar();
    const st = at(selected), y = Math.round(year);
    const stats = [
      ["Income per person", `${st.income.toFixed(1)}×`], ["Growth last year", y ? `${st.growth >= 0 ? "+" : ""}${st.growth.toFixed(1)}%` : "–"], ["Public debt", `${Math.round(st.debt)}%`],
      ["Trust", Math.round(st.trust)], ["Insider capture", Math.round(st.capture)], ["Collapses", st.collapses]
    ];
    $("stats").innerHTML = stats.map(([k, v]) => `<div class="stat"><span>${k}</span><strong>${v}</strong></div>`).join("");
    const entries = [];
    for (let t = y; t >= 1; t--) {
      for (const note of sim.runs[selected].log.filter(l => l.year === t)) entries.push(`<li class="${note.type}"><b>Year ${t}</b><span>${note.type === "collapse" ? "💥 The system collapsed and began again" : "👑 A struggle for power broke out"}</span></li>`);
      const e = sim.events[t];
      if (e) entries.push(`<li><b>Year ${t}</b><span>${e.icon} ${e.name}</span></li>`);
    }
    $("chronicle").innerHTML = entries.join("") || `<li><b>Year 0</b><span>Nothing has happened yet.</span></li>`;
  }

  // ---- line chart ----------------------------------------------------------
  const PAD = { l: 30, r: 10, t: 22, b: 22 };
  function series() {
    if (chartMode === "measures") return MEASURES.map(([k, label], n) => ({ label, color: SERIES[n], values: sim.runs[selected].history.map(s => s[k]) }));
    return chosen().map((i, n) => ({ label: systems[i].name, color: SERIES[n], values: sim.runs[i].history.map(s => Model.score(s, weights)) }));
  }
  function drawChart() {
    const canvas = $("chart"), ctx = canvas.getContext("2d"), w = canvas.clientWidth, h = canvas.clientHeight, dpr = devicePixelRatio || 1;
    if (!w || !ctx) return;
    canvas.width = w * dpr; canvas.height = h * dpr; ctx.scale(dpr, dpr);
    const X = y => PAD.l + (w - PAD.l - PAD.r) * y / 100, Y = v => PAD.t + (h - PAD.t - PAD.b) * (1 - v / 100);
    ctx.font = "11px 'Familjen Grotesk', system-ui"; ctx.strokeStyle = css("--line"); ctx.fillStyle = css("--muted"); ctx.lineWidth = 1;
    for (let v = 0; v <= 100; v += 25) { ctx.beginPath(); ctx.moveTo(PAD.l, Y(v)); ctx.lineTo(w - PAD.r, Y(v)); ctx.stroke(); ctx.textAlign = "right"; ctx.fillText(v, PAD.l - 6, Y(v) + 4); }
    ctx.textAlign = "center";
    for (let y = 0; y <= 100; y += 20) ctx.fillText(y, Math.min(w - PAD.r - 8, X(y)), h - 6);
    sim.events.forEach((e, y) => { if (e) { ctx.fillStyle = css("--line"); ctx.fillRect(X(y), PAD.t, 1, h - PAD.t - PAD.b); ctx.fillText(e.icon, X(y), 12); } });
    const lines = series(), now = Math.round(year);
    lines.forEach(line => {
      ctx.strokeStyle = css(line.color); ctx.lineWidth = 2; ctx.lineJoin = "round";
      // Faint for years not yet played.
      for (const [from, to, alpha] of now ? [[0, now, 1], [now, 100, .35]] : [[0, 100, 1]]) {
        ctx.globalAlpha = alpha; ctx.beginPath();
        for (let y = from; y <= to; y++) y === from ? ctx.moveTo(X(y), Y(line.values[y])) : ctx.lineTo(X(y), Y(line.values[y]));
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    });
    const crisis = chartMode === "score" ? chosen().map((i, n) => [i, n]) : [[selected, 0]];
    crisis.forEach(([i, n]) => sim.runs[i].log.filter(l => l.type === "collapse").forEach(l => {
      const x = X(l.year), y = Y(chartMode === "score" ? lines[n].values[l.year] : lines[4].values[l.year]);
      ctx.fillStyle = css("--bad"); ctx.strokeStyle = css("--card"); ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }));
    const mark = hover ?? now;
    ctx.strokeStyle = css("--ink"); ctx.lineWidth = 1; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo(X(mark), PAD.t); ctx.lineTo(X(mark), h - PAD.b); ctx.stroke(); ctx.setLineDash([]);
    $("chart-legend").innerHTML = lines.map(l => `<span><i style="background:${l.color}"></i>${esc(l.label)}</span>`).join("") + `<span>● collapse</span>`;
    const tip = $("chart-tip");
    tip.hidden = hover === null;
    if (hover !== null) {
      const e = sim.events[hover];
      tip.innerHTML = `<b>Year ${hover}</b>${e ? ` · ${e.icon} ${e.name}` : ""}<br>${lines.map(l => `<i class="dot" style="display:inline-block;--family:${l.color}"></i> ${esc(l.label)} <b>${l.values[hover].toFixed(0)}</b>`).join("<br>")}`;
      tip.style.left = Math.max(0, Math.min(w - tip.offsetWidth, hover > 55 ? X(hover) - tip.offsetWidth - 12 : X(hover) + 12)) + "px";
    }
  }
  function chartYear(e) {
    const r = $("chart").getBoundingClientRect();
    return Math.max(0, Math.min(100, Math.round((e.clientX - r.left - PAD.l) / (r.width - PAD.l - PAD.r) * 100)));
  }
  $("chart").addEventListener("pointermove", e => { hover = chartYear(e); drawChart(); });
  $("chart").addEventListener("pointerleave", () => { hover = null; drawChart(); });
  $("chart").addEventListener("click", e => { setPlaying(false); setYear(chartYear(e)); setPlaying(false); });
  document.querySelectorAll("[data-chart]").forEach(b => b.addEventListener("click", () => {
    chartMode = b.dataset.chart;
    document.querySelectorAll("[data-chart]").forEach(o => o.setAttribute("aria-pressed", o === b));
    drawChart();
  }));

  // ---- controls ------------------------------------------------------------
  function slider(host, id, label, value, help, onInput) {
    const box = document.createElement("div");
    box.className = "slider";
    box.innerHTML = `<label for="${id}">${label}</label><output>${value}</output><input id="${id}" type="range" min="0" max="10" value="${value}">${help ? `<small>${help}</small>` : ""}`;
    box.querySelector("input").addEventListener("input", e => { box.querySelector("output").value = e.target.value; onInput(+e.target.value); });
    host.append(box);
  }
  function weightSliders() {
    $("weights").innerHTML = "";
    MEASURES.forEach(([k, label], n) => slider($("weights"), `weight-${k}`, label, weights[n], "", v => { weights[n] = v; presetState(); reweigh(); }));
  }
  function reweigh() { sparklines(); rank(); details(); drawChart(); luckNote(); }
  function presetState() {
    [...$("presets").children].forEach((b, n) => b.setAttribute("aria-pressed", PRESETS[n][1].join() === weights.join()));
  }
  function dials() {
    $("assumptions").innerHTML = "";
    DIALS.forEach(([label, help], n) => slider($("assumptions"), `dial-${n}`, label, systems[selected].dials[n], help, v => {
      systems[selected].dials[n] = v;
      sim = Model.simulate(systems, seed);
      refresh();
    }));
  }

  PRESETS.forEach(([name, w]) => {
    const b = document.createElement("button");
    b.type = "button"; b.textContent = name;
    b.addEventListener("click", () => { weights = w.slice(); weightSliders(); presetState(); reweigh(); });
    $("presets").append(b);
  });
  [{ id: null, name: "All" }, ...FAMILIES].forEach(f => {
    const b = document.createElement("button");
    b.type = "button"; b.setAttribute("aria-pressed", f.id === null);
    b.innerHTML = (f.id ? `<i class="dot" style="--family:${f.color}"></i>` : "") + esc(f.name);
    b.addEventListener("click", () => {
      filter = f.id;
      [...$("filters").children].forEach(o => o.setAttribute("aria-pressed", o === b));
      rank(); scene && scene.setFilter(filter);
    });
    $("filters").append(b);
  });
  ["compare-a", "compare-b"].forEach((id, n) => {
    const el = $(id);
    el.innerHTML = `<option value="-1">nothing</option>` + systems.map((s, i) => `<option value="${i}">${esc(s.name)}</option>`).join("");
    el.addEventListener("change", () => { compare[n] = +el.value; details(); drawChart(); });
  });
  FAMILIES.forEach(f => {
    const head = document.createElement("h3"), grid = document.createElement("div");
    head.className = "atlas-family"; head.innerHTML = `<i class="dot" style="--family:${f.color}"></i>${f.name}`;
    grid.className = "atlas";
    systems.forEach((s, i) => {
      if (s.family !== f.id) return;
      const b = document.createElement("button");
      b.type = "button"; b.style.setProperty("--family", f.color);
      b.innerHTML = `<strong>${esc(s.name)}</strong><span>${esc(s.description)}</span><em>Visit island →</em>`;
      b.addEventListener("click", () => { select(i, true); $("top").scrollIntoView({ behavior }); });
      grid.append(b);
    });
    $("atlas-list").append(head, grid);
  });

  $("year").addEventListener("input", e => { setPlaying(false); setYear(+e.target.value); setPlaying(false); });
  $("play").addEventListener("click", () => {
    if (!playing && year >= 100) setYear(0);
    if (!playing) { focused = -1; peek(); }
    setPlaying(!playing);
  });
  $("speed").addEventListener("change", e => { speed = +e.target.value; });
  $("new-history").addEventListener("click", () => {
    seed = (seed + 0x9e3779b9) >>> 0;
    sim = Model.simulate(systems, seed);
    year = reduced ? 100 : 0;
    refresh();
    setPlaying(!reduced);
  });
  $("reset-system").addEventListener("click", () => { systems[selected].dials = SYSTEMS[selected].dials.slice(); sim = Model.simulate(systems, seed); dials(); refresh(); });
  $("visit").addEventListener("click", () => { select(selected, true); $("top").scrollIntoView({ behavior }); });
  $("zoom-in").addEventListener("click", () => scene && scene.zoom(.78));
  $("zoom-out").addEventListener("click", () => scene && scene.zoom(1.28));
  $("show-all").addEventListener("click", () => {
    focused = -1; peek();
    document.querySelector(".stage").classList.remove("focused");
    scene && scene.overview();
  });

  function setTheme(dark) {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    $("theme").textContent = dark ? "☀️" : "🌙";
    $("theme").setAttribute("aria-label", dark ? "Switch to day" : "Switch to night");
    scene && scene.setNight(dark);
    drawChart();
  }
  $("theme").addEventListener("click", () => setTheme(document.documentElement.dataset.theme !== "dark"));

  // ---- many histories ------------------------------------------------------
  const total = 500, inputs = () => JSON.stringify([weights, systems.map(s => s.dials)]);
  let madeFrom = null; // the priorities and assumptions behind the table on the page
  function luckNote() {
    if (!madeFrom) return;
    const note = madeFrom === inputs() ? `Done: ${total} centuries, scored with your current priorities.` : "These results use earlier priorities or assumptions. Run again to update them.";
    if ($("monte-status").textContent !== note) $("monte-status").textContent = note;
  }
  $("run-histories").addEventListener("click", () => {
    const button = $("run-histories"), bar = $("monte-progress"), status = $("monte-status");
    // Freeze the inputs so moving a slider mid-run can't mix two sets of assumptions.
    const frozen = systems.map(s => ({ ...s, dials: s.dials.slice() })), w = weights.slice(), from = seed, used = inputs();
    let done = 0, acc = null;
    madeFrom = null; button.disabled = true; bar.hidden = false; status.textContent = "Running…";
    (function batch() {
      acc = Model.sampleHistories(frozen, w, from, done, done + 20, acc);
      done += 20; bar.value = done;
      if (done < total) return setTimeout(batch, 0);
      const table = Model.summarise(acc).map((r, i) => ({ ...r, i })).sort((a, b) => b.mean - a.mean);
      $("monte-results").innerHTML = `<table><thead><tr><th>#</th><th>System</th><th>Average</th><th>Middle 80%</th><th>Never collapsed</th><th>Collapses</th></tr></thead><tbody>${table.map((r, n) => `<tr style="--family:${color(systems[r.i])}"><td>${n + 1}</td><td>${esc(systems[r.i].name)}</td><td><b>${r.mean.toFixed(1)}</b></td><td class="range" title="${r.low.toFixed(1)} to ${r.high.toFixed(1)}"><div><i style="left:${r.low}%;width:${Math.max(.8, r.high - r.low)}%"></i><b style="left:${r.mean}%"></b></div><small>${r.low.toFixed(1)}–${r.high.toFixed(1)}</small></td><td>${Math.round(r.survived * 100)}%</td><td>${r.collapses.toFixed(1)}</td></tr>`).join("")}</tbody></table>`;
      madeFrom = used; luckNote();
      button.disabled = false; bar.hidden = true;
    })();
  });

  // ---- start ---------------------------------------------------------------
  initScene();
  setTheme(matchMedia("(prefers-color-scheme: dark)").matches);
  weightSliders(); presetState();
  select(0, false);
  if (reduced) year = 100;
  refresh();
  setPlaying(false);
  requestAnimationFrame(tick);
  scene && scene.start(); // after tick, so that a frame shows the year it has reached and no name on the map is a frame behind
  new ResizeObserver(() => drawChart()).observe($("chart"));
  window.GovApp = { get scene() { return scene; }, setYear, select };
})();
