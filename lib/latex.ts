/**
 * Dependency-free LaTeX -> Unicode for model replies: turns `$\text{CO}_2$` into "CO₂", `x^2` into "x²",
 * `\rightarrow` into "→", `\frac{a}{b}` into "a/b", Greek letters, and so on. Handles the inline/chemistry/
 * algebra math a tutor writes; anything exotic is left readable rather than broken.
 */
const SUB: Record<string, string> = { "0": "₀", "1": "₁", "2": "₂", "3": "₃", "4": "₄", "5": "₅", "6": "₆", "7": "₇", "8": "₈", "9": "₉", "+": "₊", "-": "₋", "=": "₌", "(": "₍", ")": "₎", a: "ₐ", e: "ₑ", h: "ₕ", i: "ᵢ", j: "ⱼ", k: "ₖ", l: "ₗ", m: "ₘ", n: "ₙ", o: "ₒ", p: "ₚ", r: "ᵣ", s: "ₛ", t: "ₜ", u: "ᵤ", v: "ᵥ", x: "ₓ" };
const SUP: Record<string, string> = { "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹", "+": "⁺", "-": "⁻", "=": "⁼", "(": "⁽", ")": "⁾", n: "ⁿ", i: "ⁱ", x: "ˣ", y: "ʸ", a: "ᵃ", b: "ᵇ", c: "ᶜ", d: "ᵈ", e: "ᵉ", k: "ᵏ", m: "ᵐ", t: "ᵗ" };

const SYMBOLS: Record<string, string> = {
  rightarrow: "→", to: "→", longrightarrow: "⟶", leftarrow: "←", leftrightarrow: "↔", rightleftharpoons: "⇌", Rightarrow: "⇒", Leftarrow: "⇐", Leftrightarrow: "⇔", implies: "⇒",
  uparrow: "↑", downarrow: "↓", times: "×", cdot: "·", div: "÷", pm: "±", mp: "∓", leq: "≤", le: "≤", geq: "≥", ge: "≥", neq: "≠", ne: "≠", approx: "≈", equiv: "≡", sim: "∼", propto: "∝",
  infty: "∞", partial: "∂", nabla: "∇", sum: "∑", prod: "∏", int: "∫", sqrt: "√", degree: "°", circ: "°", ldots: "…", dots: "…", cdots: "⋯", in: "∈", subset: "⊂", cup: "∪", cap: "∩", forall: "∀", exists: "∃", therefore: "∴",
  alpha: "α", beta: "β", gamma: "γ", delta: "δ", epsilon: "ε", varepsilon: "ε", zeta: "ζ", eta: "η", theta: "θ", lambda: "λ", mu: "μ", nu: "ν", xi: "ξ", pi: "π", rho: "ρ", sigma: "σ", tau: "τ", phi: "φ", varphi: "φ", chi: "χ", psi: "ψ", omega: "ω",
  Gamma: "Γ", Delta: "Δ", Theta: "Θ", Lambda: "Λ", Xi: "Ξ", Pi: "Π", Sigma: "Σ", Phi: "Φ", Psi: "Ψ", Omega: "Ω",
};

const GREEK = /^(?:alpha|beta|gamma|delta|epsilon|varepsilon|zeta|eta|theta|lambda|mu|nu|xi|pi|rho|sigma|tau|phi|varphi|chi|psi|omega|Gamma|Delta|Theta|Lambda|Xi|Pi|Sigma|Phi|Psi|Omega)$/;
const mapAll = (s: string, table: Record<string, string>) => {
  let out = "";
  for (const ch of s.replace(/\s+/g, "")) {
    if (!(ch in table)) return null;
    out += table[ch];
  }
  return out;
};

const unwrap = /\\(?:text|textbf|textit|mathrm|mathbf|mathit|mathsf|boldsymbol|operatorname|ce)\{([^{}]*)\}/g;

/** Converts the body of one math expression (no delimiters). */
export function mathToText(src: string): string {
  let s = src;
  for (let i = 0; i < 3; i++) s = s.replace(unwrap, "$1");
  for (let i = 0; i < 3; i++) s = s.replace(/\\[dt]?frac\{([^{}]*)\}\{([^{}]*)\}/g, (_, a, b) => `${/^[\w.]+$/.test(a) ? a : `(${a})`}/${/^[\w.]+$/.test(b) ? b : `(${b})`}`);
  s = s.replace(/\\sqrt\{([^{}]*)\}/g, (_, a) => (/^[\w.]+$/.test(a) ? `√${a}` : `√(${a})`));
  s = s.replace(/\^\s*\{?\\circ\}?/g, "°");
  s = s.replace(/\\(?:left|right|big|Big)\b\s*/g, "").replace(/\\[,;:! ]|\\q?quad\b/g, " ");
  s = s.replace(/\\x(right|left)arrow\{([^{}]*)\}/g, (_, dir, label) => `${dir === "right" ? "—" : "←—"}${label.trim()}${dir === "right" ? "→" : ""}`);
  s = s.replace(/\\([A-Za-z]+) ?/g, (m, name) => (name in SYMBOLS ? (GREEK.test(name) ? SYMBOLS[name] : SYMBOLS[name] + (m.endsWith(" ") ? " " : "")) : m));
  // Subscripts / superscripts: use Unicode when every character has one, else a readable fallback.
  s = s.replace(/([_^])(?:\{([^{}]*)\}|(.))/g, (_, op, grouped, single) => {
    const body: string = grouped ?? single;
    const mapped = mapAll(body, op === "_" ? SUB : SUP);
    if (mapped) return mapped;
    return op === "^" ? `^${grouped !== undefined ? `(${body})` : body}` : grouped !== undefined ? `\\_(${body})` : `\\_${body}`;
  });
  return s.replace(/[{}]/g, "").replace(/\s{2,}/g, " ").trim();
}

/** A `$...$` span only counts as math if it contains LaTeX-looking syntax (so "$5 and $10" is left alone). */
const looksLikeMath = (m: string) => /[\\^_{}]/.test(m);

/** Replaces every math span in a Markdown string with plain Unicode text. */
export function renderMath(text: string): string {
  return text
    .replace(/\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]/g, (_, a, b) => `\n\n${mathToText((a ?? b).trim())}\n\n`)
    .replace(/\\\(([\s\S]+?)\\\)/g, (_, m) => mathToText(m))
    .replace(/\$([^$\n]+?)\$/g, (whole, m) => (looksLikeMath(m) ? mathToText(m) : whole));
}
