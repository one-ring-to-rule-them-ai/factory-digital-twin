import json, sys
import numpy as np
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.patches import Polygon
from scipy.spatial import ConvexHull

COL = {'footing': '#8a8170', 'column': '#d9822b', 'roofBeam': '#3d6d8c', 'gutter': '#5f9e6e', 'purlin': '#b9a14a',
       'wall': '#6b6b6b', 'groundBeam': '#7a4f2a', 'girt': '#9aa7b0', 'slab': '#c9c2b4', 'plate': '#c03030',
       'steelColumn': '#444488', 'steelBeam': '#6666aa', 'beam': '#aa6666'}
for slug in sys.argv[1:]:
    d = json.load(open(f'/home/luka/physical/factory-digital-twin/src/data/projects/{slug}.json'))
    shapes = {s['id']: s for s in d['shapes']}
    fig, axes = plt.subplots(2, 2, figsize=(16, 13), gridspec_kw={'height_ratios': [2.2, 1]})
    views = [(axes[0][0], (0, 1), 'plan (x,y)'), (axes[1][0], (0, 2), 'side (x,z)'), (axes[1][1], (1, 2), 'end (y,z)')]
    order = sorted(d['pieces'], key=lambda p: p['centre'][2])
    for p in order:
        s = shapes[p['shape']]
        R = np.array(p['R']).reshape(3, 3); o = np.array(p['origin'])
        pts = np.array([[sec['x'], q[0], q[1]] for sec in s['sections'] for q in sec['pts']])
        w = (R @ pts.T).T + o
        for ax, (i, j), _ in views:
            P = w[:, [i, j]]
            try:
                h = ConvexHull(P); poly = P[h.vertices]
            except Exception:
                poly = P
            ax.add_patch(Polygon(poly, closed=True, fc=COL[p['kind']], ec='k', lw=0.2, alpha=0.35 if p.get('castInPlace') else 0.8))
    for ax, _, t in views:
        ax.autoscale(); ax.set_aspect('equal'); ax.set_title(f"{d['name']} — {t}")
    for g in d['grid']['x']:
        axes[0][0].axvline(g['pos'], color='r', lw=0.3)
    for g in d['grid']['y']:
        axes[0][0].axhline(g['pos'], color='r', lw=0.3)
    ax = axes[0][1]; ax.axis('off')
    from collections import Counter
    kinds = Counter(p['kind'] for p in d['pieces'])
    ax.text(0, 1, '\n'.join(f'{k}: {v}' for k, v in kinds.items()) + f"\nbounds {d['bounds']}", va='top', family='monospace')
    for k, c in COL.items():
        ax.plot([], [], 's', color=c, label=k)
    ax.legend(loc='lower left')
    fig.tight_layout(); fig.savefig(f'/home/luka/physical/factory-digital-twin/.shots/project-{slug}.png', dpi=70)
    print('ok', slug)
