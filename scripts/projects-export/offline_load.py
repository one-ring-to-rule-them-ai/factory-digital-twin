"""Offline loader: no network, no live Mongo. Seeds the app's FakeDb with the
read-only fetched docs and uses the app's own code to resolve each piece."""
import gzip, os, socket, sys
sys.path.insert(0, '/home/luka/buildable/ezdxf-flask')
os.environ['BUILDABLE_OFFLINE'] = '1'
os.environ['PYTHONDONTWRITEBYTECODE'] = '1'
sys.dont_write_bytecode = True

def _denied(*a, **k):
    raise RuntimeError('network disabled in export')
socket.create_connection = _denied
socket.getaddrinfo = _denied
socket.socket.connect = _denied
import pymongo
class _NoClient:
    def __init__(self, *a, **k):
        raise RuntimeError('live MongoDB disabled in export')
pymongo.MongoClient = _NoClient
from bson import json_util

def load(path):
    d = json_util.loads(gzip.decompress(open(path, 'rb').read()).decode())
    from buildable.offline import FakeDb, patch_db
    fake = FakeDb({'project_v4_sessions': [d['session']], 'project_v4_parts': d['parts'],
                   'elements_v4': d['elements']})
    patch_db(fake)
    from buildable import db
    proj = db.get_project_v4(d['session']['_id'])
    els = {e['_id']: db.get_element_v4(e['_id']) for e in d['elements']}
    return proj, els
