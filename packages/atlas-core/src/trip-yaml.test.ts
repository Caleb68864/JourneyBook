import { describe, expect, it } from "vitest";
import { readTripYaml } from "./trip-yaml.js";

describe("readTripYaml", () => {
  it("T01: reads the README worked examples", () => {
    expect(JSON.stringify(readTripYaml("kids: { challenges: true, levels: [1, 2, 3] }"))).toBe('{"kids":{"challenges":true,"levels":[1,2,3]}}');
    expect(JSON.stringify(readTripYaml("route: [Fullerton NE, Palmer NE]"))).toBe('{"route":["Fullerton NE","Palmer NE"]}');
    expect(JSON.stringify(readTripYaml("addresses:\n  - label: 100 Example Rd, Testville\n    near: Palmer NE\n    lat: 41.2"))).toBe('{"addresses":[{"label":"100 Example Rd, Testville","near":"Palmer NE","lat":41.2}]}');
  });
  it("T02: reads the three stop fixture shape", () => {
    const v=readTripYaml(`# Three-stop test trip: public towns, approximate coordinates, one invented address.\ntitle: Three Stop Test\ntier: 2\nroute: [Grand Island NE, Aurora NE, Hampton NE]\nplaces:\n  - { name: Grand Island NE, kind: city, lat: 40.9250, lon: -98.3420 }\n  - { name: Aurora NE, lat: 40.8672, lon: -98.0045 }\n  - { name: Hampton NE, lat: 40.8806, lon: -97.8878 }\nlegs:\n  - { from: Grand Island NE, to: Aurora NE, roads: [US-34] }\n  - from: Aurora NE\n    to: Hampton NE\n    roads: [NE-14, I-80]\n    via:\n      - { label: I-80 exit 332, lat: 40.8025, lon: -98.0040 }\n      - { label: I-80 exit 338, lat: 40.8020, lon: -97.8890 }\naddresses:\n  - label: 100 Example Rd, Testville\n    near: Hampton NE\n    lat: 40.8400\n    lon: -97.8600\n    note: Invented test address\nkids: { challenges: true }`);
    const x=v as {route:string[];places:{kind?:string;lat?:number;lon?:number}[];legs:{via:{label:string;lat:number;lon:number}[]}[];addresses:{label:string}[];kids:{challenges:boolean}};
    expect(x.route).toEqual(["Grand Island NE","Aurora NE","Hampton NE"]);expect(x.route.every((name)=>typeof name==="string")).toBe(true);expect(x.places).toHaveLength(3);expect(x.places[0]!.kind).toBe("city");expect(x.places[0]!.lat).toBe(40.925);expect(x.places[0]!.lon).toBe(-98.342);expect(x.legs[1]!.via[0]).toEqual({label:"I-80 exit 332",lat:40.8025,lon:-98.004});expect(x.addresses[0]!.label).toBe("100 Example Rd, Testville");expect(x.kids.challenges).toBe(true);
  });
  it("T03: reads the owner shape fixture", () => {
    const v=readTripYaml(`# Same shape as a real private trip file; every value here is public or invented.\ntitle: Owner Shape Test\nroute: [Fullerton NE, Palmer NE, Grand Island NE, Palmer NE]\nlegs:\n  - { from: Fullerton NE, to: Palmer NE, roads: [NE-22] }\n  - { from: Palmer NE, to: Grand Island NE, roads: [NE-11, US-281], via: [Example Corner] }\n  - { from: Grand Island NE, to: Palmer NE, roads: [US-281] }\naddresses:\n  - label: 100 Example Rd, Testville\n    near: Palmer NE\n    lat: 41.2000\n    lon: -98.2000\n    note: Census matched it as "100 EXAMPLE RD"\nkids: { challenges: true, levels: [1, 2, 3] }\npaper: letter`);
    const x=v as {addresses:{note:string}[];legs:{via:string[]}[];kids:{levels:number[]};paper:string};expect(x.addresses[0]!.note).toBe('Census matched it as "100 EXAMPLE RD"');expect(x.legs[1]!.via).toEqual(["Example Corner"]);expect(x.kids.levels).toEqual([1,2,3]);expect(x.paper).toBe("letter");
  });
  it.each([["40",40],["-97.9692",-97.9692],["1e3",1000],["1-100000","1-100000"],["NE-22","NE-22"],["true",true],["false",false],["null",null],["~",null],[`"40"`,"40"],[`'it''s'`,"it's"],[`"a\\"b"`,`a"b`],["0123","0123"]] as const)("T04: types scalar %s",(text,value)=>expect((readTripYaml(`v: ${text}`) as {v:unknown}).v).toBe(value));
  it("T05: strips comments and document start",()=>{expect(readTripYaml('---\n# full\n\na: 1 # note\nb: x#y\nc: "x # y"')).toEqual({a:1,b:"x#y",c:"x # y"});});
  it("T06: supports both sequence indent styles and nested via",()=>{expect(readTripYaml("a:\n- x\n- y\nb:\n  - x\n  - y\nc:\n  - from: A\n    via:\n      - B")).toEqual({a:["x","y"],b:["x","y"],c:[{from:"A",via:["B"]}]});});
  it("T07: parses nested flow collections",()=>expect(JSON.stringify(readTripYaml("k: { a: [1, { b: c }], d: [] , e: {} }"))).toBe('{"k":{"a":[1,{"b":"c"}],"d":[],"e":{}}}'));
  it.each([["a: &x 1",1,"anchors, aliases and tags are not supported"],["a: *x",1,"anchors, aliases and tags are not supported"],["a: !tag 1",1,"anchors, aliases and tags are not supported"],["a: |",1,"block text (| or >) is not supported"],["a: >",1,"block text (| or >) is not supported"],["a: [1, 2",1,"a [ ] or { } list must end on the same line"],[`a: "x`,1,"unclosed quote"],["a: 1\na: 2",2,'duplicate key "a"'],["a: 1\n  b: 2",2,"unexpected indentation"],["just text",1,'expected "key: value" or "- item"'],["a:\n\t- x",2,"tabs are not allowed for indentation"]] as const)("T08: reports line %i for %s",(input,line,problem)=>{let error:unknown;try{readTripYaml(input);}catch(e){error=e;}expect(error).toBeInstanceOf(Error);expect((error as Error).message).toBe(`Trip YAML line ${line}: ${problem}`);});
  it.each(["__proto__","constructor","prototype"] as const)("T09: rejects dangerous key %s",key=>{let error:unknown;try{readTripYaml(`${key}: 1`);}catch(e){error=e;}expect(error).toBeInstanceOf(Error);expect((error as Error).message).toBe(`Trip YAML line 1: key "${key}" is not allowed`);});
  it("T09: refuses prototype keys in flow mappings",()=>{let error:unknown;try{readTripYaml("{ __proto__: { polluted: 1 } }");}catch(e){error=e;}expect(error).toBeInstanceOf(Error);expect((error as Error).message).toBe('Trip YAML line 1: key "__proto__" is not allowed');expect(({} as {polluted?:number}).polluted).toBeUndefined();});
  it("T10: treats CRLF and BOM input like plain LF",()=>{const plain="a: [1, 2]\nb: x";expect(readTripYaml(`\uFEFF${plain.replaceAll("\n","\r\n")}`)).toEqual(readTripYaml(plain));});
  it("T11: handles empty input and top level sequences",()=>{expect(readTripYaml("")).toBeNull();expect(readTripYaml("# only\n\n")).toBeNull();expect(readTripYaml("- a")).toEqual(["a"]);});
});

describe("readTripYaml gap regressions", () => {
  it("T50: parses signed decimal numbers", () => expect(readTripYaml("lat: +40.5")).toEqual({ lat: 40.5 }));
  it("T51: parses decimals without an integer or fractional digit", () => {
    expect(readTripYaml("a: .5\nb: 1.")).toEqual({ a: 0.5, b: 1 });
    for (const value of ["1e", "--1", "."]) expect(readTripYaml(`x: ${value}`)).toEqual({ x: value });
  });
  it("T52: decodes Unicode, hex, and slash double quoted escapes", () => {
    expect(readTripYaml(String.raw`a: "\u00e9"` + "\nb: " + String.raw`"\x2f"` + "\nc: " + String.raw`"\/"`)).toEqual({ a: "é", b: "/", c: "/" });
  });
  it("T53: accepts quoted mapping keys and rejects dangerous quoted keys", () => {
    expect(readTripYaml('"a b": 1\n\'c d\': 2')).toEqual({ "a b": 1, "c d": 2 });
    expect(() => readTripYaml('"__proto__": 1')).toThrow('Trip YAML line 1: key "__proto__" is not allowed');
    expect(() => readTripYaml('"a b": 1\n\'a b\': 2')).toThrow('duplicate key "a b"');
  });
  it("T54: parses CR-only line endings", () => expect(readTripYaml("a: 1\rb: 2")).toEqual({ a: 1, b: 2 }));
  it("T55: rejects deeply nested flow input with a parser error", () => {
    let error: unknown;
    try { readTripYaml(`a: ${"[".repeat(100000)}${"]".repeat(100000)}`); } catch (e) { error = e; }
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(RangeError);
  });
  it("T56: rejects deeply nested block input with a parser error", () => {
    const input = Array.from({ length: 20000 }, (_, i) => `${" ".repeat(i * 2)}k${i}:`).join("\n");
    let error: unknown;
    try { readTripYaml(input); } catch (e) { error = e; }
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(RangeError);
  });
  it("T57: a quoted key is unquoted once", () => {
    expect(readTripYaml("'\"a\"': 1")).toEqual({ '"a"': 1 });
    expect(() => readTripYaml("'\"a\"': 1\n'\"a\"': 2")).toThrow(/duplicate key/);
    expect(readTripYaml("{'\"a\"': 1}")).toEqual({ '"a"': 1 });
  });
});
