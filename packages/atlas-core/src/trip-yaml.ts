type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
interface Line { n: number; indent: number; body: string }
const FORBIDDEN = new Set(["__proto__", "constructor", "prototype"]);
function fail(n: number, message: string): never { throw new Error(`Trip YAML line ${n}: ${message}`); }

function commentless(s: string): string {
  let quote = "", escaped = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (quote === '"') { if (escaped) escaped = false; else if (c === "\\") escaped = true; else if (c === '"') quote = ""; }
    else if (quote === "'") { if (c === "'" && s[i + 1] === "'") i++; else if (c === "'") quote = ""; }
    else if (c === '"' || c === "'") quote = c;
    else if (c === "#" && (i === 0 || s[i - 1] === " ")) return s.slice(0, i).replace(/ +$/, "");
  }
  return s.replace(/ +$/, "");
}

function scalar(raw: string, line: number, flow = false): JsonValue {
  const s = flow ? raw.trim() : raw.trim();
  if (!s) return null;
  if (s[0] === "&" || s[0] === "*" || s[0] === "!") fail(line, "anchors, aliases and tags are not supported");
  if (s === "|" || s === ">" || s.startsWith("| ") || s.startsWith("> ")) fail(line, "block text (| or >) is not supported");
  if (s[0] === '"' || s[0] === "'") {
    const q = s[0]; let out = "", i = 1;
    while (i < s.length) {
      const c = s[i++]!;
      if (q === '"' && c === "\\") { if (i >= s.length) break; const e = s[i++]!; const simple = ({ '"': '"', "\\": "\\", n: "\n", t: "\t", "/": "/" } as Record<string, string>)[e]; if (simple !== undefined) out += simple; else if (e === "u" && /^[0-9a-fA-F]{4}/.test(s.slice(i, i + 4))) { out += String.fromCharCode(parseInt(s.slice(i, i + 4), 16)); i += 4; } else if (e === "x" && /^[0-9a-fA-F]{2}/.test(s.slice(i, i + 2))) { out += String.fromCharCode(parseInt(s.slice(i, i + 2), 16)); i += 2; } else out += `\\${e}`; }
      else if (c === q) { if (q === "'" && s[i] === "'") { out += "'"; i++; } else { if (s.slice(i).trim()) fail(line, "expected a scalar"); return out; } }
      else out += c;
    }
    fail(line, "unclosed quote");
  }
  if (s[0] === "[" || s[0] === "{") {
    if ((s[0] === "[" && !s.endsWith("]")) || (s[0] === "{" && !s.endsWith("}"))) fail(line,"a [ ] or { } list must end on the same line");
    return new Flow(s, line).parse();
  }
  if (/^(?:[&*!])/.test(s)) fail(line, "anchors, aliases and tags are not supported");
  if (s === "true") return true; if (s === "false") return false; if (s === "null" || s === "~") return null;
  if (/^[+-]?(?:(?:0|[1-9][0-9]*)(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][-+]?[0-9]+)?$/.test(s)) return Number(s);
  return s;
}

class Flow {
  private i = 0;
  private depth = 0;
  constructor(private readonly s: string, private readonly line: number) {}
  parse(): JsonValue { const v = this.value(); this.ws(); if (this.i !== this.s.length) fail(this.line, "expected a scalar"); return v; }
  private ws(): void { while (/\s/.test(this.s[this.i] ?? "")) this.i++; }
  private value(): JsonValue {
    this.ws(); const c = this.s[this.i];
    if (c === "[" || c === "{") { if (++this.depth > 100) fail(this.line, "maximum nesting depth exceeded"); try { return c === "[" ? this.sequence() : this.mapping(); } finally { this.depth--; } }
    if (c === '"' || c === "'") { const start = this.i++; let escaped = false; while (this.i < this.s.length) { const x=this.s[this.i++]!; if (c === '"' && x === "\\") { escaped = !escaped; continue; } if (x === c && !escaped) { if (c === "'" && this.s[this.i] === "'") { this.i++; continue; } return scalar(this.s.slice(start,this.i),this.line,true); } escaped=false; } fail(this.line,"unclosed quote"); }
    const start = this.i; while (this.i < this.s.length && ![",", "]", "}"].includes(this.s[this.i]!)) this.i++;
    const raw=this.s.slice(start,this.i).trim(); if (!raw) fail(this.line,"expected a scalar"); return scalar(raw,this.line,true);
  }
  private sequence(): JsonValue[] { this.i++; const a: JsonValue[]=[]; this.ws(); if(this.s[this.i]==="]"){this.i++;return a;} while(true){a.push(this.value());this.ws();const c=this.s[this.i++];if(c==="]")return a;if(c!==",")fail(this.line,"expected a scalar");this.ws();if(this.s[this.i]==="]"){this.i++;return a;}} }
  private mapping(): { [key:string]: JsonValue } { this.i++; const o: { [key:string]: JsonValue }={};this.ws();if(this.s[this.i]==="}"){this.i++;return o;}while(true){this.ws();const start=this.i;while(this.i<this.s.length&&!/[,:}]/.test(this.s[this.i]!))this.i++;const key=this.s.slice(start,this.i).trim();if(this.s[this.i++]!==":"||!key)fail(this.line,"expected a scalar");const decoded=scalar(key,this.line,true);if(typeof decoded!=="string")fail(this.line,"expected a scalar");setKey(o,key,decoded,this.line);const v=this.value();o[decoded]=v;this.ws();const c=this.s[this.i++];if(c==="}")return o;if(c!==",")fail(this.line,"expected a scalar");this.ws();if(this.s[this.i]==="}"){this.i++;return o;}} }
}
function setKey(o: { [key: string]: JsonValue }, key: string, _v: JsonValue, line: number): void {
  const k = key.startsWith('"') || key.startsWith("'") ? scalar(key,line) : key;
  if (typeof k !== "string") fail(line,"expected a scalar");
  if (FORBIDDEN.has(k)) fail(line,`key "${k}" is not allowed`);
  if (Object.hasOwn(o,k)) fail(line,`duplicate key "${k}"`);
}
function keyValue(s: string, line=1): [string,string] | undefined {
  let q="", esc=false;
  for(let i=0;i<s.length;i++){const c=s[i]!;if(q==='"'){if(esc)esc=false;else if(c==='\\')esc=true;else if(c==='"')q="";}else if(q==="'"){if(c==="'"&&s[i+1]==="'")i++;else if(c==="'")q="";}else if(c==='"'||c==="'")q=c;else if(c===":"&&(s[i+1]===" "||s[i+1]===undefined)){const k=s.slice(0,i).trim();if(!(/^[A-Za-z0-9_-]+$/.test(k)||((k.startsWith('"')&&k.endsWith('"'))||(k.startsWith("'")&&k.endsWith("'")))))return undefined;const decoded=(k.startsWith('"')||k.startsWith("'"))?scalar(k,line):k;if(typeof decoded!=="string")fail(line,"expected a scalar");return[decoded,s.slice(i+1).trimStart()];}}
  return undefined;
}

/** Reads the trip file's deliberately small YAML subset into plain values. */
export function readTripYaml(text: string): unknown {
  const lines: Line[]=[];
  text.replace(/^\uFEFF/,"").split(/\r\n|\r|\n/).forEach((raw,i)=>{let s=raw;const indentText=/^[ \t]*/.exec(s)![0]!;if(indentText.includes("\t"))fail(i+1,"tabs are not allowed for indentation");s=commentless(s.slice(indentText.length));if(!s.trim())return;if(lines.length===0&&s.trim()==="---")return;lines.push({n:i+1,indent:indentText.length,body:s});});
  if(!lines.length)return null;
  if(lines.length===1&&(lines[0]!.body.startsWith("[")||lines[0]!.body.startsWith("{")))return scalar(lines[0]!.body,lines[0]!.n);
  let pos=0;
  const parseBlock=(indent:number, depth=1):JsonValue=>{
    if(depth>100) fail(lines[pos]!.n,"maximum nesting depth exceeded");
    const first=lines[pos]!; if(first.indent!==indent)fail(first.n,"unexpected indentation");
    if(first.body.startsWith("- ")||first.body==="-"){
      const arr:JsonValue[]=[];
      while(pos<lines.length&&lines[pos]!.indent===indent&&(lines[pos]!.body.startsWith("- ")||lines[pos]!.body==="-")){
        const ln=lines[pos++]!, body=ln.body.slice(1).trimStart(); const kv=keyValue(body,ln.n);
        if(kv){const obj:{[key:string]:JsonValue}={};setKey(obj,kv[0],null,ln.n);obj[kv[0]]=kv[1]?scalar(kv[1],ln.n):null;
          while(pos<lines.length&&lines[pos]!.indent>indent){const next=lines[pos]!;if(next.indent<indent+2)fail(next.n,"unexpected indentation");if(next.indent===indent+1)fail(next.n,"unexpected indentation");const pair=keyValue(next.body,next.n);if(!pair)fail(next.n,'expected "key: value" or "- item"');pos++;setKey(obj,pair[0],null,next.n);obj[pair[0]]=pair[1]?scalar(pair[1],next.n):null;if(pos<lines.length&&lines[pos]!.indent>next.indent){if(pair[1])fail(lines[pos]!.n,"unexpected indentation");obj[pair[0]]=parseBlock(lines[pos]!.indent,depth+1);}}
          arr.push(obj);
        }else if(body)arr.push(scalar(body,ln.n));else if(pos<lines.length&&lines[pos]!.indent>indent)arr.push(parseBlock(lines[pos]!.indent,depth+1));else arr.push(null);
        if(pos<lines.length&&lines[pos]!.indent>indent&&!(kv))fail(lines[pos]!.n,"unexpected indentation");
      }
      return arr;
    }
    const obj:{[key:string]:JsonValue}={};
    while(pos<lines.length&&lines[pos]!.indent===indent){const ln=lines[pos]!,pair=keyValue(ln.body,ln.n);if(!pair)fail(ln.n,'expected "key: value" or "- item"');pos++;setKey(obj,pair[0],null,ln.n);obj[pair[0]]=pair[1]?scalar(pair[1],ln.n):null;if(!pair[1]&&pos<lines.length&&lines[pos]!.indent===indent&&lines[pos]!.body.startsWith("- "))obj[pair[0]]=parseBlock(indent,depth+1);else if(pos<lines.length&&lines[pos]!.indent>indent){const child=lines[pos]!;if(pair[1])fail(child.n,"unexpected indentation");obj[pair[0]]=parseBlock(child.indent,depth+1);}}
    return obj;
  };
  if(lines[0]!.indent!==0)fail(lines[0]!.n,"unexpected indentation");const result=parseBlock(0);if(pos<lines.length)fail(lines[pos]!.n,"unexpected indentation");return result;
}
