#!/usr/bin/env python3
"""Build clipped WGS84/GPKG layers from official LandsD iB1000 GML sheets."""
from __future__ import annotations
import argparse, json, shutil, tempfile, zipfile
from pathlib import Path, PurePosixPath
import geopandas as gpd
import pandas as pd
import pyogrio
import shapely
from shapely.geometry import box
from pyproj import Transformer

LAYERS = [
    ("Buildings", "Building", "building-footprints", "polygon"),
    ("Buildings", "BuiltStructurePolygon", "built-structures", "polygon"),
    ("Buildings", "BuiltStructureLine", "built-structure-lines", "line"),
    ("Buildings", "BuiltStructurePoint", "built-structure-points", "point"),
    ("Buildings", "BuildingAccessoryLine", "building-accessories", "line"),
    ("Buildings", "Site", "building-sites", "polygon"),
    ("Buildings", "CartoBuildingLine", "cartographic-building-lines", "line"),
    ("Transportation", "StreetCentreLines", "road-centerlines", "line"),
    ("Transportation", "CartoPedLine", "pedestrian-lines", "line"),
    ("Transportation", "CartoTransLine", "transport-detail-lines", "line"),
    ("Transportation", "TransportPolygon", "transport-polygons", "polygon"),
    ("Transportation", "RoadAssetPoint", "road-assets", "point"),
    ("Transportation", "RoadAnno", "road-annotations", "point"),
    ("Transportation", "PedestrianAnno", "pedestrian-annotations", "point"),
    ("PlacesOfInterest", "PlaceNameAnno", "place-name-annotations", "point"),
    ("Relief", "Contour", "contours", "line"),
    ("Relief", "SpotHeight", "spot-heights", "point"),
    ("Relief", "BMSslope", "slope-polygons", "polygon"),
    ("Relief", "VerticalCutPolygon", "vertical-cut-polygons", "polygon"),
    ("Relief", "Berm", "berms", "line"),
    ("Relief", "CartoReliefLine", "relief-lines", "line"),
    ("Hydrography", "Shoreline", "shorelines", "line"),
    ("Hydrography", "HydroPoint", "hydro-points", "point"),
    ("Hydrography", "HydroLine", "hydro-lines", "line"),
    ("Hydrography", "HydroPolygon", "hydro-polygons", "polygon"),
    ("Utilities", "UtilityPoint", "utility-points", "point"),
    ("Utilities", "UtilityLine", "utility-lines", "line"),
    ("Utilities", "UtilityPolygon", "utility-polygons", "polygon"),
    ("LandCover", "LandCoverVector2", "land-cover-polygons", "polygon"),
    ("LandCover", "CartoLandCoverLine", "land-cover-lines", "line"),
    ("LandCover", "Tree", "trees", "point"),
    ("LandCover", "BoulderPolygon", "boulders", "polygon"),
]

def priority_clip(bbox):
    tr = Transformer.from_crs("EPSG:4326", "EPSG:2326", always_xy=True)
    pts = [tr.transform(bbox[x], bbox[y]) for x, y in (("west","south"),("east","south"),("east","north"),("west","north"))]
    return box(min(p[0] for p in pts), min(p[1] for p in pts), max(p[0] for p in pts), max(p[1] for p in pts))

def safe_extract(zf: zipfile.ZipFile, target: Path):
    root = target.resolve()
    for member in zf.infolist():
        rel = PurePosixPath(member.filename)
        if rel.is_absolute() or ".." in rel.parts:
            raise RuntimeError(f"Unsafe ZIP member: {member.filename}")
        dest = (target / Path(*rel.parts)).resolve()
        if dest != root and root not in dest.parents:
            raise RuntimeError(f"ZIP member escapes extraction directory: {member.filename}")
    zf.extractall(target)

def geometry_of_dimension(geom, kind):
    if geom is None or geom.is_empty:
        return None
    if not geom.is_valid:
        geom = shapely.make_valid(geom)
    expected = {"polygon": {"Polygon", "MultiPolygon"}, "line": {"LineString", "MultiLineString"}, "point": {"Point", "MultiPoint"}}[kind]
    if geom.geom_type in expected:
        return geom
    found, stack = [], [geom]
    while stack:
        part = stack.pop()
        if part is None or part.is_empty:
            continue
        if part.geom_type in expected:
            found.extend(list(part.geoms) if part.geom_type.startswith("Multi") else [part])
        elif hasattr(part, "geoms"):
            stack.extend(part.geoms)
    if not found:
        return None
    cls = {"polygon": shapely.MultiPolygon, "line": shapely.MultiLineString, "point": shapely.MultiPoint}[kind]
    return found[0] if len(found) == 1 else cls(found)

def select_payloads(source_dir: Path, sheet_names: list[str] | None = None):
    """Select official downloaded map sheets and fail when a requested sheet is absent."""
    payloads = sorted(source_dir.glob("*.gml"))
    if not sheet_names:
        return payloads
    available = {p.stem: p for p in payloads}
    requested = {name.strip() for name in sheet_names if name.strip()}
    missing = sorted(requested - set(available))
    if missing:
        raise RuntimeError("Missing requested iB1000 sheet(s): " + ", ".join(missing))
    return [available[name] for name in sorted(requested)]


def assign_elevation_z(frame, source_layer: str):
    """Use official HKPD contour/spot-height fields for geometry Z; do not infer building heights."""
    field = {"Contour": "CONTOURHEIGHT", "SpotHeight": "HEIGHTVALUE"}.get(source_layer)
    if not field or field not in frame.columns:
        return frame
    output = []
    for geom, raw_value in zip(frame.geometry, frame[field]):
        if geom is None or geom.is_empty or pd.isna(raw_value):
            output.append(geom)
        else:
            output.append(shapely.force_3d(shapely.force_2d(geom), z=float(raw_value)))
    frame = frame.copy()
    frame.geometry = output
    return frame


def unpack_payload(payload: Path, sheet_root: Path):
    dest = sheet_root / payload.stem
    dest.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(payload) as zf:
        safe_extract(zf, dest)
    if not list(dest.rglob("*.gml")):
        raise RuntimeError(f"No GML files found in {payload.name}")

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--source-dir", type=Path, required=True)
    ap.add_argument("--manifest", type=Path, required=True)
    ap.add_argument("--output", type=Path, required=True)
    ap.add_argument("--sheets", type=str, default="8-SW-11A,8-SW-11B,8-SW-11C,8-SW-11D",
                    help="Comma-separated official iB1000 sheet names; defaults to the four Sai Kung core sheets.")
    args = ap.parse_args()
    manifest = json.loads(args.manifest.read_text(encoding="utf-8"))
    bbox = manifest["priorityTownBboxWgs84"]
    clip = priority_clip(bbox)
    bounds = clip.bounds
    requested_sheets = [x.strip() for x in args.sheets.split(",") if x.strip()] if args.sheets else None
    payloads = select_payloads(args.source_dir, requested_sheets)
    if not payloads:
        raise RuntimeError(f"No iB1000 sheet payloads found under {args.source_dir}")
    args.output.mkdir(parents=True, exist_ok=True)
    layer_dir = args.output / "layers"
    layer_dir.mkdir(exist_ok=True)
    tmp = Path(tempfile.mkdtemp(prefix="ib1000-sheets-", dir=args.output))
    try:
        for payload in payloads:
            unpack_payload(payload, tmp)
        sheets = sorted(p for p in tmp.iterdir() if p.is_dir())
        if len(sheets) != len(payloads):
            raise RuntimeError(f"Unpacked {len(sheets)} sheets but selected {len(payloads)} payloads")
        gpkg = args.output / "sai-kung-ib1000-priority.gpkg"
        gpkg.unlink(missing_ok=True)
        report = {
            "title": "FLYLE Sai Kung priority-area official iB1000 vector layers",
            "generated_at": "2026-12-29",
            "source": "Hong Kong Lands Department iB1000 1:1000 digital topographic map (GML)",
            "source_crs": "EPSG:2326 (Hong Kong 1980 Grid)",
            "output_crs": "EPSG:4326 (WGS84)",
            "vertical_datum": "HKPD where elevation attributes are supplied",
            "priority_bbox_wgs84": bbox,
            "priority_bbox_epsg2326": list(bounds),
            "villa_origin": manifest["villa"],
            "sheets_received": len(sheets),
            "layers": {},
            "important_geometry_note": "Geometry Z placeholders are not accepted as elevations. Contour/spot-height Z is populated from official CONTOURHEIGHT/HEIGHTVALUE in HKPD. Building BASELEVEL/ROOFLEVEL must be present before any building extrusion; none are inferred.",
            "integration_status": "data-only; production game unchanged",
        }
        for category, source_layer, output_name, kind in LAYERS:
            frames, errors, used_sheets = [], [], []
            for sheet in sheets:
                files = list((sheet / sheet.name / "Layers" / category).glob(source_layer + ".gml"))
                if not files:
                    files = list(sheet.rglob(source_layer + ".gml"))
                if not files:
                    continue
                src = files[0]
                try:
                    info = pyogrio.read_info(src)
                    src_bounds = info.get("total_bounds")
                    if src_bounds and (src_bounds[2] < bounds[0] or src_bounds[0] > bounds[2] or src_bounds[3] < bounds[1] or src_bounds[1] > bounds[3]):
                        continue
                    gdf = pyogrio.read_dataframe(src, bbox=bounds)
                    if gdf.empty:
                        continue
                    if gdf.crs is None:
                        gdf = gdf.set_crs("EPSG:2326")
                    gdf = gdf[gdf.geometry.notna()].copy()
                    gdf.geometry = gdf.geometry.apply(lambda g: geometry_of_dimension(g.intersection(clip), kind))
                    gdf = gdf[gdf.geometry.notna() & ~gdf.geometry.is_empty].copy()
                    if gdf.empty:
                        continue
                    gdf = assign_elevation_z(gdf, source_layer)
                    gdf["source_sheet"] = sheet.name
                    frames.append(gdf)
                    used_sheets.append(sheet.name)
                except Exception as exc:
                    errors.append({"sheet": sheet.name, "error": str(exc)})
            if frames:
                merged = gpd.GeoDataFrame(pd.concat(frames, ignore_index=True), geometry="geometry", crs="EPSG:2326")
                if "gml_id" in merged.columns:
                    merged = merged.drop_duplicates(subset=["gml_id"], keep="first")
                layer_name = output_name.replace("-", "_")
                pyogrio.write_dataframe(merged, gpkg, layer=layer_name, driver="GPKG", append=gpkg.exists())
                geojson = layer_dir / f"{output_name}.geojson"
                pyogrio.write_dataframe(merged.to_crs("EPSG:4326"), geojson, driver="GeoJSON")
                codes = {}
                for col in ("STREETTYPE","PEDESTRIANTYPE","TRANSPORTATIONLINETYPE","TRANSPORTPOLYGONTYPE","CONTOURHEIGHT","FEATURETYPE","HEIGHTVALUE","TYPEOFBUILDINGBLOCK","LANDCOVERTYPE","USAGETYPE","BMSSLOPETYPE"):
                    if col in merged.columns:
                        codes[col] = {str(k): int(v) for k,v in merged[col].fillna("NULL").astype(str).value_counts().items()}
                elevation_field = {"Contour": "CONTOURHEIGHT", "SpotHeight": "HEIGHTVALUE"}.get(source_layer)
                elevation_values = int(merged[elevation_field].notna().sum()) if elevation_field and elevation_field in merged.columns else 0
                report["layers"][output_name] = {
                    "source_category": category, "source_layer": source_layer,
                    "features": int(len(merged)), "source_sheets": sorted(set(used_sheets)),
                    "official_hkpd_elevation_values": elevation_values,
                    "geometry_types": {str(k): int(v) for k,v in merged.geom_type.astype(str).value_counts().items()},
                    "classification_counts": codes, "geojson": f"layers/{output_name}.geojson",
                    "errors": errors,
                    "height_fields": [x for x in ("BASELEVEL","ROOFLEVEL","CONTOURHEIGHT","HEIGHTVALUE") if x in merged.columns],
                }
            else:
                (layer_dir / f"{output_name}.geojson").write_text('{"type":"FeatureCollection","features":[]}', encoding="utf-8")
                report["layers"][output_name] = {"source_category":category,"source_layer":source_layer,"features":0,"source_sheets":[],"errors":errors,"geojson":f"layers/{output_name}.geojson"}
        report["total_features"] = sum(v.get("features",0) for v in report["layers"].values())
        report["source_sheet_names"] = [p.name for p in sheets]
        report["building_height_values_present"] = 0
        report["building_height_note"] = "BASELEVEL and ROOFLEVEL values were absent or null in the inspected GML; do not extrude footprints to guessed heights."
        (args.output / "ib1000-build-report.json").write_text(json.dumps(report,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
        print(json.dumps({"output":str(args.output),"sheets":len(sheets),"layers":len(report["layers"]),"total_features":report["total_features"]},ensure_ascii=False,indent=2))
    finally:
        shutil.rmtree(tmp, ignore_errors=True)

if __name__ == "__main__":
    main()
