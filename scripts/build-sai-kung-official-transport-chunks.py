#!/usr/bin/env python3
"""Split official TD road markings and railings into FLYLE 800m local chunks."""
from __future__ import annotations
import argparse,json,math,hashlib
from collections import defaultdict,Counter
from pathlib import Path
ORIGIN_LAT=22.3814;ORIGIN_LON=114.2705;CHUNK=800.0
DEFAULT=(114.264,22.376,114.279,22.388)
def clip(x0,z0,x1,z1,xmin,zmin,xmax,zmax):
    dx=x1-x0;dz=z1-z0;t0=0.;t1=1.
    for p,q in ((-dx,x0-xmin),(dx,xmax-x0),(-dz,z0-zmin),(dz,zmax-z0)):
        if abs(p)<1e-12:
            if q<0:return None
        else:
            r=q/p
            if p<0:
                if r>t1:return None
                t0=max(t0,r)
            else:
                if r<t0:return None
                t1=min(t1,r)
    return(t0,t1)if t1-t0>1e-10 else None
def parts(kind,coords):return [coords] if kind=='LineString' else coords if kind=='MultiLineString' else []
def split(x0,z0,x1,z1,t0,t1):
    dx=x1-x0;dz=z1-z0;cuts=[t0,t1]
    for origin,delta in((x0,dx),(z0,dz)):
        if abs(delta)<1e-10:continue
        lo=min(origin+delta*t0,origin+delta*t1);hi=max(origin+delta*t0,origin+delta*t1);edge=(math.floor(lo/CHUNK)+1)*CHUNK
        while edge<hi-1e-8:
            t=(edge-origin)/delta
            if t0+1e-9<t<t1-1e-9:cuts.append(t)
            edge+=CHUNK
    cuts=sorted(set(cuts))
    for a,b in zip(cuts,cuts[1:]):
        p=[x0+dx*a,z0+dz*a];q=[x0+dx*b,z0+dz*b]
        if math.hypot(q[0]-p[0],q[1]-p[1])<.03:continue
        yield math.floor((p[0]+q[0])*.5/CHUNK),math.floor((p[1]+q[1])*.5/CHUNK),p,q
def main():
    p=argparse.ArgumentParser();p.add_argument('--input-dir',type=Path,required=True);p.add_argument('--output',type=Path,required=True)
    p.add_argument('--west',type=float,default=DEFAULT[0]);p.add_argument('--south',type=float,default=DEFAULT[1]);p.add_argument('--east',type=float,default=DEFAULT[2]);p.add_argument('--north',type=float,default=DEFAULT[3]);a=p.parse_args()
    corners=[((lon-ORIGIN_LON)*111320*math.cos(math.radians(ORIGIN_LAT)),-(lat-ORIGIN_LAT)*111320) for lon,lat in((a.west,a.south),(a.east,a.south),(a.east,a.north),(a.west,a.north))]
    xmin=min(x for x,z in corners);xmax=max(x for x,z in corners);zmin=min(z for x,z in corners);zmax=max(z for x,z in corners)
    chunks=defaultdict(lambda:{'markings':[],'railings':[]});counts={'markings':Counter(),'railings':Counter()};lengths=Counter();sources=Counter()
    for name,kind in(('road-markings.geojson','markings'),('railings.geojson','railings')):
        data=json.loads((a.input_dir/name).read_text(encoding='utf-8'))
        for feature in data.get('features',[]):
            g=feature.get('geometry')or{};props=feature.get('properties')or{}
            for part in parts(g.get('type'),g.get('coordinates')or[]):
                if len(part)<2:continue
                if max(pt[0]for pt in part)<a.west or min(pt[0]for pt in part)>a.east or max(pt[1]for pt in part)<a.south or min(pt[1]for pt in part)>a.north:continue
                xy=[((pt[0]-ORIGIN_LON)*111320*math.cos(math.radians(ORIGIN_LAT)),-(pt[1]-ORIGIN_LAT)*111320)for pt in part]
                typ=str(props.get('line_type')or'unknown');base={'sourceId':str(props.get('source_feature_id','')),'lineType':props.get('line_type')}
                if kind=='markings':base.update({'semanticType':props.get('semantic_type'),'labelZh':props.get('label_zh'),'renderStyle':props.get('render_style','source_geometry'),'displayColor':props.get('display_color')})
                else:base['colorCode']=props.get('color_code')
                added=False
                for (x0,z0),(x1,z1) in zip(xy,xy[1:]):
                    c=clip(x0,z0,x1,z1,xmin,zmin,xmax,zmax)
                    if not c:continue
                    for cx,cz,p0,p1 in split(x0,z0,x1,z1,*c):
                        chunks[(cx,cz)][kind].append({**base,'coordinates':[[round(p0[0],3),round(p0[1],3)],[round(p1[0],3),round(p1[1],3)]]})
                        counts[kind][typ]+=1;lengths[(kind,typ)]+=math.hypot(p1[0]-p0[0],p1[1]-p0[1]);added=True
                if added:sources[kind]+=1
    if not chunks:raise RuntimeError('No official TD transport lines intersect the priority bbox.')
    a.output.mkdir(parents=True,exist_ok=True);(a.output/'chunks').mkdir(exist_ok=True)
    manifest={'schemaVersion':1,'source':'Hong Kong Transport Department official map layers','origin':{'lat':ORIGIN_LAT,'lon':ORIGIN_LON},'chunkSizeM':CHUNK,'bboxWgs84':{'west':a.west,'south':a.south,'east':a.east,'north':a.north},'verticalHandling':'2D source lines are draped to current game terrainHeight.','railingsNote':'The source has 2D railing centrelines only; 0.82m visual height is a render proxy, not surveyed geometry.','chunks':[]}
    report={'chunkCount':len(chunks),'selectedSourceFeatures':dict(sources),'lineSegments':{k:int(sum(v.values()))for k,v in counts.items()},'lineTypeCounts':{k:dict(v)for k,v in counts.items()},'typeLengthsM':{}}
    for (kind,typ),v in lengths.items():report['typeLengthsM'][f'{kind}:{typ}']=round(v,2)
    for (cx,cz),data in sorted(chunks.items()):
        name=f'{cx}_{cz}.json';payload={'schemaVersion':1,'chunk':[cx,cz],'chunkSizeM':CHUNK,**data};raw=json.dumps(payload,ensure_ascii=False,separators=(',',':')).encode();(a.output/'chunks'/name).write_bytes(raw)
        manifest['chunks'].append({'cx':cx,'cz':cz,'file':f'chunks/{name}','markings':len(data['markings']),'railings':len(data['railings']),'bytes':len(raw),'sha256':hashlib.sha256(raw).hexdigest()})
    (a.output/'manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n');(a.output/'build-report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n');print(json.dumps(report,ensure_ascii=False,indent=2))
if __name__=='__main__':main()
