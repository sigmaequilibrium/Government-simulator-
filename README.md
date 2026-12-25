# Thirty-six islands, 100 years

An interactive thought experiment. Thirty-six systems of government start from the same point, face the same shocks for a century, and drift apart. It is a toy model for discussion, not evidence about real societies.

- A 3D archipelago where each island's town, walls, forests and shoreline show how it is doing.
- Six scores (prosperity, wellbeing, equality, freedom, stability, nature) with your own priority weights.
- Compare up to three systems, read each island's chronicle, and change its ten assumptions.
- Re-run the century 500 times to see how much is luck.

## Run it

Open `index.html` in a modern browser. There is no build step and nothing is loaded from the internet.

To publish with GitHub Pages: **Settings → Pages → Deploy from a branch**, pick the default branch and `/ (root)`. The page will be at `https://sigmaequilibrium.github.io/Government-simulator-/`.

## Layout

| File | What is in it |
| --- | --- |
| `js/data.js` | The systems, families, dials and measures |
| `js/model.js` | The simulation equations (no DOM) |
| `js/scene.js` | The 3D map |
| `js/app.js` | Controls, rankings and charts |
| `js/vendor/` | Three.js r128 (MIT) |
| `fonts/` | Familjen Grotesk and Fraunces (SIL OFL) |

## Tests

The model, with nothing to install:

```
node --test
```

The page in a real browser:

```
npm install
npx playwright install chromium
npm run test:browser
```

GitHub runs both on every pull request. `package.json` is only there for the tests.

## Changing the model

Add or edit a row in `js/data.js` to change a system. If you add or remove a row, also change the count in `tests/model.test.js` and the words “Thirty-six” in `index.html` and in this file. The equations are in `step` and `applyEvent` in `js/model.js`. Every coefficient is a judgement call, so treat the ranking as a description of these assumptions.
