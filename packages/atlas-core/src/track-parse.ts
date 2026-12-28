/** A WGS84 point in a track. */
export interface TrackPoint { lng: number; lat: number }

/** A named waypoint carried by an imported track file. */
export interface TrackWaypoint { name: string; lng: number; lat: number; desc: string }

/** Parsed track content in source order. */
export interface ParsedTrack {
  format: "gpx" | "kml";
  kind: "track" | "route" | "waypoints";
  name: string;
  line: TrackPoint[];
  waypoints: TrackWaypoint[];
  warnings: string[];
}

/** Maximum number of points accepted from one imported track. */
export const MAX_TRACK_POINTS = 100000;
const INVALID = "That file is not valid GPX or KML, so it could not be imported.";
const ROOT_ERROR = "That XML file is not GPX or KML.";
const EMPTY = "That GPX/KML file has no track, route or waypoints.";
const LIMIT = "That track has more than 100000 points; trim it first.";
const COORD = "needs a numeric latitude and longitude in range.";

interface Node { name: string; attrs: Record<string, string>; children: Node[]; text: string }
const local = (s: string): string => s.split(":").pop()!.toLowerCase();

function decode(s: string): string {
  return s.replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (all, ent: string) => {
    if (ent[0] === "#") { const n = ent[1]?.toLowerCase() === "x" ? parseInt(ent.slice(2), 16) : parseInt(ent.slice(1), 10); return Number.isFinite(n) && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : all; }
    return ({ amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" } as Record<string, string>)[ent.toLowerCase()] ?? all;
  });
}

function xml(text: string): Node {
  const root: Node = { name: "", attrs: {}, children: [], text: "" }, stack = [root];
  let i = 0, seenRoot = false;
  while (i < text.length) {
    if (text[i] !== "<") { const end = text.indexOf("<", i), j = end < 0 ? text.length : end, value = text.slice(i, j); if (stack.length === 1 && value.trim()) throw Error(INVALID); stack.at(-1)!.text += decode(value); i = j; continue; }
    if (text.startsWith("<!--", i)) { const e = text.indexOf("-->", i + 4); if (e < 0) throw Error(INVALID); i = e + 3; continue; }
    if (text.startsWith("<![CDATA[", i)) { const e = text.indexOf("]]>", i + 9); if (e < 0) throw Error(INVALID); stack.at(-1)!.text += text.slice(i + 9, e); i = e + 3; continue; }
    if (text.startsWith("<?", i)) { const e = text.indexOf("?>", i + 2); if (e < 0) throw Error(INVALID); i = e + 2; continue; }
    if (/^<!DOCTYPE\b/i.test(text.slice(i))) { let quote = "", depth = 0, e = i + 2; for (; e < text.length; e++) { const c = text[e]!; if (quote) { if (c === quote) quote = ""; } else if (c === '"' || c === "'") quote = c; else if (c === "[") depth++; else if (c === "]") depth--; else if (c === ">" && depth === 0) break; } if (e >= text.length || text.slice(i, e).includes("[")) throw Error(INVALID); i = e + 1; continue; }
    let e = i + 1, quote = "";
    for (; e < text.length; e++) { const c = text[e]!; if (quote) { if (c === quote) quote = ""; } else if (c === '"' || c === "'") quote = c; else if (c === ">") break; }
    if (e >= text.length) throw Error(INVALID);
    const raw = text.slice(i + 1, e).trim();
    if (raw.startsWith("!")) throw Error(INVALID);
    if (raw.startsWith("/")) { const name = raw.slice(1).trim(); if (stack.length < 2 || stack.at(-1)!.name !== local(name)) throw Error(INVALID); stack.pop(); }
    else {
      const self = raw.endsWith("/"), body = self ? raw.slice(0, -1).trim() : raw, match = /^([^\s/>]+)([\s\S]*)$/.exec(body); if (!match) throw Error(INVALID);
      if (stack.length >= 101) throw Error(INVALID);
      const attrs: Record<string, string> = {}, rest = match[2]!; const re = /([^\s=]+)\s*=\s*("([^"]*)"|'([^']*)')/g; let m: RegExpExecArray | null;
      while ((m = re.exec(rest))) attrs[local(m[1]!)] = decode(m[3] ?? m[4] ?? "");
      if (rest.replace(re, "").trim()) throw Error(INVALID);
      if (stack.length === 1) { if (seenRoot) throw Error(INVALID); seenRoot = true; }
      const node: Node = { name: local(match[1]!), attrs, children: [], text: "" }; stack.at(-1)!.children.push(node); if (!self) stack.push(node);
    }
    i = e + 1;
  }
  if (stack.length !== 1 || root.children.length !== 1) throw Error(INVALID);
  return root.children[0]!;
}
const all = (n: Node, name: string): Node[] => [ ...(n.name === name ? [n] : []), ...n.children.flatMap(c => all(c, name)) ];
const child = (n: Node, name: string): Node | undefined => n.children.find(c => c.name === name);
const content = (n: Node | undefined): string => n ? n.text + n.children.map(content).join("") : "";
function removeControls(v: string): string { return Array.from(v, c => { const n=c.codePointAt(0)!; return n<32 || (n>=127 && n<=159) ? " " : c; }).join(""); }
function cleanName(v: string): string { return Array.from(removeControls(v).replace(/\s+/g, " ").trim()).slice(0, 80).join(""); }
function cleanDesc(v: string): string { const t = removeControls(v.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim(); return Array.from(t).slice(0, 200).join(""); }
function number(v: string | undefined): number | undefined { if (v === undefined || !/^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/.test(v)) return undefined; const n = Number(v); return Number.isFinite(n) ? n : undefined; }
function point(lngText: string | undefined, latText: string | undefined, where: string): TrackPoint {
  const lng = number(lngText), lat = number(latText); if (lng === undefined || lat === undefined || lng < -180 || lng > 180 || lat < -90 || lat > 90) throw Error(`${where}: ${COORD}`); return { lng, lat };
}
function exceeds(n: number): void { if (n > MAX_TRACK_POINTS) throw Error(LIMIT); }

/** Checks whether trimmed, BOM-free content resembles XML track data. */
export function looksLikeTrackFile(text: string): boolean { return text.replace(/^\uFEFF/, "").trimStart().startsWith("<"); }

/** Parses GPX or KML without browser or filesystem XML dependencies. */
export function parseTrackFile(input: string): ParsedTrack {
  let root: Node; try { root = xml(input.replace(/^\uFEFF/, "")); } catch { throw Error(INVALID); }
  if (root.name !== "gpx" && root.name !== "kml") throw Error(ROOT_ERROR);
  const format = root.name as "gpx" | "kml";
  let lineNodes: Node[] = [], lineType: "track" | "route" = "track", lineName = "";
  let rawWaypoints: { node: Node; coord: TrackPoint; name: string; desc: string; where: string; valid: boolean }[] = [];
  if (format === "gpx") {
    const tracks = all(root, "trk"), rte = all(root, "rte")[0], chosen = tracks[0] ?? rte;
    if (chosen) { lineType = tracks.length ? "track" : "route"; lineName = cleanName(content(child(chosen, "name"))); lineNodes = tracks.length ? tracks.flatMap(t => all(t, "trkpt")) : all(chosen, "rtept"); }
    const wpts = all(root, "wpt"); exceeds(wpts.length); const ignored = lineNodes.length >= 2;
    rawWaypoints = wpts.map((n, i) => { let coord: TrackPoint; let valid = true; if (ignored) { const lng=number(n.attrs.lon), lat=number(n.attrs.lat); valid = lng !== undefined && lat !== undefined && lng >= -180 && lng <= 180 && lat >= -90 && lat <= 90; coord={lng:lng ?? 0,lat:lat ?? 0}; } else coord=point(n.attrs.lon,n.attrs.lat,`wpt ${i+1}`); return { node:n, coord, valid, name:cleanName(content(child(n,"name"))) || `Waypoint ${i+1}`, desc:cleanDesc(content(child(n,"desc"))), where:`wpt ${i+1}` }; });
  } else {
    const lineStrings = all(root, "linestring"), ls = lineStrings[0], gx = all(root, "track")[0];
    if (ls) { const pm=all(root,"placemark").find(n=>all(n,"linestring").includes(ls)); lineName=cleanName(content(child(pm ?? ls,"name"))); const coords = lineStrings.flatMap(line => content(child(line,"coordinates")).replace(/\s*,\s*/g, ",").trim().split(/\s+/).filter(Boolean)); exceeds(coords.length); lineNodes = coords.map(s => ({ name:"coord", attrs:{ value:s }, children:[], text:"" })); }
    else if (gx) { const pm=all(root,"placemark").find(n=>all(n,"track").includes(gx)); lineName=cleanName(content(child(pm ?? gx,"name"))); const coords=all(gx,"coord"); exceeds(coords.length); lineNodes=coords.map(n=>({ ...n, attrs:{...n.attrs,value:content(n)} })); }
    const placemarks=all(root,"placemark"), docName=cleanName(content(child(all(root,"document")[0] ?? root,"name")));
    const hasUsableLine=lineNodes.length>=2, candidates=placemarks.map((pm,i)=>({pm,i,p:all(pm,"point")[0]})).filter((v)=>v.p);
    exceeds(candidates.length);
    for (const {pm,i,p} of candidates) { const c=content(child(p!,"coordinates")).replace(/\s*,\s*/g, ",").trim().split(/\s+/)[0]; const tuple=c?.split(",") ?? []; let coord:TrackPoint; let valid=true; if(hasUsableLine){ const lng=number(tuple[0]), lat=number(tuple[1]); valid = lng !== undefined && lat !== undefined && lng >= -180 && lng <= 180 && lat >= -90 && lat <= 90; coord={lng:lng ?? 0,lat:lat ?? 0}; } else coord=point(tuple[0],tuple[1],`Placemark ${i+1}`); rawWaypoints.push({ node:pm, coord, valid, name:cleanName(content(child(pm,"name"))) || `Waypoint ${rawWaypoints.length+1}`, desc:cleanDesc(content(child(pm,"description"))), where:`Placemark ${i+1}` }); }
    if (!lineName) lineName=docName;
  }
  if (format === "gpx") exceeds(lineNodes.length);
  if (format === "kml") exceeds(lineNodes.length);
  const parsedLine: TrackPoint[] = [];
  // A one-point line is not selected as usable data; its coordinates must not
  // prevent valid waypoints from serving as the imported stop list.
  if (lineNodes.length >= 2 || rawWaypoints.length === 0) for (let i=0;i<lineNodes.length;i++) { const n=lineNodes[i]!, where=`${format === "gpx" ? lineType === "track" ? "trkpt" : "rtept" : "coordinate"} ${i+1}`; if (format === "gpx") parsedLine.push(point(n.attrs.lon,n.attrs.lat,where)); else { const v=n.attrs.value ?? content(n), parts=v.trim().split(/[\s,]+/); parsedLine.push(point(parts[0],parts[1],where)); } }
  const usableLine=parsedLine.length>=2;
  if (!usableLine && lineNodes.length) parsedLine.length=0;
  if (usableLine) {
    exceeds(parsedLine.length);
    // Waypoints that come with a track are read leniently (above): a bad one is dropped with a note,
    // never an error, because the track alone is a complete file. The rest are the stops (see pickStops).
    const good = rawWaypoints.filter(w => Number.isFinite(w.coord.lng) && Number.isFinite(w.coord.lat) && w.valid);
    const warnings = good.length < rawWaypoints.length ? [`Skipped ${rawWaypoints.length - good.length} waypoint(s) without a usable latitude and longitude.`] : [];
    return {format,kind:lineType,name:lineName || "Track",line:parsedLine,waypoints:good.map(w=>({name:w.name,lng:w.coord.lng,lat:w.coord.lat,desc:w.desc})),warnings};
  }
  if (!rawWaypoints.length) throw Error(EMPTY);
  exceeds(rawWaypoints.length);
  return {format,kind:"waypoints",name:lineName || "Track",line:[],waypoints:rawWaypoints.map(w=>({name:w.name,lng:w.coord.lng,lat:w.coord.lat,desc:w.desc})),warnings:[]};
}
