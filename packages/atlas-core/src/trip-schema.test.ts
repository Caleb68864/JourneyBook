import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseTripText, validateTrip, resolveTrip, DEFAULT_TRIP_SCALES } from "./trip-schema.js";
import { SCALE_PRESETS } from "./model.js";
const fixture=(n:string)=>readFileSync(join(fileURLToPath(new URL("../../../data/fixtures/trips/",import.meta.url)),n),"utf8");
const good={route:["A","B"],legs:[{from:"A",to:"B"}]};
describe("trip schema",()=>{
 it("T01: validates all three stop fixture fields",()=>{const t=validateTrip(parseTripText(fixture("three-stop.yaml"),"x.yaml"));expect(t.title).toBe("Three Stop Test");expect(t.tier).toBe(2);expect(t.route).toEqual(["Grand Island NE","Aurora NE","Hampton NE"]);expect(t.places).toEqual([{name:"Grand Island NE",kind:"city",at:{lat:40.925,lng:-98.342}},{name:"Aurora NE",kind:"town",at:{lat:40.8672,lng:-98.0045}},{name:"Hampton NE",kind:"town",at:{lat:40.8806,lng:-97.8878}}]);expect(t.legs).toHaveLength(2);expect(t.legs[1]?.via).toEqual([{label:"I-80 exit 332",at:{lat:40.8025,lng:-98.004}},{label:"I-80 exit 338",at:{lat:40.802,lng:-97.889}}]);expect(t.addresses).toEqual([{label:"100 Example Rd, Testville",near:"Hampton NE",at:{lat:40.84,lng:-97.86},note:"Invented test address",roads:[],via:[]}]);expect(t.challenge).toBe(true);expect(t.pageBudget).toBe(40);expect(t.scales).toEqual(DEFAULT_TRIP_SCALES);expect(t.locatorInset).toBe(true);expect(t.warnings).toEqual([]);});
 it("T02: parses JSON, extensions, and content sniffing",()=>{const y=fixture("three-stop.yaml"),j=fixture("three-stop.json"),fromYaml=validateTrip(parseTripText(y,"x.yml"));expect(validateTrip(parseTripText(j,"x.json"))).toEqual(fromYaml);expect(parseTripText(j,"x.txt")).toEqual(JSON.parse(j));expect(parseTripText(y,"x.txt")).toEqual(parseTripText(y,"x.yaml"));expect(parseTripText(j,"x.YAML")).toEqual(parseTripText(j,"x.json"));});
 it("T03: validates owner shape and records the exact via warning",()=>{const t=validateTrip(parseTripText(fixture("owner-shape.yaml"),"x.yaml"));expect(t.tier).toBe(3);expect(t.challenge).toBe(true);expect(t.places).toHaveLength(3);expect(t.places.every(p=>p.kind==="town"&&!p.at)).toBe(true);expect(t.legs[1]?.via).toEqual([{label:"Example Corner"}]);expect(t.warnings).toEqual(['leg 2: via "Example Corner" has no coordinates, so it is listed but the map line does not pass through it.']);});
 it("T04: folds repeated stops and rejects adjacent repeats",()=>{const t=validateTrip({route:["A","B","A"],places:[{name:"A"},{name:"B"}]});expect(t.places).toEqual([{name:"A",kind:"town"},{name:"B",kind:"town"}]);expect(t.legs).toHaveLength(2);expect(t.legs[1]).toMatchObject({from:"B",to:"A"});expect(()=>validateTrip({route:["A","A","B"]})).toThrow('route: stops 1 and 2 are both "A"');});
 it("T05: reports all five validation problems in contract order",()=>{let message="";try{validateTrip({titel:1,route:["A","B"],places:[{name:"Z"}],legs:[{from:"A",to:"Z"}],addresses:[{label:"X",near:"A",lat:1}],pageBudget:3});}catch(e){message=(e as Error).message;}expect(message).toMatch(/^Trip file failed \(5 problem\(s\)\): /);expect(message).toContain('trip: unknown key "titel"; places 1: "Z" is not a stop on the route; leg 1: goes from "A" to "Z" but the route goes from "A" to "B"; address 1: needs both lat and lon; pageBudget: must be a whole number from 5 to 200.');});
 const typeRangeCases:[string,unknown,string][]=[["route is a list",{route:"Fullerton NE"},"trip: route must be a list"],["latitude is bounded",{...good,places:[{name:"A",lat:95,lon:0}]},"places 1: lat must be a number from -90 to 90"],["longitude is bounded",{...good,places:[{name:"A",lat:1,lon:-200}]},"places 1: lon must be a number from -180 to 180"],["place kind is known",{...good,places:[{name:"A",kind:"village"}]},"places 1: kind must be city or town"],["scale id is known",{...good,scales:{town:["1-12000"]}},`scales: "1-12000" is not a scale preset (${SCALE_PRESETS.map(p=>p.id).join(", ")})`],["paper is Letter",{...good,paper:"a4"},"paper: only letter is supported"],["tier is supported",{...good,tier:5},"tier: must be 1, 2, 3 or 4"],["leg roads are limited",{...good,legs:[{from:"A",to:"B",roads:Array(9).fill("US-1")}]},"leg 1: roads has more than 8 entries"],["address roads are limited",{...good,addresses:[{label:"X",near:"B",lat:1,lon:2,roads:Array(9).fill("US-1")}]},"address 1: roads has more than 8 entries"]];
 it.each(typeRangeCases)("T06: rejects each specified type and range error (%s)",(_name,value,expected)=>{let message="";try{validateTrip(value);}catch(error){message=(error as Error).message;}expect(message).toMatch(/^Trip file failed \(1 problem\(s\)\): /);expect(message.slice(message.indexOf(": ")+2,-1)).toBe(expected);});
 it("T07: applies all challenge tier and level rules",()=>{expect(validateTrip(good).tier).toBe(2);expect(validateTrip(good).challenge).toBe(false);expect(()=>validateTrip({...good,tier:4,kids:{challenges:true}})).toThrow("kids: the Explorer Challenge is for levels 1 to 3, so it cannot be used with tier 4");expect(()=>validateTrip({...good,tier:3,kids:{levels:[1,2]}})).toThrow("kids: levels does not include the trip tier 3");expect(()=>validateTrip({...good,kids:{levels:[4]}})).toThrow("kids: levels must be 1, 2 or 3");});
 it("T08: enforces route, distinct stop, and combined leg limits",()=>{expect(()=>validateTrip({route:Array.from({length:26},(_,i)=>`S${i}`)})).toThrow("route: at most 25 stops");expect(()=>validateTrip({route:Array.from({length:17},(_,i)=>`S${i}`)})).toThrow("trip: at most 16 stops and addresses (this file has 17)");const route=Array.from({length:21},(_,i)=>`S${i%11}`);expect(()=>validateTrip({route,addresses:Array.from({length:5},(_,i)=>({label:`A${i}`,near:"S0",lat:1,lon:2}))})).toThrow("trip: at most 24 legs including address approaches (this file has 25)");});
 it("T09: resolves places and reports ambiguity and missing coordinates",()=>{const t=validateTrip(parseTripText(fixture("owner-shape.yaml"),"x.yaml"));const r=resolveTrip(t,name=>[{display:`${name} matched`,lat:41,lng:-98}]);expect(r.places.map(x=>({name:x.name,at:x.at,source:x.source,matched:x.matched}))).toEqual(t.places.map(x=>({name:x.name,at:{lat:41,lng:-98},source:"places list",matched:`${x.name} matched`})));const ambiguity=()=>resolveTrip(t,name=>name==="Palmer NE"?[{display:"Palmer A",lat:41.12345,lng:-98.12345},{display:"Palmer B",lat:42.2,lng:-97.2}]:[{display:name,lat:41,lng:-98}]);expect(ambiguity).toThrow('place "Palmer NE": 2 places match (Palmer A 41.1235, -98.1235; Palmer B 42.2000, -97.2000). Add lat and lon to choose one.');let missing="";try{resolveTrip(t);}catch(e){missing=(e as Error).message;}expect(missing).toContain('Trip file failed (3 problem(s)):');for(const name of ["Fullerton NE","Palmer NE","Grand Island NE"])expect(missing).toContain(`place "${name}": no coordinates. Add lat and lon, or install the places list (scripts/fetch-census-places.sh).`);});
 it("T10: rejects an address without coordinates and only looks up unresolved places",()=>{const t=validateTrip({route:["A","B"],places:[{name:"A"},{name:"B",lat:3,lon:4}],addresses:[{label:"X",near:"B"}]});const calls:string[]=[];let message="";try{resolveTrip(t,name=>{calls.push(name);return[{display:"A match",lat:1,lng:2}];});}catch(e){message=(e as Error).message;}expect(message).toContain('address "X": no coordinates. Add lat and lon, or run: journeybook trip-lookup <trip file> --census');expect(calls).toEqual(["A"]);});
 it("T11: does not mutate inputs or default scales",()=>{const v={...good,scales:{town:["1-100000"]}},before=structuredClone(v),defaults=structuredClone(DEFAULT_TRIP_SCALES);validateTrip(v);expect(v).toEqual(before);expect(DEFAULT_TRIP_SCALES).toEqual(defaults);const trip=validateTrip(good),tripBefore=structuredClone(trip);resolveTrip(trip,()=>[{display:"A",lat:1,lng:2}]);expect(trip).toEqual(tripBefore);});
 it("T12: reports JSON and YAML parser errors",()=>{expect(()=>parseTripText("{","x.json")).toThrow(/^That trip file is not valid JSON: /);let yaml="";try{parseTripText("a: [","x.yaml");}catch(e){yaml=(e as Error).message;}expect(yaml).toMatch(/^Trip YAML line \d+:/);});
 it("T13: rejects numeric title page text fields",()=>{for(const field of ["explorer","date"]){let message="";try{validateTrip({...good,[field]:7});}catch(error){message=(error as Error).message;}expect(message).toBe(`Trip file failed (1 problem(s)): trip: ${field} must be text.`);}});
 it("rejects a via mapping without its required label",()=>{expect(()=>validateTrip({...good,legs:[{from:"A",to:"B",via:[{lat:1,lon:2}]}]})).toThrow('Trip file failed (1 problem(s)): leg 1, via 1: label must be text.');});
 it("T70: refuses control and text-direction characters in titles, route names and notes",()=>{
  const bad=(patch:object)=>()=>validateTrip({...good,...patch});
  expect(bad({title:"T\u0000x"})).toThrow("title has a control or text-direction character");
  expect(bad({title:"Trip \u202eevil"})).toThrow("text-direction");
  expect(bad({route:["A\u0007","B"]})).toThrow("route: name has a control");
  expect(()=>validateTrip({...good,title:"Tab\tand\nnewline ok"})).not.toThrow();
 });
 it("T71: refuses a control character in a plain-text via label",()=>{
  expect(()=>validateTrip({...good,legs:[{from:"A",to:"B",via:["Exit\u0007 5"]}]})).toThrow("label has a control");
 });
});

describe("trip text bounds", () => {
  const base = { title: "T", route: ["A", "B"], places: [{ name: "A", lat: 1, lon: 1 }, { name: "B", lat: 2, lon: 2 }] };
  it("T72: explorer, date and a leg's distance are limited to 80 characters like the other text", () => {
    const long = "x".repeat(81);
    expect(() => validateTrip({ ...base, explorer: long })).toThrow(/explorer is longer than 80/);
    expect(() => validateTrip({ ...base, date: long })).toThrow(/date is longer than 80/);
    expect(() => validateTrip({ ...base, legs: [{ from: "A", to: "B", distance: long }] })).toThrow(/distance is longer than 80/);
    expect(() => validateTrip({ ...base, explorer: "x".repeat(80), date: "x".repeat(80) })).not.toThrow();
  });
  it("T73: a long list of problems names the first twenty and counts the rest", () => {
    const places = Array.from({ length: 200 }, (_, i) => ({ name: `P${i}`, lat: 1, lon: 1 }));
    try { validateTrip({ ...base, places }); throw new Error("should have thrown"); } catch (e) {
      expect((e as Error).message).toMatch(/and \d+ more/);
      expect((e as Error).message.split("; ").length).toBeLessThanOrEqual(21);
    }
  });
});

describe("trip challenge ramp and spacing", () => {
  const base = { title: "T", route: ["A", "B"], places: [{ name: "A", lat: 1, lon: 1 }, { name: "B", lat: 2, lon: 2 }] };
  it("T74: ramp ramps up to the tier and spacing is carried; levels keep their old meaning", () => {
    const t = validateTrip({ ...base, tier: 3, kids: { challenges: true, ramp: true, spacing: 2 } });
    expect([t.challengeLevels, t.challengeSpacing]).toEqual([[1, 2, 3], 2]);
    expect(validateTrip({ ...base, tier: 2, kids: { challenges: true, ramp: true } }).challengeLevels).toEqual([1, 2]);
    expect(validateTrip({ ...base, tier: 1, kids: { challenges: true, ramp: true } }).challengeLevels).toBeUndefined();
    // Existing files: levels only choose the tier, whatever their order or length, and never ramp.
    const old = validateTrip({ ...base, kids: { challenges: true, levels: [1, 2, 3] } });
    expect([old.tier, old.challengeLevels, old.challengeSpacing]).toEqual([3, undefined, undefined]);
    expect(() => validateTrip({ ...base, tier: 3, kids: { levels: [3, 1, 2, 3] } })).not.toThrow();
  });
  it("T75: spacing is 1 to 3 and ramp and spacing need challenges", () => {
    expect(() => validateTrip({ ...base, kids: { challenges: true, spacing: 4 } })).toThrow(/spacing must be 1, 2 or 3/);
    expect(() => validateTrip({ ...base, kids: { spacing: 2 } })).toThrow(/spacing needs challenges: true/);
    expect(() => validateTrip({ ...base, kids: { ramp: true } })).toThrow(/ramp needs challenges: true/);
    expect(() => validateTrip({ ...base, kids: { challenges: true, ramp: "yes" } })).toThrow(/ramp must be true or false/);
  });
});
