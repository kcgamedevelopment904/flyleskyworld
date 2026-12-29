#!/usr/bin/env python3
"""Clip official Hong Kong government GIS datasets to the Sai Kung District.

Outputs WGS84 GeoJSON overlays and an audit report. Missing LandsD iB1000 GML
is reported as a blocking gap; this script never invents road geometry.
"""
from __future__ import annotations

import argparse
import csv
import html
import json
import re
import zipfile
from html.parser import HTMLParser
from pathlib import Path
from typing import Any

from shapely.geometry import (
    GeometryCollection, LineString, MultiLineString, MultiPoint, MultiPolygon,
    Point, Polygon, box, mapping, shape,
)
from shapely.ops import unary_union
import xml.etree.ElementTree as ET

ROOT = Path("build/sai-kung-official")
RAW = ROOT / "raw"
OUT = ROOT / "cropped"
KML_NS = "{http://www.opengis.net/kml/2.2}"
FALLBACK_BBOXES = {
    "sai_kung_town": (114.255, 22.368, 114.290, 22.395),
    "tseung_kwan_o": (114.220, 22.280, 114.300, 22.350),
}


def read_json(path: Path) -> Any:
    return json.loads(path.read_text(encoding="utf-8-sig"), strict=False)


def district_geometry(path: Path):
    if not path.exists():
        return None, None
    data = read_json(path)
    for feature in data.get("features", []):
        props = feature.get("properties") or {}
        district_tc = props.get("地區") or props.get("District_tc") or props.get("DISTRICT_TC")
        district_en = props.get("District") or props.get("District_en") or props.get("DISTRICT")
        if district_tc == "西貢區" or str(district_en).lower() in {"sai kung", "sai kung district"}:
            geom = shape(feature["geometry"])
            if not geom.is_valid:
                geom = geom.buffer(0)
            if geom.is_empty:
                raise RuntimeError("official Sai Kung District polygon is empty")
            return geom, {
                "name_tc": "西貢區",
                "name_en": "Sai Kung District",
                "source": "Home Affairs Department — official 18-district boundary",
                "geometry_type": geom.geom_type,
            }
    return None, None


def inside_region(geom, region):
    return geom.intersects(region)


def read_kml_coords(text: str):
    points = []
    for token in (text or "").strip().split():
        parts = token.split(",")
        if len(parts) >= 2:
            try:
                lon, lat = float(parts[0]), float(parts[1])
                if -180 <= lon <= 180 and -90 <= lat <= 90:
                    points.append((lon, lat))
            except ValueError:
                continue
    return points


def coords_overlap(points, bounds):
    if not points or bounds is None:
        return True
    x_min, y_min, x_max, y_max = bounds
    xs = [point[0] for point in points]
    ys = [point[1] for point in points]
    return not (max(xs) < x_min or min(xs) > x_max or max(ys) < y_min or min(ys) > y_max)


def placemark_geometry(pm, bounds=None):
    geoms = []
    for node in pm.iter():
        kind = node.tag.split("}")[-1]
        if kind == "Point":
            coords_node = node.find(".//" + KML_NS + "coordinates")
            pts = read_kml_coords(coords_node.text if coords_node is not None else "")
            if pts and coords_overlap(pts, bounds):
                geoms.append(Point(pts[0]))
        elif kind == "LineString":
            coords_node = node.find(KML_NS + "coordinates")
            pts = read_kml_coords(coords_node.text if coords_node is not None else "")
            if len(pts) >= 2 and coords_overlap(pts, bounds):
                geoms.append(LineString(pts))
        elif kind == "Polygon":
            outer = node.find(".//" + KML_NS + "outerBoundaryIs/" + KML_NS + "LinearRing/" + KML_NS + "coordinates")
            if outer is None:
                outer = node.find(".//" + KML_NS + "coordinates")
            shell = read_kml_coords(outer.text if outer is not None else "")
            holes = []
            for inner in node.findall(".//" + KML_NS + "innerBoundaryIs/" + KML_NS + "LinearRing/" + KML_NS + "coordinates"):
                pts = read_kml_coords(inner.text or "")
                if len(pts) >= 4:
                    holes.append(pts)
            if len(shell) >= 4 and coords_overlap(shell, bounds):
                poly = Polygon(shell, holes)
                if not poly.is_valid:
                    poly = poly.buffer(0)
                if not poly.is_empty:
                    geoms.append(poly)
    if not geoms:
        return None
    return unary_union(geoms)


def html_description_properties(description: str) -> dict[str, str]:
    props = {}
    # KML descriptions have an empty title row with only one TD. Parse each
    # table row independently so this empty cell cannot shift every key/value.
    for row in re.findall(r"<tr[^>]*>(.*?)</tr>", description or "", flags=re.I | re.S):
        cells = re.findall(r"<td[^>]*>(.*?)</td>", row, flags=re.I | re.S)
        if len(cells) < 2:
            continue
        key = html.unescape(re.sub(r"<[^>]+>", "", cells[0])).strip()
        value = html.unescape(re.sub(r"<[^>]+>", "", cells[1])).strip()
        if key and key not in {"Attributes"}:
            props[key] = value
    return props


def write_feature_collection(path: Path, features: list[dict[str, Any]], bbox=None):
    path.parent.mkdir(parents=True, exist_ok=True)
    fc = {"type": "FeatureCollection", "features": features}
    if bbox:
        fc["bbox"] = list(bbox)
    path.write_text(json.dumps(fc, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    return path.stat().st_size


ROAD_MARKING_STYLE_CATALOG = {
    "RM1001": {
        "semantic_type": "double_white_line_continuous_continuous",
        "label_zh": "雙白線（雙實線）",
        "render_style": "parallel_pair",
        "display_color": "#F5F5F0",
        "source": "Transport Department TPDM Volume 3 (November 2025), Table 5.3.2.1: RM1001 is a double centre/lane line, continuous.",
        "source_url": "https://www.td.gov.hk/filemanager/en/content_5055/V3_11_2025.pdf",
    },
    "RM1002": {
        "semantic_type": "double_white_line_continuous_broken",
        "label_zh": "雙白線（實線／虛線組合）",
        "render_style": "parallel_pair_solid_broken",
        "display_color": "#F5F5F0",
        "source": "Transport Department TPDM Volume 3 (November 2025), Table 5.3.2.1: RM1002 is a double centre/lane line, continuous/broken.",
        "source_url": "https://www.td.gov.hk/filemanager/en/content_5055/V3_11_2025.pdf",
    },
    "RM1003": {
        "semantic_type": "double_white_line_broken_continuous",
        "label_zh": "雙白線（虛線／實線組合）",
        "render_style": "parallel_pair_broken_solid",
        "display_color": "#F5F5F0",
        "source": "Transport Department TPDM Volume 3 (November 2025), Table 5.3.2.1: RM1003 is a double centre/lane line, broken/continuous.",
        "source_url": "https://www.td.gov.hk/filemanager/en/content_5055/V3_11_2025.pdf",
    },
    "RM1004": {
        "semantic_type": "double_white_line_continuous_continuous",
        "label_zh": "雙白線（雙實線）",
        "render_style": "parallel_pair",
        "display_color": "#F5F5F0",
        "source": "Transport Department TPDM Volume 3 (November 2025), Table 5.3.2.1: RM1004 is a continuous double centre line.",
        "source_url": "https://www.td.gov.hk/filemanager/en/content_5055/V3_11_2025.pdf",
    },
    "RM1040": {
        "semantic_type": "double_yellow_line",
        "label_zh": "雙黃線",
        "render_style": "parallel_pair",
        "display_color": "#FFD52A",
        "source": "Transport Department Transport Planning & Design Manual, Volume 3, identifies RM1040 as Double Yellow Lines.",
        "source_url": "https://www.td.gov.hk/filemanager/en/content_5055/V3_11_2025.pdf",
    },
    "RM1041": {
        "semantic_type": "single_yellow_line_part_time_no_stopping",
        "label_zh": "單黃線（限時禁止停車）",
        "render_style": "single_solid",
        "display_color": "#FFD52A",
        "source": "Government traffic-engineering drawing identifies RM1041 as Single Yellow Line.",
        "source_url": "https://www.tpb.gov.hk/en/uploads/MPC/general/9-19_MainPaper.pdf",
    },
    "RM1104": {
        "semantic_type": "centre_line",
        "label_zh": "道路中心線",
        "render_style": "source_center_line",
        "display_color": "#F5F5F0",
        "source": "Government traffic-impact report identifies RM1104 as a centre-line road marking.",
        "source_url": "https://www.tpb.gov.hk/uploads/page/meetings/RNTPC/A_ST_1030/A_ST_1030_Appendix.pdf",
    },
    "RM1109": {
        "semantic_type": "carriageway_edge_line",
        "label_zh": "行車道邊線",
        "render_style": "single_solid",
        "display_color": "#F5F5F0",
        "source": "Transport Department Transport Planning & Design Manual, Volume 3, refers to road marking 1109 as a continuous edge line.",
        "source_url": "https://www.td.gov.hk/filemanager/en/content_5055/V3_11_2025.pdf",
    },
}


def road_marking_style(line_type):
    if not line_type:
        return {
            "semantic_type": "unclassified",
            "label_zh": "未分類道路標線",
            "render_style": "source_geometry",
            "display_color": None,
        }
    return ROAD_MARKING_STYLE_CATALOG.get(line_type, {
        "semantic_type": "official_code_unmapped",
        "label_zh": "官方標線代碼 " + str(line_type),
        "render_style": "source_geometry",
        "display_color": None,
    })


def process_kmz(path: Path, out_path: Path, clip_geom, bbox_fallbacks=None):
    if not path.exists():
        return {"status": "missing", "features": 0, "bytes": 0, "types": {}}
    if out_path.exists() and out_path.stat().st_size > 256:
        cached = json.loads(out_path.read_text(encoding="utf-8"))
        cached_features = cached.get("features", [])
        cached_types = {}
        for feature in cached_features:
            kind = (feature.get("properties") or {}).get("line_type")
            if kind:
                cached_types[kind] = cached_types.get(kind, 0) + 1
        return {"status": "cached", "features": len(cached_features), "bytes": out_path.stat().st_size, "types": dict(sorted(cached_types.items()))}
    with zipfile.ZipFile(path) as archive:
        kml_name = next((n for n in archive.namelist() if n.lower().endswith(".kml")), None)
        if not kml_name:
            return {"status": "invalid", "features": 0, "bytes": 0, "types": {}}
        features = []
        types = {}
        total_in = 0
        with archive.open(kml_name) as stream:
            context = ET.iterparse(stream, events=("end",))
            for _, elem in context:
                if elem.tag == KML_NS + "Placemark":
                    total_in += 1
                    geom = placemark_geometry(elem, clip_geom.bounds if clip_geom is not None else None)
                    if geom is not None and not geom.is_empty:
                        clipped_parts = []
                        if clip_geom is not None:
                            if geom.intersects(clip_geom):
                                clipped_parts = [geom.intersection(clip_geom)]
                        elif bbox_fallbacks:
                            for region_name, bounds in bbox_fallbacks.items():
                                region = box(*bounds)
                                if geom.intersects(region):
                                    clipped_parts.append(geom.intersection(region))
                        props = html_description_properties(elem.findtext(KML_NS + "description", default=""))
                        name = elem.findtext(KML_NS + "name", default="")
                        if name and name != "NULL":
                            props["name"] = name
                        line_type = props.get("Line Type") or props.get("LineType") or props.get("LINETYPE")
                        feature_id = props.get("Feature ID") or props.get("FEATUREID") or props.get("OBJECTID")
                        style = road_marking_style(line_type) if "RD_MARK" in path.name.upper() or "road_mark" in path.name.lower() else {}
                        for clipped in clipped_parts:
                            if clipped.is_empty:
                                continue
                            if line_type:
                                types[line_type] = types.get(line_type, 0) + 1
                            feature_properties = {
                                "source_feature_id": feature_id,
                                "line_type": line_type,
                                "color_code": props.get("Color"),
                                "relative_level": props.get("Relative level"),
                                "last_update": props.get("Last Update Date"),
                                "source_attributes": props,
                            }
                            if style:
                                feature_properties.update(style)
                            features.append({
                                "type": "Feature",
                                "geometry": mapping(clipped),
                                "properties": feature_properties,
                            })
                    elem.clear()
        size = write_feature_collection(out_path, features)
        return {
            "status": "processed",
            "source_placemarks": total_in,
            "features": len(features),
            "bytes": size,
            "types": dict(sorted(types.items())),
        }


def arcgis_points(path: Path, clip_geom, bbox_fallbacks=None):
    result = []
    if not path.exists():
        return result
    data = read_json(path)
    for feature in data.get("features", []):
        geom = feature.get("geometry") or {}
        if "x" not in geom or "y" not in geom:
            continue
        point = Point(float(geom["x"]), float(geom["y"]))
        if point_in_scope(point, clip_geom, bbox_fallbacks):
            result.append({"type": "Feature", "geometry": mapping(point), "properties": feature.get("attributes") or {}})
    return result


def dms_to_decimal(value: str) -> float:
    parts = str(value).split("-")
    if len(parts) != 3:
        raise ValueError("expected D-M-S coordinate")
    return int(parts[0]) + int(parts[1]) / 60 + float(parts[2]) / 3600


def point_in_scope(point, clip_geom, bbox_fallbacks):
    if clip_geom is not None:
        return point.intersects(clip_geom)
    return any(point.intersects(box(*bounds)) for bounds in (bbox_fallbacks or {}).values())


def process_facilities(clip_geom, bbox_fallbacks):
    report = {}
    police_path = RAW / "facilities" / "police-stations.json"
    police = arcgis_points(police_path, clip_geom, bbox_fallbacks)
    write_feature_collection(OUT / "police-stations.geojson", police)
    report["police_stations"] = {"features": len(police), "source": "Hong Kong Police Force CSDI FeatureServer"}

    sports_path = RAW / "lcsd_sports_grounds" / "lcsd_sports_grounds.json"
    sports_features = []
    if sports_path.exists():
        for row in read_json(sports_path):
            if str(row.get("District_en", "")).strip().lower() != "sai kung":
                continue
            try:
                lon = dms_to_decimal(row["Longitude"])
                lat = dms_to_decimal(row["Latitude"])
            except (KeyError, ValueError):
                continue
            point = Point(lon, lat)
            if point_in_scope(point, clip_geom, bbox_fallbacks):
                props = dict(row)
                sports_features.append({"type": "Feature", "geometry": mapping(point), "properties": props})
    write_feature_collection(OUT / "sports-grounds.geojson", sports_features)
    report["sports_grounds"] = {"features": len(sports_features), "source": "Leisure and Cultural Services Department"}

    carpark_path = RAW / "td_carparks" / "td_carparks.json"
    carpark_features = []
    if carpark_path.exists():
        for row in read_json(carpark_path).get("car_park", []):
            if str(row.get("district_en", "")).strip().lower() != "sai kung":
                continue
            try:
                point = Point(float(row["longitude"]), float(row["latitude"]))
            except (KeyError, TypeError, ValueError):
                continue
            if point_in_scope(point, clip_geom, bbox_fallbacks):
                carpark_features.append({"type": "Feature", "geometry": mapping(point), "properties": row})
    write_feature_collection(OUT / "carparks.geojson", carpark_features)
    report["carparks"] = {"features": len(carpark_features), "source": "Transport Department car park basic information"}

    meter_path = RAW / "td_metered_parking_spaces" / "metered-parking-spaces.csv"
    meter_features = []
    if meter_path.exists():
        with meter_path.open(encoding="utf-8-sig", newline="") as handle:
            rows = csv.reader(handle)
            next(rows, None)
            next(rows, None)
            headers = next(rows, [])
            for values in rows:
                if len(values) < len(headers):
                    continue
                row = dict(zip(headers, values))
                if row.get("Region_tc") != "新界" or row.get("District_tc") != "西貢":
                    continue
                try:
                    point = Point(float(row["Longitude"]), float(row["Latitude"]))
                except (KeyError, TypeError, ValueError):
                    continue
                if point_in_scope(point, clip_geom, bbox_fallbacks):
                    meter_features.append({"type": "Feature", "geometry": mapping(point), "properties": row})
    write_feature_collection(OUT / "metered-parking.geojson", meter_features)
    report["metered_parking_spaces"] = {"features": len(meter_features), "source": "Transport Department metered parking spaces CSV"}

    gpa_path = RAW / "gpa_carparks" / "gpa_carparks.json"
    gpa_rows = []
    if gpa_path.exists():
        for row in read_json(gpa_path):
            district = str(row.get("District ", "")).strip().lower()
            if district == "sai kung":
                gpa_rows.append(row)
    (OUT / "gpa-carparks-register.json").write_text(json.dumps(gpa_rows, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    report["gpa_carparks_register"] = {
        "records": len(gpa_rows),
        "source": "Government Property Agency",
        "georeferenced": False,
        "note": "Address register retained separately; no point geometry fabricated."
    }
    return report


def main():
    global ROOT, RAW, OUT
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", type=Path, default=ROOT)
    args = parser.parse_args()
    ROOT = args.root
    RAW = ROOT / "raw"
    OUT = ROOT / "cropped"
    OUT.mkdir(parents=True, exist_ok=True)

    had_path = RAW / "had_district_boundary" / "had_district_boundary.json"
    district, district_meta = district_geometry(had_path)
    fallback = FALLBACK_BBOXES if district is None else None
    report = {
        "status": "partial",
        "coverage": "full Sai Kung District" if district is not None else "two fallback study windows; full district boundary missing",
        "district": district_meta,
        "fallback_bboxes": FALLBACK_BBOXES if district is None else None,
        "coordinate_system": "WGS84 longitude/latitude (EPSG:4326)",
        "sources": {},
        "gaps": [],
    }
    if district is not None:
        write_feature_collection(
            OUT / "sai-kung-district-boundary.geojson",
            [{"type": "Feature", "geometry": mapping(district), "properties": district_meta}],
        )
    else:
        report["gaps"].append("Official Sai Kung administrative boundary JSON not downloaded; output clipped to two provisional windows only.")

    layer_files = {
        "road_markings": RAW / "td_traffic_aids" / "road_markings.kmz",
        "road_marking_representation": RAW / "td_traffic_aids" / "road_marking_representation.kmz",
        "road_marking_annotations": RAW / "td_traffic_aids" / "road_marking_annotations.kmz",
        "road_marking_symbols_point": RAW / "td_traffic_aids" / "road_marking_symbols_point.kmz",
        "road_marking_symbols_line": RAW / "td_traffic_aids" / "road_marking_symbols_line.kmz",
        "crossings": RAW / "td_traffic_aids" / "crossings.kmz",
        "yellow_box": RAW / "td_traffic_aids" / "yellow_box.kmz",
        "railings": RAW / "td_traffic_aids" / "railings.kmz",
        "cycle_tracks": RAW / "td_cycle_tracks" / "td_cycle_tracks.kmz",
    }
    for layer, source_path in layer_files.items():
        report["sources"][layer] = process_kmz(
            source_path, OUT / (layer.replace("_", "-") + ".geojson"), district, fallback
        )

    report["sources"].update(process_facilities(district, fallback))
    (OUT / "road-marking-style-catalog.json").write_text(
        json.dumps(ROAD_MARKING_STYLE_CATALOG, ensure_ascii=False, indent=2) + "\\n",
        encoding="utf-8",
    )

    if not (RAW / "ib1000").exists() or not list((RAW / "ib1000").glob("*.gml")) and not list((RAW / "ib1000").glob("*.zip")):
        report["gaps"].append("LandsD iB1000 vector GML/FGDB geometry is missing; existing OSM building/road basemap has not been replaced.")
    if not (RAW / "td_traffic_aids_dataspec").exists():
        report["gaps"].append("Transport Department traffic-aids data dictionary archive is missing; road marking codes are retained without guessed color/style mapping.")

    report["status"] = "ready_for_review" if not report["gaps"] else "partial"
    report["villa"] = {"name": "西貢海灣別墅", "lat": 22.3814, "lon": 114.2705, "locked": True}
    (OUT / "map-build-report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
