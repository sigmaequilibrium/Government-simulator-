/* Systems, families and dials. Every number here is a judgement call by the
   author of the model, not a measurement. Change them and see what happens. */
(function (root) {
  "use strict";

  const DIALS = [
    ["Growth drive", "How hard the system pushes for output"],
    ["Sharing", "How much income and services are redistributed"],
    ["Liberty", "Room for speech, movement, belief and enterprise"],
    ["Limits on power", "Courts, press, elections and other checks"],
    ["Learning", "Schooling, research and willingness to correct mistakes"],
    ["Crisis teamwork", "Ability to act together quickly"],
    ["Care for nature", "Protection of land, water and climate"],
    ["Openness", "Trade, migration and exchange of ideas"],
    ["Long view", "Weight given to people not yet born"],
    ["Participation", "How many people get a real say"]
  ];

  const MEASURES = [
    ["prosperity", "Prosperity"],
    ["wellbeing", "Wellbeing"],
    ["equality", "Equality"],
    ["freedom", "Freedom"],
    ["stability", "Stability"],
    ["nature", "Nature"]
  ];

  const FAMILIES = [
    { id: "democracy", name: "Democracies", color: "#3f8cff" },
    { id: "crown", name: "Crowns & traditions", color: "#b176e8" },
    { id: "command", name: "Strong rule", color: "#e5534b" },
    { id: "collective", name: "Collective ownership", color: "#ff8a3d" },
    { id: "market", name: "Markets & property", color: "#f2bd2c" },
    { id: "invented", name: "Experiments", color: "#22c5a8" }
  ];

  // [name, family, landmark, description, main risk, dials]
  // Dial order matches DIALS above, each from 0 to 10.
  const RAW = [
    // Democracies
    ["Social democracy", "democracy", "dome", "Private markets operate alongside broad public services, collective bargaining and social protections.", "Costly services can strain budgets when growth slows.", [7,7,8,8,7,7,6,8,6,7]],
    ["Presidential republic", "democracy", "dome", "A directly elected president and a separate legislature share and contest power.", "Deadlock between branches, or a president who outgrows the checks.", [7,4,7,6,6,7,4,7,3,5]],
    ["Parliamentary republic", "democracy", "dome", "The government answers to an elected parliament and falls when it loses that support.", "Short-lived coalitions can put off hard choices.", [6,5,8,8,7,6,6,7,5,6]],
    ["Direct democracy", "democracy", "forum", "Citizens vote on most laws and budgets themselves.", "Voter fatigue, and majorities overriding minorities.", [5,6,7,6,5,4,5,6,4,10]],
    ["Liquid democracy", "democracy", "spire", "People vote directly or lend their vote, topic by topic, to someone they trust.", "Votes can pile up behind a few popular delegates.", [6,6,8,6,7,5,5,8,5,9]],
    ["Sortition assembly", "democracy", "forum", "Lawmakers are drawn by lot from the whole population and serve short terms.", "Inexperienced members may lean heavily on staff and experts.", [5,7,8,8,7,5,7,6,7,8]],
    ["Federal cantons", "democracy", "forum", "Small self-governing regions share a thin federal layer and frequent referendums.", "Slow joint action and uneven services between regions.", [6,5,8,9,7,5,6,7,6,8]],

    // Crowns and traditions
    ["Constitutional monarchy", "crown", "palace", "A hereditary head of state reigns while an elected government rules under law.", "Inherited privilege persists, and the settlement depends on restraint.", [6,6,8,8,7,7,6,8,6,6]],
    ["Absolute monarchy", "crown", "palace", "A hereditary ruler holds final authority over law, budget and appointments.", "Everything depends on the ruler and the next succession.", [6,3,3,1,4,6,3,5,6,1]],
    ["Feudalism", "crown", "castle", "Land and protection are exchanged for service through layers of inherited obligation.", "Little mobility, little innovation and frequent private war.", [2,1,2,2,1,3,4,2,3,1]],
    ["Theocracy", "crown", "temple", "Religious authorities hold or veto political power and law follows doctrine.", "Dissent becomes heresy, and errors are hard to admit.", [4,5,2,2,3,7,4,2,6,2]],
    ["Elder council", "crown", "temple", "Respected elders decide by consultation, custom and consensus.", "Slow to adapt, and younger voices carry little weight.", [3,6,4,4,3,6,8,3,7,3]],

    // Strong rule
    ["Fascism", "command", "fortress", "An authoritarian nationalist state subordinates pluralism and independent organizations to centralized rule.", "Persecution and war. Historically it killed millions.", [5,1,0,0,2,7,2,1,1,0]],
    ["Military junta", "command", "fortress", "Officers suspend civilian politics and govern by command.", "Repression, coups against the coup, and no orderly exit.", [4,2,1,0,2,8,2,3,2,0]],
    ["State capitalism", "command", "tower", "The state guides or owns major firms while using markets to organize much economic activity.", "Favoured firms and officials protect one another.", [8,4,2,2,6,8,3,7,6,1]],
    ["Oligarchy", "command", "tower", "A small circle of powerful families or insiders controls the state.", "Rules bend to insiders and public trust drains away.", [6,1,4,2,4,4,2,5,2,1]],
    ["Technocracy", "command", "antenna", "Appointed specialists run policy by evidence and performance targets.", "Experts can be confidently wrong with nobody able to remove them.", [7,5,5,4,9,7,6,7,8,2]],
    ["Meritocratic exam state", "command", "pagoda", "Officials are chosen and promoted through hard examinations and reviews.", "The exam becomes the goal and an elite reproduces itself.", [7,4,3,3,8,7,4,5,7,1]],

    // Collective ownership
    ["Democratic socialism", "collective", "hall", "Democratic institutions direct more ownership and investment toward social and worker goals.", "Public firms can be slow to close what no longer works.", [5,8,7,7,6,6,6,6,6,8]],
    ["Market socialism", "collective", "factory", "Firms compete in markets but are owned by their workers or the public.", "Worker-owners may resist hiring and risky investment.", [6,8,6,6,6,6,5,6,5,7]],
    ["Soviet-style communism", "collective", "factory", "A centralized one-party state directs most production and political institutions.", "Shortages and repression. Historically it killed millions.", [5,7,1,1,3,7,2,1,3,1]],
    ["Social anarchism", "collective", "tent", "Decentralized voluntary communities coordinate shared resources and decisions.", "Hard to mount a large response to a large threat.", [4,8,8,6,5,2,7,5,6,9]],
    ["Communist ideal (theory)", "collective", "tent", "A hypothetical classless and stateless society that shares according to need. Never reached.", "No known route gets there and stays there.", [5,10,8,5,4,4,7,5,6,9]],

    // Markets and property
    ["Free-market capitalism", "market", "tower", "Markets and private ownership coordinate most production, with public rules varying by society.", "Crashes, inequality and unpriced damage to nature.", [9,3,8,6,7,5,3,9,3,5]],
    ["Libertarianism", "market", "spire", "A limited state leaves wide room for individual liberty and private exchange.", "Thin safety nets and weak answers to shared problems.", [8,2,9,6,7,3,2,9,3,4]],
    ["Anarcho-capitalism", "market", "tent", "Private property and voluntary contracts replace most or all state institutions.", "Private enforcers can become unaccountable rulers.", [7,1,7,2,6,1,1,8,2,2]],
    ["Corporate city-state", "market", "tower", "A company owns the territory and runs government as a service to residents.", "Residents are customers with few rights and costly exits.", [9,2,4,2,7,6,2,9,4,1]],

    // Experiments
    ["Trialism", "invented", "antenna", "Laws are treated as experiments and expire unless evidence supports keeping them.", "Constant review can whipsaw people who need certainty.", [6,6,8,8,10,4,6,7,6,6]],
    ["Commonwealth Model", "invented", "windmill", "Markets and worker shares coexist with a dividend from land and natural resources.", "The dividend can become a political bidding war.", [7,7,8,8,6,5,8,7,7,6]],
    ["The Archipelago", "invented", "windmill", "People choose a government as a membership, so different arrangements coexist.", "Sorting by wealth and belief, and nobody owns shared problems.", [7,5,9,6,8,3,5,9,4,6]],
    ["The Relay", "invented", "forum", "Under-35s oversee climate and debt, ages 35–60 the economy, over-60s courts; any two can block the third.", "A two-group veto can deadlock urgent action.", [6,6,7,7,6,5,8,6,9,7]],
    ["The Mortal State", "invented", "pagoda", "Every company, ministry and party is wound up at 40, with assets split between its people and new founders.", "Dissolution can destroy expertise and long-term investment.", [6,6,7,8,8,3,5,7,3,6]],
    ["The Two-Coin Republic", "invented", "hall", "Market coins buy goods; care coins earned by caregiving or volunteering alone fund campaigns and office.", "Tying office to care work may exclude people and invite disputes.", [5,7,7,6,6,6,6,6,6,7]],
    ["Futarchy", "invented", "antenna", "Voters choose the goals and prediction markets choose the policies expected to reach them.", "Markets can be manipulated, and goals are hard to measure.", [8,4,7,6,9,5,4,8,6,5]],
    ["Algorithmic rule", "invented", "cube", "Software allocates budgets and enforces rules from live data, overseen by a small board.", "Whoever controls the code controls the country.", [8,5,3,2,8,9,6,6,7,1]],
    ["Eco-republic", "invented", "windmill", "An elected government bound by hard ecological limits and a steady-state economy.", "Low growth tests patience when people want more.", [2,7,6,7,7,6,10,5,10,6]]
  ];

  const SYSTEMS = RAW.map(([name, family, mark, description, risk, dials], id) =>
    ({ id, name, family, mark, description, risk, dials }));

  const api = { DIALS, MEASURES, FAMILIES, SYSTEMS };
  root.GovData = api;
  if (typeof module !== "undefined") module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
