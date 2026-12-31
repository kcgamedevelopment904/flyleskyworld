#!/usr/bin/env python3
"""Build LandsD 3D Pedestrian Network into FLYLE's 800m local game chunks.
Uses CSDI public ArcGIS REST by default, or a local official FGDB for QA.
Preserves source HKPD Z values; does not invent footway widths or vehicle roads.
"""
from __future__ import annotations
import argparse,json,math,hashlib,urllib.parse,urllib.request
from collections import Counter,defaultdict
from pathlib import Path
from pyproj import Transformer
ORIGIN_LAT=22.3814;ORIGIN_LON=114.2705;CHUNK=800.0
DEFAULT_BBOX=(114.264,22.376,114.279,22.388)
DATASET_ID='landsd_rcd_1637222018065_52265'
SERVICE=f'https://portal.csdi.gov.hk/server/rest/services/common/{DATASET_ID}/MapServer'
TYPE_NAMES={1:'Footway',2:'Footbridge',4:'Subway',5:'Service Lane',6:'Traffic Island',7:'RunIn',8:'Escalator',9:'Travelator',10:'Lift',11:'Ramp',12:'Staircase',13:'Stairlift',14:'Other',15:'M_Footway',16:'M_Escalator',17:'M_Travelator',18:'M_Lift',19:'M_Ramp',20:'M_Staircase',21:'M_Stairlift',22:'M_Others',23:'Generalized Walkway inside Park',24:'Footpath',25:'Village',26:'Track',30:'Crossing - Signalized',31:'Crossing - Zebra',32:'Crossing - Cautionary',33:'Crossing - Others'}
WIDTH={1:.26,2:.36,4:.30,5:.22,6:.30,7:.20,8:.28,9:.28,10:.26,11:.28,12:.28,13:.26,14:.22,15:.26,16:.28,17:.28,18:.26,19:.28,20:.28,21:.26,22:.22,23:.26,24:.26,25:.26,26:.24,30:.42,31:.42,32:.38,33:.38}
def req(url,params=None):
    if params:url+=('?' if '?' not in url else '&')+urllib.parse.urlencode(params,safe=',{}')
    q=urllib.request.Request(url,headers={'User-Agent':'FLYLE-SaiKung-Builder/1.0','Accept':'application/json'})
    with urllib.request.urlopen(q,timeout=75) as r:data=json.loads(r.read().decode('utf-8-sig'))
    if isinstance(data,dict) and 'error' in data:raise RuntimeError('CSDI REST error: '+str(data['error']))
    return data
def val(a,k,d=None):return {str(x).lower():v for x,v in (a or {}).items()}.get(k.lower(),d)
def rest_features(bbox):
    info=req(SERVICE,{'f':'json'});layers=info.get('layers') or []
    layer=next((x for x in layers if 'pedestrianroute' in str(x.get('name','')).replace(' ','').lower()),None)
    if not layer:raise RuntimeError('CSDI MapServer has no PedestrianRoute layer; got '+repr([x.get('name') for x in layers]))
    lid=layer['id'];li=req(f'{SERVICE}/{lid}',{'f':'json'});fields={str(x.get('name','')).lower():x.get('name') for x in li.get('fields',[])}
    for k in ('location','enabled','positioncertainty'):
        if k not in fields:raise RuntimeError('CSDI PedestrianRoute schema lacks '+k)
    where=f"{fields['location']} = 1 AND {fields['enabled']} = 1 AND {fields['positioncertainty']} = 1"
    x0,y0,x1,y1=bbox;geom=json.dumps({'xmin':x0,'ymin':y0,'xmax':x1,'ymax':y1,'spatialReference':{'wkid':2326}},separators=(',',':'))
    endpoint=f'{SERVICE}/{lid}/query'
    ids=req(endpoint,{'f':'json','where':where,'geometry':geom,'geometryType':'esriGeometryEnvelope','inSR':2326,'spatialRel':'esriSpatialRelIntersects','returnIdsOnly':'true'}).get('objectIds') or []
    results=[]
    for start in range(0,len(ids),150):
        batch=ids[start:start+150]
        page=req(endpoint,{'f':'json','objectIds':','.join(map(str,batch)),'outFields':'*','returnGeometry':'true','returnZ':'true','returnM':'false','outSR':2326,'geometry':geom,'geometryType':'esriGeometryEnvelope','inSR':2326,'spatialRel':'esriSpatialRelIntersects'})
        results.extend(page.get('features') or [])
        print(f'CSDI pedestrian query: {len(results)}/{len(ids)}',flush=True)
    return results
def gdb_features(gdb,bbox):
    import pyogrio
    frame=pyogrio.read_dataframe(gdb,layer='PedestrianRoute',bbox=bbox);out=[]
    for _,r in frame.iterrows():
        g=r.geometry
        if g is None or g.is_empty:continue
        parts=list(g.geoms) if g.geom_type=='MultiLineString' else [g]
        paths=[[[float(c[0]),float(c[1]),float(c[2])] for c in p.coords] for p in parts if p.has_z]
        out.append({'attributes':{k:r[k] for k in frame.columns if k!='geometry'},'geometry':{'paths':paths}})
    return out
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
    return (t0,t1) if t1-t0>1e-10 else None
def pieces(a,b,t0,t1):
    dx=b[0]-a[0];dz=b[1]-a[1];dh=b[2]-a[2];cuts=[t0,t1]
    for origin,delta in ((a[0],dx),(a[1],dz)):
        if abs(delta)<1e-10:continue
        lo=min(origin+delta*t0,origin+delta*t1);hi=max(origin+delta*t0,origin+delta*t1);edge=(math.floor(lo/CHUNK)+1)*CHUNK
        while edge<hi-1e-8:
            t=(edge-origin)/delta
            if t0+1e-9<t<t1-1e-9:cuts.append(t)
            edge+=CHUNK
    cuts=sorted(set(cuts))
    for u,v in zip(cuts,cuts[1:]):
        p=[a[0]+dx*u,a[1]+dz*u,a[2]+dh*u];q=[a[0]+dx*v,a[1]+dz*v,a[2]+dh*v]
        if math.hypot(q[0]-p[0],q[1]-p[1])>.015:yield math.floor((p[0]+q[0])*.5/CHUNK),math.floor((p[1]+q[1])*.5/CHUNK),p,q
def main():
    p=argparse.ArgumentParser();p.add_argument('--gdb',type=Path);p.add_argument('--output',type=Path,required=True)
    p.add_argument('--west',type=float,default=DEFAULT_BBOX[0]);p.add_argument('--south',type=float,default=DEFAULT_BBOX[1]);p.add_argument('--east',type=float,default=DEFAULT_BBOX[2]);p.add_argument('--north',type=float,default=DEFAULT_BBOX[3]);a=p.parse_args()
    to_grid=Transformer.from_crs('EPSG:4326','EPSG:2326',always_xy=True);to_geo=Transformer.from_crs('EPSG:2326','EPSG:4326',always_xy=True)
    corners=[to_grid.transform(lon,lat) for lon,lat in ((a.west,a.south),(a.east,a.south),(a.east,a.north),(a.west,a.north))]
    box=(min(x for x,y in corners),min(y for x,y in corners),max(x for x,y in corners),max(y for x,y in corners))
    features=gdb_features(a.gdb,box) if a.gdb else rest_features(box)
    local=[((lon-ORIGIN_LON)*111320*math.cos(math.radians(ORIGIN_LAT)),-(lat-ORIGIN_LAT)*111320) for lon,lat in ((a.west,a.south),(a.east,a.south),(a.east,a.north),(a.west,a.north))]
    xmin=min(x for x,z in local);xmax=max(x for x,z in local);zmin=min(z for x,z in local);zmax=max(z for x,z in local)
    chunks=defaultdict(list);types=Counter();lengths=Counter();heights=[];eligible=accepted=segments=0;total=0.
    keep=['PedestrianRouteID','Location','FeatureType','AliasNameEN','AliasNameTC','CrossingFeature','WeatherProof','WheelchairBarrier','WheelchairAccess','ObstaclesType','Gradient','Direction','PositionCertainty','Enabled','StreetNameEN','StreetNameTC','ST_CODE','FloorID','BuildingID_1','BuildingID_2','SiteID','TerminalID','AccessTimeID']
    for f in features:
        attrs=f.get('attributes') or f.get('properties') or {}
        if int(val(attrs,'Location',0) or 0)!=1 or int(val(attrs,'Enabled',0) or 0)!=1 or int(val(attrs,'PositionCertainty',0) or 0)!=1:continue
        eligible+=1;ft=int(val(attrs,'FeatureType',0) or 0);rec={k:val(attrs,k) for k in keep}
        rec.update({'FeatureTypeName':TYPE_NAMES.get(ft,f'Unknown-{ft}'),'symbolWidthM':WIDTH.get(ft,.24),'verticalDatum':'HKPD','source':'Lands Department 3D Pedestrian Network'})
        geom=f.get('geometry') or {};paths=geom.get('paths') or []
        if not paths and geom.get('type') in ('LineString','MultiLineString'):
            raw=geom.get('coordinates') or [];paths=[raw] if geom.get('type')=='LineString' else raw
        added=False;flen=0.
        for path in paths:
            converted=[]
            for v in path:
                if len(v)<3:continue
                lon,lat=to_geo.transform(float(v[0]),float(v[1]));x=(lon-ORIGIN_LON)*111320*math.cos(math.radians(ORIGIN_LAT));z=-(lat-ORIGIN_LAT)*111320;converted.append((x,z,float(v[2])))
            for u,v in zip(converted,converted[1:]):
                c=clip(u[0],u[1],v[0],v[1],xmin,zmin,xmax,zmax)
                if not c:continue
                for cx,cz,p0,p1 in pieces(u,v,*c):
                    chunks[(cx,cz)].append({**rec,'coordinates':[[round(p0[0],3),round(p0[2],3),round(p0[1],3)],[round(p1[0],3),round(p1[2],3),round(p1[1],3)]]})
                    d=math.hypot(p1[0]-p0[0],p1[1]-p0[1]);flen+=d;total+=d;segments+=1;added=True
                    heights.extend([p0[2],p1[2]])
        if added:accepted+=1;types[ft]+=1;lengths[ft]+=flen
    if not chunks:raise RuntimeError('No eligible outdoor PedestrianRoute features intersect the Sai Kung bbox.')
    a.output.mkdir(parents=True,exist_ok=True);cd=a.output/'chunks';cd.mkdir(exist_ok=True)
    manifest={'schemaVersion':1,'dataset':'Hong Kong 3D Pedestrian Network','sourceOrganization':'Lands Department','sourceAccess':'CSDI ArcGIS REST MapServer' if not a.gdb else 'official local FGDB','sourceLayer':'PedestrianRoute','sourceCRS':'EPSG:2326 + HKPD Z','outputCRS':'FLYLE local metres + unchanged HKPD Z','coordinateOrder':'[gameX, heightHKPD, gameZ]','origin':{'lat':ORIGIN_LAT,'lon':ORIGIN_LON},'chunkSizeM':CHUNK,'bboxWgs84':{'west':a.west,'south':a.south,'east':a.east,'north':a.north},'filters':{'Location':1,'Enabled':1,'PositionCertainty':1},'notes':['Outdoor route geometry only.','HKPD heights preserved; no guessed vertical datum shift.','Line width is a display symbol, not a surveyed path width.','Pedestrian network is not a vehicle road surface.'],'chunks':[]}
    report={'eligibleOutdoorEnabledCertainRecords':eligible,'acceptedRecordsWithClippedGeometry':accepted,'renderedChunkLineSegments':segments,'chunkCount':len(chunks),'clippedLengthM':round(total,3),'hkpdMinM':round(min(heights),3) if heights else None,'hkpdMaxM':round(max(heights),3) if heights else None,'featureTypes':{str(k):{'name':TYPE_NAMES.get(k,str(k)),'recordCount':v,'lengthM':round(lengths[k],3)} for k,v in sorted(types.items())},'chunks':[]}
    for (cx,cz),items in sorted(chunks.items()):
        name=f'{cx}_{cz}.json';payload={'schemaVersion':1,'chunk':[cx,cz],'chunkSizeM':CHUNK,'verticalDatum':'HKPD','features':items};raw=json.dumps(payload,ensure_ascii=False,separators=(',',':')).encode();(cd/name).write_bytes(raw)
        ent={'cx':cx,'cz':cz,'file':f'chunks/{name}','features':len(items),'bytes':len(raw),'sha256':hashlib.sha256(raw).hexdigest()};manifest['chunks'].append(ent);report['chunks'].append(ent)
    manifest['totalChunkFeatures']=segments;(a.output/'manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n');(a.output/'build-report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
    print(json.dumps({'eligible':eligible,'accepted':accepted,'segments':segments,'chunks':len(chunks),'lengthKm':round(total/1000,3),'hkpd':[report['hkpdMinM'],report['hkpdMaxM'] ]},ensure_ascii=False,indent=2))
if __name__=='__main__':main()
