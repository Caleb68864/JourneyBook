import { MAX_ATLAS_PAGES, SCALE_PRESETS, type AtlasContract, type AtlasPage, type LngLat, type MapTier, type ScalePreset } from "./model.js";
import { buildLocationPage } from "./grid.js";
import { createProjector, geodesicDistanceMeters, pageBBoxAround } from "./projection.js";
import type { LandmarkMarker } from "./landmarks.js";
import { groundFootprintMeters, LETTER_PORTRAIT, type PageSpec } from "./page.js";
import type { ResolvedTrip, TripStopKind, TripVia } from "./trip-schema.js";

export const TRIP_SAMPLE_METERS = 250;
export const TRIP_COVER_REACH = 0.8;
export const TRIP_COVER_INSET = 0.05;
export const MAX_TRIP_STOP_PAGES = 30;
/** Most points one leg is sampled at (10,000 km at the sample spacing); more cannot fit in 200 pages. */
export const MAX_TRIP_SAMPLES = 40000;
export interface TripStopPlan { number: number; label: string; kind: TripStopKind; center: LngLat; pageIds: string[]; near?: string }
export interface TripLegPlan {
  id: string;
  kind: "route" | "approach";
  from: string; to: string;
  roads: string[]; via: TripVia[];
  path: LngLat[];
  pageIds: string[];
  newPageIds: string[];
  distanceMeters: number;
  distance?: string;
}
export interface TripAtlas {
  title: string; tier: MapTier; challenge: boolean;
  contract: AtlasContract; stops: TripStopPlan[]; legs: TripLegPlan[];
  polyline: LngLat[]; markers: LandmarkMarker[];
}

/** Builds the printable page plan for a resolved trip. */
interface PlannedPage { page: AtlasPage; stop: boolean }
interface InternalLeg extends TripLegPlan { newPages: AtlasPage[] }
const preset = (id: string): ScalePreset => {
  const found = SCALE_PRESETS.find((item) => item.id === id);
  if (!found) throw new Error(`Unknown scale preset "${id}".`);
  return found;
};
const samePoint = (a: LngLat, b: LngLat): boolean => a.lng === b.lng && a.lat === b.lat;
function uniquePath(points: LngLat[]): LngLat[] { return points.filter((point, i) => i === 0 || !samePoint(point, points[i - 1]!)); }
function pathLength(path: LngLat[]): number { return path.slice(1).reduce((sum, point, i) => sum + geodesicDistanceMeters(path[i]!, point), 0); }
interface Sample { point: LngLat; along: number }
function samplePath(path: LngLat[]): Sample[] {
  const result: Sample[] = []; let along = 0;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]!; const b = path[i]!; const projector = createProjector(a);
    const start = projector.forward(a); const end = projector.forward(b); const length = Math.hypot(end[0] - start[0], end[1] - start[1]);
    if (length === 0) continue;
    const count = Math.max(1, Math.ceil(length / TRIP_SAMPLE_METERS));
    // A leg longer than any 200-page atlas could cover is refused before it is sampled: the sampling
    // is synchronous, and a pole-to-pole leg would otherwise hold the process for minutes.
    if (!Number.isFinite(length) || result.length + count > MAX_TRIP_SAMPLES) throw new Error("Invalid request: a leg is too long for a 200-page atlas. Use closer stops or a coarser scale.");
    for (let k = 0; k < count; k++) { const t = k / count; result.push({ point: projector.inverse([start[0] + (end[0] - start[0]) * t, start[1] + (end[1] - start[1]) * t]), along: along + length * t }); }
    along += length;
  }
  result.push({ point: path[path.length - 1]!, along }); return result;
}
function pointAt(path: LngLat[], distance: number): LngLat {
  let remaining = distance;
  for (let i = 1; i < path.length; i++) { const a=path[i-1]!; const b=path[i]!; const projector=createProjector(a); const p=projector.forward(a); const q=projector.forward(b); const length=Math.hypot(q[0]-p[0],q[1]-p[1]); if(length===0)continue; if(remaining<=length){const t=remaining/length;return projector.inverse([p[0]+(q[0]-p[0])*t,p[1]+(q[1]-p[1])*t]);} remaining-=length; }
  return path[path.length-1]!;
}
function contains(bbox: AtlasPage["bbox"], point: LngLat, inset: number): boolean { const [w,s,e,n]=bbox; return point.lng>=w+(e-w)*inset&&point.lng<=e-(e-w)*inset&&point.lat>=s+(n-s)*inset&&point.lat<=n-(n-s)*inset; }
function appendUnique(points: LngLat[], point: LngLat): void { if (!points.length || !samePoint(points[points.length-1]!,point)) points.push(point); }

/** Builds a deterministic, scale-true trip atlas plan without changing its input. */
export function buildTripAtlas(trip: ResolvedTrip, page: PageSpec = LETTER_PORTRAIT): TripAtlas {
  const byName = new Map(trip.places.map((place) => [place.name, place]));
  const addressesByNear = new Map<string, typeof trip.addresses>();
  for (const address of trip.addresses) addressesByNear.set(address.near, [...(addressesByNear.get(address.near) ?? []), address]);
  const stops: TripStopPlan[] = []; const stopPages = new Map<string, AtlasPage[]>(); const addressStop = new Map<string, TripStopPlan>();
  const visited = new Set<string>(); let number = 0;
  const addStop = (label: string, kind: TripStopKind, center: LngLat, note?: string, near?: string, scales?: string[]): TripStopPlan => {
    const n=++number; const ids=scales ?? trip.scales[kind]; const made=ids.map((id,i)=>buildLocationPage(center,preset(id),page,ids.length===1?`L${n}`:`L${n}${String.fromCharCode(97+i)}`,trip.tier,label,undefined,note||undefined));
    const stop: TripStopPlan={number:n,label,kind,center:{...center},pageIds:made.map(p=>p.id),...(near?{near}:{})}; stops.push(stop); stopPages.set(label,made); return stop;
  };
  const orderedAddresses = new Map<string, TripStopPlan[]>();
  for (const name of trip.route) if (!visited.has(name)) {
    visited.add(name); const place=byName.get(name)!; addStop(name,place.kind,place.at,undefined,undefined,place.scales);
    const related=addressesByNear.get(name)??[]; const astops:TripStopPlan[]=[];
    for(const address of related){const stop=addStop(address.label,"address",address.at,address.note,address.near);addressStop.set(address.label,stop);astops.push(stop);} orderedAddresses.set(name,astops);
  }
  const stopCount=stops.reduce((n,s)=>n+s.pageIds.length,0);
  if(stopCount>MAX_TRIP_STOP_PAGES)throw new Error(`Invalid request: this trip has ${stopCount} stop pages, but the contents page holds 30. Make a city a town, or use fewer stops.`);
  const placed:PlannedPage[]=[]; for(const stop of stops)for(const p of stopPages.get(stop.label)!)placed.push({page:p,stop:true});
  const legs:InternalLeg[]=[]; let corridorSequence=0;
  const makeLeg=(id:string,kind:"route"|"approach",from:string,to:string,fromAt:LngLat,toAt:LngLat,roads:string[],via:typeof trip.legs[number]["via"],scaleId:string,distance?:string):InternalLeg=>{
    const path=uniquePath([fromAt,...via.flatMap(v=>v.at?[v.at]:[]),toAt]); const distanceMeters=pathLength(path); const newPages:AtlasPage[]=[];const pageIds:string[]=[];const ss=preset(scaleId);const fp=groundFootprintMeters(ss,page);const reach=TRIP_COVER_REACH*Math.min(fp.widthMeters/2,fp.heightMeters/2);
    for(const sample of samplePath(path)){let found=placed.find(p=>p.page.scale!.ratio<=ss.ratio&&contains(p.page.bbox,sample.point,TRIP_COVER_INSET));if(!found){const center=pointAt(path,Math.min(distanceMeters,sample.along+reach));const p:AtlasPage={id:`@R${++corridorSequence}`,bbox:pageBBoxAround(center,fp.widthMeters/2,fp.heightMeters/2),orientation:page.orientation,tier:trip.tier,scale:ss,neighbors:{}};found={page:p,stop:false};placed.push(found);newPages.push(p);if(placed.length>MAX_ATLAS_PAGES)throw new Error(`Invalid request: this trip atlas produces more than ${MAX_ATLAS_PAGES} pages, exceeding the 200-page limit. Use fewer stops or a coarser scale.`);}if(!pageIds.includes(found.page.id))pageIds.push(found.page.id);}
    return{id,kind,from,to,roads:[...roads],via:via.map(v=>({...v,...(v.at?{at:{...v.at}}:{})})),path,pageIds,newPageIds:newPages.map(p=>p.id),distanceMeters,...(distance===undefined?{}:{distance}),newPages};
  };
  trip.legs.forEach((leg,i)=>legs.push(makeLeg(String(i+1),"route",leg.from,leg.to,byName.get(leg.from)!.at,byName.get(leg.to)!.at,leg.roads,leg.via,trip.scales.corridor,leg.distance)));
  trip.addresses.forEach((a,i)=>legs.push(makeLeg(`A${i+1}`,"approach",a.near,a.label,byName.get(a.near)!.at,a.at,a.roads,a.via,trip.scales.approach)));
  const routeLeg=(i:number)=>legs[i]!; const approachLeg=(i:number)=>legs[trip.legs.length+i]!;
  const ordered:AtlasPage[]=[]; const emitted=new Set<string>(); const emittedAddresses=new Set<string>(); const addStopPages=(name:string)=>{if(emitted.has(name))return;emitted.add(name);ordered.push(...stopPages.get(name)!);};
  for(let i=0;i<trip.route.length;i++){const name=trip.route[i]!;addStopPages(name);for(const a of addressesByNear.get(name)??[]){if(emittedAddresses.has(a.label))continue;emittedAddresses.add(a.label);ordered.push(...approachLeg(trip.addresses.indexOf(a)).newPages,...stopPages.get(a.label)!);}if(i<trip.route.length-1)ordered.push(...routeLeg(i).newPages);}
  const corridorIds=new Map<string,string>();ordered.forEach((p)=>{if(!p.id.startsWith("L"))corridorIds.set(p.id,`R${[...corridorIds.keys()].length+1}`);});
  const rename=(id:string)=>corridorIds.get(id)??id; for(const leg of legs){leg.pageIds=leg.pageIds.map(rename);leg.newPageIds=leg.newPageIds.map(rename);}
  const pages=ordered.map(p=>{const id=rename(p.id);const owner=legs.find(l=>l.newPages.includes(p));const ids=owner?.newPages.map(x=>rename(x.id))??[];const index=ids.indexOf(id);return{id,bbox:p.bbox,orientation:p.orientation,tier:p.tier,scale:p.scale!,neighbors:owner?{...(index>0?{west:ids[index-1]}:{}),...(index<ids.length-1?{east:ids[index+1]}:{})}:{}};});
  if(pages.length>MAX_ATLAS_PAGES)throw new Error(`Invalid request: this trip atlas produces ${pages.length} pages, exceeding the 200-page limit. Use fewer stops or a coarser scale.`);
  // Rebuild in route-visit order so address excursions occur immediately after their town.
  const line:LngLat[]=[];const seen=new Set<string>();for(let i=0;i<trip.route.length;i++){const name=trip.route[i]!;const p=byName.get(name)!;appendUnique(line,p.at);if(!seen.has(name)){seen.add(name);for(const a of addressesByNear.get(name)??[]){for(const v of a.via)if(v.at)appendUnique(line,v.at);appendUnique(line,a.at);for(const v of [...a.via].reverse())if(v.at)appendUnique(line,v.at);appendUnique(line,p.at);}}if(i<trip.route.length-1)for(const v of trip.legs[i]!.via)if(v.at)appendUnique(line,v.at);}
  const markers:LandmarkMarker[]=[];const markerKeys=new Set<string>();const addMarker=(name:string,at:LngLat,score:number)=>{const key=`${name} ${at.lng} ${at.lat}`;if(!markerKeys.has(key)){markerKeys.add(key);markers.push({name,category:"",score,lng:at.lng,lat:at.lat});}};
  for(const leg of legs)for(const v of leg.via)if(v.at)addMarker(v.label,v.at,100);for(const a of trip.addresses)addMarker(a.label,a.at,90);
  const contract:AtlasContract={version:1,scale:preset(trip.scales.corridor),margins:page.margins,pages};
  return{title:trip.title,tier:trip.tier,challenge:trip.challenge,contract,stops,legs:legs.map(({newPages:_newPages,...leg})=>leg),polyline:line,markers};
}
