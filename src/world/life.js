import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng, toLonLat, toWorld } from '../geo.js';
import { colored } from './props.js';
import { buildRegionalLife } from './regional.js';
import { PathWalker, ribbonGeometry } from './ribbon.js';

// Sea lanes as [lon, lat] waypoints, kept offshore.
const SHIP_ROUTES = [
  [
    [72.6, 18.9],
    [72.3, 17.0],
    [73.0, 15.3],
    [73.9, 13.5],
    [74.6, 11.5],
    [75.6, 10.1],
    [76.0, 9.85],
  ],
  [
    [80.6, 13.1],
    [80.75, 14.5],
    [81.8, 15.3],
    [83.0, 16.5],
    [84.0, 17.7],
    [86.0, 19.3],
    [87.5, 20.6],
    [88.1, 21.3],
  ],
  [
    [80.6, 13.0],
    [83.5, 12.8],
    [87.0, 12.4],
    [90.5, 11.9],
    [92.35, 11.65],
  ],
  [
    [75.95, 9.8],
    [74.8, 10.0],
    [73.6, 10.3],
    [72.95, 10.5],
  ],
  [
    [68.6, 22.3],
    [69.3, 22.6],
    [69.9, 22.8],
    [70.15, 22.85],
  ],
  [
    [72.4, 20.5],
    [71.5, 20.3],
    [70.5, 20.4],
    [69.5, 20.9],
    [68.8, 21.7],
    [68.6, 22.3],
  ],
];

const TRAIN_ROUTES = [
  [
    'Delhi–Mumbai',
    [
      [77.21, 28.61],
      [75.79, 26.91],
      [75.0, 25.2],
      [73.7, 24.6],
      [73.2, 22.3],
      [72.9, 21.2],
      [72.88, 19.08],
    ],
    0xd83a2e,
  ],
  [
    'Delhi–Kolkata',
    [
      [77.21, 28.61],
      [78.0, 27.2],
      [80.33, 26.45],
      [81.85, 25.43],
      [82.97, 25.32],
      [85.14, 25.59],
      [86.95, 23.68],
      [88.36, 22.57],
    ],
    0x2f6fd6,
  ],
  [
    'Mumbai–Chennai',
    [
      [72.88, 19.08],
      [73.86, 18.52],
      [75.9, 17.68],
      [78.49, 17.39],
      [79.5, 15.8],
      [80.27, 13.08],
    ],
    0x1e9a5a,
  ],
  [
    'Chennai–Mysuru',
    [
      [80.27, 13.08],
      [79.13, 12.92],
      [77.59, 12.97],
      [76.64, 12.3],
    ],
    0xe58a1c,
  ],
  [
    'Delhi–Amritsar',
    [
      [77.21, 28.61],
      [76.78, 30.73],
      [75.86, 30.9],
      [74.87, 31.63],
    ],
    0x8e3fc2,
  ],
  [
    'Kolkata–Guwahati',
    [
      [88.36, 22.57],
      [88.4, 24.5],
      [88.4, 26.7],
      [89.9, 26.4],
      [91.74, 26.14],
    ],
    0xc9a11a,
  ],
  [
    'Mumbai–Ahmedabad',
    [
      [72.88, 19.08],
      [72.83, 21.17],
      [73.18, 22.31],
      [72.57, 23.02],
    ],
    0x00a0a8,
  ],
];

const BIRD_SPOTS = [
  [75.5, 13],
  [88.9, 21.9],
  [93.4, 26.6],
  [80.5, 22.3],
  [76.8, 10],
  [94, 27.5],
  [79.5, 29.6],
  [77.5, 27.2],
];

const LIGHTHOUSES = [
  ['Kanyakumari', 77.54, 8.08],
  ['Mahabalipuram', 80.19, 12.62],
  ['Fort Aguada', 73.77, 15.49],
  ['Puri', 85.83, 19.8],
  ['Port Blair', 92.73, 11.67],
  ['Kavaratti', 72.64, 10.57],
  ['Dwarka', 68.97, 22.24],
  ['Visakhapatnam', 83.3, 17.69],
  ['Minicoy', 73.03, 8.28],
];

// Tiny isles that get a sandy cay, palms and a turquoise lagoon so they read clearly at map scale.
const ISLES = [
  ['Lakshadweep', 72.64, 10.57],
  ['Lakshadweep', 72.18, 10.85],
  ['Lakshadweep', 73.04, 8.28],
  ['Lakshadweep', 72.73, 11.12],
  ['Lakshadweep', 73.68, 10.81],
  ['Lakshadweep', 72.78, 11.5],
  ['Lakshadweep', 73.65, 10.07],
  ['Lakshadweep', 72.28, 10.94],
  ['Andaman & Nicobar', 93.0, 12.0],
  ['Andaman & Nicobar', 93.03, 11.83],
  ['Andaman & Nicobar', 92.5, 10.7],
  ['Andaman & Nicobar', 92.8, 9.17],
  ['Andaman & Nicobar', 93.85, 7.0],
  ['Andaman & Nicobar', 92.95, 13.3],
];

function shipGeometry() {
  const hull = new THREE.BoxGeometry(2.4, 0.4, 0.7);
  hull.translate(0, 0.2, 0);
  const bow = new THREE.CylinderGeometry(0.35, 0.35, 0.4, 3);
  bow.rotateY(Math.PI / 6);
  bow.scale(1.4, 1, 1);
  bow.translate(1.2, 0.2, 0);
  const deck = new THREE.BoxGeometry(0.9, 0.35, 0.55);
  deck.translate(-0.55, 0.57, 0);
  const crates = new THREE.BoxGeometry(0.9, 0.25, 0.5);
  crates.translate(0.45, 0.52, 0);
  const funnel = new THREE.CylinderGeometry(0.11, 0.13, 0.4, 6);
  funnel.translate(-0.7, 0.92, 0);
  return mergeGeometries([
    colored(hull, '#c73b2b'),
    colored(bow, '#c73b2b'),
    colored(deck, '#ffffff'),
    colored(crates, '#2f8ad9'),
    colored(funnel, '#26323c'),
  ]);
}

function dhowGeometry() {
  const hull = new THREE.BoxGeometry(1.1, 0.24, 0.42);
  hull.translate(0, 0.12, 0);
  const mast = new THREE.CylinderGeometry(0.03, 0.03, 0.9, 4);
  mast.translate(0.05, 0.6, 0);
  const sail = new THREE.BufferGeometry();
  sail.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      [0.08, 0.3, 0, 0.08, 1.05, 0, 0.55, 0.3, 0, 0.08, 0.3, 0, 0.55, 0.3, 0, 0.08, 1.05, 0],
      3,
    ),
  );
  sail.computeVertexNormals();
  return mergeGeometries([colored(hull, '#8a5a32'), colored(mast, '#5a3a20'), colored(sail, '#fff6df')]);
}

function wingGeometry() {
  // One wing from the body axis outwards; the other wing is the same instance mirrored.
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0.25, 0, 0, -0.2, 0, 0, -0.35, 0, 0.75], 3));
  g.computeVertexNormals();
  return g;
}

function lighthouseGeometry() {
  const parts = [];
  for (let i = 0; i < 4; i++) {
    const seg = new THREE.CylinderGeometry(0.3 - i * 0.04 - 0.04, 0.3 - i * 0.04, 0.45, 8);
    seg.translate(0, 0.225 + i * 0.45, 0);
    parts.push(colored(seg, i % 2 ? '#ffffff' : '#d8382b'));
  }
  const base = new THREE.CylinderGeometry(0.45, 0.5, 0.2, 8);
  base.translate(0, 0.1, 0);
  const roof = new THREE.ConeGeometry(0.22, 0.3, 8);
  roof.translate(0, 2.35, 0);
  parts.push(colored(base, '#8d8a84'), colored(roof, '#d8382b'));
  return mergeGeometries(parts);
}

function beamGeometry() {
  // A flat fan from the lamp outwards; uv.x fades it out with distance.
  const g = new THREE.BufferGeometry();
  const L = 9,
    W = 1.6;
  g.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([0, 0, 0, L, 0, -W, L, 0, W, 0, 0, 0, -L, 0, W, -L, 0, -W], 3),
  );
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 0, 1, 0, 1, 1], 2));
  return g;
}

function lagoonMaterial(shared) {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: shared.uTime, uNight: shared.uNight },
    transparent: true,
    depthWrite: false,
    vertexShader: `varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 p = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          p = instanceMatrix * p;
        #endif
        gl_Position = projectionMatrix * modelViewMatrix * p;
      }`,
    fragmentShader: `uniform float uTime; uniform float uNight; varying vec2 vUv;
      void main() {
        float r = length(vUv - 0.5) * 2.0;
        vec3 c = mix(vec3(0.45, 0.95, 0.9), vec3(0.2, 0.75, 0.9), smoothstep(0.3, 0.9, r));
        float ring = smoothstep(0.06, 0.0, abs(r - 0.82 - sin(uTime * 1.4) * 0.03));
        c = mix(c, vec3(1.0), ring * 0.8);
        c *= mix(1.0, 0.35, uNight);
        gl_FragColor = vec4(c, (1.0 - smoothstep(0.75, 1.0, r)) * 0.85 + ring * 0.2);
      }`,
  });
}

export function buildLife(scene, terrain) {
  const group = new THREE.Group();
  scene.add(group);
  const r = rng(4242);
  const heightAtXZ = (x, z) => {
    const [lon, lat] = toLonLat(x, z);
    return terrain.heightAt(lon, lat);
  };
  const vcMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide });
  const dummy = new THREE.Object3D();

  // ---------- boats ----------
  const ships = SHIP_ROUTES.map((route, i) => {
    const pts = route.map(([lon, lat]) => {
      const [x, z] = toWorld(lon, lat);
      return [x, 0, z];
    });
    const walker = new PathWalker(pts);
    return { walker, s: r() * walker.length, dir: i % 2 ? 1 : -1, speed: 2.2 + r() * 1.2, phase: r() * 10, p: {} };
  });
  const shipMesh = new THREE.InstancedMesh(shipGeometry(), vcMat, ships.length);
  shipMesh.castShadow = true;

  // Fishing dhows circle just off the coast: sea at the centre, land within ~0.7°.
  const dhows = [];
  const near = [
    [0.6, 0],
    [-0.6, 0],
    [0, 0.6],
    [0, -0.6],
    [0.45, 0.45],
    [-0.45, 0.45],
    [0.45, -0.45],
    [-0.45, -0.45],
  ];
  for (let tries = 0; dhows.length < 44 && tries < 8000; tries++) {
    const lon = 68 + r() * 26,
      lat = 6.5 + r() * 18;
    if (terrain.heightAt(lon, lat) !== 0) continue;
    const ring = near.map(([a, b]) => terrain.heightAt(lon + a * 0.4, lat + b * 0.4));
    if (ring.some((h) => h !== 0)) continue;
    if (!near.some(([a, b]) => terrain.heightAt(lon + a * 1.2, lat + b * 1.2) > 0)) continue;
    const [x, z] = toWorld(lon, lat);
    dhows.push({
      x,
      z,
      rad: 0.8 + r() * 1.2,
      w: (0.15 + r() * 0.2) * (r() < 0.5 ? 1 : -1),
      a: r() * 6.28,
      phase: r() * 10,
    });
  }
  const dhowMesh = new THREE.InstancedMesh(dhowGeometry(), vcMat, dhows.length);
  dhowMesh.castShadow = true;
  const boats = new THREE.Group();
  boats.add(shipMesh, dhowMesh);
  group.add(boats);

  // ---------- birds ----------
  const flocks = BIRD_SPOTS.map(([lon, lat], i) => {
    const [x, z] = toWorld(lon, lat);
    const n = 5 + Math.floor(r() * 4);
    return {
      x,
      z,
      y: terrain.heightAt(lon, lat) + 7 + r() * 2.5,
      rad: 5 + r() * 5,
      w: (0.16 + r() * 0.1) * (i % 2 ? 1 : -1),
      a: r() * 6.28,
      n,
    };
  });
  const birdCount = flocks.reduce((s, f) => s + f.n, 0);
  const birdMesh = new THREE.InstancedMesh(
    wingGeometry(),
    new THREE.MeshBasicMaterial({ color: 0x2b2b33, side: THREE.DoubleSide }),
    birdCount * 2,
  );
  birdMesh.frustumCulled = false;
  group.add(birdMesh);

  // ---------- trains ----------
  const trackMat = new THREE.ShaderMaterial({
    uniforms: { uNight: terrain.shared.uNight },
    vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform float uNight; varying vec2 vUv;
      void main() {
        vec3 c = vec3(0.45, 0.33, 0.22);
        float sleeper = step(0.55, fract(vUv.x * 2.2));
        c = mix(c, vec3(0.32, 0.22, 0.14), sleeper);
        float rail = smoothstep(0.08, 0.0, abs(vUv.y - 0.25)) + smoothstep(0.08, 0.0, abs(vUv.y - 0.75));
        c = mix(c, vec3(0.78, 0.8, 0.84), clamp(rail, 0.0, 1.0));
        c *= mix(1.0, 0.35, uNight);
        gl_FragColor = vec4(c, 1.0);
      }`,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  const trackLines = [];
  const trains = TRAIN_ROUTES.map(([name, stops, color], i) => {
    const curve = new THREE.CatmullRomCurve3(
      stops.map(([lon, lat]) => {
        const [x, z] = toWorld(lon, lat);
        return new THREE.Vector3(x, 0, z);
      }),
      false,
      'centripetal',
    );
    const n = Math.ceil(curve.getLength() / 0.5);
    const pts = curve.getSpacedPoints(n).map((v) => [v.x, Math.max(heightAtXZ(v.x, v.z), 0.5) + 0.07, v.z]);
    trackLines.push(pts);
    const walker = new PathWalker(pts);
    return {
      name,
      walker,
      color: new THREE.Color(color),
      s: r() * walker.length,
      dir: i % 2 ? -1 : 1,
      speed: 3.2 + r(),
      p: {},
    };
  });
  const tracks = new THREE.Mesh(ribbonGeometry(trackLines, 0.38), trackMat);
  tracks.renderOrder = 2;
  const COACHES = 4;
  const engineGeo = (() => {
    const body = new THREE.BoxGeometry(1.05, 0.42, 0.42);
    body.translate(0, 0.33, 0);
    const cab = new THREE.BoxGeometry(0.35, 0.22, 0.4);
    cab.translate(-0.3, 0.64, 0);
    const chimney = new THREE.CylinderGeometry(0.07, 0.09, 0.22, 6);
    chimney.translate(0.35, 0.64, 0);
    const wheels = new THREE.BoxGeometry(0.95, 0.12, 0.46);
    wheels.translate(0, 0.06, 0);
    return mergeGeometries([
      colored(body, '#ffffff'),
      colored(cab, '#ffffff'),
      colored(chimney, '#333333'),
      colored(wheels, '#222222'),
    ]);
  })();
  const coachGeo = (() => {
    const body = new THREE.BoxGeometry(0.95, 0.4, 0.4);
    body.translate(0, 0.32, 0);
    const roof = new THREE.BoxGeometry(0.97, 0.06, 0.44);
    roof.translate(0, 0.55, 0);
    const wheels = new THREE.BoxGeometry(0.85, 0.12, 0.44);
    wheels.translate(0, 0.06, 0);
    return mergeGeometries([colored(body, '#ffffff'), colored(roof, '#dcdcdc'), colored(wheels, '#222222')]);
  })();
  const trainMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const engineMesh = new THREE.InstancedMesh(engineGeo, trainMat, trains.length);
  const coachMesh = new THREE.InstancedMesh(coachGeo, trainMat, trains.length * COACHES);
  engineMesh.castShadow = coachMesh.castShadow = true;
  const cream = new THREE.Color(0xf3e3b8);
  trains.forEach((tr, i) => {
    engineMesh.setColorAt(i, tr.color);
    for (let k = 0; k < COACHES; k++)
      coachMesh.setColorAt(i * COACHES + k, k % 2 ? cream : tr.color.clone().lerp(cream, 0.35));
  });
  const railways = new THREE.Group();
  railways.add(tracks, engineMesh, coachMesh);
  group.add(railways);

  // ---------- lighthouses ----------
  const findLand = (lon, lat) => {
    for (let rad = 0; rad <= 0.4; rad += 0.05) {
      for (let a = 0; a < 6.28; a += rad ? 0.5 : 7) {
        const lo = lon + Math.cos(a) * rad,
          la = lat + Math.sin(a) * rad;
        const h = terrain.heightAt(lo, la);
        if (h > 0) return [lo, la, h];
      }
    }
    return [lon, lat, 0.3];
  };
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xfff1a8,
    transparent: true,
    opacity: 0.2,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const beamGeo = beamGeometry();
  // Fade the beam out along its length with vertex colours.
  beamGeo.setAttribute(
    'color',
    new THREE.Float32BufferAttribute([1, 1, 1, 0, 0, 0, 0, 0, 0, 1, 1, 1, 0, 0, 0, 0, 0, 0], 3),
  );
  beamMat.vertexColors = true;
  // One instanced mesh each for towers, lamps and beams; update() places them every frame.
  const lighthouses = LIGHTHOUSES.map(([, lon, lat], i) => {
    const [lo, la, h] = findLand(lon, lat);
    const [x, z] = toWorld(lo, la);
    return { x, y: h, z, phase: i * 1.3 };
  });
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xffe58a });
  const towerMesh = new THREE.InstancedMesh(
    lighthouseGeometry(),
    new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }),
    lighthouses.length,
  );
  const lampMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.17, 0.17, 0.3, 8), lampMat, lighthouses.length);
  const beamMesh = new THREE.InstancedMesh(beamGeo, beamMat, lighthouses.length);
  beamMesh.renderOrder = 5;
  towerMesh.castShadow = lampMesh.castShadow = true;
  // Their size follows the zoom, so a bounding sphere computed once would cull them wrongly.
  for (const m of [towerMesh, lampMesh, beamMesh]) {
    m.frustumCulled = false;
    group.add(m);
  }

  // ---------- islands ----------
  const isles = new THREE.Group();
  const lagoonGeo = new THREE.PlaneGeometry(4.2, 4.2).rotateX(-Math.PI / 2);
  const lagoonMat = lagoonMaterial(terrain.shared);
  const cayGeo = new THREE.CylinderGeometry(0.55, 0.75, 0.35, 9);
  cayGeo.translate(0, 0.17, 0);
  const palm = (() => {
    const trunk = new THREE.CylinderGeometry(0.04, 0.06, 0.8, 5);
    trunk.translate(0, 0.4, 0);
    trunk.rotateZ(0.15);
    const crown = new THREE.ConeGeometry(0.42, 0.22, 6);
    crown.translate(-0.06, 0.85, 0);
    return mergeGeometries([colored(trunk, '#8a5a32'), colored(crown, '#2f9e44')]);
  })();
  const cayMat = new THREE.MeshLambertMaterial({ color: 0xf3dfa2, flatShading: true });
  const lagoons = new THREE.InstancedMesh(lagoonGeo, lagoonMat, ISLES.length);
  const cays = new THREE.InstancedMesh(cayGeo, cayMat, ISLES.length);
  const palms = new THREE.InstancedMesh(palm, vcMat, ISLES.length * 2);
  cays.castShadow = cays.receiveShadow = palms.castShadow = true;
  const isleStates = [];
  const place = (mesh, i, x, y, z, rotY = 0) => {
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, rotY, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  };
  ISLES.forEach(([state, lon, lat], i) => {
    const [x, z] = toWorld(lon, lat);
    const y = Math.max(0, terrain.heightAt(lon, lat) - 0.3);
    place(lagoons, i, x, 0.03, z);
    place(cays, i, x, y, z);
    isleStates.push(state);
    for (let k = 0; k < 2; k++) {
      place(palms, i * 2 + k, x + (k ? 0.22 : -0.18), y + 0.33, z + (k ? -0.1 : 0.15), r() * 6.28);
    }
  });
  isles.add(lagoons, cays, palms);
  group.add(isles);
  // The state whose island the ray hits first, or null.
  const isleOnRay = (raycaster) => {
    const hit = raycaster.intersectObject(cays, false)[0];
    return hit ? isleStates[hit.instanceId] : null;
  };

  const regional = buildRegionalLife(group, terrain, { vcMat, trackMat });

  let activeFlocks = flocks;
  function setLite(on) {
    activeFlocks = on ? flocks.slice(0, Math.ceil(flocks.length / 2)) : flocks;
    birdMesh.count = activeFlocks.reduce((s, f) => s + f.n, 0) * 2;
    regional.setLite(on);
  }

  function update(t, dt, { zoomScale = 1, night = 0 } = {}) {
    const zs = Math.min(zoomScale, 2.2);
    // Ships ping-pong along their lanes.
    ships.forEach((sh, i) => {
      sh.s += sh.dir * sh.speed * dt;
      if (sh.s > sh.walker.length) {
        sh.s = sh.walker.length;
        sh.dir = -1;
      }
      if (sh.s < 0) {
        sh.s = 0;
        sh.dir = 1;
      }
      const p = sh.walker.at(sh.s, sh.p);
      dummy.position.set(p.x, 0.02 + Math.sin(t * 1.8 + sh.phase) * 0.05, p.z);
      dummy.rotation.set(Math.sin(t * 1.3 + sh.phase) * 0.05, p.heading + (sh.dir < 0 ? Math.PI : 0), 0, 'YXZ');
      dummy.scale.setScalar(zs * 0.9);
      dummy.updateMatrix();
      shipMesh.setMatrixAt(i, dummy.matrix);
    });
    shipMesh.instanceMatrix.needsUpdate = true;
    dhows.forEach((d, i) => {
      d.a += d.w * dt;
      dummy.position.set(
        d.x + Math.cos(d.a) * d.rad,
        0.02 + Math.sin(t * 2.2 + d.phase) * 0.04,
        d.z + Math.sin(d.a) * d.rad,
      );
      // Tangent heading: velocity is (-sin a, cos a) * sign(w).
      const s = Math.sign(d.w);
      dummy.rotation.set(
        Math.sin(t * 2 + d.phase) * 0.08,
        Math.atan2(-Math.cos(d.a) * s, -Math.sin(d.a) * s),
        0,
        'YXZ',
      );
      dummy.scale.setScalar(zs * 0.9);
      dummy.updateMatrix();
      dhowMesh.setMatrixAt(i, dummy.matrix);
    });
    dhowMesh.instanceMatrix.needsUpdate = true;

    // Flocks circle in a loose V and flap.
    let b = 0;
    const q = new THREE.Quaternion(),
      qr = new THREE.Quaternion();
    const X = new THREE.Vector3(1, 0, 0),
      Y = new THREE.Vector3(0, 1, 0);
    for (const f of activeFlocks) {
      f.a += f.w * dt;
      const s = Math.sign(f.w);
      const hx = -Math.sin(f.a) * s,
        hz = Math.cos(f.a) * s;
      const heading = Math.atan2(-hz, hx);
      const cx = f.x + Math.cos(f.a) * f.rad,
        cz = f.z + Math.sin(f.a) * f.rad;
      for (let k = 0; k < f.n; k++) {
        const row = Math.ceil(k / 2),
          side = k === 0 ? 0 : k % 2 ? 1 : -1;
        const back = row * 0.9 * zs,
          lat = side * row * 0.7 * zs;
        const px = cx - hx * back + -hz * lat,
          pz = cz - hz * back + hx * lat;
        const py = f.y + Math.sin(t * 1.1 + k) * 0.25;
        const flap = Math.sin(t * 9 + k * 0.9) * 0.55;
        q.setFromAxisAngle(Y, heading);
        for (const wing of [1, -1]) {
          qr.setFromAxisAngle(X, wing * flap);
          dummy.quaternion.copy(q).multiply(qr);
          dummy.position.set(px, py, pz);
          dummy.scale.set(zs, zs, zs * wing);
          dummy.updateMatrix();
          birdMesh.setMatrixAt(b++, dummy.matrix);
        }
      }
    }
    birdMesh.instanceMatrix.needsUpdate = true;

    // Trains shuttle back and forth; coaches trail the engine along the same track.
    trains.forEach((tr, i) => {
      tr.s += tr.dir * tr.speed * dt;
      const L = tr.walker.length;
      if (tr.s > L) {
        tr.s = L;
        tr.dir = -1;
      }
      if (tr.s < 0) {
        tr.s = 0;
        tr.dir = 1;
      }
      const flip = tr.dir < 0 ? Math.PI : 0;
      for (let k = 0; k <= COACHES; k++) {
        const p = tr.walker.at(tr.s - tr.dir * k * 1.05 * zs, tr.p);
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(0, p.heading + flip, 0);
        dummy.scale.setScalar(zs);
        dummy.updateMatrix();
        if (k === 0) engineMesh.setMatrixAt(i, dummy.matrix);
        else coachMesh.setMatrixAt(i * COACHES + k - 1, dummy.matrix);
      }
    });
    engineMesh.instanceMatrix.needsUpdate = coachMesh.instanceMatrix.needsUpdate = true;

    beamMat.opacity = 0.12 + night * 0.5;
    lampMat.color.setRGB(1, 0.85 + night * 0.15, 0.45 + night * 0.3);
    const ls = zs * 0.8;
    lighthouses.forEach((lh, i) => {
      dummy.position.set(lh.x, lh.y, lh.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(ls);
      dummy.updateMatrix();
      towerMesh.setMatrixAt(i, dummy.matrix);
      dummy.position.y = lh.y + 2.05 * ls;
      dummy.updateMatrix();
      lampMesh.setMatrixAt(i, dummy.matrix);
      dummy.rotation.y = t * 1.2 + lh.phase;
      dummy.updateMatrix();
      beamMesh.setMatrixAt(i, dummy.matrix);
    });
    towerMesh.instanceMatrix.needsUpdate =
      lampMesh.instanceMatrix.needsUpdate =
      beamMesh.instanceMatrix.needsUpdate =
        true;

    regional.update(t, dt, zs);
  }

  return {
    group,
    boats,
    birds: birdMesh,
    railways,
    isles,
    isleOnRay,
    counts: {
      ships: ships.length,
      dhows: dhows.length,
      birds: birdCount,
      trains: trains.length,
      ...regional.counts,
    },
    update,
    setLite,
  };
}
