"use strict";
// The page in a real browser, opened from disk as the README says. Run with: npm run test:browser
const { test, before, after } = require("node:test");
const assert = require("node:assert");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = require("playwright");

const PAGE = pathToFileURL(path.join(__dirname, "..", "index.html")).href;
let browser;
// The test browser would hide the scrollbar, and a real one takes room from the map.
before(async () => { browser = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader"], ignoreDefaultArgs: ["--hide-scrollbars"] }); });
after(() => browser.close());

// Runs in the page before its own scripts. It keeps hold of the 3D scene and answers the questions the tests ask.
function helpers(draw) {
  let scene, camera;
  document.addEventListener("load", e => {
    if (!/three\.min\.js$/.test(e.target.src)) return;
    const Renderer = THREE.WebGLRenderer;
    THREE.WebGLRenderer = function (options) {
      const renderer = new Renderer(options), render = renderer.render;
      // Most tests leave out the drawing: without a graphics card it is too slow to press buttons by.
      renderer.render = (s, c) => { scene = s; camera = c; s.updateMatrixWorld(); c.updateMatrixWorld(); if (draw) render.call(renderer, s, c); };
      return renderer;
    };
  }, true);

  const $ = s => document.querySelector(s), all = s => [...document.querySelectorAll(s)], box = e => e.getBoundingClientRect();
  const shown = e => e.offsetParent && getComputedStyle(e).visibility === "visible";
  const overlap = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
  const nameOf = e => e && (e.querySelector(".name") || e.querySelector("span")).textContent;
  const islands = () => scene.children.find(o => o.type === "Group" && o.children.length === GovData.SYSTEMS.length).children;
  const onPage = (x, y, z) => { const p = new THREE.Vector3(x, y, z).project(camera), map = box($("#world")); return { x: map.left + (p.x + 1) / 2 * map.width, y: map.top + (1 - p.y) / 2 * map.height }; };
  const panels = () => all(".stage .card-glass, #show-all").filter(e => e.id !== "peek" && shown(e)).map(box);
  const heading = () => getComputedStyle($(".hero")).opacity === "0" ? [] : all(".hero h1, .hero p").filter(shown).flatMap(e => { const r = document.createRange(); r.selectNodeContents(e); return [...r.getClientRects()]; });
  const inside = (p, boxes) => boxes.some(b => p.x > b.left && p.x < b.right && p.y > b.top && p.y < b.bottom);
  addEventListener("pointerdown", e => { look.pressed = nameOf(e.target.closest("#leaders button, #rank-list button, .label")); }, true);

  window.look = {
    pressed: null,
    // Finish every camera movement and put the names on the map in their places.
    settle() { GovApp.scene.settle(); GovApp.scene.render(performance.now()); },
    year(y) { $("#year").value = y; $("#year").dispatchEvent(new Event("input")); look.settle(); },
    overview() { $("#show-all").click(); look.settle(); },
    spots: () => islands().map(g => onPage(g.position.x, .6, g.position.z)),
    inView() { const map = box($("#world")); return look.spots().filter(p => p.x > map.left && p.x < map.right && p.y > map.top && p.y < map.bottom).length; },
    ranking: () => all("#rank-list .name").map(e => e.textContent),
    find: (list, name) => all(list).find(e => shown(e) && nameOf(e) === name),
    // Islands and leaders' names that are more than a quarter hidden in any year, islands more than a tenth under the heading, and panels on the heading.
    hidden() {
      const found = new Set(), rings = [[0, 1], [1.15, 12], [2.3, 12], [3.45, 12]].flatMap(([r, n]) => Array.from({ length: n }, (_, k) => [r * Math.cos(k / n * 2 * Math.PI), r * Math.sin(k / n * 2 * Math.PI)]));
      for (let y = 0; y <= 100; y++) {
        look.year(y);
        const map = [box($("#world"))], cards = panels(), words = heading();
        if (words.some(w => cards.some(c => overlap(w, c) > 4))) found.add("a panel on the heading");
        islands().forEach((g, i) => {
          const points = rings.map(([dx, dz]) => onPage(g.position.x + dx, .6, g.position.z + dz)), name = GovData.SYSTEMS[i].name;
          if (points.filter(p => !inside(p, map) || inside(p, cards)).length > points.length / 4) found.add(name);
          if (points.filter(p => inside(p, words)).length > points.length / 10) found.add(`${name} under the heading`);
        });
        all(".label").filter(l => l.dataset.rank && shown(l)).forEach(l => { if (cards.some(c => overlap(box(l), c) > box(l).width * box(l).height / 4)) found.add(`the name ${nameOf(l)}`); });
      }
      return [...found];
    },
    // Does the chosen name lie on top of a panel, or share its place with the words of the heading?
    nameInTheWay() {
      const label = $(".label.selected:not([hidden])");
      if (!label || !shown(label)) return "";
      if (heading().some(w => overlap(box(label), w) > 4)) return `${nameOf(label)} in the heading`;
      const over = panels().filter(c => overlap(box(label), c) > 4).some(c => {
        const x = Math.max(box(label).left, c.left) + Math.min(box(label).right, c.right), y = Math.max(box(label).top, c.top) + Math.min(box(label).bottom, c.bottom);
        return document.elementFromPoint(x / 2, y / 2).closest(".label");
      });
      return over ? `${nameOf(label)} on a panel` : "";
    },
    lanes: () => scene.children.filter(o => o.userData.lane !== undefined).map(o => o.userData.lane),
    hideIslands() { islands()[0].parent.visible = false; },
    points: count => scene.children.find(o => o.type === "Points" && o.visible && (!count || o.geometry.attributes.position.count === count)),
    sea: () => scene.children.find(o => o.geometry && o.geometry.type === "PlaneGeometry").geometry.parameters.width / 2
  };
}

async function open({ size: [width, height], touch = false, reduced = false, dark = false, draw = false }) {
  const context = await browser.newContext({ viewport: { width, height }, isMobile: touch, hasTouch: touch, reducedMotion: reduced ? "reduce" : "no-preference", colorScheme: dark ? "dark" : "light" });
  const page = await context.newPage();
  page.problems = [];
  page.on("pageerror", e => page.problems.push(e.message));
  page.on("console", m => { if (m.type() === "error") page.problems.push(m.text()); });
  page.on("request", r => { if (!/^(file|data|blob):/.test(r.url())) page.problems.push(`loaded from outside: ${r.url()}`); });
  await page.addInitScript(helpers, draw);
  await page.goto(PAGE);
  if (!touch) await page.addStyleTag({ content: "html::-webkit-scrollbar{width:15px}" }); // the same on every computer
  await page.evaluate(() => document.fonts.ready);
  await frames(page);
  await page.evaluate(() => look.settle());
  return page;
}
const frames = page => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(done)))));
const settle = async page => { await frames(page); await page.evaluate(() => look.settle()); };

// Every test also fails on an error in the page and on anything loaded from the internet.
function check(name, options, run) {
  test(name, { timeout: 120000 }, async () => {
    const page = await open(options);
    try { await run(page); assert.deepStrictEqual(page.problems, []); } finally { await page.context().close(); }
  });
}

check("the map is drawn", { size: [900, 600], draw: true }, async page => {
  const picture = async () => (await page.locator("#world canvas").screenshot()).length;
  const full = await picture();
  await page.evaluate(() => look.hideIslands()); await frames(page);
  const empty = await picture();
  assert.ok(full > empty * 1.2, `the picture has ${full} bytes with the islands and ${empty} without them`);
});

// ---- layout ----------------------------------------------------------------
for (const [device, sizes, mouse] of [["a phone", [[320, 568], [375, 553], [360, 640], [375, 667], [390, 664], [390, 844]]], ["a phone held sideways", [[568, 320], [667, 375], [844, 390]]], ["a tablet", [[768, 1024], [1024, 768], [1112, 834], [1180, 820], [1024, 1366], [1366, 1024]]], ["a laptop", [[1280, 800], [1366, 650]], true], ["a window", [[708, 500], [1008, 700], [1024, 500]], true]]) {
  for (const size of sizes) check(`${device} of ${size.join(" by ")} shows every island and the leaders' names, in every year`, { size, touch: !mouse }, async page => {
    if (mouse) assert.ok(await page.evaluate(() => innerWidth > document.documentElement.clientWidth), "there is no scrollbar to take room from the map");
    assert.deepStrictEqual(await page.evaluate(() => look.hidden()), []);
  });
}

check("on a screen lower than the map, the year is in view together with the controls", { size: [844, 390], touch: true }, async page => {
  for (const [width, height] of [[320, 460], [375, 553], [390, 400], [568, 320], [667, 375], [844, 390], [932, 430], [1024, 500], [1240, 520]]) {
    await page.setViewportSize({ width, height }); await frames(page);
    const seen = await page.evaluate(first => {
      const box = s => document.querySelector(s).getBoundingClientRect();
      scrollTo({ top: 0, behavior: "instant" }); scrollTo({ top: box(".dock").bottom - innerHeight, behavior: "instant" });
      let least = 1;
      for (let y = first; y <= 100; y += 3) {
        look.year(y);
        const card = box(".ticker"), shown = getComputedStyle(document.querySelector(".ticker")).visibility === "visible";
        least = Math.min(least, shown ? Math.max(0, Math.min(card.bottom, box(".dock").top) - Math.max(card.top, box(".topbar").bottom)) / card.height : 0);
      }
      return Math.round(least * 100);
    }, width < 560 ? 1 : 0); // on a narrow one the heading is there in year 0
    assert.strictEqual(seen, 100, `${seen}% of the year card is in view at ${width} by ${height}`);
  }
});

check("on a phone, All brings the whole map back after a tap on an island", { size: [390, 664], touch: true }, async page => {
  const count = await page.evaluate(() => GovData.SYSTEMS.length), spots = await page.evaluate(() => look.spots());
  assert.strictEqual(await page.evaluate(() => look.inView()), count);
  await page.touchscreen.tap(spots[13].x, spots[13].y);
  await settle(page);
  assert.ok(await page.evaluate(() => look.inView()) < 9, "the tap did not bring the island close");
  await page.tap("#show-all", { timeout: 5000 });
  await settle(page);
  assert.deepStrictEqual(await page.evaluate(() => look.spots()), spots);
});

const narrow = async (page, look) => {
  for (const width of [320, 360, 375, 390]) {
    await page.setViewportSize({ width, height: 740 }); await frames(page);
    assert.deepStrictEqual(await page.evaluate(look), [], `cut off at ${width} px`);
  }
};
check("a phone shows the whole menu", { size: [390, 740], touch: true }, page => narrow(page, () => {
  const nav = document.querySelector(".topbar nav").getBoundingClientRect();
  return [...document.querySelectorAll(".topbar nav a, #theme")].filter(e => { const b = e.getBoundingClientRect(); return b.left < 0 || b.right > (e.id === "theme" ? innerWidth : nav.right) + .5; }).map(e => e.textContent);
}));

check("every control fits on the screen and the timeline stays long enough to aim at", { size: [390, 844], touch: true }, async page => {
  for (const [width, height, text = 16] of [[320, 568], [390, 844], [390, 350], [480, 320], [568, 320], [667, 375], [701, 500], [740, 360], [844, 390], [768, 1024], [1024, 768], [568, 320, 32], [844, 390, 32]]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(px => { document.documentElement.style.fontSize = document.body.style.fontSize = `${px}px`; }, text); await frames(page);
    const { lost, timeline } = await page.evaluate(() => {
      const controls = ["#play", "#year", "#speed", "#new-history", "#show-all"].map(s => [s, document.querySelector(s).getBoundingClientRect()]);
      const clash = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
      const lost = controls.filter(([s, b]) => !b.width || b.left < 0 || b.right > innerWidth || controls.some(([t, c]) => t !== s && clash(b, c))).map(([s]) => s);
      return { lost, timeline: controls[1][1].width };
    });
    assert.deepStrictEqual(lost, [], `at ${width} by ${height} with text of ${text} px`);
    assert.ok(timeline > 160 || text > 16, `the timeline is ${Math.round(timeline)} px long at ${width} by ${height}`);
  }
});

check("a phone shows the whole chart tooltip, in every year", { size: [390, 740], touch: true }, page => narrow(page, () => {
  const chart = document.querySelector("#chart"), c = chart.getBoundingClientRect();
  return Array.from({ length: 101 }, (_, y) => y).filter(y => {
    chart.dispatchEvent(new PointerEvent("pointermove", { clientX: c.left + 30 + (c.width - 40) * y / 100, clientY: c.top + 50, bubbles: true }));
    const tip = document.querySelector("#chart-tip").getBoundingClientRect();
    return tip.width < 20 || tip.left < c.left - .5 || tip.right > c.right + .5;
  });
}));

for (const [device, size] of [["a phone", [390, 844]], ["a tablet", [1024, 768]]]) check(`${device} prints the numbers behind the bars of the luck table`, { size, touch: true }, async page => {
  await runHistories(page);
  const ranges = await page.evaluate(() => [...document.querySelectorAll("#monte-results td.range")].map(e => e.innerText.trim()));
  assert.strictEqual(ranges.length, await page.evaluate(() => GovData.SYSTEMS.length));
  for (const text of ranges) assert.match(text, /^\d+\.\d–\d+\.\d$/);
  assert.ok(await page.evaluate(() => { const e = document.querySelector("#monte-results"); return e.scrollWidth <= e.clientWidth + 1; }), "the table is wider than its card");
});

for (const size of [[320, 568], [390, 664], [844, 390], [1024, 768]]) check(`at ${size.join(" by ")} a chosen island's name keeps off the panels and the heading`, { size, touch: true }, async page => {
  const found = await page.evaluate(async () => {
    const places = [`on load: ${look.nameInTheWay()}`], wait = () => new Promise(done => setTimeout(done, 0));
    for (const y of [0, 58]) for (let i = 0; i < GovData.SYSTEMS.length; i++) {
      look.year(y); GovApp.select(i, true); look.settle(); places.push(`close, year ${y}: ${look.nameInTheWay()}`);
      look.overview(); places.push(`overview, year ${y}: ${look.nameInTheWay()}`); await wait();
    }
    return places.filter(p => !p.endsWith(": "));
  });
  assert.deepStrictEqual(found, []);
});

// ---- turning the screen ----------------------------------------------------
for (const [from, to, state = ""] of [[[390, 844], [844, 390]], [[844, 390], [390, 844]], [[1280, 800], [520, 800]], [[390, 844], [844, 390], "with an island chosen "], [[844, 390], [390, 844], "after zooming in a little "]]) {
  check(`from ${from.join(" by ")} to ${to.join(" by ")} ${state}the map is the one a fresh load gives`, { size: from, touch: from[0] < 1000 }, async page => {
    const spots = async p => { await settle(p); return p.evaluate(() => look.spots()); }, lanes = p => p.evaluate(() => look.lanes());
    const choose = p => state.includes("chosen") && p.evaluate(() => GovApp.select(20, true));
    if (state.includes("zooming")) await page.evaluate(() => document.querySelector("#zoom-in").click());
    await choose(page); await settle(page);
    await page.setViewportSize({ width: to[0], height: to[1] });
    const fresh = await open({ size: to, touch: from[0] < 1000 });
    try {
      await choose(fresh);
      const a = await spots(page), b = await spots(fresh), off = Math.max(...a.map((p, i) => Math.hypot(p.x - b[i].x, p.y - b[i].y)));
      assert.ok(off < 1, `islands are up to ${Math.round(off)} px from where a fresh load puts them`);
      assert.deepStrictEqual(await lanes(page), await lanes(fresh), "the boats sail elsewhere");
    } finally { await fresh.context().close(); }
  });
}

// ---- choosing while the century plays --------------------------------------
// A system among the first three in one year and out of the first five in a later one, so all three lists have to let go of it.
const falling = page => page.evaluate(() => {
  const top = Array.from({ length: 101 }, (_, y) => { look.year(y); return look.ranking().slice(0, 5); });
  for (let a = 5; a < 100; a++) for (let b = a + 1; b <= 100; b++) { const name = top[a].slice(0, 3).find(n => !top[b].includes(n)); if (name) return { a, b, name }; }
});
const chosenName = page => page.textContent("#selected-name");

const finger = async page => {
  const devtools = await page.context().newCDPSession(page);
  return (type, x, y) => devtools.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
};

for (const [where, list, touch] of [["the list of leaders", "#leaders button"], ["the ranking", "#rank-list button"], ["the ranking on a phone", "#rank-list button", true], ["the map", ".label"]]) {
  check(`a press on ${where} chooses that system, even if the year changes before the release`, { size: touch ? [390, 844] : [1280, 800], touch }, async page => {
    const { a, b, name } = await falling(page);
    const spot = await page.evaluate(async ([list, name, year]) => {
      look.overview(); look.year(year);
      document.querySelector(list === "#rank-list button" ? "#rankings" : "#top").scrollIntoView({ behavior: "instant" });
      const button = look.find(list, name); if (list === "#rank-list button") button.scrollIntoView({ behavior: "instant", block: "center" });
      document.querySelector("#selected-name").textContent = "nothing";
      const r = button.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    }, [list, name, a]);
    const point = touch && await finger(page);
    if (touch) await point("touchStart", spot.x, spot.y); else { await page.mouse.move(spot.x, spot.y); await page.mouse.down(); }
    assert.strictEqual(await page.evaluate(() => look.pressed), name);
    await page.evaluate(y => GovApp.setYear(y), b); await frames(page);
    if (touch) { await point("touchEnd"); await page.waitForTimeout(500); } else await page.mouse.up();
    assert.strictEqual(await chosenName(page), name);
    assert.strictEqual(await page.textContent("#year-count"), String(b), "the year on screen did not catch up");
  });
}

check("the space bar on a leader chooses that system, even if the year changes before the release", { size: [1280, 800] }, async page => {
  const { a, b, name } = await falling(page), year = () => page.textContent("#year-count"), change = y => page.evaluate(y => GovApp.setYear(y), y);
  await page.evaluate(([name, year]) => { look.year(year); look.find("#leaders button", name).focus(); }, [name, a]);
  await page.keyboard.down("Space"); await change(b); await frames(page); await page.keyboard.up("Space");
  assert.strictEqual(await chosenName(page), name);
  assert.strictEqual(await year(), String(b), "the year on screen did not catch up");
  // There is no click if the focus moves on before the release, and no release at all if another window gets it.
  for (const [what, leave] of [["the focus", async () => { await page.keyboard.press("Tab"); await page.keyboard.up("Space"); }], ["the window", () => page.evaluate(() => dispatchEvent(new Event("blur")))]]) {
    await page.evaluate(() => document.querySelector("#leaders button").focus()); await change(a);
    await page.keyboard.down("Space"); await change(b);
    assert.strictEqual(await year(), String(a), "the year does not wait for the release");
    await leave();
    await page.waitForFunction(y => document.querySelector("#year-count").textContent === y, String(b), { timeout: 5000 }).catch(() => assert.fail(`the year still waits after ${what} has gone elsewhere`));
  }
});

check("the year waits a moment after a finger lifts, because the click comes later", { size: [390, 844], touch: true }, async page => {
  const years = await page.evaluate(async () => {
    look.year(30);
    const row = document.querySelector("#rank-list button"), send = type => row.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerType: "touch" }));
    const wait = ms => new Promise(done => setTimeout(done, ms)), year = () => +document.querySelector("#year-count").textContent;
    send("pointerdown"); GovApp.setYear(60); send("pointerup");
    await wait(60); const early = year(); await wait(400); return [early, year()];
  });
  assert.deepStrictEqual(years, [30, 60]);
});

check("a press on Details works, even if the year changes before the release", { size: [1280, 800] }, async page => {
  await page.evaluate(() => { look.year(30); GovApp.select(6, true); });
  const button = await page.locator("#peek button").boundingBox();
  await page.mouse.move(button.x + button.width / 2, button.y + button.height / 2); await page.mouse.down();
  await page.evaluate(() => GovApp.setYear(60)); await frames(page);
  await page.mouse.up();
  await page.waitForFunction(() => scrollY > 300, null, { timeout: 5000 });
});

check("at the fastest speed every press on a leader counts, and the century plays on", { size: [1280, 800] }, async page => {
  await page.selectOption("#speed", "12"); await page.click("#play");
  await page.waitForFunction(() => +document.querySelector("#year-count").textContent > 3);
  for (let n = 0; n < 8; n++) {
    const [x, y] = await page.evaluate(n => { const r = document.querySelectorAll("#leaders button")[n].getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, n % 5);
    await page.mouse.move(x, y); await page.mouse.down(); await page.waitForTimeout(100); await page.mouse.up();
    assert.strictEqual(await chosenName(page), await page.evaluate(() => look.pressed), `press ${n + 1}`);
  }
  // The right button gives no click, so nothing may wait for one.
  await page.mouse.down({ button: "right" });
  const year = +await page.textContent("#year-count");
  await page.waitForFunction(y => +document.querySelector("#year-count").textContent > y || y === 100, year, { timeout: 5000 });
});

check("the names on the map and the list of leaders change in the same frame", { size: [1280, 800] }, async page => {
  await page.selectOption("#speed", "12"); await page.click("#play");
  const { orders, late } = await page.evaluate(() => new Promise(done => {
    const all = s => [...document.querySelectorAll(s)], orders = new Set(); let late = 0;
    requestAnimationFrame(function look() {
      const year = +document.querySelector("#year-count").textContent, list = all("#leaders span").slice(0, 3).map(e => e.textContent).join();
      const map = all(".label:not([hidden])").filter(l => l.dataset.rank).sort((a, b) => a.dataset.rank - b.dataset.rank).map(l => l.textContent).join();
      if (year) { orders.add(list); if (list !== map) late++; }
      year < 40 ? requestAnimationFrame(look) : done({ orders: orders.size, late });
    });
  }));
  assert.ok(orders > 3, "the leaders hardly changed, so this test proves nothing");
  assert.strictEqual(late, 0, `the map was behind in ${late} frames`);
});

check("on a phone a finger that scrolls the ranking neither stops the century nor chooses", { size: [390, 844], touch: true }, async page => {
  await page.evaluate(() => { look.year(30); document.querySelector("#rank-list").scrollIntoView({ behavior: "instant" }); });
  await frames(page);
  const before = await chosenName(page), from = await page.evaluate(() => scrollY), touch = await finger(page);
  await touch("touchStart", 150, 600);
  for (let y = 590; y >= 400; y -= 10) await touch("touchMove", 150, y);
  assert.ok(await page.evaluate(() => look.pressed), "the finger did not start on a row");
  await page.evaluate(() => GovApp.setYear(60));
  assert.strictEqual(await page.textContent("#year-count"), "60");
  await touch("touchEnd");
  await frames(page);
  assert.ok(await page.evaluate(() => scrollY) > from + 50, "the page did not scroll");
  assert.strictEqual(await chosenName(page), before);
});

check("the keyboard focus stays where it is while the ranking changes", { size: [1280, 800] }, async page => {
  const { rising, left } = await page.evaluate(() => {
    look.year(30); const early = look.ranking();
    look.year(60); const late = look.ranking();
    const rising = early.reduce((a, b) => early.indexOf(b) - late.indexOf(b) > early.indexOf(a) - late.indexOf(a) ? b : a);
    let left = 0; addEventListener("blur", () => left++, true);
    look.year(30); look.find("#rank-list button", rising).focus(); left = 0;
    for (let y = 31; y <= 60; y++) GovApp.setYear(y);
    return { rising, left, moved: early.indexOf(rising) - late.indexOf(rising) };
  });
  assert.strictEqual(left, 0, "the row lost the focus on the way");
  assert.strictEqual(await page.evaluate(() => document.activeElement.querySelector(".name")?.textContent), rising);
  assert.ok(await page.evaluate(() => { look.year(30); const third = document.querySelectorAll("#leaders button")[2]; third.focus(); GovApp.setYear(60); return document.activeElement === third; }), "the list of leaders lost the focus");
  assert.deepStrictEqual(await page.evaluate(() => look.ranking().slice(0, 5)), await page.evaluate(() => [...document.querySelectorAll("#leaders span")].map(e => e.textContent)));
});

for (const size of [[390, 844], [1280, 800]]) check(`at ${size.join(" by ")} the page does not scroll by itself while the ranking changes`, { size }, async page => {
  const moved = await page.evaluate(async () => {
    look.year(20); document.querySelector("#rank-list").scrollIntoView({ behavior: "instant" }); scrollBy({ top: 120, behavior: "instant" });
    const from = scrollY;
    for (let y = 21; y <= 60; y++) { GovApp.setYear(y); await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))); }
    return scrollY - from;
  });
  assert.strictEqual(moved, 0);
});

// ---- what the page says ----------------------------------------------------
check("the list of leaders and the score card give the names, scores and colours of the year", { size: [1280, 800] }, async page => {
  const wrong = await page.evaluate(() => {
    const wrong = [], text = (e, s) => e.querySelector(s).textContent, color = e => getComputedStyle(e.querySelector(".dot")).backgroundColor;
    for (const [y, i] of [[30, 6], [80, 20]]) {
      look.year(y); GovApp.select(i, true);
      const rows = document.querySelectorAll("#rank-list button");
      document.querySelectorAll("#leaders button").forEach((b, n) => {
        const score = parseFloat(text(b, "b")) || 0;
        if (text(b, "span") !== text(rows[n], ".name") || Math.abs(score - text(rows[n], ".val")) > .56 || color(b) !== color(rows[n])) wrong.push(`year ${y}, place ${n + 1}: ${b.textContent}`);
      });
      const bars = [...document.querySelectorAll("#peek .bars > div")].map(e => `${e.firstChild.textContent} ${e.lastChild.textContent}`).join(", ");
      const card = `${text(document, "#peek h3")}: ${bars}`, radar = text(document, "#radar title");
      if (card !== radar) wrong.push(`year ${y}: the card says ${card}, the radar chart ${radar}`);
    }
    return wrong;
  });
  assert.deepStrictEqual(wrong, []);
});

check("no island has a medal in year 0, when everyone is level", { size: [1280, 800] }, async page => {
  const medals = y => page.evaluate(y => { look.year(y); return [...document.querySelectorAll(".label")].filter(l => !l.hidden && l.dataset.rank).length; }, y);
  assert.strictEqual(await medals(0), 0);
  assert.strictEqual(await medals(50), 3);
  assert.doesNotMatch(await page.innerText("#leaders"), /level/);
  assert.strictEqual(await medals(0), 0);
  assert.strictEqual(await page.innerText("#leaders"), "Everyone starts level. Press play.");
});

const runHistories = async page => { await page.locator("#run-histories").click(); await page.waitForFunction(() => !document.querySelector("#run-histories").disabled, null, { timeout: 60000 }); };
check("the luck table says when it no longer fits the priorities or assumptions", { size: [1280, 800] }, async page => {
  const note = () => page.textContent("#monte-status"), priority = name => page.getByRole("button", { name, exact: true }).click();
  const current = /scored with your current priorities/, old = /use earlier priorities or assumptions/;
  await runHistories(page); assert.match(await note(), current);
  await priority("Get rich"); assert.match(await note(), old);
  await priority("Balanced"); assert.match(await note(), current);
  await page.focus("#dial-0"); await page.keyboard.press("ArrowLeft"); assert.match(await note(), old);
  await runHistories(page); assert.match(await note(), current);
  await page.evaluate(() => { document.querySelector("#run-histories").click(); [...document.querySelectorAll("#presets button")].find(b => b.textContent === "Order above all").click(); });
  await page.waitForFunction(() => !document.querySelector("#run-histories").disabled, null, { timeout: 60000 });
  assert.match(await note(), old, "the priorities changed during the run");
});

check("the score card stays steady under the mouse", { size: [1280, 800] }, async page => {
  await page.evaluate(() => { look.year(50); window.changes = 0; new MutationObserver(list => { changes += list.length; }).observe(document.querySelector("#peek"), { attributeFilter: ["hidden"] }); });
  const spots = await page.evaluate(() => look.spots());
  await page.mouse.move(spots[0].x, spots[0].y); await frames(page);
  const card = await page.locator("#peek").boundingBox(), under = spots.filter(p => p.x > card.x && p.x < card.x + card.width && p.y > card.y && p.y < card.y + card.height);
  assert.ok(under.length, "no island lies under the card at this size, so this test proves nothing");
  for (const p of under) {
    await page.mouse.move(5, 300); await frames(page);
    await page.evaluate(() => { changes = 0; });
    for (let dx = -12; dx <= 0; dx++) { await page.mouse.move(p.x + dx, p.y); await page.waitForTimeout(16); }
    await page.waitForTimeout(150);
    assert.deepStrictEqual([await page.evaluate(() => changes), await page.locator("#peek").isVisible()], [1, true]);
  }
});

check("a name on the map does not blink while the mouse moves over it", { size: [1280, 800] }, async page => {
  await page.evaluate(() => look.year(50));
  const spots = await page.evaluate(() => look.spots()), blinking = [];
  let reached = 0;
  for (let i = 0; i < spots.length; i++) {
    const name = () => page.evaluate(i => { const l = document.querySelectorAll(".label")[i], r = l.getBoundingClientRect(); return !l.hidden && { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2, text: l.textContent }; }, i);
    await page.mouse.move(5, 300); await frames(page);
    if (await name()) continue; // one of the first three, whose name is always there
    await page.mouse.move(spots[i].x, spots[i].y); await frames(page);
    const at = await name();
    if (!at) continue; // the island's middle lies under a panel
    reached++;
    await page.evaluate(i => {
      const label = document.querySelectorAll(".label")[i]; let was = false; window.changes = 0;
      window.watch = requestAnimationFrame(function look() { if (label.hidden !== was) { was = !was; changes++; } watch = requestAnimationFrame(look); });
    }, i);
    for (let dx = 0; dx < 6; dx++) { await page.mouse.move(at.x + dx, at.y); await frames(page); }
    const changes = await page.evaluate(() => { cancelAnimationFrame(watch); return changes; });
    if (changes > 2) blinking.push(`${at.text}: ${changes} times`); // twice is fine: the mouse can cross a gap between two hills
  }
  assert.ok(reached > 20, `only ${reached} names appeared`);
  assert.deepStrictEqual(blinking, []);
});

// ---- weather and sky -------------------------------------------------------
for (const reduced of [false, true]) check(reduced ? "with reduced motion the rain stands still" : "the rain falls in a flood year", { size: [1280, 800], reduced }, async page => {
  const flood = await page.evaluate(() => {
    for (let n = 0; n < 60; n++) {
      const tick = [...document.querySelectorAll("#ticks span")].find(e => e.title.includes("Great flood"));
      if (tick) return +tick.title.match(/\d+/)[0];
      document.querySelector("#new-history").click();
    }
  });
  const drops = () => page.evaluate(() => [...look.points().geometry.attributes.position.array.slice(0, 90)]);
  await page.evaluate(y => look.year(y), flood);
  const first = await drops();
  await frames(page); await page.waitForTimeout(200);
  (reduced ? assert.deepStrictEqual : assert.notDeepStrictEqual)(await drops(), first);
});

check("no star stands between the camera and the sea", { size: [1280, 800], dark: true }, async page => {
  const { stars, sea } = await page.evaluate(() => ({ stars: [...look.points(500).geometry.attributes.position.array], sea: look.sea() }));
  const inside = stars.filter((_, i) => i % 3 === 0 && Math.max(Math.abs(stars[i]), Math.abs(stars[i + 2])) < sea);
  assert.strictEqual(inside.length, 0, `${inside.length} of ${stars.length / 3} stars are above the sea`);
});
