#!/usr/bin/env python3
"""Download official Sai Kung map source layers into a reproducible build artifact.

This step only acquires source data. It does not alter production map files.
All downloaded sources are reported with URL, size and SHA-256.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import mimetypes
import re
import sys
import ssl
import subprocess
import urllib.error
import urllib.parse
import urllib.request
import zipfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

DEFAULT_MANIFEST = Path("data/sai-kung-official/source-manifest.json")
DEFAULT_OUTPUT = Path("build/sai-kung-official")
USER_AGENT = "FLYLE-SaiKung-OfficialMapData/1.0 (map data validation)"
TIMEOUT_SECONDS = 120
CHUNK_SIZE = 1024 * 1024


def safe_name(value: str) -> str:
    """Return a filesystem-safe name without path separators."""
    cleaned = re.sub(r"[^A-Za-z0-9._-]+", "-", str(value)).strip("-._")
    if not cleaned:
        raise ValueError("empty file name after sanitizing")
    return cleaned[:120]


def validate_bbox(bbox: dict[str, float]) -> None:
    west, south, east, north = (
        float(bbox["west"]), float(bbox["south"]),
        float(bbox["east"]), float(bbox["north"]),
    )
    if not (-180 <= west < east <= 180 and -90 <= south < north <= 90):
        raise ValueError(f"invalid WGS84 bbox: {bbox}")


def arcgis_envelope_query_url(service_url: str, bbox: dict[str, float]) -> str:
    """Build an ArcGIS REST query for map-index polygons intersecting WGS84 bbox."""
    validate_bbox(bbox)
    params = {
        "where": "1=1",
        "outFields": "SHEETNO,GML,FGDB,REVISIONDATE",
        "returnGeometry": "false",
        "geometry": (
            f'{bbox["west"]},{bbox["south"]},'
            f'{bbox["east"]},{bbox["north"]}'
        ),
        "geometryType": "esriGeometryEnvelope",
        "inSR": "4326",
        "spatialRel": "esriSpatialRelIntersects",
        "resultRecordCount": "500",
        "f": "json",
    }
    return service_url.rstrip("/") + "/query?" + urllib.parse.urlencode(params)


def candidate_urls(url: str) -> list[str]:
    """Try official LandsD download host aliases without weakening TLS checks."""
    parsed = urllib.parse.urlsplit(url)
    hosts = [parsed.netloc]
    if parsed.netloc == "open.hkmapservice.gov.hk":
        hosts.extend(["www.hkmapservice.gov.hk", "hkmapservice.gov.hk"])
    candidates = []
    for host in hosts:
        candidate = urllib.parse.urlunsplit(
            (parsed.scheme, host, parsed.path, parsed.query, parsed.fragment)
        )
        if candidate not in candidates:
            candidates.append(candidate)
    return candidates


def open_url(url: str):
    request_headers = {
        "User-Agent": USER_AGENT,
        "Accept": "*/*",
    }
    failures = []
    context = ssl.create_default_context()
    for candidate in candidate_urls(url):
        request = urllib.request.Request(candidate, headers=request_headers)
        try:
            return urllib.request.urlopen(
                request, timeout=TIMEOUT_SECONDS, context=context
            )
        except (urllib.error.URLError, TimeoutError, OSError) as exc:
            failures.append(f"{urllib.parse.urlsplit(candidate).netloc}: {exc}")
    raise RuntimeError(
        "all official LandsD HTTPS download hosts failed certificate/network "
        "validation; " + " | ".join(failures)
    )


def download_file(url: str, destination: Path) -> dict[str, Any]:
    destination.parent.mkdir(parents=True, exist_ok=True)
    content_type = ""
    final_url = url
    byte_count = 0

    # Prefer Python's standard HTTPS stack. If its CA bundle cannot validate
    # the HKMS host, retry with system curl; TLS verification remains enabled.
    try:
        with open_url(url) as response, destination.open("wb") as output:
            content_type = response.headers.get("Content-Type", "")
            final_url = getattr(response, "url", url)
            while True:
                block = response.read(CHUNK_SIZE)
                if not block:
                    break
                output.write(block)
                byte_count += len(block)
    except Exception as python_error:
        destination.unlink(missing_ok=True)
        curl_failures = []
        for candidate in candidate_urls(url):
            command = [
                "curl",
                "--fail",
                "--location",
                "--silent",
                "--show-error",
                "--proto", "=https",
                "--proto-redir", "=https",
                "--max-time", str(TIMEOUT_SECONDS),
                "--retry", "2",
                "--user-agent", USER_AGENT,
                "--output", str(destination),
                "--write-out", "\\n%{http_code}\\t%{content_type}\\t%{url_effective}",
                candidate,
            ]
            try:
                completed = subprocess.run(
                    command, check=True, capture_output=True, text=True
                )
                details = completed.stdout.strip().split("\\t")
                if len(details) >= 3:
                    content_type = details[-2]
                    final_url = details[-1]
                byte_count = destination.stat().st_size if destination.exists() else 0
                if byte_count > 0:
                    break
            except (subprocess.CalledProcessError, OSError) as curl_error:
                stderr = getattr(curl_error, "stderr", "") or str(curl_error)
                curl_failures.append(
                    f"{urllib.parse.urlsplit(candidate).netloc}: {stderr.strip()}"
                )
                destination.unlink(missing_ok=True)
        if byte_count == 0:
            raise RuntimeError(
                "official download failed using verified Python TLS and verified "
                "system curl; Python: " + str(python_error) +
                "; curl: " + " | ".join(curl_failures)
            ) from python_error

    if byte_count == 0:
        destination.unlink(missing_ok=True)
        raise RuntimeError(f"empty response from {url}")

    # Detect common HTML error pages returned with HTTP 200.
    with destination.open("rb") as source:
        prefix = source.read(512).lstrip().lower()
    if prefix.startswith(b"<!doctype html") or prefix.startswith(b"<html"):
        destination.unlink(missing_ok=True)
        raise RuntimeError(f"server returned HTML instead of source data: {url}")

    digest = hashlib.sha256()
    with destination.open("rb") as source:
        for block in iter(lambda: source.read(CHUNK_SIZE), b""):
            digest.update(block)

    return {
        "url": url,
        "final_url": final_url,
        "file": str(destination),
        "bytes": byte_count,
        "sha256": digest.hexdigest(),
        "content_type": content_type,
    }


def download_json(url: str, destination: Path, *, params: dict[str, str] | None = None) -> tuple[dict[str, Any], dict[str, Any]]:
    final_url = url
    if params:
        final_url += ("&" if "?" in final_url else "?") + urllib.parse.urlencode(params)
    meta = download_file(final_url, destination)
    try:
        data = json.loads(destination.read_text(encoding="utf-8-sig"), strict=False)
    except Exception as exc:
        destination.unlink(missing_ok=True)
        raise RuntimeError(f"invalid JSON from {final_url}: {exc}") from exc
    return data, meta


def extension_for_url(url: str, fallback: str = ".bin") -> str:
    path = urllib.parse.urlparse(url).path
    suffix = Path(path).suffix.lower()
    if suffix in {".kmz", ".kml", ".gml", ".json", ".zip", ".xml", ".csv"}:
        return suffix
    return fallback


def download_ib1000(manifest: dict[str, Any], bbox: dict[str, float], root: Path, report: dict[str, Any]) -> None:
    source = next(s for s in manifest["sources"] if s["id"] == "landsd_ib1000")
    # Download highest-resolution iB1000 only for the villa-to-town priority zone.
    # Wider district overlays (traffic aids, cycle tracks and facilities) are
    # queried and clipped against the full official Sai Kung District boundary.
    download_bbox = manifest.get("priorityTownBboxWgs84", bbox)
    index_url = arcgis_envelope_query_url(source["service"], download_bbox)
    index_path = root / "raw" / "ib1000" / "sheet-index.json"
    payload, meta = download_json(index_url, index_path)
    features = payload.get("features") or []
    if not features:
        raise RuntimeError("iB1000 sheet index returned no map sheets for the Sai Kung bbox")
    report["downloads"].append({"id": "ib1000_sheet_index", **meta})
    sheet_records = []
    for feature in features:
        attributes = feature.get("attributes") or {}
        sheet_no = str(attributes.get("SHEETNO") or "").strip()
        gml_url = attributes.get("GML")
        if not sheet_no or not gml_url:
            continue
        sheet_records.append({
            "sheet": sheet_no,
            "revision_date": attributes.get("REVISIONDATE"),
            "gml_url": gml_url,
        })
    if not sheet_records:
        raise RuntimeError("iB1000 query returned no downloadable GML sheets")
    report["ib1000_sheets"] = sheet_records
    for record in sheet_records:
        sheet = safe_name(record["sheet"])
        url = record["gml_url"]
        raw_path = root / "raw" / "ib1000" / (sheet + extension_for_url(url, ".gml"))
        meta = download_file(url, raw_path)
        # HKMS may return the GML inside a ZIP; record that fact for the processing stage.
        is_zip = zipfile.is_zipfile(raw_path)
        report["downloads"].append({
            "id": "ib1000_" + sheet,
            "sheet": record["sheet"],
            "is_zip": is_zip,
            **meta,
        })


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", type=Path, default=DEFAULT_MANIFEST)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    args = parser.parse_args()

    manifest = json.loads(args.manifest.read_text(encoding="utf-8"))
    bbox = manifest["initialBboxWgs84"]
    validate_bbox(bbox)
    root = args.output
    root.mkdir(parents=True, exist_ok=True)
    report: dict[str, Any] = {
        "status": "running",
        "generated_at_utc": datetime.now(timezone.utc).isoformat(),
        "bbox_wgs84": bbox,
        "downloads": [],
        "warnings": [],
        "errors": [],
    }

    # The LandsD map sheet query is the anchor: no map geometry is guessed from roads.
    try:
        download_ib1000(manifest, bbox, root, report)
    except Exception as exc:
        # Keep downloading independent official layers so a single LandsD host
        # issue does not discard the rest of the government map package.
        report["errors"].append({"id": "landsd_ib1000", "error": str(exc)})
        report["warnings"].append({
            "id": "landsd_ib1000",
            "message": "Official iB1000 sheet index was obtained, but GML geometry download has not completed."
        })

    for source in manifest["sources"]:
        source_id = source["id"]
        if source_id in {"landsd_ib1000", "td_road_network_v2"}:
            continue
        try:
            if source_id == "hkpf_police_stations":
                url = source["url"].rstrip("/") + "/query"
                destination = root / "raw" / "facilities" / "police-stations.json"
                _, meta = download_json(url, destination, params={
                    "where": "1=1",
                    "outFields": "*",
                    "returnGeometry": "true",
                    "geometry": (
                        f'{bbox["west"]},{bbox["south"]},'
                        f'{bbox["east"]},{bbox["north"]}'
                    ),
                    "geometryType": "esriGeometryEnvelope",
                    "inSR": "4326",
                    "outSR": "4326",
                    "spatialRel": "esriSpatialRelIntersects",
                    "resultRecordCount": "5000",
                    "f": "json",
                })
                report["downloads"].append({"id": source_id, **meta})
                continue

            if source_id == "td_metered_parking_spaces":
                url = source["url"]
                destination = root / "raw" / source_id / "metered-parking-spaces.csv"
                meta = download_file(url, destination)
                report["downloads"].append({"id": source_id, **meta})
                continue

            if "layers" in source:
                for layer in source["layers"]:
                    url = layer["url"]
                    destination = root / "raw" / source_id / (safe_name(layer["id"]) + extension_for_url(url))
                    meta = download_file(url, destination)
                    report["downloads"].append({"id": source_id + ":" + layer["id"], **meta})
            elif "url" in source:
                url = source["url"]
                destination = root / "raw" / source_id / (safe_name(source_id) + extension_for_url(url, ".json"))
                meta = download_file(url, destination)
                if destination.suffix == ".json":
                    try:
                        json.loads(destination.read_text(encoding="utf-8-sig"), strict=False)
                    except Exception as exc:
                        raise RuntimeError(f"invalid JSON source: {exc}") from exc
                report["downloads"].append({"id": source_id, **meta})
        except Exception as exc:
            # Keep a full report, but fail the pipeline if any required map layer is missing.
            required = source_id not in {"gpa_carparks"}
            entry = {"id": source_id, "required": required, "error": str(exc)}
            if required:
                report["errors"].append(entry)
            else:
                report["warnings"].append(entry)

    report["status"] = "passed" if not report["errors"] else "partial"
    report_path = root / "download-report.json"
    report_path.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 0 if report["status"] == "passed" else 1


if __name__ == "__main__":
    sys.exit(main())
