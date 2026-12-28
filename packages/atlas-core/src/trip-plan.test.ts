import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { challengeStops } from "./challenge.js";
import { createProjector } from "./projection.js";
import { parseTripText, resolveTrip, validateTrip, type ResolvedTrip } from "./trip-schema.js";
import { buildTripAtlas, MAX_TRIP_STOP_PAGES } from "./trip-plan.js";

const fixture = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "data", "fixtures", "trips", "three-stop.yaml");
const source = readFileSync(fixture, "utf8");
const three = (): ResolvedTrip => resolveTrip(validateTrip(parseTripText(source, "three-stop.yaml")));
const variant = (route: string[], addresses: Array<{label:string;near:string;lat:number;lon:number}> = [], extra: Record<string,unknown> = {}) => resolveTrip(validateTrip({
  title:"Inline", tier:2, route, places:[...new Set(route)].map((name)=>({name,kind:name==="Grand Island NE"?"city":"town",lat:name==="Aurora NE"?40.8672:name==="Hampton NE"?40.8806:40.925,lon:name==="Aurora NE"?-98.0045:name==="Hampton NE"?-97.8878:-98.342})),
  legs: route.slice(1).map((to,i)=>({from:route[i],to,via:route.length===3&&route[0]===route[2] ? (i===0 ? [{label:"I-80 exit 332",lat:40.8025,lon:-98.004},{label:"I-80 exit 338",lat:40.802,lon:-97.889}] : [{label:"I-80 exit 338",lat:40.802,lon:-97.889},{label:"I-80 exit 332",lat:40.8025,lon:-98.004}]) : i===0 ? [] : [{label:"I-80 exit 332",lat:40.8025,lon:-98.004},{label:"I-80 exit 338",lat:40.802,lon:-97.889}]})),
  addresses:addresses.map(a=>({...a,note:"",roads:[],via:[]})), ...extra,
}));
const ids = (x: ReturnType<typeof buildTripAtlas>) => x.contract.pages.map(p=>p.id);

describe("trip atlas plan",()=>{
 it("T01: numbers and labels stop pages by kind",()=>{const x=buildTripAtlas(three());expect(x.stops.map(s=>[s.number,s.label,s.kind,s.near,s.pageIds])).toEqual([[1,"Grand Island NE","city",undefined,["L1a","L1b"]],[2,"Aurora NE","town",undefined,["L2"]],[3,"Hampton NE","town",undefined,["L3"]],[4,"100 Example Rd, Testville","address","Hampton NE",["L4"]]]);});
 it("T02: orders three-stop contract pages and scales",()=>{const x=buildTripAtlas(three());expect(ids(x)).toEqual(["L1a","L1b","R1","R2","L2","R3","L3","L4"]);expect(Object.fromEntries(x.contract.pages.map(p=>[p.id,p.scale?.id]))).toEqual({L1a:"1-100000",L1b:"1-50000",R1:"1-100000",R2:"1-100000",L2:"1-50000",R3:"1-100000",L3:"1-50000",L4:"usgs-7-5-min"});expect(x.contract.scale.id).toBe("1-100000");expect(x.contract.pages.every(p=>p.tier===2)).toBe(true);});
 it("T03: plans route and address approach legs",()=>{const x=buildTripAtlas(three());expect(x.legs.map(l=>[l.id,l.kind,l.newPageIds,l.pageIds])).toEqual([["1","route",["R1","R2"],["L1a","R1","R2","L2"]],["2","route",["R3"],["L2","R2","R3","L3"]],["A1","approach",[],["L3","L4"]]]);expect(x.legs.map(l=>l.distanceMeters)).toEqual(expect.arrayContaining([expect.closeTo(29155,0),expect.closeTo(25619,0),expect.closeTo(5082,0)]));expect(x.legs[1]!.path).toHaveLength(4);});
 it("T04: places corridor centres and west/east neighbours",()=>{const x=buildTripAtlas(three());const wanted={R1:[-98.1824,40.8978],R2:[-98.0238,40.8705],R3:[-97.8887,40.8207]};for(const [id,[lng,lat]] of Object.entries(wanted)){const [w,s,e,n]=x.contract.pages.find(p=>p.id===id)!.bbox;expect(Math.abs((w+e)/2-lng!)).toBeLessThanOrEqual(0.002);expect(Math.abs((s+n)/2-lat!)).toBeLessThanOrEqual(0.002);}expect(x.contract.pages.find(p=>p.id==="R1")!.neighbors).toEqual({east:"R2"});expect(x.contract.pages.find(p=>p.id==="R2")!.neighbors).toEqual({west:"R1"});expect(x.contract.pages.find(p=>p.id==="R3")!.neighbors).toEqual({});});
 it("T05: covers every 100 metre path sample at a usable scale",()=>{const x=buildTripAtlas(three());for(const leg of x.legs){const scale=leg.kind==="route"?100000:50000;for(let i=1;i<leg.path.length;i++){const a=leg.path[i-1]!,b=leg.path[i]!,pr=createProjector(a),p=pr.forward(a),q=pr.forward(b),n=Math.ceil(Math.hypot(q[0]-p[0],q[1]-p[1])/100);for(let k=0;k<=n;k++){const at=pr.inverse([p[0]+(q[0]-p[0])*k/n,p[1]+(q[1]-p[1])*k/n]);expect(x.contract.pages.some(page=>page.scale!.ratio<=scale&&at.lng>=page.bbox[0]&&at.lng<=page.bbox[2]&&at.lat>=page.bbox[1]&&at.lat<=page.bbox[3])).toBe(true);}}}});
 it("T06: adds the farther address approach page in book order",()=>{const x=buildTripAtlas(variant(["Grand Island NE","Aurora NE","Hampton NE"],[{label:"200 Sample Ln, Testville",near:"Hampton NE",lat:40.95,lon:-97.8}]));expect(ids(x)).toEqual(["L1a","L1b","R1","R2","L2","R3","L3","R4","L4"]);expect(x.contract.pages.find(p=>p.id==="R4")!.scale!.id).toBe("1-50000");expect(x.legs[2]!.newPageIds).toEqual(["R4"]);expect(x.legs[2]!.pageIds).toEqual(["L3","R4","L4"]);});
 it("T07: reuses the corridor page for a loop",()=>{const x=buildTripAtlas(variant(["Aurora NE","Hampton NE","Aurora NE"]));expect(ids(x)).toEqual(["L1","R1","L2"]);expect(x.legs[1]!.newPageIds).toEqual([]);expect(x.legs[1]!.pageIds).toEqual(["L2","R1","L1"]);expect(x.stops.filter(s=>s.label==="Aurora NE")).toHaveLength(1);});
 it("T08: emits route polyline and via/address markers",()=>{const x=buildTripAtlas(three());expect(x.polyline).toEqual([{lat:40.925,lng:-98.342},{lat:40.8672,lng:-98.0045},{lat:40.8025,lng:-98.004},{lat:40.802,lng:-97.889},{lat:40.8806,lng:-97.8878},{lat:40.84,lng:-97.86},{lat:40.8806,lng:-97.8878}]);expect(x.markers).toEqual([{name:"I-80 exit 332",category:"",score:100,lng:-98.004,lat:40.8025},{name:"I-80 exit 338",category:"",score:100,lng:-97.889,lat:40.802},{name:"100 Example Rd, Testville",category:"",score:90,lng:-97.86,lat:40.84}]);});
 it("T09: honours scale overrides and challenge stop ids",()=>{const t=three();t.scales.town=["usgs-7-5-min"];let x=buildTripAtlas(t);expect(x.contract.pages.filter(p=>["L2","L3"].includes(p.id)).every(p=>p.scale!.ratio===24000)).toBe(true);const city=three();city.places[0]!.scales=["1-50000"];x=buildTripAtlas(city);expect(x.stops[0]!.pageIds).toEqual(["L1"]);const challenges=challengeStops(buildTripAtlas(three()).contract);expect(challenges.map(s=>s.label)).toEqual(["L1","L2","L3","L4"]);expect(challenges[0]!.center.lng).toBeCloseTo(-98.342,4);expect(challenges[0]!.center.lat).toBeCloseTo(40.925,4);});
 it("T10: rejects atlas and contents page budgets with the specified messages",()=>{const huge=variant(["Grand Island NE","Test West"],[],{places:[{name:"Grand Island NE",lat:40.925,lon:-98.342},{name:"Test West",lat:40.9,lon:-108}],scales:{city:["1-100000","1-50000"],town:["1-50000"],address:["usgs-7-5-min"],corridor:"usgs-7-5-min",approach:"1-50000"}});expect(()=>buildTripAtlas(huge)).toThrow(/^Invalid request: this trip atlas produces .* pages, exceeding the 200-page limit\./);const names=Array.from({length:16},(_,i)=>`City ${i}`);const many=resolveTrip(validateTrip({route:names,places:names.map((name,i)=>({name,kind:"city",lat:40+i*.01,lon:-98})),legs:names.slice(1).map((to,i)=>({from:names[i],to})),scales:{city:["1-100000","1-50000"]}}));expect(()=>buildTripAtlas(many)).toThrow(`Invalid request: this trip has 32 stop pages, but the contents page holds 30. Make a city a town, or use fewer stops.`);expect(MAX_TRIP_STOP_PAGES).toBe(30);});
 it("T11: is deterministic and does not mutate the resolved trip",()=>{const trip=three();const before=structuredClone(trip);expect(buildTripAtlas(trip)).toEqual(buildTripAtlas(trip));expect(trip).toEqual(before);});
 it("T12: imports no barrel or route builder",()=>{const text=readFileSync(join(dirname(fileURLToPath(import.meta.url)),"trip-plan.ts"),"utf8");expect(text).not.toMatch(/from ["']\.\/(?:index|route)\.js["']/);});
 it("T13: emits address pages once when its nearby stop is revisited",()=>{const x=buildTripAtlas(variant(["Aurora NE","Hampton NE","Aurora NE"],[{label:"200 Sample Ln, Testville",near:"Aurora NE",lat:40.95,lon:-97.8}]));const pageIds=ids(x);expect(new Set(pageIds).size).toBe(pageIds.length);expect(pageIds.filter(id=>id==="L3")).toHaveLength(1);expect(pageIds.filter(id=>id.startsWith("R"))).toEqual(["R1","R2","R3"]);});
 it("T14: keeps the existing page ids for a route without revisits",()=>{expect(ids(buildTripAtlas(three()))).toEqual(["L1a","L1b","R1","R2","L2","R3","L3","L4"]);});
 it("T15: has one contract page per emitted id for a revisit",()=>{const x=buildTripAtlas(variant(["Aurora NE","Hampton NE","Aurora NE"],[{label:"200 Sample Ln, Testville",near:"Aurora NE",lat:40.95,lon:-97.8}]));expect(x.contract.pages).toHaveLength(ids(x).length);expect(new Set(ids(x)).size).toBe(x.contract.pages.length);});
});

describe("trip plan bounds", () => {
  const pair = (a: { lat: number; lon: number }, b: { lat: number; lon: number }, extra: Record<string, unknown> = {}) => resolveTrip(validateTrip({
    title: "Far", tier: 2, route: ["A", "B"],
    places: [{ name: "A", ...a }, { name: "B", ...b }], scales: { corridor: "usgs-7-5-min" }, ...extra,
  }));
  it("T70: refuses a leg too long for 200 pages before sampling it", () => {
    const start = Date.now();
    expect(() => buildTripAtlas(pair({ lat: 80, lon: 0 }, { lat: -80, lon: 0 }))).toThrow(/too long|200-page/);
    expect(Date.now() - start).toBeLessThan(10_000);
  });
  it("T71: stops adding corridor pages the moment the 200-page limit is passed", () => {
    // 1,500 km at 1:24,000 is far more than 200 pages.
    expect(() => buildTripAtlas(pair({ lat: 40, lon: -100 }, { lat: 40, lon: -83 }))).toThrow(/200-page limit/);
  });
});
