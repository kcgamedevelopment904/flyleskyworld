// Deterministic, road-aligned fallback building placement.
// This is used only when mapped building footprints are unavailable.
function unit(seed) {
  const text = String(seed);
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  h += h << 13; h ^= h >>> 7; h += h << 3; h ^= h >>> 17; h += h << 5;
  return (h >>> 0) / 4294967296;
}

export function generateProceduralBuildings(segments, chunkX, chunkZ, toLatLon, options = {}) {
  const chunkSize = Number.isFinite(options.chunkSize) ? options.chunkSize : 800;
  const maxBuildings = Number.isFinite(options.maxBuildings) ? Math.max(0, Math.floor(options.maxBuildings)) : 70;
  const edgeRadius = Number.isFinite(options.edgeRadius) ? options.edgeRadius : chunkSize * 0.5375;
  const centerX = chunkX * chunkSize + chunkSize / 2;
  const centerZ = chunkZ * chunkSize + chunkSize / 2;
  const list = [];
  if (!Array.isArray(segments) || typeof toLatLon !== 'function' || maxBuildings === 0) return list;

  for (let segmentIndex = 0; segmentIndex < segments.length && list.length < maxBuildings; segmentIndex++) {
    const segment = segments[segmentIndex];
    if (!segment || ![segment.ax, segment.az, segment.bx, segment.bz].every(Number.isFinite)) continue;
    const dx = segment.bx - segment.ax, dz = segment.bz - segment.az;
    const length = Math.hypot(dx, dz);
    if (length < 20) continue;
    const alongX = dx / length, alongZ = dz / length;
    const normalX = -alongZ, normalZ = alongX;
    const steps = Math.max(1, Math.floor(length / 46));

    for (let step = 0; step < steps && list.length < maxBuildings; step++) {
      const t = (step + 0.5) / steps;
      const roadX = segment.ax + dx * t, roadZ = segment.az + dz * t;
      for (const side of [-1, 1]) {
        if (list.length >= maxBuildings) break;
        const seed = [chunkX, chunkZ, segmentIndex, step, side,
          Math.round(segment.ax * 10), Math.round(segment.az * 10),
          Math.round(segment.bx * 10), Math.round(segment.bz * 10)].join(':');
        const width = 9 + unit(seed + ':width') * 11;
        const depth = 9 + unit(seed + ':depth') * 9;
        const gap = 7 + unit(seed + ':gap') * 8;
        const offset = Math.max(3.4, Number(segment.w) || 6) / 2 + depth / 2 + gap;
        const px = roadX + normalX * side * offset;
        const pz = roadZ + normalZ * side * offset;
        if (Math.hypot(px - centerX, pz - centerZ) > edgeRadius) continue;

        // Rectangle long edge follows the road; the depth extends away from it.
        const corners = [
          [-width / 2, -depth / 2], [width / 2, -depth / 2],
          [width / 2, depth / 2], [-width / 2, depth / 2]
        ].map(([a, n]) => toLatLon(
          px + alongX * a + normalX * n,
          pz + alongZ * a + normalZ * n
        ));
        if (corners.some(point => !point || !Number.isFinite(point.lat) || !Number.isFinite(point.lon))) continue;
        const types = ['residential', 'commercial', 'hotel'];
        list.push({
          h: 8 + unit(seed + ':height') * 38,
          t: types[Math.floor(unit(seed + ':type') * types.length)],
          p: corners.map(point => [point.lat, point.lon]),
          procedural: true
        });
      }
    }
  }
  return list;
}

// Keep the densest mapped town-centre buildings inside each chunk's render budget.
export function prioritizeSaiKungBuildings(buildings, toWorld, centerLat = 22.3815, centerLon = 114.273) {
  if (!Array.isArray(buildings) || typeof toWorld !== 'function') return [];
  const center = toWorld(centerLat, centerLon);
  if (!center || !Number.isFinite(center.x) || !Number.isFinite(center.z)) return buildings.slice();
  return buildings.map((building, index) => {
    const points = building && Array.isArray(building.p) ? building.p : [];
    const valid = points.filter(p => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]));
    if (!valid.length) return { building, index, distance: Infinity, height: 0 };
    const lat = valid.reduce((sum, p) => sum + p[0] / valid.length, 0);
    const lon = valid.reduce((sum, p) => sum + p[1] / valid.length, 0);
    const world = toWorld(lat, lon);
    const distance = world && Number.isFinite(world.x) && Number.isFinite(world.z) ? Math.hypot(world.x - center.x, world.z - center.z) : Infinity;
    return { building, index, distance, height: Number.isFinite(building.h) ? building.h : 0 };
  }).sort((a, b) => a.distance - b.distance || b.height - a.height || a.index - b.index).map(item => item.building);
}
