// Night Cup renderer: Three.js reads the sim state every frame and never decides.
// Night match under floodlights: one warm key light, hemisphere fill, ACES tone
// mapping, procedural canvas textures (grass, ball, net, boards), instanced crowd.
import * as THREE from 'three';
import { BALL, FIELD, GOAL, PALETTE, TEAMS } from './config.js';

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}
function canvasTexture(canvas, srgb) {
  const t = new THREE.CanvasTexture(canvas);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
// Tiny deterministic visual RNG (render-only; the sim has its own seeded RNG).
function visualRandom(seed) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function grassTexture() {
  // One 2048x1280 canvas: apron, striped mowing bands, wear patches, sharp lines.
  const W = 2048;
  const H = 1280;
  const [c, g] = makeCanvas(W, H);
  const px = W / 100; // plane is 100 x 62.5 m
  const py = H / 62.5;
  const X = (mx) => (mx + 50) * px;
  const Y = (my) => (my + 31.25) * py;
  const rnd = visualRandom(1337);
  g.fillStyle = '#276b31';
  g.fillRect(0, 0, W, H);
  // Mowing stripes across the field, alternating light / dark.
  const fieldX0 = X(-FIELD.halfLength);
  const fieldX1 = X(FIELD.halfLength);
  const fieldY0 = Y(-FIELD.halfWidth);
  const fieldY1 = Y(FIELD.halfWidth);
  const bands = 12;
  for (let i = 0; i < bands; i += 1) {
    const bx0 = fieldX0 + ((fieldX1 - fieldX0) / bands) * i;
    const bx1 = fieldX0 + ((fieldX1 - fieldX0) / bands) * (i + 1);
    g.fillStyle = i % 2 === 0 ? '#3f9e4d' : '#35873f';
    g.fillRect(bx0, fieldY0, bx1 - bx0, fieldY1 - fieldY0);
  }
  // Speckle noise for a grass grain.
  for (let i = 0; i < 14000; i += 1) {
    const x = fieldX0 + rnd() * (fieldX1 - fieldX0);
    const y = fieldY0 + rnd() * (fieldY1 - fieldY0);
    g.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,0.045)' : 'rgba(0,30,0,0.06)';
    g.fillRect(x, y, 2.5, 2.5);
  }
  // Wear patches: goal mouths and the centre spot.
  for (const [wx, wy, r] of [[-40, 0, 150], [40, 0, 150], [0, 0, 110]]) {
    const grad = g.createRadialGradient(X(wx), Y(wy), 8, X(wx), Y(wy), r);
    grad.addColorStop(0, 'rgba(90,70,30,0.20)');
    grad.addColorStop(1, 'rgba(90,70,30,0)');
    g.fillStyle = grad;
    g.fillRect(X(wx) - r, Y(wy) - r, r * 2, r * 2);
  }
  // White markings, crisp with slightly worn edges.
  g.strokeStyle = 'rgba(244,248,244,0.95)';
  g.fillStyle = 'rgba(244,248,244,0.95)';
  g.lineWidth = 7;
  g.strokeRect(fieldX0, fieldY0, fieldX1 - fieldX0, fieldY1 - fieldY0);
  g.beginPath();
  g.moveTo(X(0), fieldY0); g.lineTo(X(0), fieldY1);
  g.stroke();
  g.beginPath();
  g.arc(X(0), Y(0), 9.15 * px, 0, Math.PI * 2);
  g.stroke();
  g.beginPath();
  g.arc(X(0), Y(0), 5, 0, Math.PI * 2);
  g.fill();
  for (const s of [-1, 1]) {
    const gx = s * FIELD.halfLength;
    const dir = -s;
    // Penalty box 40.32 x 16.5, six-yard 18.32 x 5.5, penalty spot at 11 m.
    g.strokeRect(Math.min(X(gx), X(gx + dir * 16.5)), Y(-20.16), 16.5 * px, 40.32 * py);
    g.strokeRect(Math.min(X(gx), X(gx + dir * 5.5)), Y(-9.16), 5.5 * px, 18.32 * py);
    g.beginPath();
    g.arc(X(gx + dir * 11), Y(0), 5, 0, Math.PI * 2);
    g.fill();
    // Penalty arc.
    g.beginPath();
    g.arc(X(gx + dir * 11), Y(0), 9.15 * px, s > 0 ? Math.PI * 0.62 : Math.PI * 1.38, s > 0 ? Math.PI * 1.38 : Math.PI * 0.62, s < 0);
    g.stroke();
    // Corner arcs.
    for (const cy of [-1, 1]) {
      g.beginPath();
      g.arc(X(gx), Y(cy * FIELD.halfWidth), 1 * px, 0, Math.PI * 2);
      g.stroke();
    }
  }
  return canvasTexture(c, true);
}

function ballTexture() {
  const [c, g] = makeCanvas(512, 256);
  g.fillStyle = '#f8f8f2';
  g.fillRect(0, 0, 512, 256);
  const rnd = visualRandom(77);
  // Black pentagon-ish patches scattered like a classic ball.
  g.fillStyle = '#151515';
  for (let i = 0; i < 14; i += 1) {
    const cx = rnd() * 512;
    const cy = rnd() * 256;
    const r = 16 + rnd() * 12;
    g.beginPath();
    for (let k = 0; k < 5; k += 1) {
      const a = (k / 5) * Math.PI * 2 + rnd() * 0.4;
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r;
      if (k === 0) g.moveTo(px, py); else g.lineTo(px, py);
    }
    g.closePath();
    g.fill();
  }
  // Panel seams.
  g.strokeStyle = 'rgba(0,0,0,0.18)';
  g.lineWidth = 2;
  for (let i = 0; i < 8; i += 1) {
    g.beginPath();
    g.moveTo(rnd() * 512, 0);
    g.lineTo(rnd() * 512, 256);
    g.stroke();
  }
  return canvasTexture(c, true);
}

function netTexture() {
  const [c, g] = makeCanvas(256, 256);
  g.clearRect(0, 0, 256, 256);
  g.strokeStyle = 'rgba(235,240,235,0.9)';
  g.lineWidth = 3;
  for (let i = 0; i <= 256; i += 16) {
    g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 256); g.stroke();
    g.beginPath(); g.moveTo(0, i); g.lineTo(256, i); g.stroke();
  }
  const t = canvasTexture(c, true);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  return t;
}

function glowTexture() {
  const [c, g] = makeCanvas(128, 128);
  const grad = g.createRadialGradient(64, 64, 2, 64, 64, 62);
  grad.addColorStop(0, 'rgba(255,246,220,1)');
  grad.addColorStop(0.35, 'rgba(255,240,200,0.55)');
  grad.addColorStop(1, 'rgba(255,240,200,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return canvasTexture(c, true);
}

function blobTexture() {
  const [c, g] = makeCanvas(128, 128);
  const grad = g.createRadialGradient(64, 64, 4, 64, 64, 60);
  grad.addColorStop(0, 'rgba(0,0,0,0.55)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return canvasTexture(c, false);
}

function boardTexture(text, bg, fg) {
  const [c, g] = makeCanvas(1024, 160);
  g.fillStyle = bg;
  g.fillRect(0, 0, 1024, 160);
  g.fillStyle = fg;
  g.font = 'bold 92px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 512, 84);
  return canvasTexture(c, true);
}

function numberTexture(num, color) {
  const [c, g] = makeCanvas(128, 128);
  g.clearRect(0, 0, 128, 128);
  g.fillStyle = 'rgba(0,0,0,0.35)';
  g.beginPath();
  g.arc(64, 64, 52, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = color;
  g.font = 'bold 62px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(String(num), 64, 68);
  return canvasTexture(c, true);
}

export function createRenderer(canvas, quality) {
  const high = quality !== 'low';
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(high ? Math.min(window.devicePixelRatio || 1, 1.5) : 1);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(PALETTE.sky);
  scene.fog = new THREE.FogExp2(0x0a1424, 0.0032);

  // ---- environment: handmade gradient room, no HDR file needed ----
  {
    const env = new THREE.Scene();
    const geo = new THREE.SphereGeometry(50, 16, 12);
    const colors = [];
    const pos = geo.attributes.position;
    const top = new THREE.Color(0x2c4a78);
    const mid = new THREE.Color(0x16263f);
    const bot = new THREE.Color(0x0a0f1a);
    for (let i = 0; i < pos.count; i += 1) {
      const y = pos.getY(i) / 50;
      const col = y > 0 ? top.clone().lerp(mid, 1 - y) : mid.clone().lerp(bot, -y);
      colors.push(col.r, col.g, col.b);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    env.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
    const boxMat = new THREE.MeshBasicMaterial({ color: 0xfff2d9 });
    boxMat.color.multiplyScalar(6);
    for (const [x, y, z] of [[-20, 25, 0], [20, 25, 0], [0, 30, -20]]) {
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(18, 8), boxMat);
      panel.position.set(x, y, z);
      panel.lookAt(0, 0, 0);
      env.add(panel);
    }
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(env, 0.05).texture;
    pmrem.dispose();
  }

  // ---- lights: one warm floodlight key + cool hemisphere fill ----
  const sun = new THREE.DirectionalLight(0xfff2d9, 2.6);
  sun.position.set(35, 48, 25);
  sun.castShadow = true;
  sun.shadow.mapSize.set(high ? 2048 : 1024, high ? 2048 : 1024);
  sun.shadow.camera.left = -58;
  sun.shadow.camera.right = 58;
  sun.shadow.camera.top = 58;
  sun.shadow.camera.bottom = -58;
  sun.shadow.camera.near = 5;
  sun.shadow.camera.far = 140;
  sun.shadow.bias = -0.0006;
  scene.add(sun);
  scene.add(new THREE.HemisphereLight(0x8fb8ff, 0x2a4a22, 0.85));
  // Cool fill from the far side so the near stand is not a black void.
  const fill = new THREE.DirectionalLight(0xbfd4ff, 0.55);
  fill.position.set(-30, 32, -42);
  scene.add(fill);

  // ---- pitch ----
  const grassTex = grassTexture();
  grassTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const pitch = new THREE.Mesh(
    new THREE.PlaneGeometry(100, 62.5),
    new THREE.MeshStandardMaterial({ map: grassTex, roughness: 0.92, metalness: 0 }),
  );
  pitch.rotation.x = -Math.PI / 2;
  pitch.receiveShadow = true;
  scene.add(pitch);
  const apron = new THREE.Mesh(
    new THREE.PlaneGeometry(190, 130),
    new THREE.MeshStandardMaterial({ color: 0x1d4a26, roughness: 1 }),
  );
  apron.rotation.x = -Math.PI / 2;
  apron.position.y = -0.08;
  apron.receiveShadow = true;
  scene.add(apron);

  // ---- goals: white posts + alphaTest net boxes ----
  const netTex = netTexture();
  const goals = [];
  for (const s of [-1, 1]) {
    const group = new THREE.Group();
    const postMat = new THREE.MeshStandardMaterial({ color: 0xf8f8f8, roughness: 0.25, metalness: 0.1 });
    for (const py of [-GOAL.halfWidth, GOAL.halfWidth]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, GOAL.height, 10), postMat);
      post.position.set(0, GOAL.height / 2, py);
      post.castShadow = true;
      group.add(post);
    }
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, GOAL.halfWidth * 2 + 0.18, 10), postMat);
    bar.rotation.x = Math.PI / 2;
    bar.position.set(0, GOAL.height, 0);
    bar.castShadow = true;
    group.add(bar);
    const netMat = new THREE.MeshStandardMaterial({
      map: netTex, alphaTest: 0.5, side: THREE.DoubleSide,
      roughness: 0.9, metalness: 0, transparent: false,
    });
    netTex.repeat.set(3, 2);
    const mkNet = (w, h, x, y, z, ry) => {
      const n = new THREE.Mesh(new THREE.PlaneGeometry(w, h), netMat);
      n.position.set(x, y, z);
      n.rotation.y = ry;
      group.add(n);
      return n;
    };
    mkNet(GOAL.halfWidth * 2, GOAL.height, -GOAL.depth, GOAL.height / 2, 0, Math.PI / 2); // back
    mkNet(GOAL.depth, GOAL.height, -GOAL.depth / 2, GOAL.height / 2, -GOAL.halfWidth, 0); // side
    mkNet(GOAL.depth, GOAL.height, -GOAL.depth / 2, GOAL.height / 2, GOAL.halfWidth, 0); // side
    const top = mkNet(GOAL.depth, GOAL.halfWidth * 2, -GOAL.depth / 2, GOAL.height, 0, 0);
    top.rotation.x = -Math.PI / 2;
    top.rotation.y = 0;
    top.position.set(-GOAL.depth / 2, GOAL.height, 0);
    group.position.set(s * FIELD.halfLength, 0, 0);
    group.rotation.y = s > 0 ? Math.PI : 0;
    scene.add(group);
    goals.push(group);
  }

  // ---- stands: stepped wedges on all four sides, roofs, fascia ----
  const standMat = new THREE.MeshStandardMaterial({ color: 0x303a48, roughness: 0.95 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x1e2530, roughness: 0.9 });
  const crowdSpots = [];
  function buildStand(cx, cz, rotY, length) {
    const g = new THREE.Group();
    const rows = 5;
    for (let r = 0; r < rows; r += 1) {
      // Rows ascend AWAY from the pitch (local -z), lowest row nearest the pitch.
      const step = new THREE.Mesh(new THREE.BoxGeometry(length, 1.15, 2.4), standMat);
      step.position.set(0, 0.6 + r * 1.15, -r * 2.4);
      step.receiveShadow = true;
      g.add(step);
      const n = Math.floor(length / 1.15);
      for (let i = 0; i < n; i += 1) {
        crowdSpots.push({ x: -length / 2 + 0.8 + i * 1.15, y: 1.52 + r * 1.15, z: -(r * 2.4 + 0.4), side: g });
      }
    }
    const roof = new THREE.Mesh(new THREE.BoxGeometry(length, 0.35, 7), roofMat);
    roof.position.set(0, 7.8, -10);
    g.add(roof);
    const fasciaTex = boardTexture('NIGHT CUP  •  MAKE.FUN', '#0e1420', '#ffd23f');
    const fascia = new THREE.Mesh(
      new THREE.PlaneGeometry(length, 1.0),
      new THREE.MeshStandardMaterial({ map: fasciaTex, emissive: 0xffffff, emissiveMap: fasciaTex, emissiveIntensity: 0.35 }),
    );
    fascia.position.set(0, 6.9, -0.05);
    g.add(fascia);
    g.position.set(cx, 0, cz);
    g.rotation.y = rotY;
    scene.add(g);
  }
  buildStand(0, -(FIELD.halfWidth + 8.5), 0, 92);
  buildStand(0, FIELD.halfWidth + 8.5, Math.PI, 92);
  buildStand(-(FIELD.halfLength + 8.5), 0, Math.PI / 2, 58);
  buildStand(FIELD.halfLength + 8.5, 0, -Math.PI / 2, 58);

  // ---- crowd: two instanced meshes (body capsule + head sphere) ----
  scene.updateMatrixWorld(true);
  const crowdCount = high ? 1500 : 650;
  const rnd = visualRandom(2026);
  const spots = [];
  while (spots.length < crowdCount && crowdSpots.length > 0) {
    const idx = Math.floor(rnd() * crowdSpots.length);
    spots.push(crowdSpots[idx]);
    crowdSpots.splice(idx, 1);
  }
  const crowdBodies = new THREE.InstancedMesh(
    new THREE.CapsuleGeometry(0.2, 0.4, 2, 6),
    new THREE.MeshStandardMaterial({ roughness: 0.9 }),
    spots.length,
  );
  const crowdHeads = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.14, 6, 5),
    new THREE.MeshStandardMaterial({ color: 0xc9976b, roughness: 0.85 }),
    spots.length,
  );
  const crowdBase = [];
  const dummy = new THREE.Object3D();
  const shirtColors = [0xd7263d, 0x1d5fd6, 0xf2f2f2, 0xffd23f, 0x19c37d, 0xe87ea1, 0x8a5cf6, 0xff7a1a];
  const shirt = new THREE.Color();
  for (let i = 0; i < spots.length; i += 1) {
    const s = spots[i];
    // Transform the stand-local spot into world space.
    const world = new THREE.Vector3(s.x, s.y, s.z);
    s.side.localToWorld(world);
    crowdBase.push({ x: world.x, y: world.y, z: world.z, phase: rnd() * Math.PI * 2 });
    dummy.position.set(world.x, world.y, world.z);
    dummy.rotation.set(0, rnd() * Math.PI * 2, 0);
    dummy.updateMatrix();
    crowdBodies.setMatrixAt(i, dummy.matrix);
    dummy.position.y = world.y + 0.42;
    dummy.updateMatrix();
    crowdHeads.setMatrixAt(i, dummy.matrix);
    shirt.setHex(shirtColors[Math.floor(rnd() * shirtColors.length)]);
    crowdBodies.setColorAt(i, shirt);
  }
  crowdBodies.instanceMatrix.needsUpdate = true;
  crowdHeads.instanceMatrix.needsUpdate = true;
  if (crowdBodies.instanceColor) crowdBodies.instanceColor.needsUpdate = true;
  scene.add(crowdBodies);
  scene.add(crowdHeads);

  // ---- LED ad boards around the pitch ----
  const boardTexts = [
    ['MAKE.FUN', '#101828', '#ffd23f'],
    ['NIGHT CUP', '#12351c', '#ffffff'],
    ['RIMBA FC', '#5c1020', '#ffffff'],
    ['GARUDA FC', '#0e2a5c', '#ffffff'],
    ['LIGA MALAM', '#101828', '#7dd3fc'],
    ['WOWO SPORTS', '#3a2a10', '#ffd23f'],
  ];
  const boards = [];
  for (let i = 0; i < 12; i += 1) {
    const [text, bg, fg] = boardTexts[i % boardTexts.length];
    const tex = boardTexture(text, bg, fg);
    const mat = new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.4, roughness: 0.6 });
    const board = new THREE.Mesh(new THREE.PlaneGeometry(7.5, 1.05), mat);
    const side = i % 2 === 0 ? -1 : 1;
    const x = -38 + Math.floor(i / 2) * 15.2;
    board.position.set(x, 0.55, side * (FIELD.halfWidth + 3.4));
    if (side > 0) board.rotation.y = Math.PI;
    scene.add(board);
    boards.push(board);
  }

  // ---- big screen on the far stand ----
  const [screenCanvas, screenCtx] = makeCanvas(1024, 448);
  const screenTex = canvasTexture(screenCanvas, true);
  function drawScreen(scoreH, scoreA, label) {
    screenCtx.fillStyle = '#0b1220';
    screenCtx.fillRect(0, 0, 1024, 448);
    screenCtx.fillStyle = '#ffd23f';
    screenCtx.font = 'bold 64px system-ui, sans-serif';
    screenCtx.textAlign = 'center';
    screenCtx.fillText(label, 512, 96);
    screenCtx.fillStyle = '#ffffff';
    screenCtx.font = 'bold 150px system-ui, sans-serif';
    screenCtx.fillText(`${scoreH}  -  ${scoreA}`, 512, 280);
    screenCtx.font = 'bold 52px system-ui, sans-serif';
    screenCtx.fillStyle = '#9fb0c3';
    screenCtx.fillText('RIMBA FC  •  GARUDA FC', 512, 380);
    screenTex.needsUpdate = true;
  }
  drawScreen(0, 0, 'NIGHT CUP');
  const bigScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(18, 8),
    new THREE.MeshStandardMaterial({ map: screenTex, emissive: 0xffffff, emissiveMap: screenTex, emissiveIntensity: 0.85, roughness: 0.5 }),
  );
  bigScreen.position.set(-30, 10.5, -(FIELD.halfWidth + 8.5) - 0.4);
  bigScreen.rotation.y = 0;
  scene.add(bigScreen);
  // Face the camera: the far stand is at -z, screen must face +z (default plane faces +z). Good.

  // ---- floodlight towers: pole + emissive head + glow sprite ----
  const glowTex = glowTexture();
  for (const [tx, tz] of [[-54, -36], [54, -36], [-54, 36], [54, 36]]) {
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.4, 19, 8),
      new THREE.MeshStandardMaterial({ color: 0x2a3140, roughness: 0.7, metalness: 0.4 }),
    );
    pole.position.set(tx, 9.5, tz);
    scene.add(pole);
    const head = new THREE.Mesh(
      new THREE.BoxGeometry(4.4, 2.0, 0.6),
      new THREE.MeshStandardMaterial({ color: 0x1a1f2a, roughness: 0.5, metalness: 0.5 }),
    );
    head.position.set(tx, 19.4, tz);
    head.lookAt(0, 0, 0);
    scene.add(head);
    const lamps = new THREE.Mesh(
      new THREE.PlaneGeometry(4.0, 1.6),
      new THREE.MeshBasicMaterial({ color: 0xfff6dc }),
    );
    lamps.position.copy(head.position).add(new THREE.Vector3(0, 0, 0));
    lamps.lookAt(0, 0, 0);
    lamps.translateZ(0.35);
    scene.add(lamps);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color: 0xffeec4, transparent: true, opacity: 0.85,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    glow.position.copy(head.position);
    glow.scale.set(16, 16, 1);
    scene.add(glow);
  }

  // ---- stars ----
  {
    const starGeo = new THREE.BufferGeometry();
    const pos = [];
    const sr = visualRandom(99);
    for (let i = 0; i < 350; i += 1) {
      const a = sr() * Math.PI * 2;
      const e = 0.15 + sr() * 1.2;
      const r = 180;
      pos.push(Math.cos(a) * Math.cos(e) * r, Math.sin(e) * r, Math.sin(a) * Math.cos(e) * r);
    }
    starGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    scene.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xcfe0ff, size: 0.7, sizeAttenuation: false, fog: false })));
  }

  // ---- players: low-poly figures. Parts are merged per limb with vertex colours,
  // so one player is 7 draw calls (torso, 2 legs, 2 arms, number, blob shadow). ----
  const skinTones = [0xc9976b, 0x8d5a3b, 0xe8b88a, 0x6b4423];
  const blobTex = blobTexture();
  // Merge coloured parts into one geometry (position/normal/uv + colour per part).
  function mergeParts(parts) {
    let vCount = 0;
    let iCount = 0;
    for (const p of parts) {
      vCount += p.geo.attributes.position.count;
      iCount += p.geo.index.count;
    }
    const pos = new Float32Array(vCount * 3);
    const norm = new Float32Array(vCount * 3);
    const uv = new Float32Array(vCount * 2);
    const col = new Float32Array(vCount * 3);
    const idx = new Uint32Array(iCount);
    let vo = 0;
    let io = 0;
    const c = new THREE.Color();
    for (const p of parts) {
      const g = p.geo.clone().applyMatrix4(p.matrix);
      pos.set(g.attributes.position.array, vo * 3);
      norm.set(g.attributes.normal.array, vo * 3);
      uv.set(g.attributes.uv.array, vo * 2);
      c.setHex(p.color);
      for (let i = 0; i < g.attributes.position.count; i += 1) {
        col[(vo + i) * 3] = c.r;
        col[(vo + i) * 3 + 1] = c.g;
        col[(vo + i) * 3 + 2] = c.b;
      }
      const ia = g.index.array;
      for (let i = 0; i < ia.length; i += 1) idx[io + i] = ia[i] + vo;
      vo += g.attributes.position.count;
      io += ia.length;
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
    out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    out.setAttribute('color', new THREE.BufferAttribute(col, 3));
    out.setIndex(new THREE.BufferAttribute(idx, 1));
    return out;
  }
  const T = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);
  const bodyMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 });
  function makePlayerFigure(team, role, num) {
    const kit = role === 'GK'
      ? (team === 0 ? TEAMS.keeperHome : TEAMS.keeperAway)
      : (team === 0 ? TEAMS.home : TEAMS.away);
    const skin = skinTones[num % skinTones.length];
    const g = new THREE.Group();
    g.scale.setScalar(1.25);
    const torso = new THREE.Mesh(mergeParts([
      { geo: new THREE.BoxGeometry(0.46, 0.56, 0.27), matrix: T(0, 1.34, 0), color: kit.shirt },
      { geo: new THREE.BoxGeometry(0.4, 0.2, 0.26), matrix: T(0, 0.96, 0), color: kit.shorts },
      { geo: new THREE.BoxGeometry(0.47, 0.1, 0.28), matrix: T(0, 1.5, 0), color: kit.trim ?? 0xffffff },
      { geo: new THREE.SphereGeometry(0.145, 14, 10), matrix: T(0, 1.78, 0), color: skin },
      { geo: new THREE.SphereGeometry(0.15, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), matrix: T(0, 1.81, 0), color: 0x1a1210 },
    ]), bodyMat);
    torso.castShadow = true;
    g.add(torso);
    const mkLeg = (side) => {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.11, 0.88, 0);
      const leg = new THREE.Mesh(mergeParts([
        { geo: new THREE.BoxGeometry(0.15, 0.42, 0.17), matrix: T(0, -0.2, 0), color: kit.shorts },
        { geo: new THREE.BoxGeometry(0.12, 0.4, 0.13), matrix: T(0, -0.6, 0), color: kit.socks },
        { geo: new THREE.BoxGeometry(0.13, 0.09, 0.3), matrix: T(0, -0.82, 0.06), color: 0x141414 },
      ]), bodyMat);
      leg.castShadow = true;
      pivot.add(leg);
      g.add(pivot);
      return pivot;
    };
    const legL = mkLeg(-1);
    const legR = mkLeg(1);
    const mkArm = (side) => {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.3, 1.56, 0);
      const arm = new THREE.Mesh(mergeParts([
        { geo: new THREE.BoxGeometry(0.11, 0.52, 0.12), matrix: T(0, -0.26, 0), color: kit.shirt },
        { geo: new THREE.SphereGeometry(0.06, 8, 6), matrix: T(0, -0.54, 0), color: skin },
      ]), bodyMat);
      arm.castShadow = true;
      pivot.add(arm);
      g.add(pivot);
      return pivot;
    };
    const armL = mkArm(-1);
    const armR = mkArm(1);
    const numTex = numberTexture(num, '#ffffff');
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: numTex, transparent: true, depthWrite: false }));
    sprite.scale.set(0.55, 0.55, 1);
    sprite.position.y = 2.2;
    g.add(sprite);
    const blob = new THREE.Mesh(
      new THREE.PlaneGeometry(1.05, 1.05),
      new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false }),
    );
    blob.rotation.x = -Math.PI / 2;
    blob.position.y = 0.02;
    g.add(blob);
    scene.add(g);
    return { group: g, legL, legR, armL, armR, blob };
  }
  const figures = [];
  for (let team = 0; team < 2; team += 1) {
    for (let i = 0; i < 5; i += 1) {
      const f = [['GK', 1], ['DF', 4], ['DF', 5], ['FW', 9], ['FW', 10]][i];
      const num = team === 0 ? f[1] : [1, 2, 3, 7, 11][i];
      figures.push(makePlayerFigure(team, f[0], num));
    }
  }

  // Controlled-player ring.
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.55, 0.72, 32),
    new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.03;
  scene.add(ring);

  // ---- ball: panel-textured sphere + blob shadow ----
  const ballMesh = new THREE.Mesh(
    new THREE.SphereGeometry(BALL.radius, 28, 20),
    new THREE.MeshStandardMaterial({ map: ballTexture(), roughness: 0.45 }),
  );
  ballMesh.castShadow = true;
  scene.add(ballMesh);
  const ballBlob = new THREE.Mesh(
    new THREE.PlaneGeometry(0.9, 0.9),
    new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false }),
  );
  ballBlob.rotation.x = -Math.PI / 2;
  ballBlob.position.y = 0.02;
  scene.add(ballBlob);

  // ---- goal confetti ----
  const CONFETTI_N = 420;
  const confettiGeo = new THREE.BufferGeometry();
  const confettiPos = new Float32Array(CONFETTI_N * 3);
  const confettiCol = new Float32Array(CONFETTI_N * 3);
  const confettiVel = [];
  const confettiColPalette = [new THREE.Color(0xffd23f), new THREE.Color(0xd7263d), new THREE.Color(0x1d5fd6), new THREE.Color(0xffffff), new THREE.Color(0x19c37d)];
  for (let i = 0; i < CONFETTI_N; i += 1) {
    confettiVel.push(new THREE.Vector3());
    const c = confettiColPalette[i % confettiColPalette.length];
    confettiCol[i * 3] = c.r; confettiCol[i * 3 + 1] = c.g; confettiCol[i * 3 + 2] = c.b;
    confettiPos[i * 3 + 1] = -10;
  }
  confettiGeo.setAttribute('position', new THREE.BufferAttribute(confettiPos, 3));
  confettiGeo.setAttribute('color', new THREE.BufferAttribute(confettiCol, 3));
  const confetti = new THREE.Points(confettiGeo, new THREE.PointsMaterial({
    size: 0.32, vertexColors: true, transparent: true, opacity: 0, depthWrite: false,
  }));
  scene.add(confetti);
  let confettiT = 99;

  // ---- camera: broadcast, FOV 38, elevated, follows the ball gently.
  // Far enough that both goals and both stands fit the 1280x720 frame. ----
  const camera = new THREE.PerspectiveCamera(38, 1280 / 720, 0.1, 400);
  camera.position.set(0, 52, 64);
  camera.lookAt(0, 0, 0);
  let camMode = 'wide';
  let camTarget = new THREE.Vector3(0, 52, 64);
  let camLook = new THREE.Vector3(0, 0, 0);

  function resize(w, h) {
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  // Mouse position on the pitch plane, in sim coordinates (x, y).
  const raycaster = new THREE.Raycaster();
  const pitchPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  function screenToPitch(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    raycaster.setFromCamera(ndc, camera);
    const hit = new THREE.Vector3();
    if (!raycaster.ray.intersectPlane(pitchPlane, hit)) return null;
    return { x: hit.x, y: -hit.z };
  }

  function burstConfetti(x, z) {
    const r = visualRandom((Math.random() * 1e9) | 0);
    for (let i = 0; i < CONFETTI_N; i += 1) {
      confettiPos[i * 3] = x + (r() - 0.5) * 3;
      confettiPos[i * 3 + 1] = 1 + r() * 2;
      confettiPos[i * 3 + 2] = z + (r() - 0.5) * 3;
      confettiVel[i].set((r() - 0.5) * 9, 4 + r() * 7, (r() - 0.5) * 9);
    }
    confettiGeo.attributes.position.needsUpdate = true;
    confetti.material.opacity = 1;
    confettiT = 0;
  }

  function updateCrowdWave(t, active) {
    if (!active) return;
    for (let i = 0; i < crowdBase.length; i += 1) {
      const b = crowdBase[i];
      const jump = Math.max(0, Math.sin(b.phase + t * 5)) * 0.45;
      dummy.position.set(b.x, b.y + jump, b.z);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      crowdBodies.setMatrixAt(i, dummy.matrix);
      dummy.position.y = b.y + 0.42 + jump;
      dummy.updateMatrix();
      crowdHeads.setMatrixAt(i, dummy.matrix);
    }
    crowdBodies.instanceMatrix.needsUpdate = true;
    crowdHeads.instanceMatrix.needsUpdate = true;
  }

  function render(simState, now) {
    // Camera.
    const bx = simState.ball.x;
    if (camMode === 'goal') {
      const gx = simState.goalScorer === 0 ? 1 : -1;
      camTarget.set(gx * 26, 14, 22);
      camLook.set(gx * 40, 1.2, 0);
    } else if (camMode === 'celebration') {
      camTarget.set(bx * 0.45, 20, 30);
      camLook.set(bx * 0.55, 1, 0);
    } else {
      const tx = THREE.MathUtils.clamp(bx * 0.15, -6, 6);
      camTarget.set(tx, 52, 64);
      camLook.set(tx * 0.9, 0, 0);
    }
    camera.position.lerp(camTarget, 0.06);
    camera.lookAt(camLook);

    // Players.
    const celebrating = simState.phase === 'goal';
    for (let i = 0; i < simState.players.length; i += 1) {
      const p = simState.players[i];
      const fig = figures[i];
      fig.group.position.set(p.x, 0, -p.y);
      fig.group.rotation.y = p.face;
      const run = THREE.MathUtils.clamp(p.speedNow / 7, 0, 1);
      const swing = Math.sin(p.animPhase) * run * 0.75;
      fig.legL.rotation.x = swing;
      fig.legR.rotation.x = -swing;
      fig.armL.rotation.x = -swing * 0.7;
      fig.armR.rotation.x = swing * 0.7;
      if (p.kickAnim > 0) {
        const k = Math.sin((0.45 - p.kickAnim) / 0.45 * Math.PI);
        fig.legR.rotation.x = -1.15 * k;
        fig.armL.rotation.x = -0.9 * k;
      }
      if (celebrating && p.team === simState.goalScorer) {
        const jump = Math.abs(Math.sin(now * 6 + i)) * 0.3;
        fig.group.position.y = jump;
        fig.armL.rotation.z = 2.4;
        fig.armR.rotation.z = -2.4;
        fig.legL.rotation.x = 0;
        fig.legR.rotation.x = 0;
      } else {
        fig.group.position.y = 0;
        fig.armL.rotation.z = 0;
        fig.armR.rotation.z = 0;
      }
      // Idle breathing when still.
      if (run < 0.05 && !celebrating) {
        fig.group.position.y = Math.sin(now * 2 + i * 1.3) * 0.015;
      }
    }

    // Controlled ring.
    const ctrl = simState.players[simState.controlled];
    if (ctrl && simState.phase === 'play') {
      ring.visible = true;
      ring.position.set(ctrl.x, 0.04, -ctrl.y);
      ring.material.opacity = 0.65 + Math.sin(now * 5) * 0.25;
      const s = 1 + Math.sin(now * 5) * 0.05;
      ring.scale.set(s, s, 1);
    } else {
      ring.visible = false;
    }

    // Ball + its blob shadow.
    const b = simState.ball;
    ballMesh.position.set(b.x, BALL.radius + b.z, -b.y);
    ballMesh.rotation.x += b.vx * 0.02;
    ballMesh.rotation.z -= b.vy * 0.02;
    const blobScale = Math.max(0.35, 1 - b.z / 7);
    ballBlob.position.set(b.x, 0.02, -b.y);
    ballBlob.scale.set(blobScale, blobScale, 1);
    ballBlob.material.opacity = 0.55 * blobScale;

    // Net pulse on goal.
    const pulse = simState.phase === 'goal' ? 1 + Math.sin(now * 18) * 0.05 * Math.max(0, 1 - simState.phaseT / 2) : 1;
    for (const g of goals) g.scale.set(pulse, pulse, pulse);

    // Confetti.
    if (confettiT < 3) {
      confettiT += 1 / 60;
      for (let i = 0; i < CONFETTI_N; i += 1) {
        confettiVel[i].y -= 9 * (1 / 60);
        confettiPos[i * 3] += confettiVel[i].x * (1 / 60);
        confettiPos[i * 3 + 1] += confettiVel[i].y * (1 / 60);
        confettiPos[i * 3 + 2] += confettiVel[i].z * (1 / 60);
        if (confettiPos[i * 3 + 1] < 0) confettiPos[i * 3 + 1] = 0;
      }
      confettiGeo.attributes.position.needsUpdate = true;
      confetti.material.opacity = Math.max(0, 1 - confettiT / 2.6);
    }

    updateCrowdWave(now, celebrating);
    renderer.render(scene, camera);
  }

  return {
    render,
    resize,
    burstConfetti,
    drawScreen,
    screenToPitch,
    setCameraMode(mode) { camMode = mode; },
    stats() {
      return { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles };
    },
  };
}
