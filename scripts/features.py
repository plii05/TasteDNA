"""Measure pixel features from the actual images, independent of model outputs."""
from pathlib import Path
import numpy as np
from PIL import Image,ImageOps
from sklearn.cluster import KMeans
import json
root=Path(__file__).resolve().parents[1]
def extract(path):
    im=ImageOps.exif_transpose(Image.open(path)).convert('RGB')
    base=im.resize((96,96),Image.Resampling.BOX)
    rgb=np.asarray(base,dtype=float)/255
    gray=np.asarray(base.convert('L'),dtype=float)/255
    sat=np.asarray(base.convert('HSV'))[:,:,1].mean()/255
    warmth=(rgb[:,:,0]-rgb[:,:,2]).mean()
    edge=np.hypot(*np.gradient(gray)).mean()
    symmetry=1-np.mean(abs(gray-gray[:,::-1]))
    model=KMeans(n_clusters=5,random_state=7,n_init=4).fit(rgb.reshape(-1,3))
    cs=model.cluster_centers_[np.bincount(model.labels_,minlength=5).argsort()[::-1]]
    palette=['#%02x%02x%02x'%tuple(np.round(c*255).astype(int)) for c in cs]
    return dict(w=im.width,h=im.height,palette=palette,raw=[float(sat),float(warmth),float(gray.mean()),float(edge),float(symmetry)])
data={r['id']:extract(root/'public/art'/(r['id']+'.webp')) for r in json.loads((root/'lib/art.json').read_text())}
feat=np.array([a['raw'] for a in data.values()])
for a in data.values():
    a['pixel']=np.round(((feat<a['raw']).sum(axis=0)+.5*(feat==a['raw']).sum(axis=0))/len(data),4).tolist()
    a['raw']=[round(x,5) for x in a['raw']]
(root/'lib/features.json').write_text(json.dumps(data,indent=1))
