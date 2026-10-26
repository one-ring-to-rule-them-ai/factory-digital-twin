# Usage: python fetch.py RAW_DIR 1dd8644e948e 7ec7238ba46f   (read-only)
#        RAW_DIR=... python export.py   (offline)
"""READ-ONLY fetch: only find()/find_one() on production. Writes raw docs to local files."""
import sys, gzip
from pathlib import Path
sys.path.insert(0, '/home/luka/buildable/ezdxf-flask')
from pymongo import MongoClient
from bson import json_util
from buildable.config import MONGODB_URI, MONGODB_DB

OUT = Path(sys.argv[1])
IDS = sys.argv[2:]
client = MongoClient(MONGODB_URI, serverSelectionTimeoutMS=20000)
db = client[MONGODB_DB]
for sid in IDS:
    doc = db.project_v4_sessions.find_one({'_id': sid}, {'history': 0, 'redo': 0})
    if doc is None:
        print(sid, 'NOT FOUND'); continue
    parts = list(db.project_v4_parts.find({'sess': sid}))
    print(sid, doc.get('name'), 'rev', doc.get('rev'), 'parts meta', doc.get('parts'), 'nparts', len(parts))
    state = dict(doc.get('state') or {})
    for key in (doc.get('parts') or {}):
        state[key] = [r for p in sorted(parts, key=lambda p: int(p.get('seq') or 0)) if p.get('key') == key for r in (p.get('recs') or [])]
    occs = state.get('occurrences') or []
    eids = sorted({o.get('element_id') for o in occs if isinstance(o, dict) and o.get('element_id')})
    print('  occurrences', len(occs), 'connections', len(state.get('connections') or []), 'arrays', len(state.get('arrays') or []), 'elements', len(eids))
    elements = list(db.elements_v4.find({'_id': {'$in': eids}}))
    print('  fetched elements', len(elements))
    (OUT / f'{sid}.json.gz').write_bytes(gzip.compress(json_util.dumps({'session': doc, 'parts': parts, 'elements': elements}).encode()))
client.close()
