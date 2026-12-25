/* The 3D archipelago. Takes plain numbers per island and draws them; it knows
   nothing about how they were calculated. */
(function (root) {
  "use strict";

  const SPACING = 9.6, R = 3.5, BUILDINGS = 20, TREES = 34, WALL = 28;
  const CLOSE = 46; // nearer than this, the camera is looking at a few islands and every one gets its name
  const WEATHER = {
    none: { sun: 0xffe2ad, power: 1.15, water: 0, tint: null },
    crash: { sun: 0xc4ccd8, power: 0.7, water: 0, tint: 0x8b94a3 },
    pandemic: { sun: 0xd6f0a6, power: 0.8, water: 0, tint: 0x9bbd6b },
    drought: { sun: 0xffa34a, power: 1.45, water: -0.14, tint: 0xd9914a },
    war: { sun: 0xff6a4d, power: 0.75, water: 0, tint: 0x8c3b3b },
    scandal: { sun: 0xd8c3f0, power: 0.85, water: 0, tint: 0x7c6a99 },
    flood: { sun: 0xaecbe8, power: 0.65, water: 0.3, tint: 0x4f6f8f, rain: true },
    energy: { sun: 0x9fb4e0, power: 0.55, water: 0, tint: 0x47547a, dim: true },
    refugees: { sun: 0xffd9a0, power: 1.0, water: 0.05, tint: null, boats: true },
    boom: { sun: 0xfff3d0, power: 1.35, water: 0, tint: null, sparks: 0x9ff3ff },
    bloom: { sun: 0xffd0e8, power: 1.25, water: 0, tint: null, sparks: 0xff9fd0 }
  };

  function create(container, data, options) {
    const T = root.THREE;
    const { onSelect, onHover, rng } = options;
    // Tall screens get a tall archipelago.
    const columns = () => container.clientWidth < container.clientHeight * .9 ? 4 : 6;
    let COLS = columns();
    const small = matchMedia("(max-width: 700px)").matches;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

    const renderer = new T.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(root.devicePixelRatio || 1, small ? 1.5 : 2));
    renderer.shadowMap.enabled = !small;
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    renderer.domElement.setAttribute("aria-label", data.SYSTEMS.length + " islands, one per system. Click an island to select it; drag to turn the view.");
    renderer.domElement.setAttribute("role", "img");
    container.appendChild(renderer.domElement);

    const labelLayer = document.createElement("div");
    labelLayer.className = "labels";
    container.appendChild(labelLayer);

    const scene = new T.Scene();
    scene.fog = new T.Fog(0x9fd3dd, 80, 190);
    const camera = new T.PerspectiveCamera(36, 1, 0.5, 500);

    const hemi = new T.HemisphereLight(0xdff4ff, 0x35584a, 0.7);
    const sun = new T.DirectionalLight(0xffe2ad, 1.55);
    sun.position.set(-30, 48, 22);
    sun.castShadow = renderer.shadowMap.enabled;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -38, right: 38, top: 38, bottom: -38, near: 10, far: 130 });
    sun.shadow.bias = -0.0008;
    scene.add(hemi, sun);

    // ---- shared helpers -------------------------------------------------
    const lambert = (color, extra) => new T.MeshLambertMaterial(Object.assign({ color }, extra));
    const M = new T.Matrix4(), P = new T.Vector3(), Q = new T.Quaternion(), S = new T.Vector3(), UP = new T.Vector3(0, 1, 0);
    function place(mesh, n, x, y, z, sx, sy, sz, turn) {
      P.set(x, y, z); S.set(sx, sy, sz); Q.setFromAxisAngle(UP, turn || 0);
      mesh.setMatrixAt(n, M.compose(P, Q, S));
    }
    function canvasTexture(w, h, draw) {
      const c = document.createElement("canvas"); c.width = w; c.height = h;
      draw(c.getContext("2d"), w, h);
      return new T.CanvasTexture(c);
    }
    const windows = lit => canvasTexture(32, 64, g => {
      g.fillStyle = lit ? "#000" : "#fff"; g.fillRect(0, 0, 32, 64);
      for (let y = 6; y < 58; y += 12) for (let x = 5; x < 28; x += 12) {
        g.fillStyle = lit ? ((x * 7 + y) % 5 ? "#ffd27a" : "#000") : "#7b8fa3";
        g.fillRect(x, y, 8, 7);
      }
    });
    const wallTex = windows(false), litTex = windows(true);
    const puffTex = canvasTexture(64, 64, g => {
      const grad = g.createRadialGradient(32, 32, 2, 32, 32, 31);
      grad.addColorStop(0, "rgba(255,255,255,.95)"); grad.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
    });

    // Join many coloured primitives into one geometry, so a landmark is one draw call.
    function merge(parts) {
      const pos = [], nor = [], col = [], c = new T.Color();
      for (const [geo, color, x, y, z, rx, ry, rz] of parts) {
        const g = geo.index ? geo.toNonIndexed() : geo;
        g.applyMatrix4(new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx || 0, ry || 0, rz || 0)), new T.Vector3(1, 1, 1)));
        c.set(color);
        const p = g.attributes.position.array, nn = g.attributes.normal.array;
        for (let i = 0; i < p.length; i += 3) { pos.push(p[i], p[i + 1], p[i + 2]); nor.push(nn[i], nn[i + 1], nn[i + 2]); col.push(c.r, c.g, c.b); }
      }
      const out = new T.BufferGeometry();
      out.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
      out.setAttribute("normal", new T.Float32BufferAttribute(nor, 3));
      out.setAttribute("color", new T.Float32BufferAttribute(col, 3));
      return out;
    }
    const box = (w, h, d) => new T.BoxGeometry(w, h, d);
    const cyl = (a, b, h, n) => new T.CylinderGeometry(a, b, h, n || 12);
    const cone = (r, h, n) => new T.ConeGeometry(r, h, n || 8);
    const ball = (r, half) => new T.SphereGeometry(r, 14, 10, 0, Math.PI * 2, 0, half ? Math.PI / 2 : Math.PI);

    const STONE = 0xf3ead7, DARK = 0x4a4f5c, GOLD = 0xf5b83d, BRICK = 0xb8624a, WOOD = 0x8a5f3c, TEAL = 0x2fb6a8;
    const ring = (n, r, fn) => Array.from({ length: n }, (_, i) => fn(Math.cos(i / n * Math.PI * 2) * r, Math.sin(i / n * Math.PI * 2) * r, i));
    function landmark(kind, accent) {
      switch (kind) {
        case "dome": return [[box(1.7, .25, 1.3), STONE, 0, .12, 0], [box(1.4, .6, 1), STONE, 0, .55, 0], [cyl(.46, .46, .4), STONE, 0, 1.05, 0], [ball(.48, true), accent, 0, 1.25, 0], [cyl(.03, .03, .35), GOLD, 0, 1.85, 0], ...[-.55, -.28, .28, .55].map(x => [cyl(.06, .06, .6, 6), 0xffffff, x, .55, .56])];
        case "forum": return [[cyl(1, 1.08, .2, 20), STONE, 0, .1, 0], ...ring(10, .8, (x, z) => [cyl(.07, .08, .85, 7), 0xffffff, x, .62, z]), [new T.TorusGeometry(.8, .09, 6, 24), accent, 0, 1.08, 0, Math.PI / 2], [cyl(.3, .36, .22), accent, 0, .3, 0]];
        case "spire": return [[cyl(.62, .72, .3, 8), STONE, 0, .15, 0], [cone(.34, 2.4, 6), STONE, 0, 1.5, 0], [new T.TorusGeometry(.42, .05, 6, 20), accent, 0, 1.2, 0, Math.PI / 2], [new T.TorusGeometry(.3, .045, 6, 20), accent, 0, 1.75, 0, Math.PI / 2], [ball(.11), GOLD, 0, 2.75, 0]];
        case "palace": return [[box(1.5, .7, 1), STONE, 0, .35, 0], [cone(.55, .5, 4), accent, 0, .95, 0, 0, Math.PI / 4], ...[[-.78, -.5], [.78, -.5], [-.78, .5], [.78, .5]].flatMap(([x, z]) => [[cyl(.2, .22, 1.2, 8), STONE, x, .6, z], [cone(.29, .55, 8), accent, x, 1.47, z]]), [ball(.1), GOLD, 0, 1.28, 0]];
        case "castle": return [[box(1.5, .75, 1.5), 0xa7a49b, 0, .38, 0], [box(.6, 1.6, .6), 0xb9b5aa, -.2, .8, -.2], [cone(.48, .5, 4), BRICK, -.2, 1.85, -.2, 0, Math.PI / 4], ...ring(12, .76, (x, z) => [box(.18, .22, .18), 0xa7a49b, x, .86, z]), [box(.35, .45, .06), DARK, 0, .22, .76]];
        case "temple": return [[box(1.9, .2, 1.6), STONE, 0, .1, 0], [box(1.45, .25, 1.2), STONE, 0, .32, 0], [box(1, .3, .85), STONE, 0, .59, 0], [box(.62, .55, .55), accent, 0, 1.01, 0], [cone(.55, .6, 4), GOLD, 0, 1.58, 0, 0, Math.PI / 4]];
        case "fortress": return [[cyl(.95, 1.2, .7, 6), DARK, 0, .35, 0], [cyl(.55, .62, .7, 6), 0x5a606e, 0, 1.02, 0], [box(.3, .9, .3), DARK, 0, 1.75, 0], [box(.5, .22, .5), accent, 0, 2.3, 0], ...ring(6, .92, (x, z) => [box(.2, .35, .2), DARK, x, .85, z])];
        case "tower": return [[box(.85, 2, .85), 0x8fb6d9, 0, 1, 0], [box(.62, .7, .62), 0xb7d3ea, 0, 2.35, 0], [box(.66, .09, .66), accent, 0, 2.74, 0], [box(.5, 1.1, .5), 0x6f93b8, .7, .55, .35], [cyl(.025, .025, .7, 6), DARK, 0, 3.1, 0]];
        case "antenna": return [[cyl(.75, .8, .45, 8), STONE, 0, .22, 0], [ball(.55, true), 0xdfefff, -.2, .45, .1], [cyl(.05, .09, 2, 6), DARK, .4, 1.3, -.2], [new T.TorusGeometry(.28, .05, 6, 18), accent, .4, 2.3, -.2], [ball(.09), GOLD, .4, 2.3, -.2]];
        case "pagoda": return [[box(1.3, .2, 1.3), STONE, 0, .1, 0], ...[0, 1, 2].flatMap(i => [[box(.8 - i * .18, .4, .8 - i * .18), STONE, 0, .4 + i * .56, 0], [cone(.82 - i * .17, .24, 4), accent, 0, .7 + i * .56, 0, 0, Math.PI / 4]]), [cyl(.03, .03, .4, 6), GOLD, 0, 2.05, 0]];
        case "hall": return [[box(1.6, .7, 1.05), BRICK, 0, .35, 0], [cyl(.6, .6, 1.7, 3), accent, 0, .9, 0, 0, 0, Math.PI / 2], [box(.34, 1.5, .34), STONE, .55, .75, .45], [cone(.3, .35, 4), accent, .55, 1.68, .45, 0, Math.PI / 4], [ball(.09), GOLD, .55, 1.3, .64]];
        case "factory": return [[box(1.5, .6, 1), BRICK, 0, .3, 0], ...[-.5, 0, .5].map(x => [cyl(.29, .29, 1.02, 3), 0x9a4f3c, x, .73, 0, Math.PI / 2, 0, 0]), [cyl(.13, .17, 1.7, 8), DARK, -.6, .85, -.55], [cyl(.11, .15, 1.35, 8), DARK, -.25, .68, -.6], [box(.3, .3, .06), accent, .35, .3, .51]];
        case "tent": return [[cone(.8, 1.05, 8), accent, 0, .52, 0], [cone(.45, .65, 7), STONE, .85, .32, .45], [cone(.45, .65, 7), GOLD, -.8, .32, .55], [cone(.4, .6, 7), TEAL, -.25, .3, -.9], [cone(.12, .3, 6), 0xff6b3d, .1, .15, .95]];
        case "windmill": return [[cyl(.3, .52, 1.6, 8), STONE, 0, .8, 0], [cone(.42, .4, 8), accent, 0, 1.8, 0], [box(.7, .4, .5), WOOD, .75, .2, -.3], [cone(.5, .3, 4), accent, .75, .55, -.3, 0, Math.PI / 4]];
        default: return [[box(1.5, .2, 1.5), DARK, 0, .1, 0], [box(.5, .3, .5), 0x6b7280, 0, .35, 0]];
      }
    }

    // ---- water ----------------------------------------------------------
    const waterUniforms = {
      time: { value: 0 }, deep: { value: new T.Color() }, shallow: { value: new T.Color() },
      horizon: { value: new T.Color() }, glint: { value: new T.Color() }, range: { value: 70 }
    };
    const water = new T.Mesh(new T.PlaneGeometry(520, 520, small ? 90 : 160, small ? 90 : 160), new T.ShaderMaterial({
      uniforms: waterUniforms,
      vertexShader: `
        uniform float time; varying vec3 vWorld; varying float vWave;
        void main(){
          vec4 w = modelMatrix * vec4(position,1.0);
          float a = sin(w.x*.42+time*1.1)*cos(w.z*.31+time*.8), b = sin((w.x+w.z)*.83-time*1.6);
          vWave = a*.6+b*.4; w.y += vWave*.11; vWorld = w.xyz;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: `
        uniform float time, range; uniform vec3 deep, shallow, horizon, glint; varying vec3 vWorld; varying float vWave;
        void main(){
          float ripple = sin(vWorld.x*2.1+sin(vWorld.z*1.3+time)+time*1.3)*sin(vWorld.z*1.9+sin(vWorld.x*.9)-time);
          vec3 c = mix(deep, shallow, smoothstep(-.8,1.0,vWave)*.7);
          c += glint * smoothstep(.9,1.0,ripple) * .1 * smoothstep(-.2,.8,vWave);
          float d = length(vWorld - cameraPosition);
          gl_FragColor = vec4(mix(c, horizon, smoothstep(range+8.0,range+135.0,d)), 1.0);
        }`
    }));
    water.rotation.x = -Math.PI / 2;
    scene.add(water);

    // ---- islands --------------------------------------------------------
    const world = new T.Group(); scene.add(world);
    let rows = Math.ceil(data.SYSTEMS.length / COLS);
    // Places in the grid. An island's nudge is its own small offset, so that the rows don't look ruled.
    const spot = (i, nudge) => {
      const row = Math.floor(i / COLS), col = i % COLS;
      return { x: (col - (COLS - 1) / 2) * SPACING + (row % 2 ? 1.6 : -1.6) + nudge.x, z: (row - (rows - 1) / 2) * SPACING * .93 + nudge.z };
    };
    const lane = n => (n % (rows + 1) - rows / 2) * SPACING * .93;
    const familyColor = Object.fromEntries(data.FAMILIES.map(f => [f.id, f.color]));
    const bodyGeo = box(1, 1, 1); bodyGeo.translate(0, .5, 0);
    const roofGeo = cone(.72, 1, 4); roofGeo.rotateY(Math.PI / 4); roofGeo.translate(0, .5, 0);
    const pineGeo = cone(.27, .8, 6); pineGeo.translate(0, .4, 0);
    const leafGeo = new T.IcosahedronGeometry(.28, 0); leafGeo.translate(0, .3, 0);
    const wallGeo = box(1, 1, 1); wallGeo.translate(0, .5, 0);
    const bodyMat = lambert(0xffffff, { map: wallTex, emissiveMap: litTex, emissive: 0x000000 });
    const roofMat = lambert(0xffffff), treeMat = lambert(0xffffff), stoneMat = lambert(0xd9cfb8);
    const landmarkMat = lambert(0xffffff, { vertexColors: true });
    const TOP = .62;

    // A wobbly disc with its own coastline. rings: [radius fraction, height]
    function disc(shape, rings, segments) {
      const pos = [], idx = [];
      rings.forEach(([rf, y], k) => {
        for (let s = 0; s < segments; s++) {
          const a = s / segments * Math.PI * 2, r = shape(a) * rf;
          pos.push(Math.cos(a) * r, y + (k && rf > .5 && rf < .75 ? Math.sin(a * 5 + k) * .03 : 0), Math.sin(a) * r);
        }
      });
      for (let k = 0; k < rings.length - 1; k++) for (let s = 0; s < segments; s++) {
        const a = k * segments + s, b = k * segments + (s + 1) % segments, c = a + segments, d = b + segments;
        idx.push(a, b, c, b, d, c);
      }
      const g = new T.BufferGeometry();
      g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
      g.setIndex(idx);
      const flat = g.toNonIndexed(); flat.computeVertexNormals();
      return flat;
    }

    const islands = data.SYSTEMS.map((sys, i) => {
      const rand = rng(1000 + i * 97);
      const group = new T.Group(), nudge = { x: rand() - .5, z: rand() - .5 };
      Object.assign(group.position, spot(i, nudge));
      world.add(group);
      const p1 = rand() * 7, p2 = rand() * 7;
      const shape = a => R * (1 + .09 * Math.sin(3 * a + p1) + .06 * Math.sin(5 * a + p2));
      const accent = familyColor[sys.family];

      const rock = new T.Mesh(disc(shape, [[0, .28], [.86, .28], [1, .12], [1.04, -.7]], 36), lambert(0xe8cf95));
      const grass = new T.Mesh(disc(shape, [[0, TOP], [.34, TOP], [.66, TOP], [.86, TOP - .06], [.9, .26]], 36), lambert(0x5fae5c));
      const shore = new T.Mesh(disc(shape, [[1.05, .1], [1.2, .09]], 48), new T.MeshBasicMaterial({ color: 0xffd35a, transparent: true, opacity: .85 }));
      const plaza = new T.Mesh(cyl(1.28, 1.28, .05, 28), stoneMat);
      plaza.position.y = TOP + .02;
      rock.receiveShadow = grass.receiveShadow = plaza.receiveShadow = true;

      const monument = new T.Mesh(merge(landmark(sys.mark, accent)), landmarkMat);
      monument.position.y = TOP + .03; monument.castShadow = true;

      const bodies = new T.InstancedMesh(bodyGeo, bodyMat, BUILDINGS);
      const roofs = new T.InstancedMesh(roofGeo, roofMat, BUILDINGS);
      const pines = new T.InstancedMesh(pineGeo, treeMat, TREES);
      const leaves = new T.InstancedMesh(leafGeo, treeMat, TREES);
      const wall = new T.InstancedMesh(wallGeo, stoneMat, WALL);
      [bodies, roofs, pines, leaves, wall].forEach(m => { m.instanceMatrix.setUsage(T.DynamicDrawUsage); m.castShadow = true; m.frustumCulled = false; });

      const tint = new T.Color(), roofBase = new T.Color(accent);
      const plots = Array.from({ length: BUILDINGS }, (_, n) => {
        const inner = n < 8, a = (inner ? n / 8 : (n - 8) / 12) * Math.PI * 2 + (inner ? .35 : 0) + (rand() - .5) * .18;
        const r = inner ? 1.62 : 2.32 + (rand() - .5) * .14;
        tint.setHSL(.07 + rand() * .06, .35 + rand() * .2, .72 + rand() * .14); bodies.setColorAt(n, tint);
        roofs.setColorAt(n, tint.copy(roofBase).offsetHSL((rand() - .5) * .04, 0, (rand() - .5) * .16));
        return { x: Math.cos(a) * r, z: Math.sin(a) * r, turn: -a, size: .34 + rand() * .12, tall: rand(), order: rand() };
      });
      const groves = Array.from({ length: TREES }, (_, n) => {
        const a = n * 2.39996 + rand() * .4, r = 2.68 + rand() * .42;
        tint.setHSL(.29 + rand() * .09, .5, .27 + rand() * .13); pines.setColorAt(n, tint); leaves.setColorAt(n, tint.offsetHSL(-.03, 0, .06));
        return { x: Math.cos(a) * r, z: Math.sin(a) * r, size: .65 + rand() * .55, pine: rand() < .55 };
      });

      const flag = new T.Group();
      const pole = new T.Mesh(cyl(.035, .035, 1.5, 6), lambert(0x394150)); pole.position.y = .75;
      const clothGeo = new T.PlaneGeometry(.85, .5, 8, 1); clothGeo.translate(.43, 0, 0);
      const cloth = new T.Mesh(clothGeo, lambert(accent, { side: T.DoubleSide })); cloth.position.y = 1.22;
      flag.add(pole, cloth); flag.position.set(Math.cos(.9) * 3, .5, Math.sin(.9) * 3);

      const smoke = Array.from({ length: 5 }, (_, n) => {
        const s = new T.Sprite(new T.SpriteMaterial({ map: puffTex, color: 0x6a645c, transparent: true, depthWrite: false, opacity: 0 }));
        s.userData.phase = n / 5; group.add(s); return s;
      });
      const shock = new T.Mesh(new T.RingGeometry(3.2, 3.9, 40), new T.MeshBasicMaterial({ color: 0xff3b30, transparent: true, opacity: 0, side: T.DoubleSide, depthWrite: false }));
      shock.rotation.x = -Math.PI / 2; shock.position.y = .8;

      let blades = null;
      if (sys.mark === "windmill") {
        blades = new T.Mesh(merge([0, 1, 2, 3].map(k => [box(.14, .95, .04), 0xffffff, -Math.sin(k * Math.PI / 2) * .48, Math.cos(k * Math.PI / 2) * .48, 0, 0, 0, k * Math.PI / 2])), landmarkMat);
        blades.position.set(0, TOP + 1.55, .46); group.add(blades);
      } else if (sys.mark === "cube") {
        blades = new T.Mesh(box(.75, .75, .75), lambert(accent, { emissive: 0x0c5c55 }));
        blades.position.set(0, TOP + 1.35, 0); group.add(blades);
      }

      group.add(rock, grass, shore, plaza, monument, bodies, roofs, pines, leaves, wall, flag, shock);
      group.traverse(o => { o.userData.island = i; });

      const label = document.createElement("button");
      label.type = "button"; label.className = "label"; label.tabIndex = -1;
      label.style.setProperty("--family", accent);
      label.innerHTML = `<i></i><span>${sys.name}</span>`;
      label.addEventListener("click", () => onSelect(i));
      labelLayer.appendChild(label);

      return { group, nudge, grass, rock, shore, bodies, roofs, pines, leaves, wall, plots, groves, shape, cloth, smoke, shock, blades, label, family: sys.family, rank: 99, quake: 0, shown: null, pollution: 0 };
    });

    const halo = new T.Mesh(new T.TorusGeometry(4.6, .09, 8, 72), new T.MeshBasicMaterial({ color: 0xffffff }));
    halo.rotation.x = Math.PI / 2; halo.visible = false; scene.add(halo);
    const beam = new T.Mesh(new T.CylinderGeometry(4.6, 4.6, 5, 48, 1, true), new T.ShaderMaterial({
      transparent: true, depthWrite: false, side: T.DoubleSide,
      vertexShader: "varying float h; void main(){h=position.y/5.0+.5; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}",
      fragmentShader: "varying float h; void main(){gl_FragColor=vec4(1.0,1.0,1.0,(1.0-h)*(1.0-h)*.28);}"
    }));
    beam.visible = false; scene.add(beam);

    // ---- sky life: clouds, boats, stars, event particles ----------------
    const clouds = Array.from({ length: small ? 8 : 16 }, (_, n) => {
      const rand = rng(500 + n), cloud = new T.Group();
      const mat = new T.SpriteMaterial({ map: puffTex, transparent: true, opacity: .42, depthWrite: false });
      for (let k = 0; k < 4; k++) {
        const s = new T.Sprite(mat); s.position.set(k * 1.7 - 2.5, rand(), rand() * 1.4); const w = 3 + rand() * 2.5; s.scale.set(w, w * .6, 1); cloud.add(s);
      }
      const side = n % 2 ? 1 : -1;
      cloud.position.set(rand() * 130 - 65, 9 + rand() * 5, side * (34 + rand() * 22));
      cloud.userData = { speed: .25 + rand() * .45, mat };
      scene.add(cloud); return cloud;
    });
    const boatGeo = merge([[box(1.1, .22, .42), 0x7a4a32, 0, .12, 0], [cone(.22, .4, 4), 0x7a4a32, .72, .12, 0, 0, 0, -Math.PI / 2], [cyl(.025, .025, .9, 5), 0x3d3530, 0, .65, 0], [cone(.42, .8, 3), 0xffffff, .02, .72, 0]]);
    const boats = Array.from({ length: 14 }, (_, n) => {
      const boat = new T.Mesh(boatGeo, landmarkMat), rand = rng(900 + n);
      boat.userData = { lane: lane(n), offset: rand() * 80, speed: (.6 + rand()) * (n % 2 ? 1 : -1), extra: n >= 6 };
      scene.add(boat); return boat;
    });
    // Points closer to the middle than hole are pushed out to it.
    function cloudOfPoints(count, spread, height, base, size, hole = 0) {
      const rand = rng(count), pos = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        const x = (rand() - .5) * spread, y = base + rand() * height, z = (rand() - .5) * spread, out = Math.max(1, hole / Math.hypot(x, z));
        pos.set([x * out, y, z * out], i * 3);
      }
      const g = new T.BufferGeometry(); g.setAttribute("position", new T.BufferAttribute(pos, 3));
      const pts = new T.Points(g, new T.PointsMaterial({ color: 0xffffff, size, transparent: true, opacity: .8, depthWrite: false, fog: false }));
      pts.userData = { base, height }; pts.visible = false; pts.frustumCulled = false; scene.add(pts); return pts;
    }
    const stars = cloudOfPoints(500, 640, 60, 0, .7, 370); // beyond the corners of the sea, so never in front of the map
    const rain = cloudOfPoints(small ? 500 : 1400, 80, 24, 0, .14);
    const sparks = cloudOfPoints(260, 66, 7, 1, .32);

    // ---- camera ---------------------------------------------------------
    const view = { theta: .0, phi: .82, dist: 70, x: 0, z: 1 };
    const goal = Object.assign({}, view);
    let fit = 70, selected = -1, hovered = -1, filter = null, weather = "none", night = false, width = 1, height = 1;

    // On these screens the map and the panels don't fit side by side. The style sheet moves the year under the same condition.
    const crowded = matchMedia("(max-width:1279px),(max-width:1599px) and (max-aspect-ratio:3/2)");
    const narrow = matchMedia("(max-width:1000px)"); // and here it hides "Leading now"
    let middle = { x: 0, z: 0 };
    function overview() { Object.assign(goal, { theta: 0, phi: .7, dist: fit }, middle); }
    function shift(dx, dz) { for (const v of [view, goal]) { v.x += dx; v.z += dz; } }
    // Lay the islands out again for another number of columns, keeping the one that is close up in front of the camera.
    function rearrange() {
      const away = it => Math.hypot(it.group.position.x - goal.x, it.group.position.z - goal.z);
      const near = islands.reduce((a, b) => away(b) < away(a) ? b : a).group.position, { x, z } = near;
      COLS = columns(); rows = Math.ceil(data.SYSTEMS.length / COLS);
      islands.forEach((it, i) => Object.assign(it.group.position, spot(i, it.nudge)));
      boats.forEach((boat, n) => { boat.userData.lane = lane(n); });
      if (goal.dist < CLOSE) shift(near.x - x, near.z - z);
    }
    function resize() {
      const w = container.clientWidth, h = container.clientHeight;
      if (!w || !h) return;
      const whole = goal.dist > fit - .5, was = { fit, middle };
      width = w; height = h;
      renderer.setSize(width, height, false);
      camera.aspect = width / height; camera.updateProjectionMatrix();
      const turned = columns() !== COLS;
      if (turned) rearrange();
      const half = Math.tan(camera.fov * Math.PI / 360), tall = COLS === 4;
      // Leave room for the header text and the control bar that float over the map. They take a larger share of a low stage.
      const back = tall ? 1.24 : crowded.matches ? Math.max(1.1, 650 / height) : 1;
      // The front row is nearer, so it looks wider than the others.
      const wide = (COLS * SPACING + 4) * (tall ? 1 : 1.1), deep = rows * SPACING * .93 + 4;
      fit = Math.min(190, Math.max(wide / (2 * half * camera.aspect), deep / (2 * half)) * back);
      // In a crowded place the map moves out from under "Leading now", where that is shown.
      middle = tall ? { x: 0, z: 7 } : crowded.matches ? { x: narrow.matches ? 0 : 5, z: 1.5 } : { x: -5, z: 3.5 };
      if (whole) {
        for (const v of [view, goal]) v.dist *= fit / was.fit;
        shift(middle.x - was.middle.x, middle.z - was.middle.z);
      } else if (turned && goal.dist >= CLOSE) overview();
    }
    new ResizeObserver(resize).observe(container);
    resize(); overview(); view.dist = goal.dist = fit; view.phi = goal.phi; view.z = goal.z; view.x = goal.x;

    const canvas = renderer.domElement, pointers = new Map(), ray = new T.Raycaster(), mouse = new T.Vector2();
    let travel = 0, pinch = 0;
    function pick(e) {
      const r = canvas.getBoundingClientRect();
      mouse.set((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2);
      ray.setFromCamera(mouse, camera);
      const hit = ray.intersectObjects(world.children, true).find(h => h.object.userData.island !== undefined && !h.object.isSprite);
      return hit ? hit.object.userData.island : -1;
    }
    canvas.addEventListener("pointerdown", e => {
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 1) travel = 0;
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener("pointermove", e => {
      const last = pointers.get(e.pointerId);
      if (!last) {
        const h = pick(e);
        if (h !== hovered) { hovered = h; canvas.style.cursor = h < 0 ? "grab" : "pointer"; onHover && onHover(h); }
        return;
      }
      const dx = e.clientX - last.x, dy = e.clientY - last.y;
      travel += Math.abs(dx) + Math.abs(dy);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinch) zoom(pinch / d);
        pinch = d; return;
      }
      if (e.shiftKey || e.buttons === 2) {
        const k = goal.dist / height * .75, c = Math.cos(goal.theta), s = Math.sin(goal.theta);
        goal.x = Math.max(-34, Math.min(34, goal.x - (dx * c + dy * s) * k));
        goal.z = Math.max(-34, Math.min(34, goal.z - (dy * c - dx * s) * k));
      } else {
        goal.theta -= dx * .006;
        if (e.pointerType !== "touch") goal.phi = Math.max(.22, Math.min(1.25, goal.phi - dy * .004));
      }
    });
    function release(e) {
      const was = pointers.has(e.pointerId);
      pointers.delete(e.pointerId); pinch = 0;
      if (was && e.type === "pointerup" && travel < 8 && !pointers.size) { const i = pick(e); if (i >= 0) onSelect(i); }
    }
    canvas.addEventListener("pointerup", release);
    canvas.addEventListener("pointercancel", release);
    canvas.addEventListener("pointerleave", () => { if (hovered >= 0) { hovered = -1; onHover && onHover(-1); } });
    canvas.addEventListener("contextmenu", e => e.preventDefault());
    // Plain scrolling scrolls the page; pinch or Ctrl/⌘ + scroll zooms the map.
    canvas.addEventListener("wheel", e => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault(); zoom(Math.exp(e.deltaY * .006));
    }, { passive: false });
    function zoom(f) { goal.dist = Math.max(13, Math.min(fit * 1.5, goal.dist * f)); }

    // ---- theme & weather ------------------------------------------------
    const skyDay = { deep: "#0f6f86", shallow: "#2fb4bd", horizon: "#b8e2e6", glint: "#ffffff" };
    const skyNight = { deep: "#071c33", shallow: "#10456a", horizon: "#182c4a", glint: "#9fc4ff" };
    const goalColor = { deep: new T.Color(), shallow: new T.Color(), horizon: new T.Color(), glint: new T.Color(), sun: new T.Color() };
    function paint(snap) {
      const base = night ? skyNight : skyDay, w = WEATHER[weather] || WEATHER.none;
      for (const k of ["deep", "shallow", "horizon", "glint"]) {
        goalColor[k].set(base[k]);
        if (w.tint !== null && k !== "glint") goalColor[k].lerp(new T.Color(w.tint), night ? .22 : .38);
      }
      goalColor.sun.set(w.sun);
      if (night) goalColor.sun.lerp(new T.Color(0x8fb0ff), .7);
      stars.visible = night;
      bodyMat.emissive.set(night ? (w.dim ? 0x2a2418 : 0xffffff) : 0x000000);
      rain.visible = !!w.rain; sparks.visible = !!w.sparks;
      if (w.sparks) sparks.material.color.set(w.sparks);
      if (snap) {
        for (const k of ["deep", "shallow", "horizon", "glint"]) waterUniforms[k].value.copy(goalColor[k]);
        sun.color.copy(goalColor.sun);
      }
    }

    // ---- data -----------------------------------------------------------
    function draw(island, v) {
      const sig = [v.prosperity, v.equality, v.freedom, v.nature, v.wellbeing].map(Math.round).join();
      island.shore.material.color.setHSL(.015 + .12 * Math.min(1, Math.max(0, (v.stability - 16) / 46)), .95, .6);
      if (sig === island.shown) return;
      island.shown = sig;
      const green = v.nature / 100;
      island.grass.material.color.setHSL(.1 + .2 * green, .34 + .2 * green, .4 + .04 * (1 - green));
      island.rock.material.color.setHSL(.11, .3 + .3 * green, .5 + .2 * green);
      island.pollution = Math.max(0, (60 - v.nature) / 60);

      const count = Math.round(6 + 14 * v.prosperity / 100), even = v.equality / 100, rich = .2 + v.prosperity / 100;
      island.plots.forEach((p, n) => {
        const on = p.order * BUILDINGS < count || (n < 8 && n < count);
        // Equal islands build to one height; unequal ones have a few towers and many shacks.
        const spread = .45 + Math.pow(p.tall, 3) * 2.6 * (1 - even) + .55 * even - .25 * (1 - even);
        const h = Math.max(.12, rich * spread * (n < 8 ? 1.05 : .8));
        const s = on ? p.size * (.8 + .3 * even * .5 + (p.tall > .7 ? .1 : 0)) : 0;
        place(island.bodies, n, p.x, TOP, p.z, s, on ? h : 0, s, p.turn);
        place(island.roofs, n, p.x, TOP + h, p.z, s * 1.05, on ? (h > 1.2 ? .08 : s * .55) : 0, s * 1.05, p.turn);
      });
      const trees = Math.round(3 + (TREES - 3) * Math.pow(green, 1.4));
      island.groves.forEach((g, n) => {
        const s = n < trees ? g.size * (.65 + .45 * green) : 0;
        place(island.pines, n, g.x, TOP - .1, g.z, g.pine ? s : 0, g.pine ? s : 0, g.pine ? s : 0);
        place(island.leaves, n, g.x, TOP - .1, g.z, g.pine ? 0 : s, g.pine ? 0 : s, g.pine ? 0 : s);
      });
      const wallHeight = Math.max(0, (62 - v.freedom) / 62) * 1.35;
      for (let n = 0; n < WALL; n++) {
        const a = n / WALL * Math.PI * 2, r = island.shape(a) * .84;
        const h = wallHeight < .06 ? 0 : wallHeight * (n % 4 === 0 ? 1.4 : 1);
        place(island.wall, n, Math.cos(a) * r, .5, Math.sin(a) * r, n % 4 === 0 ? .34 : .22, h, h ? (n % 4 === 0 ? .34 : .68) : 0, -a);
      }
      for (const m of [island.bodies, island.roofs, island.pines, island.leaves, island.wall]) m.instanceMatrix.needsUpdate = true;
    }

    const screen = new T.Vector3();
    function labels() {
      const close = view.dist < CLOSE;
      islands.forEach((it, i) => {
        const dim = filter && it.family !== filter;
        const named = i === selected || (!dim && (close || it.rank < 3)), show = named || i === hovered;
        // Up close, a label above an island would sit on the one behind, so the chosen one goes in front.
        const below = i === selected && view.dist < 30;
        screen.set(it.group.position.x, below ? 0 : 4.4, it.group.position.z + (below ? 4.6 : 0)).project(camera);
        const visible = show && screen.z < 1 && Math.abs(screen.x) < 1.05 && Math.abs(screen.y) < 1.05;
        it.label.hidden = !visible;
        if (!visible) return;
        // A name that is only there for the mouse on its island lets the mouse through, or it would vanish under a press.
        it.label.style.pointerEvents = named ? "" : "none";
        it.label.style.transform = `translate(-50%,${below ? 0 : -100}%) translate(${(screen.x + 1) / 2 * width}px,${(1 - screen.y) / 2 * height}px)`;
        it.label.classList.toggle("selected", i === selected);
        it.label.dataset.rank = it.rank < 3 ? String(it.rank + 1) : "";
      });
    }

    let previous = 0;
    function render(now) {
      const t = now / 1000, dt = Math.min(.1, Math.max(0, t - previous)); previous = t;
      const ease = reduced ? 1 : 1 - Math.pow(.004, dt), live = reduced ? 0 : t;
      for (const k in view) view[k] += (goal[k] - view[k]) * ease;
      camera.position.set(view.x + Math.sin(view.theta) * Math.sin(view.phi) * view.dist, Math.cos(view.phi) * view.dist, view.z + Math.cos(view.theta) * Math.sin(view.phi) * view.dist);
      camera.lookAt(view.x, 0, view.z);
      // Fog starts just past the islands however far the camera has pulled back.
      scene.fog.near = view.dist + 22; scene.fog.far = view.dist + 130;

      const w = WEATHER[weather] || WEATHER.none, blend = reduced ? 1 : Math.min(1, dt * 2.5);
      waterUniforms.time.value = live; waterUniforms.range.value = view.dist;
      for (const k of ["deep", "shallow", "horizon", "glint"]) waterUniforms[k].value.lerp(goalColor[k], blend);
      scene.fog.color.copy(waterUniforms.horizon.value);
      sun.color.lerp(goalColor.sun, blend);
      sun.intensity += (w.power * (night ? .42 : 1) - sun.intensity) * blend;
      hemi.intensity += ((night ? .42 : .66) - hemi.intensity) * blend;
      water.position.y += (w.water - water.position.y) * blend;

      islands.forEach((it, i) => {
        const dim = filter && it.family !== filter && i !== selected;
        const depth = dim ? -.62 : 0;
        it.group.position.y += (depth - it.group.position.y) * ease;
        const shake = it.quake > 0 ? Math.sin(t * 55) * .12 * it.quake : 0;
        it.group.rotation.z = shake * .2; it.group.rotation.x = shake * .14;
        if (it.quake > 0) {
          it.quake = Math.max(0, it.quake - dt * .55);
          it.shock.scale.setScalar(1 + (1 - it.quake) * .7);
          it.shock.material.opacity = it.quake * .9;
        } else it.shock.material.opacity = 0;
        const pos = it.cloth.geometry.attributes.position;
        for (let k = 0; k < pos.count; k++) pos.setZ(k, Math.sin(pos.getX(k) * 7 - live * 6 + i) * .07 * pos.getX(k));
        pos.needsUpdate = true;
        if (it.blades) {
          if (it.blades.geometry.type === "BoxGeometry") { it.blades.rotation.set(live * .5, live * .8, 0); it.blades.position.y = TOP + 1.35 + Math.sin(live * 1.6) * .12; }
          else it.blades.rotation.z = live * (.6 + (1 - it.pollution));
        }
        it.smoke.forEach(s => {
          const k = (live * .16 + s.userData.phase) % 1, amount = Math.max(it.pollution, it.quake);
          s.position.set(-.7 + k * 1.3, 2 + k * 2.6, -.5); s.scale.setScalar(.6 + k * 1.7);
          s.material.opacity = amount * (1 - k) * .85;
        });
      });

      if (selected >= 0) {
        const p = islands[selected].group.position;
        halo.position.set(p.x, .3 + Math.sin(live * 2) * .06, p.z); beam.position.set(p.x, 2.2, p.z);
      }
      clouds.forEach(c => { c.position.x += dt * c.userData.speed * (reduced ? 0 : 1); if (c.position.x > 75) c.position.x = -75; c.userData.mat.opacity = night ? .12 : .42; });
      boats.forEach(b => {
        const u = b.userData;
        b.visible = !u.extra || !!w.boats;
        const span = 76, x = ((live * u.speed + u.offset) % span + span) % span - span / 2;
        b.position.set(x, water.position.y + Math.sin(live * 2 + u.offset) * .05, u.lane);
        b.rotation.set(Math.sin(live * 1.7 + u.offset) * .07, u.speed > 0 ? 0 : Math.PI, 0);
      });
      if (rain.visible && !reduced) {
        const p = rain.geometry.attributes.position;
        for (let k = 0; k < p.count; k++) { let y = p.getY(k) - dt * 22; if (y < 0) y += rain.userData.height; p.setY(k, y); }
        p.needsUpdate = true;
      }
      if (sparks.visible) { sparks.rotation.y = live * .05; sparks.position.y = Math.sin(live) * .5; sparks.material.opacity = .55 + Math.sin(live * 4) * .3; }

      renderer.render(scene, camera);
      labels();
    }

    let running = false, frame = 0, onScreen = true;
    function loop(now) { frame = requestAnimationFrame(loop); if (onScreen) render(now); }
    new IntersectionObserver(entries => { onScreen = entries[0].isIntersecting; }).observe(container);
    paint(true);

    return {
      start() { if (!running) { running = true; frame = requestAnimationFrame(loop); } },
      stop() { running = false; cancelAnimationFrame(frame); },
      render,
      update(values) { values.forEach((v, i) => draw(islands[i], v)); },
      setRanks(order) { islands.forEach(it => { it.rank = 99; }); order.forEach((i, pos) => { islands[i].rank = pos; }); },
      setWeather(id) { const next = id || "none"; if (next !== weather) { weather = next; paint(false); } },
      setNight(on) { night = on; paint(true); },
      setFilter(family) { filter = family; if (family) overview(); },
      collapse(i) { if (!reduced) islands[i].quake = 1; },
      select(i, fly) {
        selected = i; halo.visible = beam.visible = i >= 0;
        if (fly && i >= 0) {
          const p = islands[i].group.position;
          goal.x = p.x; goal.z = p.z + .5; goal.dist = 21; goal.phi = .95; goal.theta = 0;
        }
      },
      zoom, overview,
      settle() { Object.assign(view, goal); }
    };
  }

  root.GovScene = { create };
})(typeof globalThis !== "undefined" ? globalThis : this);
