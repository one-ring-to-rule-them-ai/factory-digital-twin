"""Build compact site JSON from the read-only fetched project docs.

Runs fully offline: the app's FakeDb is seeded with the fetched docs, the
network and live Mongo are disabled (offline_load). Uses the app's own
piece_spec (replays each occurrence's ops) and placement_rotation.
"""
import datetime
import hashlib
import os
import json
import math
import sys
from collections import Counter, defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import offline_load  # noqa: E402

SRC = Path(os.environ.get('RAW_DIR', Path(__file__).parent))  # where fetch.py wrote the raw docs
OUT = Path('/home/luka/physical/factory-digital-twin/src/data/projects')
PROJECTS = [('1dd8644e948e', 'movie-studio'), ('7ec7238ba46f', 'maxima'), ('da0a9a79133d', 'nikora'), ('aa25401abb07', 'ponichala'), ('a0db05472f83', 'ponichala-a')]


def r3(v):
    return round(v + 0.0, 3)


def poly_area(pts):
    a = 0.0
    for i in range(len(pts)):
        x0, y0 = pts[i]
        x1, y1 = pts[(i + 1) % len(pts)]
        a += x0 * y1 - x1 * y0
    return abs(a) / 2


def loft_volume(sections):
    """mm^3, prismoidal between consecutive stations."""
    v = 0.0
    for a, b in zip(sections, sections[1:]):
        L = float(b['station']) - float(a['station'])
        if L <= 0:
            continue
        A0, A1 = poly_area(a['points']), poly_area(b['points'])
        if len(a['points']) == len(b['points']):
            mid = [[(p[0] + q[0]) / 2, (p[1] + q[1]) / 2] for p, q in zip(a['points'], b['points'])]
            Am = poly_area(mid)
            v += L / 6 * (A0 + 4 * Am + A1)
        else:
            v += L * (A0 + A1) / 2
    return v


def void_volume(spec, length):
    v = 0.0
    for vd in spec.get('voids') or []:
        if vd.get('axis') != 'x':
            continue  # small cross holes: ignored
        if vd.get('points'):
            A = poly_area(vd['points'])
        elif vd.get('width') and vd.get('height'):
            A = float(vd['width']) * float(vd['height'])
        else:
            continue
        depth = length if vd.get('through') else float(vd.get('depth') or 0)
        v += A * depth
    return v


def classify(el, occ, size_local):
    """Small set of piece kinds for drawing and the factory."""
    name = (el.get('name') or '').lower()
    kind = el.get('kind') or ''
    steel = (el.get('density_kg_m3') or 2500) > 5000
    upright = bool(occ['placement'].get('upright'))
    if steel:
        if 'girt' in name:
            return 'girt', 'steel'
        if upright or kind == 'column':
            return 'steelColumn', 'steel'
        return 'steelBeam', 'steel'
    mark = (occ.get('piece_mark') or '').upper()
    L, w, h = size_local
    dims = sorted(size_local)
    if kind == 'footing' and any(w in name for w in ('pile', 'pedestal', 'foundation beam')):
        # Ponichala: bored piles, pile caps, pedestals and ground beams, cast on site
        return 'footing', 'concrete'
    if kind == 'footing' and not ('footing' in name and dims[0] >= 1.0 and dims[2] <= 6.0):
        # the project reuses the footing casting as a generic box for other
        # items: read them by their mark and size
        if mark.startswith('W-'):
            return 'wall', 'concrete'
        if mark.startswith('S-') and dims[0] <= 0.4 and dims[1] * dims[2] > 20:
            return 'slab', 'concrete'
        return 'plate', 'steel'
    if kind == 'footing':
        return 'footing', 'concrete'
    if kind == 'column':
        return 'column', 'concrete'
    if kind == 'wall':
        return 'wall', 'concrete'
    if 'purlin' in name:
        return 'purlin', 'concrete'
    if 'gutter' in name:
        return 'gutter', 'concrete'
    if 'ground' in name:
        return 'groundBeam', 'concrete'
    if kind == 'roof_beam' or 'slope' in name:
        return 'roofBeam', 'concrete'
    return 'beam', 'concrete'


RANK = {'plate': 4, 'slab': 1, 'footing': 0, 'groundBeam': 1, 'column': 1, 'steelColumn': 1, 'wall': 2,
        'beam': 2, 'gutter': 2, 'roofBeam': 3, 'steelBeam': 3, 'purlin': 4, 'girt': 4}


def main():
    from buildable.services import project_operate_v4 as po
    from buildable.services.project_judge_v4 import _placement_frame
    OUT.mkdir(parents=True, exist_ok=True)
    report = {}
    for sid, slug in PROJECTS:
        if not (SRC / f'{sid}.json.gz').exists():
            continue  # only re-export what was fetched
        proj, els = offline_load.load(str(SRC / f'{sid}.json.gz'))
        st = proj['state']
        occs = st['occurrences']
        conns = st.get('connections') or []
        shapes, shape_ids = [], {}
        pieces = []
        findings_n = 0
        for o in occs:
            el = els[o['element_id']]
            f = []
            spec = po.piece_spec(o, el, findings=f)
            findings_n += bool(f)
            secs = [{'station': float(s['station']), 'points': [[float(p[0]), float(p[1])] for p in s['points']]}
                    for s in spec['sections']]
            key = hashlib.sha1(json.dumps([(s['station'], s['points']) for s in secs]).encode()).hexdigest()
            x0 = min(s['station'] for s in secs)
            x1 = max(s['station'] for s in secs)
            ys = [p[0] for s in secs for p in s['points']]
            zs = [p[1] for s in secs for p in s['points']]
            bbox_local = [x0, min(ys), min(zs), x1, max(ys), max(zs)]
            if key not in shape_ids:
                shape_ids[key] = f's{len(shapes)}'
                vol = loft_volume(secs) - void_volume(spec, x1 - x0)
                shapes.append({
                    'id': shape_ids[key],
                    'element': el['_id'],
                    'name': el.get('name'),
                    # local frame: x along the member, y across, z up the section (m)
                    'sections': [{'x': r3(s['station'] / 1000),
                                  'pts': [[r3(p[0] / 1000), r3(p[1] / 1000)] for p in s['points']]}
                                 for s in secs],
                    'size': [r3((bbox_local[3] - bbox_local[0]) / 1000), r3((bbox_local[4] - bbox_local[1]) / 1000),
                             r3((bbox_local[5] - bbox_local[2]) / 1000)],
                    'volumeM3': round(vol / 1e9, 4),
                })
            shape = next(s for s in shapes if s['id'] == shape_ids[key])
            ox, oy, oz, R = _placement_frame(st, o)
            # world AABB from local bbox corners
            xs, yy, zz = [], [], []
            for cx in (bbox_local[0], bbox_local[3]):
                for cy in (bbox_local[1], bbox_local[4]):
                    for cz in (bbox_local[2], bbox_local[5]):
                        xs.append(ox + R[0][0] * cx + R[0][1] * cy + R[0][2] * cz)
                        yy.append(oy + R[1][0] * cx + R[1][1] * cy + R[1][2] * cz)
                        zz.append(oz + R[2][0] * cx + R[2][1] * cy + R[2][2] * cz)
            aabb = [min(xs), min(yy), min(zz), max(xs), max(yy), max(zz)]
            kind, material = classify(el, o, shape['size'])
            density = float(el.get('density_kg_m3') or 2500)
            weight_t = shape['volumeM3'] * (7.85 if material == 'steel' else 2.5)
            lc = [(bbox_local[i] + bbox_local[i + 3]) / 2 for i in range(3)]
            centre = [(ox, oy, oz)[i] + sum(R[i][j] * lc[j] for j in range(3)) for i in range(3)]
            pieces.append({
                'id': o['id'],
                'mark': o.get('piece_mark') or o['id'],
                'kind': kind,
                'material': material,
                'element': el['_id'],
                'shape': shape['id'],
                'origin': [r3(ox / 1000), r3(oy / 1000), r3(oz / 1000)],
                'R': [round(R[i][j] + 0.0, 4) for i in range(3) for j in range(3)],
                'centre': [r3(c / 1000) for c in centre],
                'box': shape['size'],
                'aabb': [r3(v / 1000) for v in aabb],
                'weightT': round(weight_t, 2),
                'restsOn': [],
            })
            big = sorted(shape['size'])
            site_cast = kind == 'footing' and any(w in (el.get('name') or '').lower() for w in ('pile', 'pedestal', 'foundation beam'))
            if (kind == 'wall' and big[2] > 15) or (kind == 'slab' and big[1] * big[2] > 60) or site_cast:
                pieces[-1]['castInPlace'] = True
            _ = density
        byid = {p['id']: p for p in pieces}
        # declared supports
        bad_conn = 0
        for c in conns:
            a = (c.get('supported') or {}).get('occurrence')
            b = (c.get('support') or {}).get('occurrence')
            if a in byid and b in byid and a != b:
                if b not in byid[a]['restsOn']:
                    byid[a]['restsOn'].append(b)
            else:
                bad_conn += 1
        # inferred supports for pieces with none declared (not footings):
        # lower-ranked pieces whose box touches this one
        inferred = 0
        tol = 0.15

        def above(q, p):
            """True when q already rests, directly or through others, on p."""
            seen, todo = set(), [q['id']]
            while todo:
                i = todo.pop()
                if i == p['id']:
                    return True
                if i not in seen:
                    seen.add(i)
                    todo.extend(byid[i]['restsOn'])
            return False

        for p in pieces:
            if p['restsOn'] or p['kind'] == 'footing':
                continue
            cands = []
            for q in pieces:
                if q is p or RANK[q['kind']] >= RANK[p['kind']] or above(q, p):
                    continue
                a, b = p['aabb'], q['aabb']
                if all(a[i] <= b[i + 3] + tol and b[i] <= a[i + 3] + tol for i in range(3)):
                    d = math.dist(p['centre'], q['centre'])
                    cands.append((RANK[q['kind']] * -1, d, q['id']))
            cands.sort()
            if cands:
                p['restsOn'] = [c[2] for c in cands[:2]]
                p['restsInferred'] = True
                inferred += 1
        for _ in range(6):
            grounded = {p['id'] for p in pieces if p['restsOn'] or p['kind'] == 'footing'}
            changed = False
            for p in pieces:
                if p['id'] in grounded:
                    continue
                cands = []
                for q in pieces:
                    if q['id'] not in grounded or RANK[q['kind']] > RANK[p['kind']] or above(q, p):
                        continue
                    a, b = p['aabb'], q['aabb']
                    if all(a[i] <= b[i + 3] + tol and b[i] <= a[i + 3] + tol for i in range(3)):
                        cands.append((math.dist(p['centre'], q['centre']), q['id']))
                cands.sort()
                if cands:
                    p['restsOn'] = [c[1] for c in cands[:2]]
                    p['restsInferred'] = True
                    inferred += 1
                    changed = True
            if not changed:
                break
        # break any cycles defensively (should be none)
        state = {}

        def visit(pid, stack):
            if state.get(pid) == 2:
                return
            if state.get(pid) == 1:
                cyc = stack[stack.index(pid):] + [pid]
                raise ValueError('support cycle: ' + ' -> '.join(f"{q} {byid[q]['mark']} {byid[q]['kind']}" for q in cyc))
            state[pid] = 1
            for s in byid[pid]['restsOn']:
                visit(s, stack + [pid])
            state[pid] = 2
        sys.setrecursionlimit(10000)
        for p in pieces:
            visit(p['id'], [])
        # erection level: 0 = on ground, else 1 + max(level of supports)
        lvl = {}

        def level(pid):
            if pid not in lvl:
                lvl[pid] = 0 if not byid[pid]['restsOn'] else 1 + max(level(s) for s in byid[pid]['restsOn'])
            return lvl[pid]
        for p in pieces:
            p['stage'] = level(p['id'])
        # drop the bulky aabb/centre duplication? keep centre; aabb only for preview
        bb = [min(p['aabb'][0] for p in pieces), min(p['aabb'][1] for p in pieces), min(p['aabb'][2] for p in pieces),
              max(p['aabb'][3] for p in pieces), max(p['aabb'][4] for p in pieces), max(p['aabb'][5] for p in pieces)]
        for p in pieces:
            del p['aabb']
        grid = st.get('grid') or {}
        doc = {
            'name': proj['name'],
            'slug': slug,
            'source': {'system': 'Buildable (precast design tool)', 'collection': 'project_v4_sessions',
                       'id': sid, 'revision': proj.get('rev'),
                       'exportedAt': datetime.date.today().isoformat(), 'readOnly': True},
            'units': 'm (source mm / 1000); z up; x, y in plan as in the project',
            'bounds': [r3(v) for v in bb],
            'grid': {'x': [{'name': g['name'], 'pos': r3(g['pos'] / 1000)} for g in grid.get('x_lines', [])],
                     'y': [{'name': g['name'], 'pos': r3(g['pos'] / 1000)} for g in grid.get('y_lines', [])]},
            'levels': [{'id': l['id'], 'name': l.get('name'), 'elevation': r3(float(l.get('elevation', 0)) / 1000)}
                       for l in st.get('levels', [])],
            'shapes': shapes,
            'pieces': pieces,
        }
        text = json.dumps(doc, ensure_ascii=False, separators=(',', ':'))
        assert 'NaN' not in text and 'Infinity' not in text
        (OUT / f'{slug}.json').write_text(text)
        kinds = Counter(p['kind'] for p in pieces)
        report[slug] = {
            'name': proj['name'], 'rev': proj.get('rev'), 'occurrences': len(occs), 'pieces': len(pieces),
            'connections': len(conns), 'bad_connections': bad_conn, 'inferred_supports': inferred,
            'pieces_with_replay_findings': findings_n, 'shapes': len(shapes),
            'kinds': dict(kinds), 'stages': dict(Counter(p['stage'] for p in pieces)),
            'size_m': [r3(bb[3] - bb[0]), r3(bb[4] - bb[1]), r3(bb[5] - bb[2])], 'bounds': bb,
            'total_weight_t': round(sum(p['weightT'] for p in pieces), 1),
            'bytes': len(text.encode()),
            'no_support_non_footing': sum(1 for p in pieces if not p['restsOn'] and p['kind'] != 'footing'),
        }
    print(json.dumps(report, indent=1, ensure_ascii=False))


if __name__ == '__main__':
    main()
