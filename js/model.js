/* The simulation. No DOM here, so the page, the 500-history run and the tests
   all use exactly the same equations. */
(function (root) {
  "use strict";

  const YEARS = 100;
  const COLLAPSE_AT = 16;
  const clamp = (v, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));

  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // weight = relative chance of being the event in a year that has one.
  const EVENTS = [
    { id: "crash", name: "Financial crash", icon: "📉", weight: 1.3, years: 2 },
    { id: "pandemic", name: "Pandemic", icon: "🦠", weight: 0.9, years: 2 },
    { id: "drought", name: "Long drought", icon: "🌵", weight: 1.0, years: 3 },
    { id: "war", name: "War threat", icon: "⚔️", weight: 1.0, years: 3 },
    { id: "scandal", name: "Corruption scandal", icon: "💼", weight: 1.1, years: 1 },
    { id: "flood", name: "Great flood", icon: "🌊", weight: 0.9, years: 1 },
    { id: "energy", name: "Energy shock", icon: "⚡", weight: 0.9, years: 2 },
    { id: "refugees", name: "Refugee wave", icon: "⛵", weight: 0.8, years: 2 },
    { id: "boom", name: "Technology boom", icon: "🚀", weight: 1.3, years: 3, good: true },
    { id: "bloom", name: "Cultural flowering", icon: "🎭", weight: 0.6, years: 2, good: true }
  ];

  function makeEvents(seed) {
    const random = rng((seed ^ 0x9e3779b9) >>> 0);
    const total = EVENTS.reduce((s, e) => s + e.weight, 0);
    const out = new Array(YEARS + 1).fill(null);
    let quiet = 3;
    for (let y = 1; y <= YEARS; y++) {
      const roll = random(), pick = random() * total, size = random();
      if (quiet > 0) { quiet--; continue; }
      if (roll >= 0.17) continue;
      let acc = 0;
      const type = EVENTS.find(e => (acc += e.weight) >= pick) || EVENTS[0];
      out[y] = { ...type, z: 0.6 + size * 0.8 };
      quiet = type.years;
    }
    return out;
  }

  function initialState() {
    return { income: 1, education: 40, health: 50, capture: 30, equality: 50, freedom: 50, trust: 50, nature: 70, stability: 60, debt: 30, growth: 1.5 };
  }

  const prosperityOf = income => clamp(22 + 30 * Math.log(Math.max(0.2, income)));

  function snapshot(s, collapses) {
    return {
      prosperity: prosperityOf(s.income),
      wellbeing: clamp((s.health + s.education) / 2),
      equality: s.equality, freedom: s.freedom, stability: s.stability, nature: s.nature,
      income: s.income, education: s.education, health: s.health, capture: s.capture,
      trust: s.trust, debt: s.debt, growth: s.growth, collapses
    };
  }

  // The immediate damage (or gift) of one year of an event. Returns the hit to stability.
  function applyEvent(s, d, ev, share) {
    const [growth, sharing, liberty, limits, learning, teamwork, care, openness, longview] = d;
    const z = ev.z * share;
    // Coordination, competence and trust soften a blow.
    const soft = clamp(1.45 - 0.05 * teamwork - 0.025 * learning - 0.004 * s.trust, 0.45, 1.45);
    switch (ev.id) {
      case "crash":
        s.income *= 1 - z * (0.04 + 0.006 * growth + 0.002 * openness - 0.002 * sharing);
        s.debt += 9 * z;
        s.equality -= z * (7 - 0.5 * sharing);
        return z * soft * (15 - 0.6 * sharing);
      case "pandemic":
        s.health -= 9 * z * soft;
        s.income *= 1 - 0.05 * z * soft;
        s.debt += 7 * z;
        return 13 * z * soft;
      case "drought":
        s.nature -= 6 * z * (1.2 - 0.07 * care);
        s.health -= 3 * z;
        s.income *= 1 - 0.04 * z * (1.3 - 0.05 * openness);
        return 13 * z * clamp(1.5 - 0.055 * care - 0.03 * teamwork - 0.03 * sharing, 0.4, 1.5);
      case "war":
        s.income *= 1 - 0.045 * z * soft;
        s.freedom -= z * (9 - 0.7 * limits);
        s.debt += 9 * z;
        return 18 * z * clamp(1.5 - 0.09 * teamwork, 0.55, 1.5);
      case "scandal": {
        const rot = s.capture;
        s.capture -= z * limits * 1.4;                // checked states clean house
        s.trust -= z * (4 + rot * 0.14);
        return z * rot * 0.26 * (1.25 - 0.05 * liberty);
      }
      case "flood":
        s.nature -= 3 * z;
        s.income *= 1 - z * (0.06 - 0.003 * longview);
        return 14 * z * clamp(1.4 - 0.05 * longview - 0.04 * teamwork - 0.02 * care, 0.4, 1.4);
      case "energy":
        s.income *= 1 - z * (0.055 - 0.0025 * care - 0.0015 * longview);
        return 11 * z * soft;
      case "refugees":
        s.income *= 1 + 0.001 * z * openness;
        s.trust -= z * (9 - 0.6 * openness);
        return 12 * z * clamp(1.4 - 0.05 * openness - 0.04 * sharing - 0.02 * teamwork, 0.4, 1.4);
      case "boom":
        s.income *= 1 + z * (0.004 * learning + 0.003 * openness + 0.002 * growth);
        s.equality -= z * (10 - sharing) * 0.8;
        return 0;
      case "bloom":
        s.education += 5 * z * (0.3 + 0.07 * liberty);
        s.trust += 6 * z * (0.3 + 0.07 * liberty);
        return -6 * z;
      default:
        return 0;
    }
  }

  // Advance one island by one year. Mutates s; returns what happened locally.
  function step(s, d, ev, share, random) {
    const [growth, sharing, liberty, limits, learning, teamwork, care, openness, longview, voice] = d;
    const n = a => (random() - 0.5) * a;
    const notes = [], before = s.income;

    // Unchecked power drifts towards capture by insiders.
    s.capture += (clamp(92 - 6 * limits - 2.2 * voice - 0.8 * liberty) - s.capture) * 0.045 + n(2.4);
    const clean = 1 - s.capture / 270;

    s.freedom += ((6.8 * liberty + 1.6 * openness + 1.6 * voice) * clean * 1.12 - s.freedom) * 0.08 + n(2);
    s.equality += (16 + 6.6 * sharing + 0.9 * voice - 0.2 * s.capture - 0.6 * growth - s.equality) * 0.065 + n(2);
    s.education += (16 + 6.2 * learning + 1.4 * sharing + 5 * Math.log(Math.max(0.3, s.income)) - s.education) * 0.05 + n(1);
    s.health += (22 + 2.6 * sharing + 2 * learning + 0.18 * s.nature + Math.min(20, 9 * Math.log(Math.max(0.3, s.income))) - s.health) * 0.06 + n(1.2);
    s.trust += (0.26 * s.equality + 0.22 * s.freedom + 0.24 * (100 - s.capture) + 1.6 * teamwork + 1.2 * voice - s.trust) * 0.06 + n(2);

    // Growth comes from ideas and effort, and is lost to rent-seeking, distrust and damage.
    const ideas = 0.42 * s.education / 100 + 0.24 * s.freedom / 100 + 0.2 * openness / 10 + 0.14 * longview / 10;
    s.growth = -0.15 + 2.0 * ideas + 0.17 * growth
      + 0.006 * (s.trust - 50)
      - 0.009 * s.capture
      - 0.022 * Math.max(0, 55 - s.nature)
      - 0.006 * Math.max(0, s.debt - 80)
      - 0.03 * Math.max(0, s.equality - 72)     // very flat rewards blunt effort
      - 0.12 * Math.log(Math.max(1, s.income))  // catching up gets harder
      + n(1.8);
    s.income *= 1 + s.growth / 100;

    s.nature += 0.085 * care + 0.035 * longview + 0.012 * learning
      - 0.075 * growth - 0.09 * Math.log(1 + s.income) - 0.004 * Math.max(0, s.nature - 75) * 5 + n(1);

    s.debt += 1.6 + 0.15 * sharing + 0.07 * voice - 0.18 * longview - 0.12 * limits - 0.38 * s.growth + n(2);

    let hit = ev ? applyEvent(s, d, ev, share) : 0;

    // Closed systems face succession fights that open ones settle at the ballot box.
    const feud = Math.max(0, s.capture - 45) / 900 * (1.2 - limits / 10);
    if (random() < feud) { hit += 14 + random() * 12; s.trust -= 5; notes.push("succession"); }

    const prosperity = prosperityOf(s.income);
    const target = 8 + 0.17 * s.equality + 0.12 * s.freedom + 0.17 * prosperity + 0.24 * s.trust
      + 1.9 * teamwork
      + 0.1 * Math.max(0, 60 - s.freedom)        // repression buys quiet for a while
      - 0.1 * s.capture
      - 0.08 * Math.max(0, s.debt - 70)
      - 0.22 * Math.max(0, 50 - s.nature);
    s.stability += (target - s.stability) * 0.11 + n(3.5) - hit;

    let collapsed = false;
    if (s.stability < COLLAPSE_AT) {
      collapsed = true;
      s.income *= 0.8;
      s.capture = 48;
      s.stability = 42;
      s.equality -= 5;
      s.freedom = s.freedom * 0.8 + 6;
      s.trust -= 10;
      s.education -= 5;
      s.health -= 8;
      s.debt *= 0.55;
      notes.push("collapse");
    }

    s.capture = clamp(s.capture);
    for (const k of ["freedom", "equality", "education", "health", "trust", "nature", "stability"]) s[k] = clamp(s[k]);
    s.debt = clamp(s.debt, 0, 220);
    s.income = Math.max(0.25, s.income);
    // Report what income really did this year, with any event and collapse counted in.
    s.growth = (s.income / before - 1) * 100;
    return { collapsed, notes };
  }

  // Which event is in force in year y, and how much of it lands that year.
  function eventShare(events, y) {
    for (let back = 0; back < 3; back++) {
      const ev = events[y - back];
      if (ev) return back < ev.years ? { ev, share: back === 0 ? (ev.years === 1 ? 1 : 0.66) : 0.34 / (ev.years - 1) } : null;
    }
    return null;
  }

  function simulateSystem(dials, id, seed, events) {
    const random = rng((seed ^ Math.imul(id + 1, 0x45d9f3b)) >>> 0);
    const s = initialState();
    let collapses = 0;
    const history = [snapshot(s, 0)];
    const log = [];
    for (let y = 1; y <= YEARS; y++) {
      const active = eventShare(events, y);
      const result = step(s, dials, active && active.ev, active && active.share, random);
      if (result.collapsed) collapses++;
      for (const note of result.notes) log.push({ year: y, type: note });
      history.push(snapshot(s, collapses));
    }
    return { history, log, collapses };
  }

  function simulate(systems, seed) {
    const events = makeEvents(seed);
    return { events, runs: systems.map((sys, i) => simulateSystem(sys.dials, i, seed, events)) };
  }

  // Weighted average of the six measures. All-zero weights count everything equally.
  function score(state, weights) {
    const keys = ["prosperity", "wellbeing", "equality", "freedom", "stability", "nature"];
    let total = 0, sum = 0;
    keys.forEach((k, i) => { total += weights[i]; sum += weights[i] * state[k]; });
    return total ? sum / total : keys.reduce((a, k) => a + state[k], 0) / keys.length;
  }

  // One batch of a many-histories run; call repeatedly to keep a page responsive.
  function sampleHistories(systems, weights, seed, from, to, acc) {
    acc = acc || systems.map(() => ({ scores: [], collapses: 0, survived: 0 }));
    for (let h = from; h < to; h++) {
      const run = simulate(systems, (seed ^ Math.imul(h + 1, 0x27d4eb2d)) >>> 0);
      run.runs.forEach((r, i) => {
        acc[i].scores.push(score(r.history[YEARS], weights));
        acc[i].collapses += r.collapses;
        if (!r.collapses) acc[i].survived++;
      });
    }
    return acc;
  }

  function summarise(acc) {
    return acc.map(a => {
      const s = a.scores.slice().sort((x, y) => x - y), n = s.length;
      return {
        mean: s.reduce((x, y) => x + y, 0) / n,
        low: s[Math.floor(n * 0.1)],
        high: s[Math.min(n - 1, Math.floor(n * 0.9))],
        collapses: a.collapses / n,
        survived: a.survived / n
      };
    });
  }

  const api = { YEARS, EVENTS, clamp, rng, makeEvents, simulate, simulateSystem, score, sampleHistories, summarise, prosperityOf };
  root.GovModel = api;
  if (typeof module !== "undefined") module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
