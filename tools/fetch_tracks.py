#!/usr/bin/env python3
"""Fetch current F1 season track outlines from OpenStreetMap (Overpass API)."""

import argparse
import json
import math
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from collections import defaultdict
from pathlib import Path

CALENDAR_URL = "https://api.jolpi.ca/ergast/f1/current.json"
OVERPASS_ENDPOINTS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
]
USER_AGENT = "F1TrackFetcher/1.1 (+https://api.jolpi.ca; Termux Python stdlib)"
REQUEST_DELAY_SEC = 4.0
OVERPASS_TIMEOUT_SEC = 60
OVERPASS_MAX_ATTEMPTS = 4
MIN_POINTS = 120
MAX_POINTS = 160

OUTPUT_PATH = Path(__file__).resolve().parent.parent / "tracks.json"

REFERENCE_LENGTHS_KM = {
    "albert_park": 5.278,
    "shanghai": 5.451,
    "suzuka": 5.807,
    "miami": 5.412,
    "villeneuve": 4.361,
    "monaco": 3.337,
    "catalunya": 4.657,
    "red_bull_ring": 4.318,
    "silverstone": 5.891,
    "spa": 7.004,
    "hungaroring": 4.381,
    "zandvoort": 4.259,
    "monza": 5.793,
    "baku": 6.003,
    "sepang": 5.543,
    "marina_bay": 4.940,
    "americas": 5.513,
    "rodriguez": 4.304,
    "interlagos": 4.309,
    "losail": 5.419,
    "vegas": 6.201,
    "yas_marina": 5.281,
    "madring": 5.474,
}

EXCLUDED_MEMBER_ROLES = {
    "pit",
    "pits",
    "pit_lane",
    "pitlane",
    "pit_entry",
    "pit_exit",
    "shortcut",
    "alternative",
    "alt",
    "old",
    "historic",
    "service",
    "link",
    "paddock",
    "runoff",
    "escape",
    "escape_road",
    "start",
    "finish",
    "start_line",
    "finish_line",
    "grid",
}

EXCLUDED_ROLE_SUBSTRINGS = ("pit", "alt", "short", "old", "historic")


def http_get_json(url: str, timeout: int = 30) -> dict:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def fetch_calendar() -> tuple[str, list[dict]]:
    data = http_get_json(CALENDAR_URL)
    race_table = data.get("MRData", {}).get("RaceTable", {})
    season = str(race_table.get("season", "current"))
    races = race_table.get("Races", [])

    circuits = []
    seen = set()
    for race in races:
        circuit = race.get("Circuit", {})
        cid = circuit.get("circuitId")
        loc = circuit.get("Location", {})
        if not cid or cid in seen:
            continue
        lat_raw = loc.get("lat")
        lon_raw = loc.get("long")
        if lat_raw is None or lon_raw is None:
            continue
        seen.add(cid)
        circuits.append(
            {
                "circuitId": cid,
                "circuitName": circuit.get("circuitName", cid),
                "lat": float(lat_raw),
                "lon": float(lon_raw),
            }
        )
    return season, circuits


def build_relation_query(lat: float, lon: float) -> str:
    return (
        "[out:json][timeout:45];\n"
        "(\n"
        f'  relation["route"="raceway"](around:2500,{lat},{lon});\n'
        f'  relation["type"="circuit"](around:2500,{lat},{lon});\n'
        f'  relation["sport"="motor_sport"](around:2500,{lat},{lon});\n'
        ")->.rels;\n"
        ".rels out body;\n"
        "way(r.rels);\n"
        "out geom;"
    )


def build_fallback_query(cid: str, lat: float, lon: float) -> str:
    if cid == "albert_park":
        return (
            "[out:json][timeout:45];\n"
            "(\n"
            f'  relation["name"~"Albert Park"]["type"!="boundary"]["type"!="public_transport"](around:2500,{lat},{lon});\n'
            ")->.rels;\n"
            "(\n"
            f'  way["highway"="raceway"](around:2500,{lat},{lon});\n'
            f'  way["sport"="motor_sport"](around:2000,{lat},{lon});\n'
            f'  way["highway"="track"](around:2000,{lat},{lon});\n'
            ")->.fallback_ways;\n"
            ".rels out body;\n"
            "(\n"
            "  way(r.rels);\n"
            "  .fallback_ways;\n"
            ");\n"
            "out geom;"
        )
    return (
        "[out:json][timeout:45];\n"
        f'way["highway"="raceway"](around:2500,{lat},{lon});\n'
        "out geom;"
    )


def fetch_overpass(query: str, dead_endpoints: set[str]) -> dict | None:
    body = urllib.parse.urlencode({"data": query}).encode("utf-8")

    for attempt in range(OVERPASS_MAX_ATTEMPTS):
        saw_rate_limit = False
        for idx, endpoint in enumerate(OVERPASS_ENDPOINTS):
            if endpoint in dead_endpoints:
                continue
            req = urllib.request.Request(
                endpoint,
                data=body,
                headers={
                    "User-Agent": USER_AGENT,
                    "Content-Type": "application/x-www-form-urlencoded; charset=utf-8",
                },
                method="POST",
            )
            label = "primary" if idx == 0 else "mirror"
            try:
                with urllib.request.urlopen(req, timeout=OVERPASS_TIMEOUT_SEC) as resp:
                    raw = resp.read().decode("utf-8")
                    return json.loads(raw)
            except urllib.error.HTTPError as exc:
                err_body = ""
                try:
                    err_body = exc.read().decode("utf-8", errors="replace")
                except Exception:
                    pass
                print(f"    [{label} HTTP {exc.code}: {exc.reason}]", flush=True)
                if exc.code == 429 and "blocked for" in err_body.lower():
                    print(f"    [{label} temporarily blocked; skipping endpoint]", flush=True)
                    dead_endpoints.add(endpoint)
                elif exc.code in (429, 504, 503):
                    saw_rate_limit = True
            except (
                urllib.error.URLError,
                TimeoutError,
                OSError,
                json.JSONDecodeError,
            ) as exc:
                print(f"    [{label} error: {exc}]", flush=True)
                if isinstance(exc, urllib.error.URLError) and (
                    "Connection refused" in str(exc)
                    or "Network is unreachable" in str(exc)
                ):
                    dead_endpoints.add(endpoint)

        if attempt + 1 < OVERPASS_MAX_ATTEMPTS and len(dead_endpoints) < len(OVERPASS_ENDPOINTS):
            wait_sec = (10.0 + 5.0 * attempt) if saw_rate_limit else 5.0
            print(f"    Retrying Overpass after {wait_sec:.0f}s...", flush=True)
            time.sleep(wait_sec)
    return None


def haversine_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371000.0
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlam = math.radians(lon2 - lon1)
    a = (
        math.sin(dphi / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(dlam / 2.0) ** 2
    )
    return 2.0 * r * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))


def way_length_m(geom: list[dict]) -> float:
    total = 0.0
    for i in range(1, len(geom)):
        total += haversine_m(
            geom[i - 1]["lat"],
            geom[i - 1]["lon"],
            geom[i]["lat"],
            geom[i]["lon"],
        )
    return total


def compute_bbox(geom: list[dict]) -> dict[str, float]:
    lats = [p["lat"] for p in geom]
    lons = [p["lon"] for p in geom]
    return {
        "min_lat": round(min(lats), 6),
        "min_lon": round(min(lons), 6),
        "max_lat": round(max(lats), 6),
        "max_lon": round(max(lons), 6),
    }


def is_way_closed(way: dict) -> bool:
    geom = way.get("geometry") or []
    if len(geom) < 4:
        return False
    nodes = way.get("nodes")
    if isinstance(nodes, list) and len(nodes) >= 4 and nodes[0] == nodes[-1]:
        return True
    return geom[0]["lat"] == geom[-1]["lat"] and geom[0]["lon"] == geom[-1]["lon"]


def is_valid_circuit_relation(rel: dict) -> bool:
    tags = rel.get("tags") or {}
    rel_type = (tags.get("type") or "").lower()
    route = (tags.get("route") or "").lower()
    highway = (tags.get("highway") or "").lower()
    sport = (tags.get("sport") or "").lower()

    if rel_type in ("boundary", "public_transport", "waterway", "associatedstreet"):
        return False
    if tags.get("natural") or tags.get("boundary") or tags.get("water"):
        return False
    if route == "raceway" or rel_type == "circuit" or highway == "raceway":
        return True
    if sport in ("motor", "motor_sport", "motorsport", "racing", "formula_1", "f1"):
        return True
    return False


def is_excluded_relation(rel: dict) -> bool:
    tags = rel.get("tags") or {}
    sport = (tags.get("sport") or "").lower()
    name = (tags.get("name") or tags.get("name:en") or "").lower()

    bad_sports = (
        "kart",
        "motocross",
        "rallycross",
        "rc_car",
        "cycling",
        "bicycle",
        "running",
        "foot",
        "horse",
        "dog",
        "athletics",
        "skate",
    )
    if any(b in sport for b in bad_sports):
        return True

    bad_names = (
        "kart",
        "motocross",
        "rallycross",
        "world rx",
        "bicycle",
        "cycling",
        "velodrome",
        "drag strip",
        "dragstrip",
        "skidpad",
        "drift",
    )
    if any(b in name for b in bad_names):
        return True
    return False


def is_moto_only_relation(rel: dict) -> bool:
    tags = rel.get("tags") or {}
    name = (tags.get("name") or tags.get("name:en") or "").lower()
    return bool(re.search(r"\bmoto\s*gp\b|\bmotorcycle\b", name))


def _is_role_excluded(role: str) -> bool:
    r = (role or "").strip().lower()
    if not r:
        return False
    if r in EXCLUDED_MEMBER_ROLES:
        return True
    return any(sub in r for sub in EXCLUDED_ROLE_SUBSTRINGS)


def _extract_way_segment(way: dict) -> tuple[list[int], list[dict]] | None:
    geom = way.get("geometry")
    nodes = way.get("nodes")
    if not isinstance(geom, list) or len(geom) < 2:
        return None
    if isinstance(nodes, list) and len(nodes) == len(geom):
        return list(nodes), list(geom)
    # Fallback synthetic node IDs from exact coordinates if nodes array missing
    synth_nodes = [
        hash((round(p["lat"], 7), round(p["lon"], 7))) for p in geom
    ]
    return synth_nodes, list(geom)


def _stitch_ordered_ways(
    segments: list[tuple[list[int], list[dict]]]
) -> tuple[list[dict], bool] | None:
    """Try stitching segments in member order, reversing individual ways if needed."""
    if not segments:
        return None
    if len(segments) == 1:
        nodes, geom = segments[0]
        closed = len(nodes) >= 4 and nodes[0] == nodes[-1]
        return geom, closed

    # Try both orientations of the first segment
    for flip_first in (False, True):
        n0, g0 = segments[0]
        if flip_first:
            n0, g0 = list(reversed(n0)), list(reversed(g0))
        chain_nodes = list(n0)
        chain_geom = list(g0)
        ok = True
        for ni, gi in segments[1:]:
            if ni[0] == chain_nodes[-1]:
                chain_nodes.extend(ni[1:])
                chain_geom.extend(gi[1:])
            elif ni[-1] == chain_nodes[-1]:
                chain_nodes.extend(list(reversed(ni))[1:])
                chain_geom.extend(list(reversed(gi))[1:])
            else:
                ok = False
                break
        if ok and len(chain_nodes) >= 4 and chain_nodes[0] == chain_nodes[-1]:
            return chain_geom, True
    return None


def _stitch_ways_by_nodes(
    segments: list[tuple[list[int], list[dict]]]
) -> tuple[list[dict], bool, float] | None:
    """Stitch way segments by shared OSM node IDs into the best closed loop (or longest open chain)."""
    if not segments:
        return None

    closed_loops: list[tuple[float, list[dict]]] = []
    open_segs: list[tuple[list[int], list[dict], float]] = []

    for nodes, geom in segments:
        length = way_length_m(geom)
        if len(nodes) >= 4 and nodes[0] == nodes[-1]:
            closed_loops.append((length, geom))
        else:
            open_segs.append((nodes, geom, length))

    # Fast path: member-order ring when all open segments form a single closed loop
    if open_segs:
        ordered = _stitch_ordered_ways([(n, g) for n, g, _ in open_segs])
        if ordered is not None and ordered[1]:
            geom = ordered[0]
            closed_loops.append((way_length_m(geom), geom))

    if open_segs:
        # Build endpoint adjacency graph for open segments
        # Each edge i connects u = nodes[0] and v = nodes[-1]
        # Iteratively prune degree-1 vertices to isolate cycles (2-core)
        active = set(range(len(open_segs)))
        while True:
            deg: dict[int, int] = defaultdict(int)
            for idx in active:
                u = open_segs[idx][0][0]
                v = open_segs[idx][0][-1]
                deg[u] += 1
                deg[v] += 1
            to_remove = {
                idx
                for idx in active
                if deg[open_segs[idx][0][0]] < 2 or deg[open_segs[idx][0][-1]] < 2
            }
            if not to_remove:
                break
            active -= to_remove

        if active:
            # Contract degree-2 chains into super-edges for fast cycle search
            adj: dict[int, list[int]] = defaultdict(list)
            for idx in active:
                u = open_segs[idx][0][0]
                v = open_segs[idx][0][-1]
                adj[u].append(idx)
                adj[v].append(idx)

            visited_edges: set[int] = set()
            super_edges: list[tuple[int, int, list[dict], float]] = []

            def walk_chain(start_node: int, first_edge: int) -> tuple[int, int, list[dict], float]:
                curr_edge = first_edge
                curr_node = start_node
                geom_acc: list[dict] = []
                length_acc = 0.0
                while True:
                    visited_edges.add(curr_edge)
                    nodes, geom, seg_len = open_segs[curr_edge]
                    if nodes[0] == curr_node:
                        ordered_geom = geom
                        next_node = nodes[-1]
                    else:
                        ordered_geom = list(reversed(geom))
                        next_node = nodes[0]
                    if not geom_acc:
                        geom_acc.extend(ordered_geom)
                    else:
                        geom_acc.extend(ordered_geom[1:])
                    length_acc += seg_len
                    curr_node = next_node
                    if curr_node == start_node or len(adj[curr_node]) != 2:
                        return start_node, curr_node, geom_acc, length_acc
                    e1, e2 = adj[curr_node]
                    nxt = e2 if e1 == curr_edge else e1
                    if nxt in visited_edges:
                        return start_node, curr_node, geom_acc, length_acc
                    curr_edge = nxt

            # Start chains from branch vertices (degree != 2) first
            branch_nodes = [n for n, es in adj.items() if len(es) != 2]
            for bn in branch_nodes:
                for edge_idx in adj[bn]:
                    if edge_idx in visited_edges:
                        continue
                    u, v, g, l = walk_chain(bn, edge_idx)
                    if u == v:
                        closed_loops.append((l, g))
                    else:
                        super_edges.append((u, v, g, l))

            # Any remaining unvisited edges belong to isolated pure degree-2 rings
            for edge_idx in sorted(active):
                if edge_idx in visited_edges:
                    continue
                start_node = open_segs[edge_idx][0][0]
                u, v, g, l = walk_chain(start_node, edge_idx)
                if u == v:
                    closed_loops.append((l, g))
                else:
                    super_edges.append((u, v, g, l))

            # Enumerate simple cycles on contracted graph of super-edges
            if super_edges:
                s_adj: dict[int, list[int]] = defaultdict(list)
                for s_idx, (u, v, _, _) in enumerate(super_edges):
                    s_adj[u].append(s_idx)
                    s_adj[v].append(s_idx)

                # Direct 2-edge parallel loops & DFS cycles (bounded for safety)
                cycles_found = 0
                max_cycles = 400
                best_cycle_len = max((c[0] for c in closed_loops), default=0.0)
                best_cycle_geom: list[dict] | None = None

                nodes_list = sorted(s_adj.keys())
                node_rank = {n: i for i, n in enumerate(nodes_list)}

                for start_n in nodes_list:
                    start_r = node_rank[start_n]
                    # Stack entries: (curr_node, used_super_edges, visited_nodes, path_edges, path_len)
                    # Recursive bounded DFS
                    visited_nodes = {start_n}
                    used_s: set[int] = set()
                    path_edges: list[tuple[int, bool]] = []

                    def dfs(curr: int, curr_len: float) -> None:
                        nonlocal cycles_found, best_cycle_len, best_cycle_geom
                        if cycles_found >= max_cycles:
                            return
                        for s_idx in s_adj[curr]:
                            if s_idx in used_s:
                                continue
                            u, v, _, slen = super_edges[s_idx]
                            if u == curr:
                                nxt, rev = v, False
                            else:
                                nxt, rev = u, True

                            if nxt == start_n and len(path_edges) >= 1:
                                total_len = curr_len + slen
                                cycles_found += 1
                                if total_len > best_cycle_len:
                                    best_cycle_len = total_len
                                    assembled: list[dict] = []
                                    for pe_idx, pe_rev in path_edges + [(s_idx, rev)]:
                                        pg = super_edges[pe_idx][2]
                                        if pe_rev:
                                            pg = list(reversed(pg))
                                        if not assembled:
                                            assembled.extend(pg)
                                        else:
                                            assembled.extend(pg[1:])
                                    best_cycle_geom = assembled
                                continue

                            if nxt in visited_nodes or node_rank[nxt] < start_r:
                                continue
                            if len(path_edges) >= 24:
                                continue

                            visited_nodes.add(nxt)
                            used_s.add(s_idx)
                            path_edges.append((s_idx, rev))
                            dfs(nxt, curr_len + slen)
                            path_edges.pop()
                            used_s.remove(s_idx)
                            visited_nodes.remove(nxt)

                    dfs(start_n, 0.0)

                if best_cycle_geom is not None:
                    closed_loops.append((best_cycle_len, best_cycle_geom))

    if closed_loops:
        best_len, best_geom = max(closed_loops, key=lambda item: item[0])
        return best_geom, True, best_len

    # Fallback: no closed loop found -> build longest open stitched chain by shared nodes
    adj_all: dict[int, list[int]] = defaultdict(list)
    for idx, (nodes, _, _) in enumerate(open_segs):
        adj_all[nodes[0]].append(idx)
        adj_all[nodes[-1]].append(idx)

    best_open_len = 0.0
    best_open_geom: list[dict] | None = None
    best_open_closed = False

    # Try greedy chaining starting from degree-1 nodes (or any node)
    starts = [n for n, es in adj_all.items() if len(es) == 1] or list(adj_all.keys())
    for start_n in starts:
        for first_edge in adj_all[start_n]:
            used = {first_edge}
            nodes, geom, seg_len = open_segs[first_edge]
            if nodes[0] == start_n:
                chain_geom = list(geom)
                curr_node = nodes[-1]
            else:
                chain_geom = list(reversed(geom))
                curr_node = nodes[0]
            total_len = seg_len
            while True:
                cands = [e for e in adj_all[curr_node] if e not in used]
                if not cands:
                    break
                nxt_e = max(cands, key=lambda e: open_segs[e][2])
                used.add(nxt_e)
                en, eg, el = open_segs[nxt_e]
                if en[0] == curr_node:
                    chain_geom.extend(eg[1:])
                    curr_node = en[-1]
                else:
                    chain_geom.extend(list(reversed(eg))[1:])
                    curr_node = en[0]
                total_len += el
                if curr_node == start_n:
                    break
            is_cl = curr_node == start_n and len(chain_geom) >= 4
            if (is_cl, total_len) > (best_open_closed, best_open_len):
                best_open_closed = is_cl
                best_open_len = total_len
                best_open_geom = chain_geom

    if best_open_geom is not None:
        return best_open_geom, best_open_closed, best_open_len
    return None


def stitch_relation(
    rel: dict, ways_by_id: dict[int, dict]
) -> tuple[list[dict], bool, float] | None:
    members = rel.get("members") or []
    way_members = [m for m in members if m.get("type") == "way" and m.get("ref") in ways_by_id]
    if not way_members:
        return None

    # Pass 1: exclude pit/alt/shortcut roles AND highway=service / service=pit_lane ways
    strict_segs: list[tuple[list[int], list[dict]]] = []
    relaxed_segs: list[tuple[list[int], list[dict]]] = []

    seen_strict: set[int] = set()
    seen_relaxed: set[int] = set()

    for m in way_members:
        ref = m["ref"]
        role = m.get("role", "")
        if _is_role_excluded(role):
            continue
        way = ways_by_id[ref]
        wtags = way.get("tags") or {}
        seg = _extract_way_segment(way)
        if seg is None:
            continue

        if ref not in seen_relaxed:
            seen_relaxed.add(ref)
            relaxed_segs.append(seg)

        if wtags.get("service") == "pit_lane" or wtags.get("highway") == "service":
            continue
        if ref not in seen_strict:
            seen_strict.add(ref)
            strict_segs.append(seg)

    res_strict = _stitch_ways_by_nodes(strict_segs) if strict_segs else None
    if res_strict is not None and res_strict[1]:
        return res_strict

    res_relaxed = _stitch_ways_by_nodes(relaxed_segs) if relaxed_segs else None
    if res_relaxed is not None and res_relaxed[1]:
        return res_relaxed

    # If neither closed, return whichever stitched longer
    if res_strict and res_relaxed:
        return res_strict if res_strict[2] >= res_relaxed[2] else res_relaxed
    return res_strict or res_relaxed


def select_best_relation(
    elements: list[dict],
) -> tuple[list[dict], bool, float, str] | None:
    ways_by_id = {
        el["id"]: el
        for el in elements
        if el.get("type") == "way" and isinstance(el.get("geometry"), list)
    }
    rels = [
        el
        for el in elements
        if el.get("type") == "relation" and is_valid_circuit_relation(el)
    ]
    if not rels:
        return None

    candidates = []
    for rel in rels:
        stitched = stitch_relation(rel, ways_by_id)
        if stitched is None:
            continue
        geom, closed, length_m = stitched
        if len(geom) < 4 or length_m < 200.0:
            continue
        rel_name = (rel.get("tags") or {}).get("name") or f"rel:{rel.get('id')}"
        rank = (
            1 if closed else 0,
            0 if is_excluded_relation(rel) else 1,
            0 if is_moto_only_relation(rel) else 1,
            length_m,
        )
        candidates.append((rank, geom, closed, length_m, rel_name))

    if not candidates:
        return None

    _, best_geom, best_closed, best_len, best_name = max(
        candidates, key=lambda item: item[0]
    )
    return best_geom, best_closed, best_len, best_name


def is_fallback_way(el: dict, cid: str) -> bool:
    if el.get("type") != "way":
        return False
    tags = el.get("tags") or {}
    if tags.get("highway") == "raceway":
        return True
    if cid == "albert_park":
        if tags.get("sport") == "motor_sport" or tags.get("highway") == "track":
            return True
    return False


def select_best_way(
    elements: list[dict], cid: str
) -> tuple[list[dict], bool, float] | None:
    closed_candidates = []
    open_candidates = []

    for el in elements:
        if not is_fallback_way(el, cid):
            continue
        geom = el.get("geometry")
        if not isinstance(geom, list) or len(geom) < 2:
            continue
        length = way_length_m(geom)
        if is_way_closed(el):
            closed_candidates.append((length, geom))
        else:
            open_candidates.append((length, geom))

    if closed_candidates:
        length, best_geom = max(closed_candidates, key=lambda item: item[0])
        return best_geom, True, length
    if open_candidates:
        length, best_geom = max(open_candidates, key=lambda item: item[0])
        return best_geom, False, length
    return None


def project_geom(geom: list[dict]) -> list[tuple[float, float]]:
    mean_lat = sum(p["lat"] for p in geom) / len(geom)
    cos_lat = math.cos(math.radians(mean_lat))
    return [(p["lon"] * cos_lat, p["lat"]) for p in geom]


def point_segment_dist(
    p: tuple[float, float], a: tuple[float, float], b: tuple[float, float]
) -> float:
    dx = b[0] - a[0]
    dy = b[1] - a[1]
    seg_len_sq = dx * dx + dy * dy
    if seg_len_sq == 0.0:
        return math.hypot(p[0] - a[0], p[1] - a[1])
    t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / seg_len_sq
    if t < 0.0:
        t = 0.0
    elif t > 1.0:
        t = 1.0
    proj_x = a[0] + t * dx
    proj_y = a[1] + t * dy
    return math.hypot(p[0] - proj_x, p[1] - proj_y)


def rdp_simplify(
    points: list[tuple[float, float]], epsilon: float
) -> list[tuple[float, float]]:
    n = len(points)
    if n <= 2:
        return list(points)

    keep = [False] * n
    keep[0] = True
    keep[n - 1] = True
    stack = [(0, n - 1)]

    while stack:
        start, end = stack.pop()
        if end <= start + 1:
            continue
        max_dist = -1.0
        max_idx = start
        a = points[start]
        b = points[end]
        for i in range(start + 1, end):
            d = point_segment_dist(points[i], a, b)
            if d > max_dist:
                max_dist = d
                max_idx = i
        if max_dist > epsilon:
            keep[max_idx] = True
            stack.append((start, max_idx))
            stack.append((max_idx, end))

    return [points[i] for i in range(n) if keep[i]]


def simplify_to_range(
    points: list[tuple[float, float]],
    min_pts: int = MIN_POINTS,
    max_pts: int = MAX_POINTS,
) -> list[tuple[float, float]]:
    if len(points) <= max_pts:
        return list(points)

    res_zero = rdp_simplify(points, 0.0)
    if len(res_zero) <= max_pts:
        return res_zero

    xs = [p[0] for p in points]
    ys = [p[1] for p in points]
    lo = 0.0
    hi = math.hypot(max(xs) - min(xs), max(ys) - min(ys)) or 1.0
    target_mid = (min_pts + max_pts) // 2
    best = res_zero

    for _ in range(50):
        mid = (lo + hi) / 2.0
        cand = rdp_simplify(points, mid)
        count = len(cand)
        if min_pts <= count <= max_pts:
            return cand
        if abs(count - target_mid) < abs(len(best) - target_mid):
            best = cand
        if count > max_pts:
            lo = mid
        else:
            hi = mid

    return best


def normalize_points(points: list[tuple[float, float]]) -> list[list[float]]:
    if not points:
        return []
    xs = [p[0] for p in points]
    ys = [p[1] for p in points]
    min_x, max_x = min(xs), max(xs)
    min_y, max_y = min(ys), max(ys)
    dx = max_x - min_x
    dy = max_y - min_y
    scale = max(dx, dy)
    if scale == 0.0:
        return [[0.5, 0.5] for _ in points]

    pad_x = (scale - dx) / (2.0 * scale)
    pad_y = (scale - dy) / (2.0 * scale)
    return [
        [
            round((x - min_x) / scale + pad_x, 4),
            round(1.0 - ((y - min_y) / scale + pad_y), 4),
        ]
        for x, y in points
    ]


def save_tracks(path: Path, tracks: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = path.with_suffix(".json.tmp")
    with open(tmp_path, "w", encoding="utf-8") as f:
        json.dump(tracks, f, ensure_ascii=False, separators=(",", ":"))
    os.replace(tmp_path, path)


def load_existing_tracks(path: Path) -> dict:
    if not path.exists():
        return {}
    try:
        with open(path, "r", encoding="utf-8") as f:
            data = json.load(f)
            return data if isinstance(data, dict) else {}
    except (OSError, json.JSONDecodeError):
        return {}


def has_new_schema(entry: dict) -> bool:
    return (
        isinstance(entry, dict)
        and bool(entry.get("points"))
        and "length_km" in entry
        and "bbox" in entry
        and "closed" in entry
        and "points_count" in entry
        and entry.get("source") in ("relation", "way", "geojson")
        and entry.get("closed") is True
    )


def print_report(season: str, circuits: list[dict], tracks: dict) -> None:
    print("\n" + "=" * 72)
    print(f"ОТЧЁТ (Сезон {season})")
    print("=" * 72)
    print(f"{'circuitId':<16} | {'points':>6} | {'length_km':>9} | {'closed':<6} | {'source':<8}")
    print("-" * 72)

    mismatches = []
    missing = []

    for c in circuits:
        cid = c["circuitId"]
        entry = tracks.get(cid)
        if not entry:
            missing.append(cid)
            print(f"{cid:<16} | {'-':>6} | {'-':>9} | {'-':<6} | {'missing':<8}")
            continue
        pts = entry.get("points_count", len(entry.get("points", [])))
        length_km = entry.get("length_km", 0.0)
        closed = entry.get("closed", False)
        source = entry.get("source", "?")
        print(
            f"{cid:<16} | {pts:>6} | {length_km:>9.3f} | {str(closed).lower():<6} | {source:<8}"
        )

        ref = REFERENCE_LENGTHS_KM.get(cid)
        if ref is not None:
            diff_pct = (length_km - ref) / ref * 100.0
            if abs(diff_pct) > 10.0:
                mismatches.append((cid, length_km, ref, diff_pct, closed, source))

    file_size = OUTPUT_PATH.stat().st_size if OUTPUT_PATH.exists() else 0
    print("-" * 72)
    print(f"Всего трасс в календаре:  {len(circuits)}")
    print(f"Трасс с геометрией:       {len(circuits) - len(missing)}")
    print(f"Отсутствующие трассы:     {', '.join(missing) if missing else 'нет'}")
    print(f"Файл:                     {OUTPUT_PATH}")
    print(f"Размер файла:             {file_size} байт ({file_size / 1024:.2f} КБ)")

    print("\nСверка с эталонными длинами (допуск ±10%):")
    if mismatches:
        print(f"Трассы с расхождением (>10%): {len(mismatches)}")
        for cid, got, ref, pct, closed, source in mismatches:
            print(
                f"  - {cid:<15}: получено {got:.3f} км vs эталон {ref:.3f} км "
                f"({pct:+.1f}%, closed={str(closed).lower()}, source={source})"
            )
    else:
        print("  Все трассы в пределах ±10% от эталонной длины!")
    print("=" * 72)


def main() -> int:
    parser = argparse.ArgumentParser(description="Fetch F1 track outlines from OSM.")
    parser.add_argument(
        "--resume",
        action="store_true",
        help="Skip circuits already saved with the new schema.",
    )
    args = parser.parse_args()

    print(f"Fetching F1 calendar from {CALENDAR_URL} ...", flush=True)
    try:
        season, circuits = fetch_calendar()
    except Exception as exc:
        print(f"ERROR: Failed to fetch calendar: {exc}", file=sys.stderr)
        return 1

    print(f"Season {season}: {len(circuits)} unique circuits found.\n", flush=True)

    tracks = load_existing_tracks(OUTPUT_PATH)  # retain validated fallback and historical tracks
    dead_endpoints: set[str] = set()

    for idx, circuit in enumerate(circuits, start=1):
        cid = circuit["circuitId"]
        name = circuit["circuitName"]
        lat = circuit["lat"]
        lon = circuit["lon"]

        if has_new_schema(tracks.get(cid, {})) and (args.resume or tracks[cid].get("source") == "geojson"):
            entry = tracks[cid]
            print(
                f"[{idx:02d}/{len(circuits):02d}] {cid} ({name}) -> cached "
                f"({entry['points_count']} pts, {entry['length_km']:.3f} km, "
                f"closed={entry['closed']}, {entry['source']})",
                flush=True,
            )
            continue

        print(
            f"[{idx:02d}/{len(circuits):02d}] {cid} ({name}) @ {lat},{lon} ...",
            flush=True,
        )
        source = None
        raw_geom = None
        closed = False
        length_m = 0.0
        detail = ""

        rel_data = fetch_overpass(build_relation_query(lat, lon), dead_endpoints)
        if rel_data is not None:
            rel_selected = select_best_relation(rel_data.get("elements", []))
            if rel_selected is not None:
                raw_geom, closed, length_m, rel_name = rel_selected
                source = "relation"
                detail = f"rel={rel_name!r}"

        if raw_geom is None and rel_data is not None:
            time.sleep(REQUEST_DELAY_SEC)
            fb_data = fetch_overpass(build_fallback_query(cid, lat, lon), dead_endpoints)
            if fb_data is not None:
                fb_elements = fb_data.get("elements", [])
                if cid == "albert_park":
                    rel_selected = select_best_relation(fb_elements)
                    if rel_selected is not None:
                        raw_geom, closed, length_m, rel_name = rel_selected
                        source = "relation"
                        detail = f"rel={rel_name!r}"
                if raw_geom is None:
                    way_selected = select_best_way(fb_elements, cid)
                    if way_selected is not None:
                        raw_geom, closed, length_m = way_selected
                        source = "way"
                        detail = "fallback way"

        if raw_geom is None or source is None:
            if rel_data is None:
                print("    -> Overpass request failed; skipping.", flush=True)
            else:
                print(
                    "    -> No matching relation or way found.",
                    flush=True,
                )
        elif not closed or (REFERENCE_LENGTHS_KM.get(cid) and abs(length_m / 1000 / REFERENCE_LENGTHS_KM[cid] - 1) > .05):
            print("    -> Rejected incomplete or inconsistent geometry; preserving existing track.", flush=True)
        else:
            length_km = round(length_m / 1000.0, 3)
            bbox = compute_bbox(raw_geom)
            projected = project_geom(raw_geom)
            simplified = simplify_to_range(projected, MIN_POINTS, MAX_POINTS)
            normalized = normalize_points(simplified)

            tracks[cid] = {
                "points": normalized,
                "count": len(normalized),
                "points_count": len(normalized),
                "length_km": length_km,
                "bbox": bbox,
                "closed": closed,
                "source": source,
            }
            kind = "closed" if closed else "open"
            print(
                f"    -> OK [{source}] ({kind}, {length_km:.3f} km, "
                f"{len(raw_geom)} -> {len(normalized)} pts, {detail})",
                flush=True,
            )
            save_tracks(OUTPUT_PATH, tracks)

        if idx < len(circuits):
            time.sleep(REQUEST_DELAY_SEC)

    save_tracks(OUTPUT_PATH, tracks)
    print_report(season, circuits, tracks)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
