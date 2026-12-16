/**
 * Motor de lógica proposicional.
 * Parser, evaluador y tablas de verdad para fórmulas con a, b y c.
 */

export const VARS = ['a', 'b', 'c'];

export class LogicError extends Error {
  constructor(message, position = null) {
    super(message);
    this.name = 'LogicError';
    this.position = position;
  }
}

/* ------------------------------------------------------------------ */
/* Tokenizador                                                         */
/* ------------------------------------------------------------------ */

export function tokenize(source) {
  const input = String(source ?? '').replace(/^[\s⊢∴]+/, '');
  const tokens = [];
  let i = 0;

  while (i < input.length) {
    const ch = input[i];

    if (/\s/.test(ch)) { i += 1; continue; }
    if (ch === '(' || ch === '[' || ch === '{') { tokens.push({ type: 'lparen', pos: i }); i += 1; continue; }
    if (ch === ')' || ch === ']' || ch === '}') { tokens.push({ type: 'rparen', pos: i }); i += 1; continue; }
    if (ch === '¬' || ch === '~' || ch === '!') { tokens.push({ type: 'not', pos: i }); i += 1; continue; }

    if (ch === '∧' || ch === '&' || ch === '·' || ch === '^') {
      if (ch === '&' && input[i + 1] === '&') i += 1;
      tokens.push({ type: 'and', pos: i });
      i += 1;
      continue;
    }

    if (ch === '∨' || ch === '|') {
      if (ch === '|' && input[i + 1] === '|') i += 1;
      tokens.push({ type: 'or', pos: i });
      i += 1;
      continue;
    }

    if (ch === '→' || ch === '⊃' || ch === '⇒') { tokens.push({ type: 'imp', pos: i }); i += 1; continue; }
    if (ch === '↔' || ch === '≡' || ch === '⇔') { tokens.push({ type: 'iff', pos: i }); i += 1; continue; }
    if (ch === '⊥') { tokens.push({ type: 'false', pos: i }); i += 1; continue; }
    if (ch === '⊤') { tokens.push({ type: 'true', pos: i }); i += 1; continue; }

    if (input.startsWith('<->', i) || input.startsWith('<=>', i)) { tokens.push({ type: 'iff', pos: i }); i += 3; continue; }
    if (input.startsWith('->', i) || input.startsWith('=>', i)) { tokens.push({ type: 'imp', pos: i }); i += 2; continue; }
    if (input.startsWith('/\\', i)) { tokens.push({ type: 'and', pos: i }); i += 2; continue; }
    if (input.startsWith('\\/', i)) { tokens.push({ type: 'or', pos: i }); i += 2; continue; }

    if (/[a-zA-Z]/.test(ch)) {
      let j = i;
      while (j < input.length && /[a-zA-Z]/.test(input[j])) j += 1;
      const word = input.slice(i, j);
      const lower = word.toLowerCase();

      if (lower === 'no') tokens.push({ type: 'not', pos: i });
      else if (lower === 'y') tokens.push({ type: 'and', pos: i });
      else if (lower === 'o' || lower === 'v') tokens.push({ type: 'or', pos: i });
      else if (word.length === 1) tokens.push({ type: 'var', name: lower, pos: i });
      else throw new LogicError(`«${word}» no es una variable válida. Usa solo a, b y c.`, i);

      i = j;
      continue;
    }

    if (ch === '.' || ch === ',' || ch === ';' || ch === ':') { i += 1; continue; }

    throw new LogicError(`Símbolo no reconocido: «${ch}».`, i);
  }

  return tokens;
}

/* ------------------------------------------------------------------ */
/* Parser                                                              */
/* ------------------------------------------------------------------ */

class Parser {
  constructor(tokens) {
    this.tokens = tokens;
    this.i = 0;
  }

  peek() { return this.tokens[this.i]; }

  match(type) {
    if (this.peek()?.type === type) {
      const token = this.tokens[this.i];
      this.i += 1;
      return token;
    }
    return null;
  }

  expect(type, message) {
    const token = this.match(type);
    if (!token) {
      const pos = this.peek()?.pos ?? 'el final';
      throw new LogicError(message || `Se esperaba «${type}» y no se encontró.`, pos);
    }
    return token;
  }

  parse() {
    if (!this.tokens.length) throw new LogicError('La fórmula está vacía.', 0);
    const ast = this.parseIff();
    if (this.i < this.tokens.length) {
      const token = this.peek();
      throw new LogicError('Hay un símbolo inesperado al final de la fórmula.', token.pos);
    }
    return ast;
  }

  parseIff() {
    let node = this.parseImp();
    while (this.match('iff')) node = { type: 'iff', a: node, b: this.parseImp() };
    return node;
  }

  parseImp() {
    const left = this.parseOr();
    if (this.match('imp')) return { type: 'imp', a: left, b: this.parseImp() };
    return left;
  }

  parseOr() {
    let node = this.parseAnd();
    while (this.match('or')) node = { type: 'or', a: node, b: this.parseAnd() };
    return node;
  }

  parseAnd() {
    let node = this.parseNot();
    while (this.match('and')) node = { type: 'and', a: node, b: this.parseNot() };
    return node;
  }

  parseNot() {
    if (this.match('not')) return { type: 'not', a: this.parseNot() };
    return this.parsePrimary();
  }

  parsePrimary() {
    if (this.match('lparen')) {
      const node = this.parseIff();
      this.expect('rparen', 'Falta cerrar un paréntesis.');
      return node;
    }

    const variable = this.match('var');
    if (variable) return { type: 'var', name: variable.name };

    if (this.match('false')) return { type: 'false' };
    if (this.match('true')) return { type: 'true' };

    const token = this.peek();
    if (!token) throw new LogicError('La fórmula está incompleta.', 'el final');
    throw new LogicError('Se esperaba una proposición o «(» en este punto.', token.pos);
  }
}

export function parseFormula(source) {
  return new Parser(tokenize(source)).parse();
}

export function tryParseFormula(source) {
  try {
    return { ok: true, ast: parseFormula(source), error: null };
  } catch (error) {
    return { ok: false, ast: null, error: error instanceof LogicError ? error.message : String(error) };
  }
}

/* ------------------------------------------------------------------ */
/* Utilidades                                                          */
/* ------------------------------------------------------------------ */

export function varsOf(ast, out = new Set()) {
  if (!ast) return out;
  if (ast.type === 'var') out.add(ast.name);
  else if (ast.type === 'not') varsOf(ast.a, out);
  else { varsOf(ast.a, out); varsOf(ast.b, out); }
  return out;
}

const PREC = { iff: 1, imp: 2, or: 3, and: 4, not: 5, var: 6 };
const SYM = { and: '∧', or: '∨', imp: '→', iff: '↔' };

export function astToString(ast) {
  return formatNode(ast, 0, true);
}

function formatNode(node, parentPrec, isRight) {
  if (!node) return '';

  if (node.type === 'var') return node.name;
  if (node.type === 'false') return '⊥';
  if (node.type === 'true') return '⊤';

  if (node.type === 'not') {
    return `¬${formatNode(node.a, PREC.not, true)}`;
  }

  const prec = PREC[node.type];
  const left = node.type === 'imp'
    ? formatNode(node.a, PREC.not, false)
    : formatNode(node.a, prec, false);
  const right = formatNode(node.b, prec, true);
  const text = `${left} ${SYM[node.type]} ${right}`;

  if (prec < parentPrec) return `(${text})`;
  if (prec === parentPrec && !isRight && (node.type === 'imp' || node.type === 'iff')) return `(${text})`;
  return text;
}

export function buildConjunction(asts) {
  if (!asts.length) return null;
  return asts.slice(1).reduce((acc, ast) => ({ type: 'and', a: acc, b: ast }), asts[0]);
}

export function buildConditional(premises, conclusion) {
  const conjunction = buildConjunction(premises);
  return conjunction ? { type: 'imp', a: conjunction, b: conclusion } : conclusion;
}

/* ------------------------------------------------------------------ */
/* Evaluación y tablas                                                 */
/* ------------------------------------------------------------------ */

export function evaluate(ast, env) {
  switch (ast.type) {
    case 'var': return env[ast.name] ? 1 : 0;
    case 'not': return evaluate(ast.a, env) ? 0 : 1;
    case 'and': return evaluate(ast.a, env) && evaluate(ast.b, env) ? 1 : 0;
    case 'or': return evaluate(ast.a, env) || evaluate(ast.b, env) ? 1 : 0;
    case 'imp': return !evaluate(ast.a, env) || evaluate(ast.b, env) ? 1 : 0;
    case 'iff': return evaluate(ast.a, env) === evaluate(ast.b, env) ? 1 : 0;
    case 'false': return 0;
    case 'true': return 1;
    default: throw new LogicError('Fórmula desconocida.');
  }
}

export function truthAssignments(vars) {
  const sorted = [...vars].sort();
  const rows = [];
  const total = 2 ** sorted.length;

  for (let i = 0; i < total; i += 1) {
    const bits = i.toString(2).padStart(sorted.length, '0').split('').map(Number);
    const env = {};
    sorted.forEach((variable, index) => { env[variable] = bits[index] === 1; });
    rows.push({ bits, env });
  }

  return rows;
}

export function areEquivalent(astA, astB) {
  const vars = [...new Set([...varsOf(astA), ...varsOf(astB)])];
  for (const row of truthAssignments(vars)) {
    if (evaluate(astA, row.env) !== evaluate(astB, row.env)) {
      return { equivalent: false, counterexample: row };
    }
  }
  return { equivalent: true, counterexample: null };
}

export function entails(premises, conclusion) {
  const vars = [...new Set([
    ...premises.flatMap((premise) => [...varsOf(premise)]),
    ...varsOf(conclusion),
  ])];

  for (const row of truthAssignments(vars)) {
    const allPremises = premises.every((premise) => evaluate(premise, row.env) === 1);
    if (allPremises && evaluate(conclusion, row.env) === 0) {
      return { entails: false, counterexample: row };
    }
  }

  return { entails: true, counterexample: null };
}

export function classify(ast) {
  const rows = truthAssignments([...varsOf(ast)]);
  let ones = 0;
  let zeros = 0;

  for (const row of rows) {
    if (evaluate(ast, row.env) === 1) ones += 1;
    else zeros += 1;
  }

  if (ones === rows.length) return 'tautologia';
  if (zeros === rows.length) return 'contradiccion';
  return 'contingencia';
}

export function formatAssignment(env, vars = Object.keys(env).sort()) {
  if (!vars.length) return '—';
  return vars.map((variable) => `${variable}=${env[variable] ? 1 : 0}`).join(', ');
}

export function round2(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, Number(value) || 0));
}
