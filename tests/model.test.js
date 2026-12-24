"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const Data = require("../js/data.js");
const Model = require("../js/model.js");

const weights = [5, 5, 5, 5, 5, 5];

test("36 systems, each fully described", () => {
  assert.strictEqual(Data.SYSTEMS.length, 36, "the number of systems changed: see “Changing the model” in README.md");
  assert.strictEqual(new Set(Data.SYSTEMS.map(s => s.name)).size, 36);
  for (const s of Data.SYSTEMS) {
    assert.ok(Data.FAMILIES.some(f => f.id === s.family), s.name);
    assert.ok(s.description && s.risk && s.mark, s.name);
    assert.strictEqual(s.dials.length, Data.DIALS.length, s.name);
    assert.ok(s.dials.every(d => Number.isInteger(d) && d >= 0 && d <= 10), s.name);
  }
});

test("the page and the README name the right number of systems", () => {
  const tens = ["twenty", "thirty", "forty", "fifty"], ones = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
  const count = Data.SYSTEMS.length, inWords = [tens[Math.floor(count / 10) - 2], ones[count % 10 - 1]].filter(Boolean).join("-");
  for (const file of ["index.html", "README.md"]) {
    const said = fs.readFileSync(path.join(__dirname, "..", file), "utf8").toLowerCase().match(new RegExp(`\\b(${tens.join("|")})(-(${ones.join("|")}))?\\b`, "g"));
    assert.deepStrictEqual([...new Set(said)], [inWords], `${file} has to say ${inWords}`);
  }
});

test("the same seed gives the same century", () => {
  assert.deepStrictEqual(Model.simulate(Data.SYSTEMS, 42), Model.simulate(Data.SYSTEMS, 42));
  assert.notDeepStrictEqual(Model.simulate(Data.SYSTEMS, 42).events, Model.simulate(Data.SYSTEMS, 43).events);
});

test("values stay finite and in range, even at the extremes of every dial", () => {
  const extremes = [0, 10].map(v => ({ dials: Array(Data.DIALS.length).fill(v) }));
  for (let seed = 0; seed < 50; seed++) {
    for (const run of Model.simulate(Data.SYSTEMS.concat(extremes), seed * 7919).runs) {
      assert.strictEqual(run.history.length, Model.YEARS + 1);
      for (const state of run.history) {
        for (const value of Object.values(state)) assert.ok(Number.isFinite(value));
        for (const [key] of Data.MEASURES) assert.ok(state[key] >= 0 && state[key] <= 100, key);
      }
      assert.strictEqual(run.history[Model.YEARS].collapses, run.collapses);
    }
  }
});

test("everyone starts level", () => {
  const starts = Model.simulate(Data.SYSTEMS, 1).runs.map(r => JSON.stringify(r.history[0]));
  assert.strictEqual(new Set(starts).size, 1);
});

test("growth is the change in income over the year, with events and collapses", () => {
  for (const seed of [0x16a2026, 1, 2, 3, 4, 5]) {
    Model.simulate(Data.SYSTEMS, seed).runs.forEach(({ history }, i) => {
      for (let y = 1; y <= Model.YEARS; y++) {
        const real = (history[y].income / history[y - 1].income - 1) * 100;
        assert.ok(Math.abs(history[y].growth - real) < 1e-9, `${Data.SYSTEMS[i].name}, seed ${seed}, year ${y}: ${history[y].growth}% shown, ${real}% real`);
      }
    });
  }
});

test("the stated assumptions show up in the results", () => {
  const mean = dials => Model.summarise(Model.sampleHistories([{ dials }], weights, 5, 0, 100))[0];
  const base = Array(Data.DIALS.length).fill(5);
  const checked = base.slice(); checked[3] = 9;
  const unchecked = base.slice(); unchecked[3] = 1;
  assert.ok(mean(checked).mean > mean(unchecked).mean);
});

test("batched histories match one big run", () => {
  const whole = Model.sampleHistories(Data.SYSTEMS, weights, 9, 0, 40);
  const parts = Model.sampleHistories(Data.SYSTEMS, weights, 9, 20, 40, Model.sampleHistories(Data.SYSTEMS, weights, 9, 0, 20));
  assert.deepStrictEqual(parts, whole);
});
