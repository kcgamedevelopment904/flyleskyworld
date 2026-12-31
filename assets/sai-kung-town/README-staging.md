# Sai Kung 3.0 FBX staging

This branch is an isolated staging area for the user-supplied Sai Kung town FBX.

## Prepared integration code

- `src/sai-kung-town-fbx.js`: lazy FBX scene loader, visual-only, no new colliders.
- `src/sai-kung-town-fbx-config.js`: georeference approval guard; requires a named FBX anchor, valid WGS84 anchor, reviewed scale/yaw, at least 3 independent control points, and measured registration RMS no greater than 3 m.
- `tests/sai-kung-town-fbx-config.test.mjs`: tests the missing/incomplete registration rejection and acceptance boundaries.

## Required asset upload

- Upload the original binary to `assets/sai-kung-town/3.0.fbx`.
- Upload the matching 75 PNG files to `assets/sai-kung-town/textures/` using the filenames in the FBX texture reference list.
- The FBX references temporary Windows paths and does not embed its texture images. Without those PNGs, the loader uses a plain fallback texture and the original PBR appearance is not restored.

## Hard preservation rule

Keep the existing FLYLE villa `西貢海灣別墅` at WGS84 `22.3814, 114.2705`. Do not move, hide, replace, or rebuild its separate villa object, driveway, spawn, saves, vehicles, flight, HUD, audio, or controls.

## Gate before integration

The FBX has no embedded WGS84/EPSG reference. Do not enable scene placement or replace the existing Sai Kung chunks until at least three independent official control points have been registered and the residual report is reviewed. Current official-map analysis identified one possible Tin Hau Temple building-footprint control only; that is not enough to approve the full scene transform. The supplied geometry is visual-only until collision and terrain checks are completed. Desktop plus physical iPad Safari verification is required before merge/deploy.

## Current status

The loader/config/test scaffolding is committed to this staging branch. The original FBX and texture files are not yet present in this branch, the engine has not yet been wired to load the scene, and nothing from this FBX branch is in `main` or deployed. This README does not indicate that the scene is already integrated.
