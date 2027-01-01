"""Refresh the isolated RC manifest from the files actually deployed."""
from pathlib import Path
import hashlib,json
d=Path(__file__).parent/'dist'
file=d/'pwa/releases.json'
m=json.loads(file.read_text())
rel=m['releases'][m['current']]
base={a['path']:a for a in rel['assets']}
key='campaign-rc2-1'
rel.update(id=key,label='D.U.M.B. • B1–B2 Campaign RC2.1',createdAt='2026-12-31T23:55:00.000Z',baseline='FB017.2.0 + B2 Final Integration V1.1',entry='index.html',virtualEntry='run/index.html')
assets=[]
for f in sorted(d.rglob('*')):
 p=f.relative_to(d).as_posix()
 if p.startswith('pwa/') or not f.is_file():continue
 a=base.get(p,dict(path=p,group='campaign',category=f.suffix[1:] or 'license',level='B2' if p.startswith('wing/') else 'B1'))
 if p=='index.html':a.update(group='shell',category='html',level='shell')
 a.update(sha256=hashlib.sha256(f.read_bytes()).hexdigest(),bytes=f.stat().st_size)
 assets.append(a)
def counts(rows):return dict(assets=len(rows),bytes=sum(a['bytes'] for a in rows))
rel['assets']=assets
rel['totals']=dict(counts(assets),**{k:counts([a for a in assets if a['group']==k]) for k in ('shell','campaign')})
m.update(generatedBy='inventory.py',releases={key:rel},current=key)
file.write_text(json.dumps(m,ensure_ascii=False,separators=(',',':')))
print(rel['totals'])
