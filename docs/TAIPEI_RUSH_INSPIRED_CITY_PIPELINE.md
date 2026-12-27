# FLYLE — Taipei Rush-inspired Hong Kong city pipeline

Status: implementation plan and engineering acceptance contract  
Date: 2026-12-27

## Goal

Build a scalable Hong Kong 3D city using the general techniques worth studying in Taipei Rush: structured geographic data, repeatable procedural scene generation, distinctive hand-authored landmarks, asynchronous preparation, and streaming. This is an independent implementation. Do not copy Taipei Rush source code, compiled bundles, models, textures, or proprietary datasets.

The target is a geographically grounded Hong Kong world, not a visually similar but geographically invented city.

## Existing FLYLE foundations (verified in the repository)

- Three.js engine: `hk-map-3d.js`.
- Geographic projection is WGS84 local metres, currently anchored to the Sai Kung Bay Villa at 22.3814, 114.2705.
- Map-source requests and cache use a 2 km geographic source grid; visual world chunks stream at 800 m.
- OpenStreetMap/Overpass supplies mapped roads, building footprints, tags and place features.
- AWS Terrain Tiles (Terrarium) supply elevation samples, with procedural terrain as fallback.
- Building footprints are extruded into 3D geometry; OSM height/levels tags are preferred when available.
- Sai Kung villa-to-town DEM route tiles are prioritized; route coverage is exposed through `FLYLE_DEBUG`.
- Existing vehicle, flight, phone/HUD, audio, save and streaming systems must remain compatible.

## Target pipeline

### 1. Geographic source layer

Keep source data separate from rendered Three.js objects.

- Normalize source features into explicit records with stable source IDs, geometry, tags, source attribution and optional height/use metadata.
- Preserve WGS84 coordinates until the projection boundary.
- Keep roads, building footprints, terrain, water, green space, transit and points of interest as separate layers.
- Cache source tiles with versioned keys. A schema or query change must invalidate the relevant old cache key.
- Never treat a missing feature as proof that no real-world feature exists; retain procedural fallback only as a clearly identified fallback.

### 2. Road and block construction

- Build a connected road graph from mapped road segments, preserving intersections and road classes.
- Use source width/lane tags where available and conservative class-based defaults only when absent.
- Derive block/building placement from actual footprints; do not randomly place buildings across roads, water or protected open space.
- Keep road surfaces, markings, sidewalks and junction details as separate render layers so they can be refined independently.
- Validate road continuity and route connectivity before increasing decorative detail.

### 3. Procedural buildings

- Use mapped building polygons as the placement and footprint authority.
- Prefer explicit height, then level count, then a documented class-based estimate.
- Generate reusable geometry/material variants by building class; avoid creating a unique expensive material for every building.
- Add facade detail progressively by distance and importance. Nearby buildings and landmarks receive more detail; distant blocks use simplified massing.
- Keep landmark models as a separate curated layer with source/attribution metadata and collision footprints.
- Do not invent exact facade appearance where source data is unavailable; label those details as procedural approximation.

### 4. Asynchronous preparation and streaming

- Preserve the existing 800 m visual chunk system and 2 km source tile cache until measured evidence supports a change.
- Move CPU-heavy parsing, geometry descriptors, triangulation or instance preparation to Web Workers only after defining serializable inputs/outputs and deterministic error handling.
- Keep WebGL/Three.js object creation and scene mutation on the main thread unless a supported OffscreenCanvas path is deliberately implemented and tested.
- Add request cancellation, concurrency limits, retry/backoff, stale-response rejection and memory bounds.
- Use distance-based LOD and object budgets for mobile/iPad. Dispose geometry, materials and textures when chunks unload.
- A worker must never change vehicle physics, spawn coordinates, save state or gameplay systems.

### 5. Landmark and city-life layer

- Prioritize recognizable Hong Kong landmarks and civic/transport facilities by geographic importance.
- Keep landmark geometry, signage, collision proxies and interactive behavior separate from generic buildings.
- Add traffic, pedestrians and ambient interactions only after roads, terrain and collision surfaces pass acceptance.
- All new gameplay entities must be budgeted and distance-culled on touch devices.

## Rollout order

1. Sai Kung Bay Villa and the villa-to-Sai-Kung-town corridor: verify terrain, road alignment, spawn/driveway, route continuity and collision.
2. Sai Kung town: validate mapped building coverage, road graph and block placement around the active route.
3. Kowloon: continue the already-defined four-part regional plan, without starting the next part until the Sai Kung acceptance gate is passed.
4. Hong Kong Island.
5. Whole-city polish: landmarks, facades, traffic/pedestrians, audio ambience and performance.

## Non-negotiable invariants

- Villa name: **Sai Kung Bay Villa / 西貢海灣別墅**.
- Geographic origin: latitude 22.3814, longitude 114.2705.
- Existing local villa spawn remains x=0, z=45, facing the private driveway unless a separately tested change is explicitly approved.
- Do not change the projection origin, world scale, driving physics, flight, phone/HUD, save/audio, or streaming behavior as a side effect of city rendering work.
- Do not merge a proposed implementation or deploy it without the user's approval for that specific change.

## Acceptance gates

### Data correctness
- Source feature IDs and attribution are retained.
- Road/building features are within the requested geographic tile and are not duplicated across neighboring tiles.
- No systematic missing tiles or stale-cache masking after schema changes.

### Geometry and gameplay
- Roads meet at junctions without visible gaps or height discontinuities.
- Buildings respect their mapped footprints and do not obstruct mapped carriageways.
- Terrain, roads, villa driveway and vehicle collision surfaces agree closely enough for normal driving.
- Landmark collision proxies do not create invisible oversized walls.

### Performance
- No unbounded concurrent requests or cache growth.
- Chunk unload disposes owned GPU resources.
- Touch-device quality budgets remain bounded.
- Measure frame time, memory and chunk build time on a real browser/device before claiming iPad acceptance.

## Current verification boundary

Repository source and automated smoke checks can verify structural invariants. They cannot prove real-world visual alignment, browser/WebGL rendering, collision feel, frame rate or iPad memory use. Those require a real browser/device acceptance pass. Do not describe the city as complete until those gates pass.
