import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng, toLonLat, toWorld } from '../geo.js';
import { colored } from './props.js';
import { PathWalker, ribbonGeometry } from './ribbon.js';

// Elephant herds wander an ellipse (radius in world units) around their park.
export const HERDS = [
  ['Periyar', 'Kerala', 77.09, 9.43, 0.8],
  ['Wayanad', 'Kerala', 76.07, 11.68, 0.6],
  ['Kaziranga', 'Assam', 93.35, 26.62, 0.9],
  ['Manas', 'Assam', 91.0, 26.6, 0.7],
];

// Camel caravans plod back and forth across the Thar.
export const CARAVANS = [
  [
    [70.92, 26.9],
    [70.8, 26.87],
    [70.68, 26.84],
    [70.55, 26.87],
    [70.45, 26.83],
  ],
  [
    [73.1, 27.75],
    [73.3, 27.9],
    [73.5, 27.98],
    [73.7, 28.15],
  ],
  [
    [71.2, 26.2],
    [71.45, 26.05],
    [71.4, 25.85],
    [71.6, 25.7],
  ],
];

// Kerala backwaters: Kochi, Vembanad, Kumarakom, Alappuzha, Kayamkulam, Kollam.
export const BACKWATERS = [
  [76.28, 9.94],
  [76.36, 9.78],
  [76.42, 9.63],
  [76.36, 9.5],
  [76.45, 9.3],
  [76.5, 9.17],
  [76.6, 8.92],
];

// Darjeeling Himalayan Railway: New Jalpaiguri up through Kurseong and Ghum, round the Batasia Loop.
export const TOY_TRAIN = [
  [88.45, 26.68],
  [88.36, 26.79],
  [88.33, 26.84],
  [88.28, 26.88],
  [88.29, 26.92],
  [88.27, 26.96],
  [88.25, 27.01],
  [88.265, 27.02],
  [88.255, 27.03],
  [88.245, 27.02],
  [88.26, 27.04],
];

export const AIRPORTS = {
  Delhi: [77.1, 28.56],
  Mumbai: [72.87, 19.09],
  Kolkata: [88.45, 22.65],
  Chennai: [80.17, 12.99],
  Bengaluru: [77.71, 13.2],
  Hyderabad: [78.43, 17.24],
};

export const FLIGHTS = [
  ['Delhi', 'Mumbai'],
  ['Delhi', 'Kolkata'],
  ['Delhi', 'Bengaluru'],
  ['Mumbai', 'Chennai'],
  ['Kolkata', 'Chennai'],
  ['Mumbai', 'Hyderabad'],
  ['Hyderabad', 'Kolkata'],
  ['Bengaluru', 'Kolkata'],
];

const CLIMB = 0.12;

// Position and attitude of a plane at fraction f of a flight from a to b (world [x, z, groundY]),
// curving sideways by `bend` and climbing to `cruise` above the ground.
export function flightPoint(a, b, f, bend, cruise, out) {
  const dx = b[0] - a[0],
    dz = b[1] - a[1];
  const len = Math.hypot(dx, dz) || 1;
  const nx = -dz / len,
    nz = dx / len;
  const off = Math.sin(Math.PI * f) * bend;
  out.x = a[0] + dx * f + nx * off;
  out.z = a[1] + dz * f + nz * off;
  const doff = Math.PI * Math.cos(Math.PI * f) * bend;
  out.heading = Math.atan2(-(dz + nz * doff), dx + nx * doff);
  const e = Math.min(1, f / CLIMB, (1 - f) / CLIMB);
  const k = e * e * (3 - 2 * e);
  out.y = a[2] + (b[2] - a[2]) * f + cruise * k;
  // Climb slope per unit of ground distance, from the derivative of smoothstep.
  const dk = e < 1 ? (6 * e * (1 - e)) / CLIMB / len : 0;
  out.pitch = e < 1 ? Math.min(Math.atan(cruise * dk), 0.45) * (f < 0.5 ? 1 : -1) : 0;
  return out;
}

function elephantGeometry() {
  const grey = '#8f8b92',
    dark = '#77737b';
  const body = new THREE.BoxGeometry(0.9, 0.55, 0.52);
  body.translate(0, 0.58, 0);
  const head = new THREE.BoxGeometry(0.36, 0.42, 0.42);
  head.translate(0.56, 0.7, 0);
  const trunk = new THREE.CylinderGeometry(0.06, 0.09, 0.5, 5);
  trunk.rotateZ(-0.2);
  trunk.translate(0.78, 0.38, 0);
  const tusks = new THREE.BoxGeometry(0.18, 0.05, 0.3);
  tusks.translate(0.76, 0.5, 0);
  const ears = new THREE.BoxGeometry(0.06, 0.36, 0.78);
  ears.translate(0.42, 0.72, 0);
  const tail = new THREE.BoxGeometry(0.04, 0.3, 0.04);
  tail.translate(-0.47, 0.55, 0);
  const parts = [
    colored(body, grey),
    colored(head, grey),
    colored(trunk, grey),
    colored(tusks, '#f4eedc'),
    colored(ears, dark),
    colored(tail, dark),
  ];
  for (const [x, z] of [
    [0.3, 0.15],
    [0.3, -0.15],
    [-0.3, 0.15],
    [-0.3, -0.15],
  ]) {
    const leg = new THREE.BoxGeometry(0.17, 0.34, 0.17);
    leg.translate(x, 0.17, z);
    parts.push(colored(leg, dark));
  }
  return mergeGeometries(parts);
}

function camelGeometry() {
  const tan = '#c99a5b',
    legC = '#a87c45';
  const body = new THREE.BoxGeometry(0.72, 0.3, 0.3);
  body.translate(0, 0.66, 0);
  const hump = new THREE.IcosahedronGeometry(0.2, 0);
  hump.scale(1.2, 0.9, 0.8);
  hump.translate(-0.05, 0.86, 0);
  const neck = new THREE.BoxGeometry(0.12, 0.42, 0.12);
  neck.rotateZ(-0.55);
  neck.translate(0.43, 0.86, 0);
  const head = new THREE.BoxGeometry(0.26, 0.12, 0.13);
  head.translate(0.6, 1.04, 0);
  const saddle = new THREE.BoxGeometry(0.26, 0.06, 0.36);
  saddle.translate(0.2, 0.83, 0);
  const parts = [
    colored(body, tan),
    colored(hump, tan),
    colored(neck, tan),
    colored(head, tan),
    colored(saddle, '#c7362b'),
  ];
  for (const [x, z] of [
    [0.26, 0.1],
    [0.26, -0.1],
    [-0.26, 0.1],
    [-0.26, -0.1],
  ]) {
    const leg = new THREE.BoxGeometry(0.08, 0.52, 0.08);
    leg.translate(x, 0.26, z);
    parts.push(colored(leg, legC));
  }
  return mergeGeometries(parts);
}

function houseboatGeometry() {
  const hull = new THREE.BoxGeometry(1.3, 0.16, 0.42);
  hull.translate(0, 0.08, 0);
  const bow = new THREE.BoxGeometry(0.22, 0.12, 0.3);
  bow.rotateZ(0.5);
  bow.translate(0.68, 0.18, 0);
  const stern = new THREE.BoxGeometry(0.22, 0.12, 0.3);
  stern.rotateZ(-0.5);
  stern.translate(-0.68, 0.18, 0);
  // Barrel-vaulted thatch roof, its axis along the hull.
  const roof = new THREE.CylinderGeometry(0.24, 0.24, 0.9, 8, 1, false, -Math.PI / 2, Math.PI);
  roof.rotateZ(Math.PI / 2);
  roof.translate(-0.02, 0.18, 0);
  return mergeGeometries([
    colored(hull, '#6b3f1f'),
    colored(bow, '#6b3f1f'),
    colored(stern, '#6b3f1f'),
    colored(roof, '#d1a85c'),
  ]);
}

function toyEngineGeometry() {
  const body = new THREE.CylinderGeometry(0.13, 0.13, 0.42, 8);
  body.rotateZ(Math.PI / 2);
  body.translate(0.06, 0.24, 0);
  const cab = new THREE.BoxGeometry(0.2, 0.3, 0.3);
  cab.translate(-0.2, 0.3, 0);
  const chimney = new THREE.CylinderGeometry(0.05, 0.04, 0.16, 6);
  chimney.translate(0.2, 0.42, 0);
  const base = new THREE.BoxGeometry(0.55, 0.1, 0.3);
  base.translate(0, 0.07, 0);
  return mergeGeometries([
    colored(body, '#2f5fa8'),
    colored(cab, '#2f5fa8'),
    colored(chimney, '#26323c'),
    colored(base, '#222222'),
  ]);
}

function toyCoachGeometry() {
  const body = new THREE.BoxGeometry(0.5, 0.26, 0.28);
  body.translate(0, 0.23, 0);
  const windows = new THREE.BoxGeometry(0.42, 0.08, 0.29);
  windows.translate(0, 0.28, 0);
  const roof = new THREE.BoxGeometry(0.52, 0.04, 0.32);
  roof.translate(0, 0.38, 0);
  const wheels = new THREE.BoxGeometry(0.44, 0.1, 0.3);
  wheels.translate(0, 0.05, 0);
  return mergeGeometries([
    colored(body, '#2f5fa8'),
    colored(windows, '#f3e3b8'),
    colored(roof, '#dcdcdc'),
    colored(wheels, '#222222'),
  ]);
}

function planeGeometry() {
  const fuselage = new THREE.CylinderGeometry(0.11, 0.09, 1.3, 8);
  fuselage.rotateZ(Math.PI / 2);
  const nose = new THREE.ConeGeometry(0.11, 0.25, 8);
  nose.rotateZ(-Math.PI / 2);
  nose.translate(0.77, 0, 0);
  const wings = new THREE.BoxGeometry(0.34, 0.03, 1.5);
  wings.translate(0.05, -0.03, 0);
  const tailplane = new THREE.BoxGeometry(0.18, 0.03, 0.5);
  tailplane.translate(-0.58, 0.02, 0);
  const fin = new THREE.BoxGeometry(0.24, 0.3, 0.03);
  fin.translate(-0.58, 0.18, 0);
  return mergeGeometries([
    colored(fuselage, '#f4f6fa'),
    colored(nose, '#f4f6fa'),
    colored(wings, '#c9ced8'),
    colored(tailplane, '#c9ced8'),
    colored(fin, '#f08a24'),
  ]);
}

function palmGeometry() {
  const trunk = new THREE.CylinderGeometry(0.03, 0.05, 0.6, 5);
  trunk.translate(0, 0.3, 0);
  trunk.rotateZ(0.2);
  const crown = new THREE.ConeGeometry(0.32, 0.18, 6);
  crown.translate(-0.06, 0.64, 0);
  return mergeGeometries([colored(trunk, '#8a5a32'), colored(crown, '#2f9e44')]);
}

function backwaterMaterial(shared) {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: shared.uTime, uNight: shared.uNight },
    vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform float uTime; uniform float uNight; varying vec2 vUv;
      void main() {
        float d = abs(vUv.y - 0.5) * 2.0;
        vec3 c = mix(vec3(0.17, 0.55, 0.6), vec3(0.3, 0.6, 0.32), smoothstep(0.72, 1.0, d));
        float glint = sin(vUv.x * 7.0 - uTime * 1.2 + vUv.y * 4.0) * 0.5 + 0.5;
        c += vec3(0.14) * smoothstep(0.88, 1.0, glint) * (1.0 - d);
        c *= mix(1.0, 0.35, uNight);
        gl_FragColor = vec4(c, 1.0);
      }`,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
}

// Smooth polyline through [lon, lat] stops, sitting on the terrain, as [x, y, z] points.
function routePoints(stops, heightAt, step, lift) {
  const curve = new THREE.CatmullRomCurve3(
    stops.map(([lon, lat]) => {
      const [x, z] = toWorld(lon, lat);
      return new THREE.Vector3(x, 0, z);
    }),
    false,
    'centripetal',
  );
  const n = Math.max(8, Math.ceil(curve.getLength() / step));
  return curve.getSpacedPoints(n).map((v) => {
    const [lon, lat] = toLonLat(v.x, v.z);
    return [v.x, heightAt(lon, lat) + lift, v.z];
  });
}

// Advances a walker that shuttles end to end.
function shuttle(m, dt) {
  m.s += m.dir * m.speed * dt;
  if (m.s > m.walker.length) {
    m.s = m.walker.length;
    m.dir = -1;
  }
  if (m.s < 0) {
    m.s = 0;
    m.dir = 1;
  }
}

// Regional life: elephants, camels, houseboats, the Darjeeling toy train and flights between the metros.
export function buildRegionalLife(group, terrain, { vcMat, trackMat }) {
  const r = rng(5150);
  const dummy = new THREE.Object3D();
  const meshes = [];
  const add = (geo, count, mat = vcMat, shadow = true) => {
    const m = new THREE.InstancedMesh(geo, mat, count);
    m.castShadow = shadow;
    // Instances move and change size with the zoom, so a bounding sphere computed once would cull them wrongly.
    m.frustumCulled = false;
    group.add(m);
    meshes.push(m);
    return m;
  };

  // ---------- elephants ----------
  const FORMATION = [
    [0, 0, 1],
    [0.85, 0.5, 1],
    [0.85, -0.5, 0.95],
    [1.35, 0.1, 0.55],
    [1.8, -0.35, 1],
  ];
  const herds = HERDS.map(([, , lon, lat, rad]) => {
    const [x, z] = toWorld(lon, lat);
    return {
      x,
      z,
      y: terrain.heightAt(lon, lat),
      rad,
      w: (0.06 + r() * 0.04) * (r() < 0.5 ? 1 : -1),
      a: r() * 6.28,
      phase: r() * 10,
      n: 3 + Math.floor(r() * 3),
    };
  });
  const elephantMesh = add(
    elephantGeometry(),
    herds.reduce((s, h) => s + h.n, 0),
  );

  // ---------- camels ----------
  const CAMELS = 5;
  const caravans = CARAVANS.map((stops, i) => {
    const walker = new PathWalker(routePoints(stops, terrain.heightAt, 0.3, 0));
    return { walker, s: r() * walker.length, dir: i % 2 ? -1 : 1, speed: 0.35 + r() * 0.15, p: {} };
  });
  const camelMesh = add(camelGeometry(), caravans.length * CAMELS);

  // ---------- backwaters ----------
  const canal = routePoints(BACKWATERS, terrain.heightAt, 0.3, 0.06);
  const water = new THREE.Mesh(ribbonGeometry([canal], 0.75), backwaterMaterial(terrain.shared));
  water.renderOrder = 1;
  group.add(water);
  const canalWalker = new PathWalker(canal);
  const houseboats = Array.from({ length: 6 }, (_, i) => ({
    walker: canalWalker,
    s: ((i + r() * 0.6) / 6) * canalWalker.length,
    dir: i % 2 ? -1 : 1,
    speed: 0.25 + r() * 0.15,
    phase: r() * 10,
    p: {},
  }));
  const boatMesh = add(houseboatGeometry(), houseboats.length);
  const PALMS = 28;
  const palmMesh = add(palmGeometry(), PALMS);
  palmMesh.frustumCulled = true;
  const bank = {};
  for (let i = 0; i < PALMS; i++) {
    const p = canalWalker.at(((i + 0.5) / PALMS) * canalWalker.length, bank);
    const side = (i % 2 ? 1 : -1) * (0.5 + r() * 0.25);
    dummy.position.set(p.x + Math.sin(p.heading) * side, p.y - 0.06, p.z + Math.cos(p.heading) * side);
    dummy.rotation.set(0, r() * 6.28, 0);
    dummy.scale.setScalar(0.8 + r() * 0.4);
    dummy.updateMatrix();
    palmMesh.setMatrixAt(i, dummy.matrix);
  }

  // ---------- Darjeeling toy train ----------
  const toyTrack = routePoints(TOY_TRAIN, terrain.heightAt, 0.15, 0.07);
  const toyRails = new THREE.Mesh(ribbonGeometry([toyTrack], 0.22), trackMat);
  toyRails.renderOrder = 2;
  group.add(toyRails);
  const TOY_COACHES = 3;
  const toy = { walker: new PathWalker(toyTrack), s: 0, dir: 1, speed: 0.6, p: {} };
  const toyEngine = add(toyEngineGeometry(), 1);
  const toyCoaches = add(toyCoachGeometry(), TOY_COACHES);

  // ---------- flights ----------
  const airport = (name) => {
    const [lon, lat] = AIRPORTS[name];
    const [x, z] = toWorld(lon, lat);
    return [x, z, Math.max(terrain.heightAt(lon, lat), 0.5) + 0.15];
  };
  const flights = FLIGHTS.map(([from, to], i) => {
    const a = airport(from),
      b = airport(to);
    return {
      a,
      b,
      len: Math.hypot(b[0] - a[0], b[1] - a[1]),
      f: r(),
      dir: i % 2 ? -1 : 1,
      wait: 0,
      bend: (r() - 0.5) * 12,
      cruise: 10 + r() * 2,
      speed: 7 + r() * 2,
      p: {},
    };
  });
  const planeMesh = add(planeGeometry(), flights.length, vcMat, false);

  let activeFlights = flights.length;
  function setLite(on) {
    activeFlights = on ? Math.ceil(flights.length / 2) : flights.length;
    planeMesh.count = activeFlights;
    palmMesh.visible = !on;
  }

  function update(t, dt, zs) {
    let e = 0;
    for (const h of herds) {
      // Herds amble, pausing now and then to graze.
      h.a += h.w * (0.55 + 0.45 * Math.sin(t * 0.25 + h.phase)) * dt;
      const sg = Math.sign(h.w);
      let hx = -Math.sin(h.a) * sg,
        hz = Math.cos(h.a) * 0.7 * sg;
      const hl = Math.hypot(hx, hz);
      hx /= hl;
      hz /= hl;
      const heading = Math.atan2(-hz, hx);
      const cx = h.x + Math.cos(h.a) * h.rad,
        cz = h.z + Math.sin(h.a) * h.rad * 0.7;
      const s = zs * 0.55;
      for (let k = 0; k < h.n; k++) {
        const [back, side, size] = FORMATION[k];
        const step = t * 3 + k * 1.7 + h.phase;
        dummy.position.set(
          cx - hx * back * s - hz * side * s,
          h.y + Math.abs(Math.sin(step)) * 0.03 * s,
          cz - hz * back * s + hx * side * s,
        );
        dummy.rotation.set(Math.sin(step) * 0.04, heading, 0, 'YXZ');
        dummy.scale.setScalar(s * size);
        dummy.updateMatrix();
        elephantMesh.setMatrixAt(e++, dummy.matrix);
      }
    }
    elephantMesh.instanceMatrix.needsUpdate = true;

    const cs = zs * 0.6;
    caravans.forEach((c, i) => {
      shuttle(c, dt);
      const flip = c.dir < 0 ? Math.PI : 0;
      for (let k = 0; k < CAMELS; k++) {
        const p = c.walker.at(c.s - c.dir * k * 0.85 * cs, c.p);
        const step = t * 4 + k * 1.3;
        dummy.position.set(p.x, p.y + Math.abs(Math.sin(step)) * 0.04 * cs, p.z);
        dummy.rotation.set(0, p.heading + flip, Math.sin(step) * 0.05, 'YXZ');
        dummy.scale.setScalar(cs);
        dummy.updateMatrix();
        camelMesh.setMatrixAt(i * CAMELS + k, dummy.matrix);
      }
    });
    camelMesh.instanceMatrix.needsUpdate = true;

    const bs = Math.min(zs, 1.6) * 0.55;
    houseboats.forEach((hb, i) => {
      shuttle(hb, dt);
      const p = hb.walker.at(hb.s, hb.p);
      dummy.position.set(p.x, p.y + Math.sin(t * 1.5 + hb.phase) * 0.02, p.z);
      dummy.rotation.set(Math.sin(t * 1.2 + hb.phase) * 0.03, p.heading + (hb.dir < 0 ? Math.PI : 0), 0, 'YXZ');
      dummy.scale.setScalar(bs);
      dummy.updateMatrix();
      boatMesh.setMatrixAt(i, dummy.matrix);
    });
    boatMesh.instanceMatrix.needsUpdate = true;

    shuttle(toy, dt);
    const ts = Math.min(zs, 1.5) * 0.55;
    const tflip = toy.dir < 0 ? Math.PI : 0;
    for (let k = 0; k <= TOY_COACHES; k++) {
      const p = toy.walker.at(toy.s - toy.dir * k * 0.6 * ts, toy.p);
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(0, p.heading + tflip, 0);
      dummy.scale.setScalar(ts);
      dummy.updateMatrix();
      if (k === 0) toyEngine.setMatrixAt(0, dummy.matrix);
      else toyCoaches.setMatrixAt(k - 1, dummy.matrix);
    }
    toyEngine.instanceMatrix.needsUpdate = toyCoaches.instanceMatrix.needsUpdate = true;

    // Planes fly one way, wait on the apron, then fly back.
    const ps = zs * 0.8;
    for (let i = 0; i < activeFlights; i++) {
      const fl = flights[i];
      if (fl.wait > 0) fl.wait -= dt;
      else {
        fl.f += (fl.dir * fl.speed * dt) / fl.len;
        if (fl.f >= 1 || fl.f <= 0) {
          fl.f = fl.f >= 1 ? 1 : 0;
          fl.dir = -fl.dir;
          fl.wait = 2.5;
        }
      }
      const p = flightPoint(fl.a, fl.b, fl.f, fl.bend, fl.cruise, fl.p);
      const back = fl.dir < 0;
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(0, p.heading + (back ? Math.PI : 0), back ? -p.pitch : p.pitch, 'YXZ');
      dummy.scale.setScalar(ps);
      dummy.updateMatrix();
      planeMesh.setMatrixAt(i, dummy.matrix);
    }
    planeMesh.instanceMatrix.needsUpdate = true;
  }

  return {
    counts: {
      elephants: elephantMesh.count,
      camels: camelMesh.count,
      houseboats: houseboats.length,
      toyTrains: 1,
      planes: flights.length,
    },
    update,
    setLite,
  };
}
