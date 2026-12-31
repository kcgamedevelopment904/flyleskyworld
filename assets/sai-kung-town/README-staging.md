# Sai Kung 3.0 FBX staging

This branch is an isolated staging area for the user-supplied Sai Kung town FBX.

## Required asset upload

- Upload the original binary to `assets/sai-kung-town/3.0.fbx`.
- Upload the matching 75 PNG files to `assets/sai-kung-town/textures/` using the filenames in the FBX texture reference list.
- Do not commit only the FBX if the original textures are available; the FBX references temporary Windows paths and does not embed its texture images.

## Hard preservation rule

Keep the existing FLYLE villa `西貢海灣別墅` at WGS84 `22.3814, 114.2705`. Do not move, hide, replace, or rebuild its separate villa object, driveway, spawn, saves, vehicles, flight, HUD, audio, or controls.

## Gate before integration

The FBX has no embedded WGS84/EPSG reference. Do not enable scene placement or replace the existing Sai Kung chunks until at least three independent official control points have been registered and the residual report is reviewed. The supplied geometry is visual-only until collision and terrain checks are completed. Desktop plus physical iPad Safari verification is required before merge/deploy.

## Current status

Staging branch only. The original FBX and texture files are not yet present in this branch. This README does not indicate that the scene is already integrated or deployed.
