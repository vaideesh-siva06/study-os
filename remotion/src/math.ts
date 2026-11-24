/** Tiny safe expression evaluator for graph scenes (no eval). Supports + - * / ^ ( ), x, pi, e, implicit multiplication (2x) and common functions. */
const FUNCS: Record<string, (v: number) => number> = {
  sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan,
  sqrt: Math.sqrt, abs: Math.abs, ln: Math.log, log: Math.log10, exp: Math.exp, floor: Math.floor, ceil: Math.ceil,
};
const CONSTS: Record<string, number> = { pi: Math.PI, e: Math.E };

type Tok = { t: "num"; v: number } | { t: "id"; v: string } | { t: "op"; v: string };

function tokenize(src: string): Tok[] {
  const s = src.toLowerCase().replace(/π/g, "pi").replace(/×/g, "*").replace(/÷/g, "/").replace(/−/g, "-").replace(/²/g, "^2").replace(/³/g, "^3").replace(/\*\*/g, "^").replace(/\s+/g, "");
  const out: Tok[] = [];
  for (let i = 0; i < s.length; ) {
    const m = /^(\d+\.?\d*|\.\d+)/.exec(s.slice(i));
    if (m) { out.push({ t: "num", v: parseFloat(m[1]) }); i += m[1].length; continue; }
    const id = /^[a-z]+/.exec(s.slice(i));
    if (id) { out.push({ t: "id", v: id[0] }); i += id[0].length; continue; }
    if ("+-*/^()".includes(s[i])) { out.push({ t: "op", v: s[i] }); i++; continue; }
    throw new Error(`Unexpected character '${s[i]}'`);
  }
  return out;
}

export function compile(src: string): (x: number) => number {
  const toks = tokenize(src);
  let p = 0;
  const peek = () => toks[p];
  const isOp = (v: string) => peek()?.t === "op" && peek()!.v === v;

  // Grammar: expr = term (+|- term)* ; term = unary ((*|/)? unary)* ; unary = -unary | power ; power = atom (^ unary)?
  const expr = (): ((x: number) => number) => {
    let l = term();
    while (isOp("+") || isOp("-")) {
      const op = toks[p++].v, r = term(), a = l;
      l = op === "+" ? (x) => a(x) + r(x) : (x) => a(x) - r(x);
    }
    return l;
  };
  const term = (): ((x: number) => number) => {
    let l = unary();
    for (;;) {
      const t = peek();
      if (isOp("*") || isOp("/")) {
        const op = toks[p++].v, r = unary(), a = l;
        l = op === "*" ? (x) => a(x) * r(x) : (x) => a(x) / r(x);
      } else if (t && (t.t === "num" || t.t === "id" || (t.t === "op" && t.v === "("))) {
        const r = unary(), a = l; // implicit multiplication: 2x, 3(x+1), x sin(x)
        l = (x) => a(x) * r(x);
      } else return l;
    }
  };
  const unary = (): ((x: number) => number) => {
    if (isOp("-")) { p++; const a = unary(); return (x) => -a(x); }
    if (isOp("+")) { p++; return unary(); }
    return power();
  };
  const power = (): ((x: number) => number) => {
    const base = atom();
    if (isOp("^")) { p++; const e = unary(); return (x) => Math.pow(base(x), e(x)); }
    return base;
  };
  const atom = (): ((x: number) => number) => {
    const t = toks[p++];
    if (!t) throw new Error("Unexpected end of expression");
    if (t.t === "num") return () => t.v;
    if (t.t === "op" && t.v === "(") {
      const e = expr();
      if (!isOp(")")) throw new Error("Missing )");
      p++;
      return e;
    }
    if (t.t === "id") {
      if (t.v === "x") return (x) => x;
      if (t.v in CONSTS) return () => CONSTS[t.v];
      if (t.v in FUNCS) {
        const f = FUNCS[t.v];
        const arg = isOp("(") ? atom() : power();
        return (x) => f(arg(x));
      }
      throw new Error(`Unknown name '${t.v}'`);
    }
    throw new Error(`Unexpected '${t.v}'`);
  };

  const f = expr();
  if (p < toks.length) throw new Error(`Unexpected '${(toks[p] as { v: string | number }).v}'`);
  return f;
}
