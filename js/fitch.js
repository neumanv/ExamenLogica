/** Apartado 2: editor de deducción natural estilo Fitch y corrección local. */

import {
  parseFormula,
  tryParseFormula,
  astToString,
  areEquivalent,
  entails,
  evaluate,
  formatAssignment,
  round2,
  clamp,
} from './logic.js';
import { $, esc, uid, scoreTone, formatScore } from './dom.js';

const FITCH_RULES = [
  'Premisa adicional',
  'Repetición',
  'I→',
  'E→',
  'I¬',
  'E¬',
  'I∧',
  'E∧',
  'I∨',
  'E∨',
  'I↔',
  'E↔',
  'Modus Tollens',
  'Transitiva condicional',
  'Silogismo Hipotético',
  'Silogismo Disyuntivo',
  'Dilema Constructivo',
  'De Morgan',
  'Doble Negación',
  'Reducción al absurdo',
  'Ex falso quodlibet',
  'Teorema',
];

let ctx = null;
let bound = false;
let rootEl = null;

export function createAnswers() {
  return {
    steps: [{ id: uid(), level: 0, formula: '', rule: '', refs: '' }],
  };
}

export function normalizeAnswers(raw) {
  const base = createAnswers();
  if (!raw || typeof raw !== 'object') return base;

  const steps = Array.isArray(raw.steps) && raw.steps.length
    ? raw.steps.map((step) => ({
      id: step.id || uid(),
      level: clamp(Number(step.level) || 0, 0, 4),
      formula: String(step.formula || ''),
      rule: String(step.rule || ''),
      refs: String(step.refs || ''),
    }))
    : base.steps;

  return { steps };
}

/* ------------------------------------------------------------------ */
/* Montaje y eventos                                                   */
/* ------------------------------------------------------------------ */

export function mount(root, context) {
  rootEl = root;
  ctx = context;

  if (!bound) {
    root.addEventListener('click', onClick);
    root.addEventListener('input', onInput);
    root.addEventListener('change', onChange);
    bound = true;
  }

  renderReference();
  renderSteps();
  const slot = $('#feedback-a2');
  if (slot) slot.innerHTML = '';
}

function currentSteps() {
  return ctx.answers.fitch.steps;
}

function onClick(event) {
  if (!ctx) return;

  const action = event.target.closest('[data-fitch]');
  if (action) {
    const type = action.dataset.fitch;
    if (type === 'add') addStep(lastLevel());
    else if (type === 'open') openSubproof();
    else if (type === 'close') closeSubproof();
    return;
  }

  const stepAction = event.target.closest('[data-step-act]');
  if (stepAction) {
    const { stepAct, id } = stepAction.dataset;
    if (stepAct === 'delete') deleteStep(id);
    else if (stepAct === 'indent') changeLevel(id, 1);
    else if (stepAct === 'outdent') changeLevel(id, -1);
  }
}

function onInput(event) {
  const field = event.target.closest('[data-step-field]');
  if (!field || field.tagName === 'SELECT') return;
  updateStepField(field);
}

function onChange(event) {
  const field = event.target.closest('select[data-step-field]');
  if (field) updateStepField(field);
}

function updateStepField(field) {
  if (!ctx) return;

  const step = currentSteps().find((item) => item.id === field.dataset.id);
  if (!step) return;

  step[field.dataset.stepField] = field.value;
  ctx.save();
}

function lastLevel() {
  const steps = currentSteps();
  return steps.length ? steps[steps.length - 1].level : 0;
}

function addStep(level) {
  const steps = currentSteps();
  const newStep = {
    id: uid(),
    level: clamp(level, 0, 4),
    formula: '',
    rule: '',
    refs: '',
  };
  steps.push(newStep);
  renderSteps();
  ctx.save();
  focusStep(newStep.id);
}

function openSubproof() {
  const steps = currentSteps();
  if (steps.length >= 40) {
    ctx.toast('Has alcanzado el máximo de líneas.', 'warning');
    return;
  }
  const level = Math.min(4, lastLevel() + 1);
  const newStep = { id: uid(), level, formula: '', rule: 'Premisa adicional', refs: '' };
  steps.push(newStep);
  renderSteps();
  ctx.save();
  focusStep(newStep.id);
}

function closeSubproof() {
  const steps = currentSteps();
  if (!steps.length || lastLevel() === 0) {
    ctx.toast('No hay ninguna subprueba abierta que cerrar.', 'warning');
    return;
  }
  const level = lastLevel() - 1;
  const newStep = { id: uid(), level, formula: '', rule: '', refs: '' };
  steps.push(newStep);
  renderSteps();
  ctx.save();
  focusStep(newStep.id);
}

function deleteStep(id) {
  const steps = currentSteps();
  const index = steps.findIndex((step) => step.id === id);
  if (index < 0) return;
  steps.splice(index, 1);

  // Evitar saltos de más de un nivel tras borrar una línea.
  let previous = 0;
  for (const step of steps) {
    step.level = Math.min(step.level, previous + 1);
    previous = step.level;
  }

  renderSteps();
  ctx.save();
}

function changeLevel(id, delta) {
  const steps = currentSteps();
  const index = steps.findIndex((step) => step.id === id);
  if (index < 0) return;

  const step = steps[index];
  const previous = index > 0 ? steps[index - 1].level : 0;
  const next = index < steps.length - 1 ? steps[index + 1].level : 0;
  const target = clamp(step.level + delta, 0, 4);

  if (target > previous + 1) {
    ctx.toast('No puedes sangrar más de un nivel respecto a la línea anterior.', 'warning');
    return;
  }
  if (next > target + 1) {
    ctx.toast('La línea siguiente quedaría con una sangría inválida.', 'warning');
    return;
  }

  step.level = target;
  renderSteps();
  ctx.save();
}

function focusStep(id) {
  const input = rootEl.querySelector(`[data-step-field="formula"][data-id="${id}"]`);
  if (input) input.focus();
}

function renderRuleOptions(selectedRule) {
  const hasSelectedRule = FITCH_RULES.includes(selectedRule);
  const legacyOption = selectedRule && !hasSelectedRule
    ? `<option value="${esc(selectedRule)}" selected disabled>${esc(selectedRule)} (elige otra regla)</option>`
    : '';
  const options = FITCH_RULES.map((rule) => `
    <option value="${esc(rule)}"${rule === selectedRule ? ' selected' : ''}>${esc(rule)}</option>`).join('');

  return `
    <option value="" disabled${selectedRule ? '' : ' selected'}>Selecciona una regla</option>
    ${legacyOption}
    ${options}`;
}

/* ------------------------------------------------------------------ */
/* Render                                                              */
/* ------------------------------------------------------------------ */

function renderReference() {
  const container = $('#fitch-reference');
  if (!container || !ctx) return;

  const exercise = ctx.exercise;
  const premises = exercise.premisas.map((premise, index) => `
    <div class="premise-line" title="${esc(premise.texto)}">
      <span class="n">${index + 1}</span>
      <span class="formula">${esc(premise.formal)}</span>
    </div>`).join('');

  container.innerHTML = `
    <div class="fitch-ref-head">
      <span class="eyebrow">Premisas</span>
      <span class="muted mono">objetivo al final</span>
    </div>
    <div class="fitch-premises">
      ${premises}
      <div class="fitch-goal">
        <span class="n">⊢</span>
        <span class="formula">${esc(exercise.conclusion.formal)}</span>
      </div>
    </div>`;
}

function renderSteps() {
  const container = $('#fitch-steps');
  if (!container || !ctx) return;

  const steps = ctx.answers.fitch.steps;
  const firstStepNumber = ctx.exercise.premisas.length + 1;

  if (!steps.length) {
    container.innerHTML = `
      <div class="fitch-empty">
        <p>Aún no has añadido ningún paso.</p>
        <button type="button" class="btn btn-secondary btn-sm" data-fitch="add">+ Añadir la primera línea</button>
      </div>`;
    return;
  }

  let previousLevel = 0;
  container.innerHTML = steps.map((step, index) => {
    const number = index + firstStepNumber;
    const isAssumption = step.level > previousLevel;
    const starts = [];
    for (let level = 1; level <= step.level; level += 1) {
      starts.push(level > previousLevel);
    }
    previousLevel = step.level;

    const bars = Array.from({ length: step.level }, (_, barIndex) => {
      const level = barIndex + 1;
      return `<span class="bar${starts[barIndex] ? ' bar-start' : ''}" style="left:${(level - 1) * 22 + 10}px"></span>`;
    }).join('');

    return `
      <div class="fitch-row${isAssumption ? ' is-assumption' : ''}" data-id="${esc(step.id)}">
        <div class="fitch-num">${number}</div>
        <div class="fitch-indent" style="width:${step.level * 22}px">${bars}</div>
        <input class="fitch-input mono" data-step-field="formula" data-id="${esc(step.id)}"
               value="${esc(step.formula)}" placeholder="fórmula" spellcheck="false" autocomplete="off"
               aria-label="Fórmula del paso ${number}">
        <select class="fitch-input fitch-rule" data-step-field="rule" data-id="${esc(step.id)}"
                aria-label="Regla del paso ${number}">
          ${renderRuleOptions(step.rule)}
        </select>
        <input class="fitch-input fitch-refs" data-step-field="refs" data-id="${esc(step.id)}"
               value="${esc(step.refs)}" placeholder="${isAssumption ? '' : '1, 2'}" autocomplete="off"
               aria-label="Referencias del paso ${number}">
        <div class="fitch-actions">
          <button type="button" class="icon-btn" data-step-act="outdent" data-id="${esc(step.id)}"
                  title="Quitar sangría" aria-label="Quitar sangría a la línea ${number}" ${step.level === 0 ? 'disabled' : ''}>←</button>
          <button type="button" class="icon-btn" data-step-act="indent" data-id="${esc(step.id)}"
                  title="Añadir sangría" aria-label="Añadir sangría a la línea ${number}" ${step.level >= 4 ? 'disabled' : ''}>→</button>
          <button type="button" class="icon-btn icon-danger" data-step-act="delete" data-id="${esc(step.id)}"
                  title="Eliminar línea" aria-label="Eliminar la línea ${number}">×</button>
        </div>
      </div>`;
  }).join('');
}

/* ------------------------------------------------------------------ */
/* Corrección local                                                    */
/* ------------------------------------------------------------------ */

function normaliseRule(rule) {
  return String(rule || '').trim().toLowerCase();
}

function checkReferences(refs, currentNumber, totalSteps, premiseCount) {
  const text = String(refs || '').trim();
  if (!text) return { ok: true, message: '' };

  const maxLine = premiseCount + totalSteps;
  const parts = text.split(',').map((part) => part.trim()).filter(Boolean);

  for (const part of parts) {
    const range = part.match(/^(\d+)\s*[-–—]\s*(\d+)$/);
    if (range) {
      const from = Number(range[1]);
      const to = Number(range[2]);
      if (from < 1 || to < from || to >= currentNumber || to > maxLine) {
        return { ok: false, message: `El rango de referencias «${part}» no es válido.` };
      }
      continue;
    }

    if (/^\d+$/.test(part)) {
      const line = Number(part);
      if (line < 1 || line >= currentNumber || line > maxLine) {
        return { ok: false, message: `La referencia ${line} no existe o es posterior a esta línea.` };
      }
      continue;
    }

    return { ok: false, message: `La referencia «${part}» no se reconoce. Usa números separados por comas o un rango como 6-8.` };
  }

  return { ok: true, message: '' };
}

function badgeFor(step, isAssumption) {
  if (isAssumption) return '';
  const rule = normaliseRule(step.rule);
  if (!rule) return 'Indica la regla aplicada.';
  if (!String(step.refs || '').trim() && !['teorema', 'premisa adicional'].includes(rule)) {
    return 'Falta indicar las líneas de referencia.';
  }
  return '';
}

function analyzeSteps(premiseAsts, parseErrors, rawSteps) {
  const items = [];
  const stack = [];
  let previousLevel = 0;

  for (let index = 0; index < rawSteps.length; index += 1) {
    const raw = rawSteps[index];
    const step = {
      level: clamp(Number(raw.level) || 0, 0, 4),
      formula: String(raw.formula || ''),
      rule: String(raw.rule || ''),
      refs: String(raw.refs || ''),
    };
    const number = index + premiseAsts.length + 1;
    const isAssumption = step.level > previousLevel;

    while (stack.length && step.level < stack[stack.length - 1].level) stack.pop();

    const item = {
      label: `Línea ${number}`,
      number,
      ok: true,
      assumption: isAssumption,
      level: step.level,
      formula: '',
      detail: '',
      warning: badgeFor(step, isAssumption),
      ast: null,
      refsOk: true,
      rawFormula: step.formula,
      rawRule: step.rule,
      rawRefs: step.refs,
    };

    if (!step.formula.trim()) {
      item.ok = false;
      item.detail = 'La línea está vacía.';
    } else {
      const parsed = tryParseFormula(step.formula);
      if (!parsed.ok) {
        item.ok = false;
        item.detail = `No se puede leer la fórmula: ${parsed.error}`;
      } else {
        item.ast = parsed.ast;
        item.formula = astToString(parsed.ast);

        if (isAssumption) {
          item.detail = `Supuesto de la subprueba: ${item.formula}. Solo puede usarse dentro de esta subprueba.`;
          stack.push({ level: step.level, ast: parsed.ast });
        } else if (parseErrors.length) {
          item.ok = false;
          item.detail = 'No se puede comprobar el paso porque la referencia del ejercicio tiene errores de lectura.';
        } else {
          const scope = [...premiseAsts, ...stack.map((entry) => entry.ast)];
          const check = entails(scope, parsed.ast);
          if (check.entails) {
            item.detail = 'El paso se sigue de las premisas y supuestos disponibles.';
          } else {
            item.ok = false;
            const counterexample = check.counterexample
              ? ` Contraejemplo: ${formatAssignment(check.counterexample.env)}.`
              : '';
            item.detail = `La fórmula no se sigue de lo disponible en esta línea.${counterexample}`;
          }
        }
      }
    }

    const refs = checkReferences(step.refs, number, rawSteps.length, premiseAsts.length);
    item.refsOk = refs.ok;
    if (!refs.ok) {
      item.ok = false;
      item.detail = `${item.detail} ${refs.message}`.trim();
    } else if (
      !isAssumption &&
      !step.refs.trim() &&
      step.formula.trim() &&
      !['teorema', 'premisa adicional'].includes(normaliseRule(step.rule))
    ) {
      item.warning = item.warning || 'Falta indicar las líneas de referencia.';
    }

    items.push(item);
    previousLevel = step.level;
  }

  return items;
}

function toSolutionLine(item) {
  return {
    number: item.number,
    level: item.level,
    formula: item.formula,
    rule: item.rawRule,
    refs: item.rawRefs,
    assumption: item.assumption,
    ast: item.ast,
  };
}

function buildReferenceProof(exercise, premiseAsts, conclusionAst, parseErrors) {
  if (parseErrors.length || !conclusionAst) return null;

  const rawProof = Array.isArray(exercise.esquema_prueba) ? exercise.esquema_prueba : [];
  const mapped = rawProof
    .filter((step) => step && String(step.formula || '').trim())
    .map((step) => ({
      level: clamp(Number(step.nivel ?? step.level) || 0, 0, 4),
      formula: String(step.formula || '').trim(),
      rule: String(step.regla ?? step.rule ?? '').trim(),
      refs: String(step.referencias ?? step.refs ?? '').trim(),
    }));

  if (mapped.length) {
    const items = analyzeSteps(premiseAsts, parseErrors, mapped);
    const allOk = items.every((item) => item.ok);
    const reached = items.some((item) => (
      item.level === 0
      && item.ok
      && item.ast
      && areEquivalent(item.ast, conclusionAst).equivalent
    ));
    if (allOk && reached) {
      return { source: 'reference', lines: items.map(toSolutionLine) };
    }
  }

  const raaSteps = [
    {
      level: 1,
      formula: astToString({ type: 'not', a: conclusionAst }),
      rule: 'Premisa adicional',
      refs: '',
    },
    {
      level: 1,
      formula: '⊥',
      rule: 'E¬',
      refs: Array.from({ length: premiseAsts.length + 1 }, (_, index) => index + 1).join(', '),
    },
    {
      level: 0,
      formula: astToString(conclusionAst),
      rule: 'I¬',
      refs: `${premiseAsts.length + 1}-${premiseAsts.length + 2}`,
    },
  ];
  const raaItems = analyzeSteps(premiseAsts, parseErrors, raaSteps);
  return { source: 'raa', lines: raaItems.map(toSolutionLine) };
}

function matchedPrefixLength(items, refLines) {
  let matched = 0;
  for (let index = 0; index < refLines.length && index < items.length; index += 1) {
    const item = items[index];
    const ref = refLines[index];
    if (!item.ok || !item.ast || !ref.ast) break;
    if (item.level !== ref.level) break;
    if (!areEquivalent(item.ast, ref.ast).equivalent) break;
    matched += 1;
  }
  return matched;
}

function shiftRefs(refs, threshold, shift) {
  if (!shift) return refs;
  const parts = String(refs || '').split(',').map((part) => part.trim()).filter(Boolean);
  const shiftNumber = (number) => (number > threshold ? number + shift : number);
  return parts.map((part) => {
    const range = part.match(/^(\d+)\s*[-–—]\s*(\d+)$/);
    if (range) {
      return `${shiftNumber(Number(range[1]))}-${shiftNumber(Number(range[2]))}`;
    }
    if (/^\d+$/.test(part)) return String(shiftNumber(Number(part)));
    return part;
  }).join(', ');
}

function buildSolution(exercise, premiseAsts, conclusionAst, parseErrors, referenceEntails, counterexample, counterexampleRow, items, steps, conclusionReached) {
  if (!referenceEntails) {
    return {
      kind: 'invalid',
      message: 'No existe una deducción válida: el razonamiento no es válido, así que la conclusión no se deduce de las premisas.',
      counterexample,
      counterexampleRow,
      justification: String(exercise.justificacion || '').trim(),
    };
  }

  const refProof = buildReferenceProof(exercise, premiseAsts, conclusionAst, parseErrors);
  if (!refProof) {
    return {
      kind: 'unavailable',
      message: 'No se pudo construir la solución de referencia para este ejercicio.',
    };
  }

  const matchedPrefix = matchedPrefixLength(items, refProof.lines);
  const userHasLines = items.some((item) => item.rawFormula.trim());
  const canContinue = userHasLines
    && !conclusionReached
    && matchedPrefix < refProof.lines.length;

  if (canContinue) {
    const shift = steps.length - matchedPrefix;
    const firstStepNumber = premiseAsts.length + 1;
    const fromNumber = firstStepNumber + steps.length;
    const threshold = premiseAsts.length + matchedPrefix;

    const userLines = items.map((item) => ({
      number: item.number,
      level: item.level,
      formula: item.formula || item.rawFormula || '—',
      rule: item.rawRule,
      refs: item.rawRefs,
      assumption: item.assumption,
      ok: item.rawFormula.trim() ? item.ok : null,
    }));

    const continuationLines = refProof.lines.slice(matchedPrefix).map((line, offset) => ({
      ...line,
      number: firstStepNumber + steps.length + offset,
      refs: shiftRefs(line.refs, threshold, shift),
    }));

    return {
      kind: 'proof',
      mode: 'continuation',
      source: refProof.source,
      caption: `Ya has empezado la deducción. Continúa desde la línea ${fromNumber} hasta la conclusión.`,
      userLines,
      continuationLabel: `Continúa desde la línea ${fromNumber}`,
      lines: continuationLines,
    };
  }

  let caption;
  if (refProof.source === 'raa') {
    caption = 'Esta es una deducción completa por reducción al absurdo desde las premisas.';
  } else if (conclusionReached) {
    caption = 'Ya habías llegado a la conclusión. Esta es la deducción de referencia completa.';
  } else if (userHasLines) {
    caption = 'Solución completa de referencia desde las premisas hasta la conclusión.';
  } else {
    caption = 'Esta es una deducción completa desde las premisas hasta la conclusión.';
  }

  return {
    kind: 'proof',
    mode: 'full',
    source: refProof.source,
    caption,
    lines: refProof.lines,
  };
}

export function review(exercise, answers) {
  const fitch = answers?.fitch && typeof answers.fitch === 'object' ? answers.fitch : answers;
  const steps = Array.isArray(fitch?.steps) ? fitch.steps : [];

  const premiseAsts = [];
  const parseErrors = [];

  exercise.premisas.forEach((premise, index) => {
    try {
      premiseAsts.push(parseFormula(premise.formal));
    } catch (error) {
      parseErrors.push(`Premisa ${index + 1}: ${error.message}`);
    }
  });

  let conclusionAst = null;
  try {
    conclusionAst = parseFormula(exercise.conclusion.formal);
  } catch (error) {
    parseErrors.push(`Conclusión: ${error.message}`);
  }

  const items = analyzeSteps(premiseAsts, parseErrors, steps);

  let counterexample = '';
  let counterexampleRow = null;
  let referenceEntails = exercise.validez;
  if (!parseErrors.length && premiseAsts.length === exercise.premisas.length && conclusionAst) {
    const truth = entails(premiseAsts, conclusionAst);
    referenceEntails = truth.entails;
    if (!truth.entails) {
      counterexample = formatAssignment(truth.counterexample.env);
      counterexampleRow = {
        assignment: counterexample,
        premises: premiseAsts.map((ast) => evaluate(ast, truth.counterexample.env)),
        conclusion: evaluate(conclusionAst, truth.counterexample.env),
      };
    }
  }

  const derived = items.filter((item) => !item.assumption && item.rawFormula.trim());
  const validDerived = derived.filter((item) => item.ok).length;
  const fraction = derived.length ? validDerived / derived.length : (referenceEntails ? 0 : 1);
  const conclusionReached = Boolean(
    conclusionAst && items.some((item) => item.level === 0 && item.ok && item.ast && areEquivalent(item.ast, conclusionAst).equivalent),
  );

  let score = 1.2 * fraction;
  if (referenceEntails) score += conclusionReached ? 0.8 : 0;
  else score += conclusionReached ? 0 : 0.8;
  score = round2(clamp(score, 0, 2));

  let summary;
  if (!steps.length || !derived.length) {
    summary = referenceEntails
      ? 'La conclusión se sigue de las premisas, pero todavía no has construido una deducción.'
      : 'El razonamiento no es válido; no es posible deducir la conclusión de las premisas.';
  } else if (referenceEntails && conclusionReached && derived.every((item) => item.ok)) {
    summary = '¡Deducción completa! Todos los pasos son válidos y llegas a la conclusión.';
  } else if (referenceEntails && !conclusionReached) {
    summary = 'Los pasos válidos no bastan: aún no has derivado la conclusión en el ámbito principal.';
  } else if (referenceEntails) {
    summary = 'Hay pasos que no se siguen de lo disponible. Revisa las líneas marcadas en rojo.';
  } else if (conclusionReached) {
    summary = 'Has pretendido demostrar la conclusión, pero el razonamiento no es válido.';
  } else {
    summary = 'El razonamiento no es válido: la conclusión no se sigue de las premisas.';
  }

  const warning = parseErrors.length
    ? `No se pudieron leer algunas fórmulas de referencia: ${parseErrors.join(' ')}`
    : '';

  const solution = buildSolution(
    exercise,
    premiseAsts,
    conclusionAst,
    parseErrors,
    referenceEntails,
    counterexample,
    counterexampleRow,
    items,
    steps,
    conclusionReached,
  );

  return {
    score,
    source: 'local',
    summary,
    items,
    conclusionReached,
    counterexample,
    referenceValidity: referenceEntails,
    solution,
    strengths: [],
    issues: [],
    suggestions: [],
    lineNotes: {},
    warning,
  };
}

/* ------------------------------------------------------------------ */
/* Fusión con IA                                                       */
/* ------------------------------------------------------------------ */

export function applyAi(local, ai) {
  const score = Number(ai?.puntuacion);
  const safeScore = Number.isFinite(score) ? round2(clamp(score, 0, 2)) : local.score;
  const asList = (value) => (Array.isArray(value) ? value.filter(Boolean).map(String) : []);

  const lineNotes = {};
  if (Array.isArray(ai?.lineas)) {
    for (const line of ai.lineas) {
      const number = Number(line?.numero ?? line?.linea);
      if (Number.isFinite(number)) {
        lineNotes[number] = {
          correcta: line.correcta !== false,
          comentario: String(line.comentario || '').trim(),
        };
      }
    }
  }

  return {
    ...local,
    score: safeScore,
    source: 'gemini',
    summary: String(ai?.resumen || local.summary),
    strengths: asList(ai?.aciertos),
    issues: asList(ai?.errores),
    suggestions: asList(ai?.sugerencias),
    lineNotes,
    warning: local.warning || '',
  };
}

/* ------------------------------------------------------------------ */
/* Presentación                                                        */
/* ------------------------------------------------------------------ */

export function showFeedback(result) {
  const slot = $('#feedback-a2');
  if (!slot || !result) return;

  const tone = scoreTone(result.score, 2);
  const sourceLabel = result.source === 'gemini' ? 'IA' : 'Corrección local';

  const stepItems = (result.items || []).map((item) => {
    const note = result.lineNotes?.[item.number];
    const ok = item.ok && (note ? note.correcta : true);
    const extra = note?.comentario || '';
    const warning = item.warning || '';
    return `
      <li class="check ${ok ? 'is-ok' : 'is-bad'}">
        <span class="check-icon" aria-hidden="true">${ok ? '✓' : '×'}</span>
        <div class="check-content">
          <span class="check-label">${esc(item.label)}${item.assumption ? ' <span class="mini-tag">supuesto</span>' : ''}</span>
          ${item.formula ? `<code class="check-formula">${esc(item.formula)}</code>` : ''}
          <span class="check-detail">${esc(item.detail)}${extra ? ` <strong>Comentario:</strong> ${esc(extra)}` : ''}${warning ? ` <em>${esc(warning)}</em>` : ''}</span>
        </div>
      </li>`;
  }).join('');

  slot.innerHTML = `
    <article class="feedback" data-tone="${tone}">
      <header class="feedback-head">
        <div class="feedback-score">
          <strong>${formatScore(result.score)}</strong><span>/ 2.00</span>
        </div>
        <div class="feedback-tags">
          <span class="tag">${sourceLabel}</span>
          <span class="tag tag-${tone}">${tone === 'success' ? 'Muy bien' : tone === 'warning' ? 'A medias' : 'Revisar'}</span>
        </div>
      </header>
      <div class="feedback-body">
        <p class="feedback-summary">${esc(result.summary)}</p>
        ${result.warning ? `<p class="feedback-warning">${esc(result.warning)}</p>` : ''}
        ${renderSolution(result)}
        <ul class="check-list">
          ${stepItems || '<li class="check is-neutral"><span class="check-icon" aria-hidden="true">·</span><div class="check-content"><span class="check-detail">No hay pasos que evaluar.</span></div></li>'}
        </ul>
        ${result.strengths?.length ? listBlock('Aciertos', result.strengths, 'ok') : ''}
        ${result.issues?.length ? listBlock('Errores señalados', result.issues, 'bad') : ''}
        ${result.suggestions?.length ? listBlock('Sugerencias', result.suggestions, 'note') : ''}
      </div>
    </article>`;
}

function renderSolution(result) {
  const solution = result.solution;

  if (!solution) {
    if (!result.referenceValidity && result.counterexample) {
      return `
        <div class="solution-block">
          <div class="solution-head"><h4>Solución</h4></div>
          <div class="callout callout-warning"><strong>Contraejemplo:</strong> con ${esc(result.counterexample)} todas las premisas son verdaderas y la conclusión es falsa.</div>
        </div>`;
    }
    return '';
  }

  if (solution.kind === 'invalid') {
    return `
      <div class="solution-block">
        <div class="solution-head">
          <h4>Solución</h4>
          <span class="tag tag-warning">No válido</span>
        </div>
        <p class="solution-caption">${esc(solution.message)}</p>
        ${solution.counterexample ? `<div class="callout callout-warning"><strong>Contraejemplo:</strong> con ${esc(solution.counterexample)} todas las premisas son verdaderas y la conclusión es falsa.</div>` : ''}
        ${solution.counterexampleRow ? renderCounterexampleTable(solution.counterexampleRow) : ''}
        ${solution.justification ? `<p class="solution-justification">${esc(solution.justification)}</p>` : ''}
      </div>`;
  }

  if (solution.kind === 'unavailable') {
    return `
      <div class="solution-block">
        <div class="solution-head"><h4>Solución</h4></div>
        <p class="solution-caption">${esc(solution.message)}</p>
      </div>`;
  }

  const proofLabel = solution.source === 'raa' ? 'Reducción al absurdo' : 'Deducción de referencia';

  if (solution.mode === 'continuation') {
    return `
      <div class="solution-block">
        <div class="solution-head">
          <h4>Una posible solución</h4>
          <span class="tag">${proofLabel}</span>
        </div>
        <p class="solution-caption">${esc(solution.caption)}</p>
        <p class="solution-subhead">Tus líneas</p>
        <div class="solution-proof" role="table" aria-label="Tus líneas de la deducción">${renderProofLines(solution.userLines)}</div>
        <p class="solution-subhead is-continue">${esc(solution.continuationLabel)}</p>
        <div class="solution-proof is-continued" role="table" aria-label="${esc(solution.continuationLabel)}">${renderProofLines(solution.lines)}</div>
      </div>`;
  }

  return `
    <div class="solution-block">
      <div class="solution-head">
        <h4>Una posible solución</h4>
        <span class="tag">${proofLabel}</span>
      </div>
      <p class="solution-caption">${esc(solution.caption)}</p>
      <div class="solution-proof" role="table" aria-label="Deducción completa">${renderProofLines(solution.lines)}</div>
    </div>`;
}

function renderCounterexampleTable(row) {
  return `
    <div class="solution-proof solution-truth-wrap">
      <table class="solution-truth-table" aria-label="Fila del contraejemplo">
        <thead>
          <tr>
            <th>Asignación</th>
            ${row.premises.map((_, index) => `<th>P${index + 1}</th>`).join('')}
            <th>Conclusión</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th>${esc(row.assignment)}</th>
            ${row.premises.map((value) => `<td>${value}</td>`).join('')}
            <td>${row.conclusion}</td>
          </tr>
        </tbody>
      </table>
    </div>`;
}

function renderProofLines(lines) {
  return lines.map((line) => {
    const level = clamp(Number(line.level) || 0, 0, 4);
    const classes = [
      'sol-row',
      line.assumption ? 'is-assumption' : '',
      line.ok === false ? 'is-bad' : '',
    ].filter(Boolean).join(' ');
    const bars = Array.from({ length: level }, () => '<i></i>').join('');
    const formula = line.formula || '—';

    return `
      <div class="${classes}" role="row"${line.ok === false ? ' title="Línea no válida"' : ''}>
        <span class="sol-num" role="cell">${line.number}</span>
        <span class="sol-indent" style="width:${level * 18}px" aria-hidden="true">${bars}</span>
        <span class="sol-formula" role="cell">${esc(formula)}</span>
        <span class="sol-rule" role="cell">${esc(line.rule || '—')}</span>
        <span class="sol-refs" role="cell">${esc(line.refs || '')}</span>
      </div>`;
  }).join('');
}

function listBlock(title, items, tone) {
  return `
    <div class="feedback-block feedback-block-${tone}">
      <h4>${esc(title)}</h4>
      <ul>${items.map((item) => `<li>${esc(item)}</li>`).join('')}</ul>
    </div>`;
}
