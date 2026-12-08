// Downloads free/open map data, simplifies it and writes one compact TopoJSON file to public/data.
//   States/UTs: DataMeet India (CC BY 4.0) https://github.com/datameet/maps
//   Neighbours + rivers: Natural Earth (public domain), India point-of-view edition
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mapshaper from 'mapshaper';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const raw = path.join(root, 'raw');
const out = path.join(root, 'public', 'data');
fs.mkdirSync(raw, { recursive: true });
fs.mkdirSync(out, { recursive: true });

// Pinned to specific upstream commits so rebuilds are reproducible and can't pick up unreviewed changes.
const SOURCES = {
  'Admin2.shp':
    'https://raw.githubusercontent.com/datameet/maps/2c0c306a0c786a83876065a62b7b82646d8a639d/States/Admin2.shp',
  'Admin2.dbf':
    'https://raw.githubusercontent.com/datameet/maps/2c0c306a0c786a83876065a62b7b82646d8a639d/States/Admin2.dbf',
  'Admin2.shx':
    'https://raw.githubusercontent.com/datameet/maps/2c0c306a0c786a83876065a62b7b82646d8a639d/States/Admin2.shx',
  'Admin2.prj':
    'https://raw.githubusercontent.com/datameet/maps/2c0c306a0c786a83876065a62b7b82646d8a639d/States/Admin2.prj',
  'rivers.geojson':
    'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/ca96624a56bd078437bca8184e78163e5039ad19/geojson/ne_10m_rivers_lake_centerlines.geojson',
  'countries_ind.geojson':
    'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/ca96624a56bd078437bca8184e78163e5039ad19/geojson/ne_10m_admin_0_countries_ind.geojson',
};

for (const [file, url] of Object.entries(SOURCES)) {
  const dest = path.join(raw, file);
  if (fs.existsSync(dest)) continue;
  console.log('Downloading', url);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to download ${url}: ${res.status}`);
  fs.writeFileSync(dest, Buffer.from(await res.arrayBuffer()));
}

const q = (p) => `"${p.replace(/\\/g, '/')}"`;
const run = (cmd) => mapshaper.runCommands(cmd);
// Intermediate GeoJSON layers; only the combined TopoJSON is published.
const tmp = path.join(raw, 'layers');
fs.mkdirSync(tmp, { recursive: true });

await run(
  `-i ${q(path.join(raw, 'Admin2.shp'))} -proj wgs84 -rename-fields name=ST_NM ` +
    `-clean -simplify 5% weighted keep-shapes -filter-slivers min-area=1km2 ` +
    `-each "lx=this.innerX, ly=this.innerY, areaKm=Math.round(this.area/1e6)" ` +
    `-o ${q(path.join(tmp, 'states.json'))} format=geojson precision=0.0005`,
);

await run(
  `-i ${q(path.join(tmp, 'states.json'))} -dissolve -o ${q(path.join(tmp, 'outline.json'))} format=geojson precision=0.0005`,
);

await run(
  `-i ${q(path.join(raw, 'rivers.geojson'))} ` +
    `-filter "featurecla=='River' || featurecla=='Lake Centerline'" ` +
    `-clip ${q(path.join(tmp, 'outline.json'))} -filter-fields name,scalerank ` +
    `-simplify 25% -o ${q(path.join(tmp, 'rivers.json'))} format=geojson precision=0.001`,
);

await run(
  `-i ${q(path.join(raw, 'countries_ind.geojson'))} ` +
    `-filter "['PAK','CHN','NPL','BTN','BGD','MMR','LKA','AFG','TJK','MDV'].indexOf(ADM0_A3) > -1" ` +
    `-clip bbox=58,-2,108,44 -filter-fields NAME -rename-fields name=NAME ` +
    `-simplify 4% weighted keep-shapes -o ${q(path.join(tmp, 'neighbours.json'))} format=geojson precision=0.001`,
);

// One TopoJSON file: the layers share their borders (state edges, the outline, coasts) as arcs.
const LAYERS = ['states', 'outline', 'rivers', 'neighbours'];
const topoPath = path.join(out, 'map.topo.json');
await run(
  `-i ${LAYERS.map((l) => q(path.join(tmp, `${l}.json`))).join(' ')} combine-files ` +
    `-o ${q(topoPath)} format=topojson no-quantization precision=0.0005`,
);

// Every coordinate already sits on a 0.0005° grid, so store arcs as delta-encoded grid steps: a much smaller
// file that decodes to the same coordinates.
const STEP = 0.0005;
const topo = JSON.parse(fs.readFileSync(topoPath, 'utf8'));
topo.transform = { scale: [STEP, STEP], translate: [0, 0] };
topo.arcs = topo.arcs.map((arc) => {
  let px = 0,
    py = 0;
  return arc.map(([x, y]) => {
    const kx = Math.round(x / STEP),
      ky = Math.round(y / STEP);
    if (Math.abs(kx * STEP - x) > 1e-9 || Math.abs(ky * STEP - y) > 1e-9) throw new Error(`Off-grid point ${x},${y}`);
    const d = [kx - px, ky - py];
    px = kx;
    py = ky;
    return d;
  });
});
delete topo.bbox;
fs.writeFileSync(topoPath, JSON.stringify(topo));
console.log('map.topo.json', (fs.statSync(topoPath).size / 1024).toFixed(0), 'KB');
