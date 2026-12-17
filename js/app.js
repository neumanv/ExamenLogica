/** Orquestación de la aplicación: vistas, generación, corrección y boletín. */

import { $, $$, esc, uid, toast, scoreTone, formatScore } from './dom.js';
import {
  hasApiKey,
  loadConfig,
  generateExercise,
  correctFormalization,
  correctFitch,
} from './gemini.js';
import { round2 } from './logic.js';
import { demoForDifficulty } from './sample.js';
import * as Formalization from './formalization.js';
import * as Fitch from './fitch.js';
import * as TruthTable from './truthtable.js';

const SESSION_KEY = 'logica.session.v2';
const HISTORY_KEY = 'logica.history.v1';
const HISTORY_LIMIT = 40;

/** Cada etiqueta de anotación tiene un color propio y estable. */
const ANNOT_COLORS = {
  a: '#2563EB',
  b: '#0F766E',
  c: '#7C3AED',
  '¬': '#DC2626',
  '→': '#EA580C',
  '∧': '#A16207',
  '∨': '#15803D',
  '↔': '#DB2777',
  '⊢': '#111111',
};

const state = {
  exercise: null,
  answers: null,
  results: emptyResults(),
  difficulty: 'basico',
  busy: { a1: false, a2: false, a3: false, all: false, generate: false },
  activeAnnotation: null,
  history: [],
  historyId: null,
  demoOffset: 0,
  view: 'home',
};

let lastField = null;
let saveTimer = null;
let annotationDrag = null;

/* ------------------------------------------------------------------ */
/* Arranque                                                            */
/* ------------------------------------------------------------------ */

init();

async function init() {
  // Bind before awaiting config so the visible button cannot miss its first click.
  $('#generate').addEventListener('click', handleGenerate);

  let configError = null;
  try {
    await loadConfig();
  } catch (error) {
    configError = error;
    console.error(error);
  }

  loadHistory();
  bindStaticUI();
  applyAnnotationPalette();
  restoreSession();
  syncDifficulty();
  syncAnnotationToolbar();
  updateBusyUI();
  renderHistory();

  if (state.exercise) {
    renderWorkspace();
    setView('exercise');
  } else {
    setView('home');
  }

  if (configError) {
    toast(`No se pudo leer la configuración de IA: ${configError.message}`, 'error');
  }
}

/* ------------------------------------------------------------------ */
/* Estado y persistencia                                               */
/* ------------------------------------------------------------------ */

function emptyResults() {
  return { a1: null, a2: null, a3: null };
}

function makeAnswers() {
  return {
    annotations: {},
    formal: Formalization.createAnswers(),
    fitch: Fitch.createAnswers(),
    table: TruthTable.createAnswers(),
  };
}

function normalizeAnnotations(raw) {
  const result = {};
  if (!raw || typeof raw !== 'object') return result;
  for (const [key, value] of Object.entries(raw)) {
    if (!/^\d+$/.test(key)) continue;
    // Las sesiones antiguas guardaban una lista por palabra; ahora solo se admite una etiqueta.
    const candidates = Array.isArray(value) ? value : [value];
    const labels = candidates.filter((item) => typeof item === 'string' && Object.hasOwn(ANNOT_COLORS, item));
    const label = labels[labels.length - 1];
    if (label) result[key] = label;
  }
  return result;
}

function normalizeAnswers(raw) {
  return {
    annotations: normalizeAnnotations(raw?.annotations),
    formal: Formalization.normalizeAnswers(raw?.formal),
    fitch: Fitch.normalizeAnswers(raw?.fitch),
    table: TruthTable.normalizeAnswers(raw?.table),
  };
}

function validResult(result) {
  return Boolean(
    result
    && typeof result === 'object'
    && Number.isFinite(Number(result.score))
    && Array.isArray(result.items),
  );
}

function restoreSession() {
  let saved = null;
  try {
    saved = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
  } catch {
    return;
  }

  const exercise = saved?.exercise;
  if (
    !exercise
    || !Array.isArray(exercise.premisas)
    || exercise.premisas.length < 1
    || exercise.premisas.length > 5
    || !exercise.conclusion
  ) return;

  state.exercise = {
    ...exercise,
    id: exercise.id || `saved-${Date.now()}`,
    fuente: exercise.fuente === 'gemini' ? 'gemini' : 'demo',
    variables: Array.isArray(exercise.variables) && exercise.variables.length === 3
      ? exercise.variables
      : [
        { simbolo: 'a', significado: 'Proposición a' },
        { simbolo: 'b', significado: 'Proposición b' },
        { simbolo: 'c', significado: 'Proposición c' },
      ],
  };
  state.answers = normalizeAnswers(saved.answers);
  state.difficulty = saved.difficulty === 'examen' ? 'examen' : 'basico';
  state.historyId = typeof saved.historyId === 'string'
    && state.history.some((entry) => entry.id === saved.historyId)
    ? saved.historyId
    : null;

  const results = saved.results || {};
  let a1 = validResult(results.a1) ? results.a1 : null;
  let a2 = validResult(results.a2) ? results.a2 : null;
  let a3 = validResult(results.a3) && results.a3.ref ? results.a3 : null;
  const firstA2Line = Number(a2?.items?.[0]?.number ?? a2?.solution?.lines?.[0]?.number);

  // Las sesiones antiguas pueden contener resultados con el selector de validez
  // o con la columna de conclusión. Se recalculan con el corrector actual.
  try {
    if (a1 && (!Array.isArray(a1.items) || a1.items.length !== state.exercise.premisas.length + 1)) {
      a1 = Formalization.review(state.exercise, state.answers.formal);
    }
    if (a2 && (
      !a2.solution
      || (Number.isFinite(firstA2Line) && firstA2Line !== state.exercise.premisas.length + 1)
    )) {
      a2 = Fitch.review(state.exercise, state.answers);
    }
    if (a3 && a3.total !== 8 * state.exercise.premisas.length + 16) {
      a3 = TruthTable.review(state.exercise, state.answers);
    }
  } catch {
    a1 = null;
    a2 = null;
    a3 = null;
  }

  state.results = {
    a1,
    a2,
    a3,
  };
}

function saveSession() {
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(saveNow, 220);
}

function saveNow() {
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify({
      version: 2,
      exercise: state.exercise,
      answers: state.answers,
      results: state.results,
      difficulty: state.difficulty,
      historyId: state.historyId,
    }));
  } catch { /* almacenamiento lleno o bloqueado */ }
}

/* ------------------------------------------------------------------ */
/* Historial de ejercicios hechos                                      */
/* ------------------------------------------------------------------ */

function cloneJson(value) {
  return value == null ? value : JSON.parse(JSON.stringify(value));
}

function normalizeHistoryEntry(entry) {
  if (!entry || typeof entry !== 'object') return null;
  const exercise = entry.exercise;
  if (
    !exercise
    || !Array.isArray(exercise.premisas)
    || exercise.premisas.length < 1
    || exercise.premisas.length > 5
    || !exercise.conclusion
  ) {
    return null;
  }

  const results = entry.results;
  if (!validResult(results?.a1) || !validResult(results?.a2) || !validResult(results?.a3)) return null;

  const score = Number(entry.score);
  const savedAt = new Date(entry.savedAt);
  if (!Number.isFinite(score) || Number.isNaN(savedAt.getTime())) return null;

  return {
    id: typeof entry.id === 'string' && entry.id ? entry.id : uid(),
    savedAt: savedAt.toISOString(),
    difficulty: entry.difficulty === 'examen' || exercise.difficulty === 'examen' ? 'examen' : 'basico',
    topic: String(entry.topic || exercise.tema || 'Razonamiento lógico'),
    score: round2(Math.max(0, Math.min(5, score))),
    exercise,
    answers: entry.answers,
    results,
  };
}

function loadHistory() {
  state.history = [];
  try {
    const raw = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
    if (Array.isArray(raw)) {
      state.history = raw
        .map(normalizeHistoryEntry)
        .filter(Boolean)
        .slice(0, HISTORY_LIMIT);
    }
  } catch {
    state.history = [];
  }
}

function persistHistory() {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(state.history));
  } catch { /* almacenamiento lleno o bloqueado */ }
}

function formatHistoryTimestamp(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return { date: '—', time: '—' };
  const pad = (number) => String(number).padStart(2, '0');
  return {
    date: `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`,
    time: `${pad(date.getHours())}:${pad(date.getMinutes())}`,
  };
}

function renderHistory() {
  const list = $('#history-list');
  if (!list) return;

  const entries = state.history;
  const count = entries.length;
  const countEl = $('#history-count');
  if (countEl) countEl.textContent = String(count);
  const toggleCount = $('#history-toggle-count');
  if (toggleCount) toggleCount.textContent = String(count);
  const clear = $('#history-clear');
  if (clear) clear.hidden = count === 0;

  if (!entries.length) {
    list.innerHTML = `
      <div class="history-empty">
        <strong>Sin ejercicios todavía</strong>
        <span>Cuando corrijas los tres apartados de una actividad, aparecerá aquí con su nota.</span>
      </div>`;
    return;
  }

  list.innerHTML = entries.map((entry) => {
    const stamp = formatHistoryTimestamp(entry.savedAt);
    const difficultyLabel = entry.difficulty === 'examen' ? 'Tipo Examen' : 'Básico';
    const tone = scoreTone(entry.score, 5);
    const current = state.exercise && state.historyId === entry.id;
    return `
      <button type="button" class="history-item${current ? ' is-current' : ''}" data-history-open="${esc(entry.id)}"
              aria-label="Abrir ejercicio: ${esc(entry.topic)}, ${difficultyLabel}, nota ${formatScore(entry.score)} sobre 5, ${esc(stamp.date)} a las ${esc(stamp.time)}">
        <span class="history-item-top">
          <span class="history-difficulty" data-difficulty="${entry.difficulty}">${difficultyLabel}</span>
          <span class="history-score" data-tone="${tone}">${formatScore(entry.score)}<small> / 5.00</small></span>
        </span>
        <span class="history-topic">${esc(entry.topic)}</span>
        <span class="history-meta">
          <span>${esc(stamp.date)}</span>
          <span>${esc(stamp.time)}</span>
        </span>
      </button>`;
  }).join('');
}

function maybeRecordCompletion() {
  if (!state.exercise) return;
  const { a1, a2, a3 } = state.results;
  if (!a1 || !a2 || !a3) return;

  const id = state.historyId || uid();
  const total = round2(Number(a1.score || 0) + Number(a2.score || 0) + Number(a3.score || 0));
  const entry = {
    id,
    savedAt: new Date().toISOString(),
    difficulty: state.exercise.difficulty === 'examen' ? 'examen' : 'basico',
    topic: state.exercise.tema || 'Razonamiento lógico',
    score: total,
    exercise: cloneJson(state.exercise),
    answers: cloneJson(state.answers),
    results: cloneJson(state.results),
  };

  state.historyId = id;
  state.history = [entry, ...state.history.filter((item) => item.id !== id)].slice(0, HISTORY_LIMIT);
  persistHistory();
  renderHistory();
}

function openHistoryEntry(id) {
  const entry = state.history.find((item) => item.id === id);
  if (!entry) return;

  const changing = state.exercise && state.historyId !== entry.id;
  if (
    changing
    && hasProgress()
    && !window.confirm('Se cargará el ejercicio guardado y se reemplazarán las respuestas actuales. ¿Continuar?')
  ) {
    return;
  }

  state.exercise = cloneJson(entry.exercise);
  state.answers = normalizeAnswers(cloneJson(entry.answers));
  const savedResults = entry.results || {};
  state.results = {
    a1: validResult(savedResults.a1) ? cloneJson(savedResults.a1) : null,
    a2: validResult(savedResults.a2) && savedResults.a2.solution ? cloneJson(savedResults.a2) : null,
    a3: validResult(savedResults.a3) && savedResults.a3.ref ? cloneJson(savedResults.a3) : null,
  };
  state.historyId = entry.id;
  state.difficulty = entry.difficulty === 'examen' ? 'examen' : 'basico';
  state.activeAnnotation = null;
  syncDifficulty();
  renderWorkspace();
  setView('exercise');
  closeHistoryDrawer();
  saveSession();
  window.scrollTo({ top: 0, behavior: 'smooth' });
  toast('Ejercicio guardado cargado.', 'neutral');
}

function clearHistory() {
  if (!state.history.length) return;
  if (!window.confirm('¿Vaciar todo el historial de ejercicios guardados?')) return;
  state.history = [];
  state.historyId = null;
  persistHistory();
  renderHistory();
  saveSession();
  toast('Historial vaciado.', 'neutral');
}

function openHistoryDrawer() {
  const panel = $('#history-panel');
  const backdrop = $('#history-backdrop');
  const toggle = $('#history-toggle');
  if (panel) panel.classList.add('is-open');
  if (backdrop) backdrop.hidden = false;
  if (toggle) toggle.setAttribute('aria-expanded', 'true');
}

function closeHistoryDrawer() {
  const panel = $('#history-panel');
  const backdrop = $('#history-backdrop');
  const toggle = $('#history-toggle');
  if (panel) panel.classList.remove('is-open');
  if (backdrop) backdrop.hidden = true;
  if (toggle) toggle.setAttribute('aria-expanded', 'false');
}

/* ------------------------------------------------------------------ */
/* Vistas                                                              */
/* ------------------------------------------------------------------ */

function setView(view) {
  state.view = view;
  const hasExercise = Boolean(state.exercise);
  $('#hero').hidden = view === 'exercise';
  $('#workspace').hidden = view !== 'exercise';
  $('#symbol-bar').hidden = view !== 'exercise';
  $('#back-to-exercise').hidden = !hasExercise;
  if (view !== 'exercise') $('#loading').hidden = true;
}

function renderWorkspace() {
  const exercise = state.exercise;
  if (!exercise) return;

  $('#ws-difficulty').textContent = exercise.difficulty === 'examen' ? 'Tipo Examen' : 'Básico';
  $('#ws-topic').textContent = exercise.tema || 'Actividad';
  $('#ex-topic').textContent = exercise.tema || 'Razonamiento lógico';

  const source = $('#ex-source');
  source.textContent = exercise.fuente === 'demo' ? 'Ejemplo' : 'IA';
  source.classList.toggle('is-demo', exercise.fuente === 'demo');

  renderVariables();
  renderEnunciado();
  renderPremisesDetails();

  const context = {
    exercise,
    answers: state.answers,
    save: saveSession,
    toast,
  };

  Formalization.mount($('#apartado-1'), context);
  Fitch.mount($('#apartado-2'), context);
  TruthTable.mount($('#apartado-3'), context);

  renderResults();
  renderSummary();
  syncSectionLocks();
  syncAnnotationToolbar();
  updateBusyUI();
  renderHistory();
}

function renderVariables() {
  const container = $('#variables');
  container.innerHTML = state.exercise.variables.map((variable) => `
    <span class="variable-chip" title="${esc(variable.significado)}">
      <b>${esc(variable.simbolo)}</b>
      <span>${esc(variable.significado)}</span>
    </span>`).join('');
}

function renderEnunciado() {
  const text = state.exercise?.enunciado || '';
  const tokens = text.split(/(\s+)/);
  let index = 0;
  let activeRun = null;
  let html = '';

  const closeRun = () => {
    if (!activeRun) return;
    html += `<span class="mark" aria-hidden="true">${esc(activeRun)}</span></span>`;
    activeRun = null;
  };

  tokens.forEach((token) => {
    if (/^\s*$/.test(token)) {
      const nextMark = state.answers.annotations[index] || null;
      if (activeRun && activeRun === nextMark) html += token;
      else {
        closeRun();
        html += token;
      }
      return;
    }

    const tokenIndex = index;
    index += 1;
    const mark = state.answers.annotations[tokenIndex] || null;
    if (mark) {
      if (activeRun !== mark) {
        closeRun();
        html += `<span class="annotation-run" style="${annotationStyle(mark)}">`;
        activeRun = mark;
      }
    } else {
      closeRun();
    }

    const tokenStyle = mark ? ` style="${annotationStyle(mark)}"` : '';
    const aria = mark ? `${token}. Etiqueta: ${mark}` : `${token}. Sin etiqueta`;
    html += `<span class="token${mark ? ' has-marks' : ''}" data-token="${tokenIndex}" role="button" tabindex="0"${tokenStyle} aria-label="${esc(aria)}">${esc(token)}</span>`;
  });

  closeRun();
  $('#annotated-text').innerHTML = html;
}

function renderPremisesDetails() {
  const exercise = state.exercise;
  if (!exercise) return;

  $('#premises-details').innerHTML = `
    <summary>Ver premisas y conclusión en lenguaje natural</summary>
    <ol class="nl-premises">
      ${exercise.premisas.map((premise) => `<li><span>${esc(premise.texto)}</span></li>`).join('')}
    </ol>
    <p class="nl-conclusion"><b>∴</b><span>${esc(exercise.conclusion.texto)}</span></p>`;
}

function renderResults() {
  if (state.results.a1) Formalization.showFeedback(state.results.a1);
  if (state.results.a2) Fitch.showFeedback(state.results.a2);
  if (state.results.a3) TruthTable.showFeedback(state.results.a3);
}

/** Los apartados 2 y 3 muestran las premisas formalizadas del apartado 1:
 *  permanecen ocultos hasta que este se corrige. */
function syncSectionLocks() {
  const unlocked = Boolean(state.results.a1);
  const a2 = $('#apartado-2');
  const a3 = $('#apartado-3');
  const finalCard = $('#final-card');
  const note = $('#unlock-note');
  if (a2) a2.hidden = !unlocked;
  if (a3) a3.hidden = !unlocked;
  if (finalCard) finalCard.hidden = !unlocked;
  if (note) note.hidden = unlocked;
}

function renderSummary() {
  const container = $('#final-summary');
  if (!container) return;

  const rows = [
    { key: 'a1', label: 'Formalización', max: 1 },
    { key: 'a2', label: 'Deducción / Inferencia', max: 2 },
    { key: 'a3', label: 'Tabla de verdad', max: 2 },
  ];

  const complete = rows.every((row) => Boolean(state.results[row.key]));
  const total = complete ? round2(rows.reduce((sum, row) => sum + Number(state.results[row.key].score || 0), 0)) : null;

  container.innerHTML = `
    <div class="summary-grid">
      ${rows.map((row) => {
        const result = state.results[row.key];
        const score = result ? Number(result.score) || 0 : null;
        const tone = result ? scoreTone(score, row.max) : 'pending';
        const source = result ? (result.source === 'gemini' ? 'IA' : 'Corrección local') : 'Sin corregir';
        return `
          <div class="summary-item" ${result ? `data-state="${tone}"` : ''}>
            <div class="summary-item-head">
              <span>${row.label}</span>
              <span class="summary-score">${result ? formatScore(score) : '—'}<small> / ${row.max.toFixed(2)}</small></span>
            </div>
            <div class="summary-status">${source}</div>
            <div class="summary-bar"><span style="width:${result ? Math.max(0, Math.min(100, (score / row.max) * 100)) : 0}%"></span></div>
          </div>`;
      }).join('')}
    </div>
    <div class="summary-total">
      <div>
        <p class="eyebrow">Nota final</p>
        <div class="total-score">${complete ? formatScore(total) : '—'}<span>/ 5.00</span></div>
        <p class="total-meta">${complete ? `${formatScore(total * 2)} / 10 · ${qualitative(total)}` : 'Corrige los tres apartados para calcular la nota'}</p>
      </div>
      <div class="total-side">
        <div class="total-bar"><span style="width:${complete ? Math.max(0, Math.min(100, (total / 5) * 100)) : 0}%"></span></div>
        <div class="total-label"><span>0</span><span>5.00 puntos</span></div>
      </div>
    </div>`;
}

function qualitative(total) {
  if (total >= 4.5) return 'Excelente';
  if (total >= 4) return 'Sobresaliente';
  if (total >= 3) return 'Notable';
  if (total >= 2.5) return 'Aprobado';
  return 'Suspenso';
}

/* ------------------------------------------------------------------ */
/* Generación y ejemplos                                               */
/* ------------------------------------------------------------------ */

function hasProgress() {
  if (!state.answers) return false;
  if (Object.keys(state.answers.annotations).length) return true;
  if (Object.values(state.answers.formal).some((value) => String(value || '').trim())) return true;
  if (state.answers.fitch.steps.some((step) => step.formula.trim() || step.rule.trim() || step.refs.trim())) return true;
  if (state.answers.table.premises.some((column) => column.some((value) => value !== null))) return true;
  if (state.answers.table.aux.some((column) => column.cells.some((value) => value !== null))) return true;
  return Boolean(state.results.a1 || state.results.a2 || state.results.a3);
}

async function handleGenerate() {
  if (state.busy.generate) return;

  if (!hasApiKey()) {
    toast('Configura AI_API_KEY y AI_MODEL en .env para generar actividades. También puedes cargar un ejemplo.', 'warning');
    return;
  }

  if (hasProgress() && !window.confirm('Se perderán las respuestas de la actividad actual. ¿Quieres generar otra actividad?')) {
    return;
  }

  hideHeroError();
  state.busy.generate = true;
  updateBusyUI();
  $('#loading').hidden = false;
  $('#loading').scrollIntoView({ behavior: 'smooth', block: 'center' });

  try {
    const exercise = await generateExercise(state.difficulty);
    startExercise(exercise);
    toast('Actividad generada. Empieza por la formalización.', 'success');
  } catch (error) {
    showHeroError(error);
    toast(error?.message || 'No se pudo generar la actividad.', 'error');
  } finally {
    state.busy.generate = false;
    updateBusyUI();
    $('#loading').hidden = true;
  }
}

function startExercise(exercise) {
  state.exercise = exercise;
  state.answers = makeAnswers();
  state.results = emptyResults();
  state.activeAnnotation = null;
  state.historyId = null;
  state.demoOffset += exercise.fuente === 'demo' ? 1 : 0;

  renderWorkspace();
  setView('exercise');
  saveSession();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function handleDemo() {
  if (hasProgress() && !window.confirm('Se perderán las respuestas actuales. ¿Quieres cargar un ejemplo?')) return;

  const demo = demoForDifficulty(state.difficulty, state.demoOffset);
  const exercise = {
    ...demo,
    id: demo.id || `demo-${Date.now()}`,
    createdAt: new Date().toISOString(),
    fuente: 'demo',
  };

  hideHeroError();
  startExercise(exercise);
  toast('Ejemplo cargado. Puedes practicar sin API Key.', 'neutral');
}

function showHeroError(error) {
  const box = $('#hero-error');
  if (!box) return;

  box.innerHTML = `<strong>No se pudo generar la actividad</strong>${esc(error?.message || 'Error desconocido.')}`;
  box.hidden = false;
  box.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function hideHeroError() {
  const box = $('#hero-error');
  if (box) {
    box.hidden = true;
    box.innerHTML = '';
  }
}

/* ------------------------------------------------------------------ */
/* Corrección                                                          */
/* ------------------------------------------------------------------ */

async function runCorrection(key) {
  const exercise = state.exercise;

  if (key === 'a1') {
    const local = Formalization.review(exercise, state.answers.formal);
    if (!hasApiKey()) {
      return { ...local, warning: 'Corrección local. Revisa la configuración de IA en .env para recibir también una valoración detallada.' };
    }
    try {
      const ai = await correctFormalization(exercise, state.answers.formal, local);
      return Formalization.applyAi(local, ai, exercise.premisas.length);
    } catch (error) {
      return { ...local, warning: `La IA no respondió (${error.message}). Se muestra la corrección local.` };
    }
  }

  if (key === 'a2') {
    const local = Fitch.review(exercise, state.answers);
    if (!hasApiKey()) {
      return { ...local, warning: 'Corrección local. Revisa la configuración de IA en .env para recibir también una valoración detallada.' };
    }
    try {
      const ai = await correctFitch(exercise, state.answers.fitch, local);
      return Fitch.applyAi(local, ai);
    } catch (error) {
      return { ...local, warning: `La IA no respondió (${error.message}). Se muestra la corrección local.` };
    }
  }

  return TruthTable.review(exercise, state.answers);
}

function commitResult(key, result) {
  state.results[key] = result;
  if (key === 'a1') Formalization.showFeedback(result);
  if (key === 'a2') Fitch.showFeedback(result);
  if (key === 'a3') TruthTable.showFeedback(result);
  syncSectionLocks();
  renderSummary();
  maybeRecordCompletion();
  saveSession();
}

async function correctSection(key) {
  if (!state.exercise || state.busy.all || state.busy[key]) return;
  if (key !== 'a1' && !state.results.a1) {
    toast('Corrige primero el apartado 1 para desbloquear este apartado.', 'warning');
    return;
  }
  setBusy(key, true);

  try {
    const result = await runCorrection(key);
    commitResult(key, result);
    if (key === 'a2') {
      $('#feedback-a2 .solution-block')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
    const max = key === 'a1' ? '1.00' : '2.00';
    toast(`Apartado corregido: ${formatScore(result.score)} / ${max}`, 'success');
  } catch (error) {
    toast(error?.message || 'No se pudo corregir el apartado.', 'error');
  } finally {
    setBusy(key, false);
  }
}

async function correctAll() {
  if (!state.exercise || state.busy.all) return;
  if (state.busy.a1 || state.busy.a2 || state.busy.a3) return;

  if (!state.results.a1) {
    toast('Corrige primero el apartado 1 para desbloquear los siguientes apartados.', 'warning');
    return;
  }

  if (!hasProgress()) {
    toast('Completa al menos algún apartado antes de corregir.', 'warning');
    return;
  }

  if (!hasApiKey()) {
    toast('IA sin configurar: se usará la corrección local de los tres apartados.', 'warning');
  }

  state.busy.all = true;
  updateBusyUI();

  try {
    const [a1, a2, a3] = await Promise.all([
      runCorrection('a1'),
      runCorrection('a2'),
      runCorrection('a3'),
    ]);

    state.results = { a1, a2, a3 };
    Formalization.showFeedback(a1);
    Fitch.showFeedback(a2);
    TruthTable.showFeedback(a3);
    syncSectionLocks();
    renderSummary();
    maybeRecordCompletion();
    saveSession();

    const total = round2(a1.score + a2.score + a3.score);
    toast(`Nota final: ${formatScore(total)} / 5.00`, total >= 2.5 ? 'success' : 'warning');
    $('#final-card').scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (error) {
    toast(error?.message || 'No se pudo completar la corrección.', 'error');
  } finally {
    state.busy.all = false;
    updateBusyUI();
  }
}

function setBusy(key, value) {
  state.busy[key] = value;
  updateBusyUI();
}

function updateBusyUI() {
  const anySection = state.busy.a1 || state.busy.a2 || state.busy.a3;

  $$('[data-correct]').forEach((button) => {
    const key = button.dataset.correct;
    const loading = Boolean(state.busy[key]);
    button.disabled = loading || state.busy.all;
    button.classList.toggle('is-loading', loading);
    const label = button.querySelector('.btn-text');
    if (label) label.textContent = loading ? 'Corrigiendo…' : 'Corregir apartado';
  });

  const all = $('#correct-all');
  if (all) {
    all.disabled = state.busy.all || anySection;
    all.classList.toggle('is-loading', state.busy.all);
    const label = all.querySelector('.btn-text');
    if (label) label.textContent = state.busy.all ? 'Corrigiendo todo…' : 'Corregir todo y calcular nota';
  }

  const generate = $('#generate');
  if (generate) {
    generate.disabled = state.busy.generate;
    generate.classList.toggle('is-loading', state.busy.generate);
    generate.setAttribute('aria-busy', String(state.busy.generate));
    const label = generate.querySelector('.generate-label');
    if (label) label.textContent = state.busy.generate ? 'Generando…' : 'Generar actividad';
  }

  const reset = $('#reset-answers');
  if (reset) reset.disabled = state.busy.all;
}

/* ------------------------------------------------------------------ */
/* Reinicio y navegación                                               */
/* ------------------------------------------------------------------ */

function resetAnswers() {
  if (!state.exercise) return;
  if (!window.confirm('¿Vaciar todas tus respuestas? La actividad se mantiene.')) return;

  state.answers = makeAnswers();
  state.results = emptyResults();
  state.activeAnnotation = null;
  state.historyId = null;
  renderWorkspace();
  setView('exercise');
  saveSession();
  toast('Respuestas reiniciadas.', 'neutral');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function goHome() {
  setView('home');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function goExercise() {
  if (!state.exercise) return;
  setView('exercise');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

/* ------------------------------------------------------------------ */
/* Anotación del enunciado                                             */
/* ------------------------------------------------------------------ */

function syncAnnotationToolbar() {
  $$('#annot-toolbar [data-annot]').forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset.annot === state.activeAnnotation));
  });
}

function hexToRgba(hex, alpha) {
  const value = String(hex).replace('#', '');
  const r = parseInt(value.slice(0, 2), 16);
  const g = parseInt(value.slice(2, 4), 16);
  const b = parseInt(value.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function annotationVars(label) {
  const color = ANNOT_COLORS[label] || '#374151';
  return {
    '--annot-color': color,
    '--annot-bg': hexToRgba(color, 0.13),
    '--annot-soft': hexToRgba(color, 0.24),
    '--annot-border': hexToRgba(color, 0.45),
    '--token-color': color,
    '--token-bg': hexToRgba(color, 0.12),
    '--token-line': hexToRgba(color, 0.55),
  };
}

function annotationStyle(label) {
  return Object.entries(annotationVars(label))
    .map(([key, value]) => `${key}:${value}`)
    .join(';');
}

function applyAnnotationPalette() {
  $$('#annot-toolbar [data-annot]').forEach((button) => {
    const vars = annotationVars(button.dataset.annot);
    Object.entries(vars).forEach(([key, value]) => button.style.setProperty(key, value));
  });
}

function setAnnotationLabel(tokenIndex, label, mode) {
  const current = state.answers.annotations[tokenIndex] || null;

  if (mode === 'remove') {
    if (current !== label) return false;
    delete state.answers.annotations[tokenIndex];
    return true;
  }

  // Una palabra solo puede tener una etiqueta: si ya tenía otra, se sustituye.
  if (current === label) return false;
  state.answers.annotations[tokenIndex] = label;
  return true;
}

function toggleAnnotation(tokenIndex, label) {
  const current = state.answers.annotations[tokenIndex] || null;
  const mode = current === label ? 'remove' : 'set';
  if (!setAnnotationLabel(tokenIndex, label, mode)) return;

  renderEnunciado();
  saveSession();
  const token = document.querySelector(`[data-token="${tokenIndex}"]`);
  if (token) token.focus();
}

function paintAnnotationToken(tokenIndex) {
  if (!annotationDrag) return;
  if (!setAnnotationLabel(tokenIndex, annotationDrag.label, annotationDrag.mode)) return;

  annotationDrag.changed = true;
  updateTokenAnnotationVisual(tokenIndex, state.answers.annotations[tokenIndex] || null);
  saveSession();
}

function updateTokenAnnotationVisual(tokenIndex, mark) {
  const token = document.querySelector(`#annotated-text [data-token="${tokenIndex}"]`);
  if (!token) return;

  if (mark) {
    token.classList.add('has-marks');
    token.setAttribute('style', annotationStyle(mark));
  } else {
    token.classList.remove('has-marks');
    token.removeAttribute('style');
  }
}

function beginAnnotationDrag(event) {
  if (event.pointerType === 'mouse' && event.button !== 0) return;

  const token = event.target.closest('[data-token]');
  if (!token) return;

  if (!state.activeAnnotation) {
    toast('Elige primero una etiqueta de la barra de anotación.', 'neutral');
    return;
  }

  const tokenIndex = Number(token.dataset.token);
  if (!Number.isFinite(tokenIndex)) return;

  const current = state.answers.annotations[tokenIndex] || null;
  const mode = current === state.activeAnnotation ? 'remove' : 'set';

  if (event.pointerType === 'mouse') event.preventDefault();

  annotationDrag = {
    label: state.activeAnnotation,
    mode,
    pointerId: event.pointerId,
    visited: new Set([tokenIndex]),
    changed: false,
  };

  document.body.classList.add('is-annotating');
  const container = $('#annotated-text');
  if (container) {
    try { container.setPointerCapture(event.pointerId); } catch { /* captura no disponible */ }
  }

  paintAnnotationToken(tokenIndex);
}

function continueAnnotationDrag(event) {
  if (!annotationDrag || event.pointerId !== annotationDrag.pointerId) return;

  const container = $('#annotated-text');
  if (!container) return;

  const target = document.elementFromPoint(event.clientX, event.clientY);
  const token = target?.closest?.('[data-token]');
  if (!token || !container.contains(token)) return;

  const tokenIndex = Number(token.dataset.token);
  if (!Number.isFinite(tokenIndex) || annotationDrag.visited.has(tokenIndex)) return;

  annotationDrag.visited.add(tokenIndex);
  paintAnnotationToken(tokenIndex);
}

function endAnnotationDrag(event) {
  if (!annotationDrag) return;
  if (event && event.pointerId !== undefined && event.pointerId !== annotationDrag.pointerId) return;

  const container = $('#annotated-text');
  if (container) {
    try { container.releasePointerCapture(annotationDrag.pointerId); } catch { /* ya liberada */ }
  }

  const changed = annotationDrag.changed;
  annotationDrag = null;
  document.body.classList.remove('is-annotating');
  if (changed) renderEnunciado();
}

function clearAnnotations() {
  if (!Object.keys(state.answers.annotations).length) return;
  state.answers.annotations = {};
  renderEnunciado();
  saveSession();
  toast('Anotaciones borradas.', 'neutral');
}

/* ------------------------------------------------------------------ */
/* Barra de símbolos                                                   */
/* ------------------------------------------------------------------ */

function insertSymbol(symbol) {
  if (!lastField || !document.body.contains(lastField)) {
    toast('Selecciona primero un campo de fórmula y coloca el cursor donde quieras insertar.', 'warning');
    return;
  }

  const start = lastField.selectionStart ?? lastField.value.length;
  const end = lastField.selectionEnd ?? start;
  const value = lastField.value;

  lastField.value = value.slice(0, start) + symbol + value.slice(end);
  lastField.focus();
  const cursor = start + symbol.length;
  try { lastField.setSelectionRange(cursor, cursor); } catch { /* algunos campos no lo admiten */ }
  lastField.dispatchEvent(new Event('input', { bubbles: true }));
}

function syncDifficulty() {
  $$('#difficulty [data-difficulty]').forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset.difficulty === state.difficulty));
  });
}

function selectRuleSheet(index) {
  $$('#rules-tabs [data-rule-tab]').forEach((tab) => {
    tab.setAttribute('aria-pressed', String(Number(tab.dataset.ruleTab) === index));
  });
  $$('#rules-pages [data-rule-sheet]').forEach((sheet) => {
    sheet.hidden = Number(sheet.dataset.ruleSheet) !== index;
  });
}

/* ------------------------------------------------------------------ */
/* Eventos estáticos                                                   */
/* ------------------------------------------------------------------ */

function bindStaticUI() {
  $$('#difficulty [data-difficulty]').forEach((button) => {
    button.addEventListener('click', () => {
      state.difficulty = button.dataset.difficulty;
      syncDifficulty();
      saveSession();
    });
  });

  $('#load-demo').addEventListener('click', handleDemo);
  $('#open-rules').addEventListener('click', () => {
    selectRuleSheet(0);
    $('#rules-dialog').showModal();
  });
  $('#close-rules').addEventListener('click', () => $('#rules-dialog').close());
  $('#rules-tabs').addEventListener('click', (event) => {
    const tab = event.target.closest('[data-rule-tab]');
    if (tab) selectRuleSheet(Number(tab.dataset.ruleTab));
  });
  $('#rules-dialog').addEventListener('click', (event) => {
    if (event.target === event.currentTarget) event.currentTarget.close();
  });
  $('#new-activity').addEventListener('click', goHome);
  $('#back-to-exercise').addEventListener('click', goExercise);
  $('#reset-answers').addEventListener('click', resetAnswers);
  $('#correct-all').addEventListener('click', correctAll);

  /* Historial */
  $('#history-toggle').addEventListener('click', openHistoryDrawer);
  $('#history-close').addEventListener('click', closeHistoryDrawer);
  $('#history-backdrop').addEventListener('click', closeHistoryDrawer);
  $('#history-clear').addEventListener('click', clearHistory);
  $('#history-list').addEventListener('click', (event) => {
    const item = event.target.closest('[data-history-open]');
    if (item) openHistoryEntry(item.dataset.historyOpen);
  });

  $('#workspace').addEventListener('click', (event) => {
    const button = event.target.closest('[data-correct]');
    if (button) correctSection(button.dataset.correct);
  });

  $('#brand-home').addEventListener('click', (event) => {
    event.preventDefault();
    if (state.exercise) goExercise();
    else goHome();
  });

  /* Anotación */
  $('#annot-toolbar').addEventListener('click', (event) => {
    const clear = event.target.closest('#annot-clear');
    if (clear) {
      clearAnnotations();
      return;
    }
    const button = event.target.closest('[data-annot]');
    if (!button) return;
    const label = button.dataset.annot;
    state.activeAnnotation = state.activeAnnotation === label ? null : label;
    syncAnnotationToolbar();
  });

  $('#annotated-text').addEventListener('pointerdown', beginAnnotationDrag);
  $('#annotated-text').addEventListener('pointermove', continueAnnotationDrag);
  window.addEventListener('pointerup', endAnnotationDrag);
  window.addEventListener('pointercancel', endAnnotationDrag);
  window.addEventListener('blur', endAnnotationDrag);

  $('#annotated-text').addEventListener('keydown', (event) => {
    if ((event.key === 'Enter' || event.key === ' ') && event.target.matches('.token')) {
      event.preventDefault();
      if (!state.activeAnnotation) {
        toast('Elige primero una etiqueta de la barra de anotación.', 'neutral');
        return;
      }
      toggleAnnotation(Number(event.target.dataset.token), state.activeAnnotation);
    }
  });

  /* Símbolos */
  $('#symbol-bar').addEventListener('mousedown', (event) => {
    if (event.target.closest('[data-symbol]')) event.preventDefault();
  });
  $('#symbol-bar').addEventListener('click', (event) => {
    const button = event.target.closest('[data-symbol]');
    if (button) insertSymbol(button.dataset.symbol);
  });

  document.addEventListener('focusin', (event) => {
    const target = event.target;
    if (!(target instanceof HTMLInputElement) && !(target instanceof HTMLTextAreaElement)) return;
    if (['password', 'checkbox', 'radio', 'file'].includes(target.type)) return;
    lastField = target;
  });

  document.addEventListener('keydown', (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault();
      correctAll();
    }
    if (event.key === 'Escape') {
      if (state.activeAnnotation) {
        state.activeAnnotation = null;
        syncAnnotationToolbar();
      }
      closeHistoryDrawer();
    }
  });

  window.addEventListener('beforeunload', saveNow);
}
