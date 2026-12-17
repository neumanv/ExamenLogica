/** Apartado 1: formalización, corrección local y presentación de resultados. */

import {
  parseFormula,
  tryParseFormula,
  areEquivalent,
  round2,
  clamp,
} from './logic.js';
import { $, esc, scoreTone, formatScore } from './dom.js';

let ctx = null;
let bound = false;

export function createAnswers() {
  return {
    p1: '',
    p2: '',
    p3: '',
    p4: '',
    p5: '',
    conclusion: '',
  };
}

export function normalizeAnswers(raw) {
  const base = createAnswers();
  if (!raw || typeof raw !== 'object') return base;
  for (const key of Object.keys(base)) {
    if (typeof raw[key] === 'string') base[key] = raw[key];
  }
  return base;
}

export function mount(root, context) {
  ctx = context;

  if (!bound) {
    root.addEventListener('input', (event) => {
      const field = event.target.closest('[data-formal]');
      if (!field || !ctx) return;
      ctx.answers.formal[field.dataset.formal] = field.value;
      ctx.save();
    });

    bound = true;
  }

  syncInputs(root);
  const slot = $('#feedback-a1');
  if (slot) slot.innerHTML = '';
}

function syncInputs(root) {
  if (!ctx) return;
  root.querySelectorAll('[data-formal]').forEach((input) => {
    const key = input.dataset.formal;
    input.value = ctx.answers.formal[key] ?? '';
    if (key.startsWith('p')) {
      const premiseIndex = Number(key.slice(1));
      const applicable = premiseIndex <= ctx.exercise.premisas.length;
      input.disabled = !applicable;
      const label = input.closest('.field');
      if (label) label.hidden = !applicable;
    }
  });
}

/* ------------------------------------------------------------------ */
/* Corrección local                                                    */
/* ------------------------------------------------------------------ */

function compareField(label, input, expectedFormal, points) {
  const item = { label, ok: false, detail: '', expected: expectedFormal, points };
  const value = String(input || '').trim();

  if (!value) {
    item.detail = 'Sin respuesta.';
    return item;
  }

  const parsed = tryParseFormula(value);
  if (!parsed.ok) {
    item.detail = `No se puede leer la fórmula: ${parsed.error}`;
    return item;
  }

  let expectedAst;
  try {
    expectedAst = parseFormula(expectedFormal);
  } catch {
    item.detail = 'No se pudo leer la formalización de referencia.';
    return item;
  }

  const comparison = areEquivalent(parsed.ast, expectedAst);
  item.ok = comparison.equivalent;
  item.detail = comparison.equivalent
    ? 'La fórmula es lógicamente equivalente a la esperada.'
    : `La fórmula no es equivalente a la esperada. Referencia: ${expectedFormal}`;
  item.counterexample = comparison.counterexample
    ? `Difiere en la fila ${comparison.counterexample.bits.join('')}.`
    : '';
  return item;
}

export function review(exercise, formal) {
  const items = [];
  let score = 0;
  const premiseCount = exercise.premisas.length;
  const pointPerField = 1 / (premiseCount + 1);

  exercise.premisas.forEach((premise, index) => {
    const item = compareField(
      `Premisa ${index + 1}`,
      formal[`p${index + 1}`],
      premise.formal,
      pointPerField,
    );
    if (item.ok) score += item.points;
    items.push(item);
  });

  const conclusion = compareField('Conclusión', formal.conclusion, exercise.conclusion.formal, pointPerField);
  if (conclusion.ok) score += conclusion.points;
  items.push(conclusion);

  score = round2(clamp(score, 0, 1));

  const correct = items.filter((item) => item.ok).length;
  let summary = `${correct} de ${items.length} campos son correctos.`;
  if (score >= 1) summary = 'Formalización completa y correcta.';
  else if (score >= 0.8) summary = 'Muy cerca: revisa los campos marcados en rojo.';

  return {
    score,
    source: 'local',
    summary,
    items,
    strengths: [],
    issues: [],
    suggestions: [],
    warning: '',
  };
}

function fieldFor(label) {
  if (label.startsWith('Premisa')) return `p${label.slice(-1)}`;
  return 'conclusion';
}

/* ------------------------------------------------------------------ */
/* Fusión con la corrección de IA                                       */
/* ------------------------------------------------------------------ */

export function applyAi(local, ai, premiseCount) {
  const score = Number(ai?.puntuacion);
  const aiScore = Number.isFinite(score) ? round2(clamp(score, 0, 1)) : local.score;
  const safeScore = Number.isFinite(premiseCount) && premiseCount <= 5
    ? round2(clamp(Math.max(local.score, aiScore), 0, 1))
    : aiScore;

  const asList = (value) => (Array.isArray(value) ? value.filter(Boolean).map(String) : []);
  const applicableText = (text) => {
    if (!Number.isFinite(premiseCount)) return true;

    const referencedNumbers = [
      ...Array.from(
        text.matchAll(/\b(?:premisa|campo|p)\s*(?:n(?:[úu]mero)?[.º°]?\s*|#)?(\d+)\b/gi),
        (match) => Number(match[1]),
      ),
      ...Array.from(
        text.matchAll(/\b(\d+)\s*(?:ª|º|°)?\s+premisa\b/gi),
        (match) => Number(match[1]),
      ),
    ];
    if (referencedNumbers.some((number) => number > premiseCount)) return false;

    const ordinals = ['primera', 'segunda', 'tercera', 'cuarta', 'quinta'];
    return !ordinals.some((ordinal, index) => (
      index + 1 > premiseCount
      && new RegExp(`(?:${ordinal}\\s+(?:premisa|campo)|(?:premisa|campo)\\s+${ordinal})`, 'i').test(text)
    ));
  };
  const filteredList = (value) => asList(value).filter(applicableText);
  let summary = String(ai?.resumen || local.summary);
  if (!applicableText(summary)) summary = local.summary;

  return {
    ...local,
    score: safeScore,
    source: 'gemini',
    summary,
    strengths: filteredList(ai?.aciertos),
    issues: filteredList(ai?.errores),
    suggestions: filteredList(ai?.sugerencias),
    warning: '',
  };
}

/* ------------------------------------------------------------------ */
/* Presentación                                                        */
/* ------------------------------------------------------------------ */

export function showFeedback(result) {
  const slot = $('#feedback-a1');
  if (!slot || !result) return;

  const tone = scoreTone(result.score, 1);
  const sourceLabel = result.source === 'gemini' ? 'IA' : 'Corrección local';

  slot.innerHTML = `
    <article class="feedback" data-tone="${tone}">
      <header class="feedback-head">
        <div class="feedback-score">
          <strong>${formatScore(result.score)}</strong><span>/ 1.00</span>
        </div>
        <div class="feedback-tags">
          <span class="tag">${sourceLabel}</span>
          <span class="tag tag-${tone}">${tone === 'success' ? 'Muy bien' : tone === 'warning' ? 'A medias' : 'Revisar'}</span>
        </div>
      </header>
      <div class="feedback-body">
        <p class="feedback-summary">${esc(result.summary)}</p>
        ${result.warning ? `<p class="feedback-warning">${esc(result.warning)}</p>` : ''}
        <ul class="check-list">
          ${result.items.map((item) => `
            <li class="check ${item.ok ? 'is-ok' : 'is-bad'}">
              <span class="check-icon" aria-hidden="true">${item.ok ? '✓' : '×'}</span>
              <div class="check-content">
                <span class="check-label">${esc(item.label)}</span>
                <span class="check-detail">${esc(item.detail)}${item.counterexample ? ` ${esc(item.counterexample)}` : ''}</span>
              </div>
            </li>`).join('')}
        </ul>
        ${result.strengths.length ? listBlock('Aciertos', result.strengths, 'ok') : ''}
        ${result.issues.length ? listBlock('Errores señalados', result.issues, 'bad') : ''}
        ${result.suggestions.length ? listBlock('Sugerencias', result.suggestions, 'note') : ''}
      </div>
    </article>`;
}

function listBlock(title, items, tone) {
  return `
    <div class="feedback-block feedback-block-${tone}">
      <h4>${esc(title)}</h4>
      <ul>${items.map((item) => `<li>${esc(item)}</li>`).join('')}</ul>
    </div>`;
}
