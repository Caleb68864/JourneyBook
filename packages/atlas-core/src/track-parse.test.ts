import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseTrackFile } from "./track-parse.js";

const gpx = readFileSync(new URL("../../../data/fixtures/tracks/three-point.gpx", import.meta.url), "utf8");
const kml = readFileSync(new URL("../../../data/fixtures/tracks/three-waypoints.kml", import.meta.url), "utf8");
const track = (body: string): string => `<gpx>${body}</gpx>`;
const point = (lat: string, lon = "0"): string => `<trkpt lat="${lat}" lon="${lon}"/>`;

describe("parseTrackFile", () => {
  it("T01: parses the three point GPX fixture", () => {
    const p = parseTrackFile(gpx); expect(p).toMatchObject({format:"gpx",kind:"track",name:"Ridge Walk",line:[{lng:-96.7,lat:40.8},{lng:-96.68,lat:40.81},{lng:-96.66,lat:40.8}],waypoints:[],warnings:[]});
  });
  it("T02: parses KML waypoint order, names and descriptions", () => {
    const p=parseTrackFile(kml); expect(p).toMatchObject({format:"kml",kind:"waypoints",line:[],waypoints:[{name:"Trailhead",lng:-96.7,lat:40.8,desc:"Park here"},{name:"Overlook, east",lng:-96.68,lat:40.81},{name:"Creek",lng:-96.66,lat:40.8}]});
  });
  it("T03: selects routes when there is no track, then prefers a track", () => {
    expect(parseTrackFile(track(`<rte><name>R</name><rtept lat="1" lon="2"/><rtept lat="2" lon="3"/></rte>`)).kind).toBe("route");
    expect(parseTrackFile(track(`<trk><trkseg>${point("1")} ${point("2")}</trkseg></trk><rte><rtept lat="20" lon="20"/></rte>`)).line[0]).toEqual({lng:0,lat:1});
  });
  it("T04: joins GPX track segments in order", () => { expect(parseTrackFile(track(`<trk><trkseg>${point("1","1")} ${point("2","2")}</trkseg><trkseg>${point("3","3")} ${point("4","4")}</trkseg></trk>`)).line).toEqual([{lng:1,lat:1},{lng:2,lat:2},{lng:3,lat:3},{lng:4,lat:4}]); });
  it("T05: retains track waypoints and warns that they are ignored as stops", () => {
    const p=parseTrackFile(track(`<trk><trkseg>${point("1")} ${point("2")}</trkseg></trk><wpt lat="3" lon="4"/><wpt lat="5" lon="6"/>`)); expect(p.kind).toBe("track"); expect(p.waypoints).toHaveLength(2); expect(p.warnings).toEqual(["Ignored 2 waypoint(s): the track is used for the stops."]);
    expect(() => parseTrackFile(track(`<trk><trkseg>${point("1")} ${point("2")}</trkseg></trk><wpt lat="bad" lon=""/>`))).not.toThrow();
  });
  it("T06: parses multiline LineString, gx Track and prefixed KML", () => {
    const coords = [{lng:-96.7,lat:40.8},{lng:-96.6,lat:40.9}];
    expect(parseTrackFile(`<kml><LineString><coordinates> -96.7,40.8,0\n  -96.6,40.9,0 </coordinates></LineString></kml>`).line).toEqual(coords);
    expect(parseTrackFile(`<kml xmlns:gx="x"><gx:Track><gx:coord>-96.7 40.8 0</gx:coord><gx:coord>-96.6 40.9 0</gx:coord></gx:Track></kml>`).line).toEqual(coords);
    expect(() => parseTrackFile(`<kml xmlns:gx="x"><gx:Track><gx:coord>-96.7 40.8 0</gx:coord><gx:coord>-96.6 40.9 0</gx:coord></gx:Track><Placemark><Point><coordinates>bad</coordinates></Point></Placemark></kml>`)).not.toThrow();
    expect(parseTrackFile(`<kml:kml><kml:Placemark><kml:Point><kml:coordinates>1,2</kml:coordinates></kml:Point></kml:Placemark></kml:kml>`).waypoints).toEqual([{name:"Waypoint 1",lng:1,lat:2,desc:""}]);
    expect(parseTrackFile(`<kml><Document><name>Prairie route</name><Placemark><name>Prairie line</name><LineString><coordinates>1,2 2,3</coordinates></LineString></Placemark></Document></kml>`).name).toBe("Prairie line");
    expect(parseTrackFile(`<kml><Document><name>Prairie route</name><Placemark><LineString><coordinates>1,2 2,3</coordinates></LineString></Placemark></Document></kml>`).name).toBe("Prairie route");
  });
  it("T07: normalizes names, decodes entities and strips description markup", () => {
    const p=parseTrackFile(track(`<wpt lat="1" lon="2"><name>A&amp;B\n\t C</name><desc><![CDATA[<b>x</b>]]></desc></wpt><wpt lat="2" lon="3"/><wpt lat="3" lon="4"><name>${"x".repeat(120)}</name></wpt>`));
    expect(p.waypoints.map(w=>w.name)).toEqual(["A&B C","Waypoint 2","x".repeat(80)]); expect(p.waypoints[0]?.desc).toBe("x");
  });
  it("T08: distinguishes malformed XML, wrong root and empty track", () => {
    for (const s of ["hello","<gpx><trk>"]) expect(()=>parseTrackFile(s)).toThrow("That file is not valid GPX or KML, so it could not be imported.");
    expect(()=>parseTrackFile("<html/>")).toThrow("That XML file is not GPX or KML."); expect(()=>parseTrackFile(track("<trk><trkseg/></trk>"))).toThrow("That GPX/KML file has no track, route or waypoints.");
    expect(()=>parseTrackFile("<gpx/><gpx/>")).toThrow("That file is not valid GPX or KML, so it could not be imported.");
  });
  it("T09: rejects malformed and out of range coordinates with their source", () => {
    for (const [lat,lon] of [["abc","0"],["","0"],["91","0"],["0","-181"],["0x10","0"]] as [string,string][]) expect(()=>parseTrackFile(track(`<trk>${point(lat,lon)} ${point("2")}</trk>`))).toThrow(/trkpt 1: needs a numeric latitude and longitude in range\./);
    expect(()=>parseTrackFile(`<kml><Placemark><Point><coordinates>-96.7</coordinates></Point></Placemark></kml>`)).toThrow(/Placemark 1: needs a numeric latitude and longitude in range\./);
    expect(()=>parseTrackFile(`<kml><LineString><coordinates>1,2</coordinates></LineString><Placemark><Point><coordinates>bad,2</coordinates></Point></Placemark></kml>`)).toThrow(/Placemark 1: needs a numeric latitude and longitude in range\./);
    expect(parseTrackFile(track(`<trk><trkseg>${point("bad")}</trkseg></trk><wpt lat="3" lon="4"/>`)).waypoints).toMatchObject([{lng:4,lat:3}]);
  });
  it("T10: rejects a DOCTYPE internal subset", () => { expect(()=>parseTrackFile(`<!DOCTYPE x [<!ENTITY a "b">]><gpx/>`)).toThrow("That file is not valid GPX or KML, so it could not be imported."); });
  it("T11: rejects more than 100000 points", () => { const pts=Array.from({length:100001},()=>point("1")).join(""); expect(()=>parseTrackFile(track(`<trk>${pts}</trk>`))).toThrow("That track has more than 100000 points; trim it first."); });
  it("T12: accepts a UTF-8 BOM", () => { expect(parseTrackFile(`\uFEFF${gpx}`).name).toBe("Ridge Walk"); });
  it("T13: parses a greater-than sign inside a quoted attribute", () => {
    expect(parseTrackFile(`<gpx><wpt lat="1" lon="2" x="a>b"/></gpx>`).waypoints).toMatchObject([{lng:2,lat:1}]);
  });
  it("T14: accepts spaces around KML coordinate commas", () => {
    expect(parseTrackFile(`<kml><LineString><coordinates>1, 2, 0 3, 4, 0</coordinates></LineString></kml>`).line).toEqual([{lng:1,lat:2},{lng:3,lat:4}]);
  });
  it("T15: joins all GPX tracks and KML LineStrings in document order", () => {
    expect(parseTrackFile(track(`<trk><trkpt lat="1" lon="2"/></trk><trk><trkpt lat="3" lon="4"/></trk>`)).line).toEqual([{lng:2,lat:1},{lng:4,lat:3}]);
    expect(parseTrackFile(`<kml><LineString><coordinates>1,2 3,4</coordinates></LineString><LineString><coordinates>5,6 7,8</coordinates></LineString></kml>`).line).toEqual([{lng:1,lat:2},{lng:3,lat:4},{lng:5,lat:6},{lng:7,lat:8}]);
  });
  it("T16: rejects excessive XML nesting with the standard invalid-file message", () => {
    expect(() => parseTrackFile(`<gpx>${"<a>".repeat(200000)}${"</a>".repeat(200000)}</gpx>`)).toThrow("That file is not valid GPX or KML, so it could not be imported.");
  });
  it("T18: enforces the nesting limit on self-closing elements too", () => {
    expect(() => parseTrackFile(`<gpx>${"<a>".repeat(99)}<b/></gpx>`)).toThrow("That file is not valid GPX or KML, so it could not be imported.");
  });
  it("T17: truncates names by code point and leaves surrogate entities undecoded", () => {
    const name = `${"a".repeat(79)}😀z`;
    const parsed = parseTrackFile(track(`<wpt lat="1" lon="2"><name>${name}</name></wpt><wpt lat="3" lon="4"><name>&#xD800;</name></wpt>`));
    expect(parsed.waypoints[0]?.name).toBe(`${"a".repeat(79)}😀`);
    const loneSurrogate = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])/;
    expect(parsed.waypoints.map(w => w.name).join("")).not.toMatch(loneSurrogate);
  });
  it("T19: accepts spaces after commas in a KML Point", () => {
    const parsed = parseTrackFile("<kml><Placemark><name>P</name><Point><coordinates>1, 2, 0</coordinates></Point></Placemark></kml>");
    expect(parsed.waypoints[0]).toMatchObject({ lng: 1, lat: 2 });
  });
  it("T20: truncates descriptions by code point", () => {
    const parsed = parseTrackFile(track(`<wpt lat="1" lon="2"><name>A</name><desc>${"a".repeat(199)}😀z</desc></wpt>`));
    expect(parsed.waypoints[0]?.desc).toBe(`${"a".repeat(199)}😀`);
  });
});
