# FLYLE — Sai Kung Bay Villa spawn and terrain priority

## Priority
Sai Kung Bay Villa spawn and the drive from the villa toward Sai Kung town are the acceptance focus before East Kowloon Part 2. No Part 2 implementation is included in this change.

## Fixed location and gameplay constraints
- Keep the fictional Sai Kung Bay Villa geographic origin at 22.3814, 114.2705.
- Keep the vehicle spawn inside the villa gate at local position x=0, z=45, facing the private driveway.
- Do not change the WGS84 projection origin, vehicle physics, flight systems, phone/HUD, or world streaming.

## Problems addressed
- DEM tiles are queued for every unique checkpoint along the villa-to-town corridor before surrounding background tiles.
- Route coverage is reported as complete only when every unique route tile has loaded; a loaded villa tile alone is not treated as proof that the entire route is covered.
- If DEM data arrives after the villa and driveway were first generated, the villa and private driveway are rebuilt before the terrain mesh and streamed map chunks. This prevents the driveway from retaining height samples captured from the earlier procedural fallback.
- The runtime debug object exposes the actual local villa spawn and route DEM coverage for acceptance checks.

## Acceptance still required
Automated checks verify source structure and preserve the fixed spawn coordinates. A real browser/WebGL session is still required to inspect:
1. The vehicle's exact position and heading inside the villa gate.
2. The driveway's contact with the surrounding terrain and road.
3. Terrain and road continuity along the villa-to-town route.
4. DEM tile coverage in `FLYLE_DEBUG.demStatus`.
5. Vehicle ground contact, collisions, FPS and memory use on iPad.

Passing automated checks does not mean these visual and gameplay checks have passed.
