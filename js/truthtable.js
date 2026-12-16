/** Apartado 3: tabla de verdad binaria de 0 y 1, con corrección celda a celda. */

import {
  VARS,
  parseFormula,
  tryParseFormula,
  astToString,
  evaluate,
  truthAssignments,
  buildConditional,
  classify,
  round2,
  clamp,
} from './logic.js';
import { $, esc, uid, scoreTone, formatScore } from './dom.js';

const CLASS_LABELS = {
  tautologia: 'Tautología (válido)',
  contingencia: 'Contingencia (no válido)',
  contradiccion: 'Contradicción (no válido)',
};

const TOTAL_CELLS = 48;

let ctx = null;
let bound = false;
let rootEl = null;
let cachedExercise = null;
let cachedRef = null;

export function createAnswers() {
  return {
    aux: [],
    premises: [0, 1, 2, 3].map(() => Array(8).fill(null)),
    classification: null,
  };
}

export function normalizeAnswers(raw) {
  const base = createAnswers();
  if (!raw || typeof raw !== 'object') return base;

  const normalizeRow = (row) => Array.from({ length: 8 }, (_, index) => {
    const value = Array.isArray(row) ? row[index] : null;
    return value === 0 || value === 1 ? value : null;
  });

  return {
    aux: Array.isArray(raw.aux)
      ? raw.aux.slice(0, 4).map((column) => ({
        id: column.id || uid(),
        formula: String(column.formula || '¬a'),
        cells: normalizeRow(column.cells),
      }))
      : [],
    premises: [0, 1, 2, 3].map((index) => normalizeRow(raw.premises?.[index])),
    classification: ['tautologia', 'contingencia', 'contradiccion'].includes(raw.classification)
      ? raw.classification
      : null,
  };
}

/* ------------------------------------------------------------------ */
/* Referencia                                                          */
/* ------------------------------------------------------------------ */

function buildReference(exercise) {
  const premiseAsts = exercise.premisas.map((premise) => parseFormula(premise.formal));
  const conclusionAst = parseFormula(exercise.conclusion.formal);
  const rows = truthAssignments(VARS);
  const pVals = rows.map((row) => premiseAsts.map((ast) => evaluate(ast, row.env)));
  const cVals = rows.map((row) => evaluate(conclusionAst, row.env));
  const conj = pVals.map((values) => (values.every((value) => value === 1) ? 1 : 0));
  const cond = conj.map((value, index) => (value === 1 && cVals[index] === 0 ? 0 : 1));
  const condAst = buildConditional(premiseAsts, conclusionAst);

  const conclusionText = astToString(conclusionAst);
  const needsParens = ['imp', 'iff', 'and', 'or'].includes(conclusionAst.type);
  const conclusionLabel = needsParens ? `(${conclusionText})` : conclusionText;
  const condLabel = `α → ${conclusionLabel}`;

  return {
    rows,
    pVals,
    cVals,
    conj,
    cond,
    cls: classify(condAst),
    condAst,
    premiseAsts,
    conclusionAst,
    conclusionLabel,
    condLabel,
  };
}

function getReference() {
  const exercise = ctx?.exercise;
  if (!exercise) return null;
  if (cachedExercise === exercise && cachedRef) return cachedRef;
  cachedExercise = exercise;
  try {
    cachedRef = buildReference(exercise);
  } catch {
    cachedRef = null;
  }
  return cachedRef;
}

/* ------------------------------------------------------------------ */
/* Montaje                                                             */
/* ------------------------------------------------------------------ */

export function mount(root, context) {
  rootEl = root;
  ctx = context;

  if (!bound) {
    root.addEventListener('click', onClick);
    root.addEventListener('input', onInput);
    root.addEventListener('keydown', onKeydown);
    bound = true;
  }

  renderPremises();
  render();
  const slot = $('#feedback-a3');
  if (slot) slot.innerHTML = '';
}

function table() {
  return ctx.answers.table;
}

function renderPremises() {
  const container = $('#tt-premises');
  if (!container || !ctx) return;

  const exercise = ctx.exercise;
  const ref = getReference();
  const condLabel = ref?.condLabel || `α → ${exercise.conclusion.formal}`;

  const premiseChips = exercise.premisas.map((premise, index) => `
    <span class="tt-premise-chip" title="${esc(premise.texto)}">
      <b>P${index + 1}</b><span>${esc(premise.formal)}</span>
    </span>`).join('');

  container.innerHTML = `
    <span class="tt-premises-label">Premisas</span>
    <div class="tt-premise-chips">
      ${premiseChips}
      <span class="tt-premise-chip is-goal" title="${esc(exercise.conclusion.texto)}">
        <b>⊢</b><span>${esc(exercise.conclusion.formal)}</span>
      </span>
    </div>
    <div class="tt-premises-extra">
      <span>α = P1 ∧ P2 ∧ P3 ∧ P4</span>
      <span>Resultado = ${esc(condLabel)}</span>
    </div>`;
}

function onClick(event) {
  if (!ctx) return;

  if (event.target.closest('#tt-add-aux')) {
    addAuxColumn();
    return;
  }

  if (event.target.closest('#tt-clear')) {
    clearTable();
    return;
  }

  const removeAux = event.target.closest('[data-aux-remove]');
  if (removeAux) {
    table().aux = table().aux.filter((column) => column.id !== removeAux.dataset.auxRemove);
    render();
    ctx.save();
    return;
  }

  const classButton = event.target.closest('[data-tt-class]');
  if (classButton) {
    const value = classButton.dataset.ttClass;
    table().classification = table().classification === value ? null : value;
    syncClassification();
    ctx.save();
    return;
  }

  const cell = event.target.closest('[data-tt]');
  if (cell) {
    const current = getCellValue(cell);
    const next = current === null ? 1 : current === 1 ? 0 : 1;
    setCellValue(cell, next);
  }
}

function onInput(event) {
  const input = event.target.closest('[data-aux-formula]');
  if (!input || !ctx) return;
  const column = table().aux.find((item) => item.id === input.dataset.auxFormula);
  if (!column) return;
  column.formula = input.value;
  ctx.save();
}

function onKeydown(event) {
  const cell = event.target.closest('[data-tt]');
  if (!cell) return;

  if (event.key === '0' || event.key === '1') {
    event.preventDefault();
    setCellValue(cell, Number(event.key));
    return;
  }

  if (event.key === 'Backspace' || event.key === 'Delete') {
    event.preventDefault();
    setCellValue(cell, null);
    return;
  }

  if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) {
    event.preventDefault();
    moveFocus(cell, event.key);
  }
}

function moveFocus(cell, key) {
  const cells = [...rootEl.querySelectorAll('.tt-cell')];
  if (!cells.length) return;

  if (key === 'ArrowLeft' || key === 'ArrowRight') {
    const index = cells.indexOf(cell);
    const target = cells[index + (key === 'ArrowRight' ? 1 : -1)];
    if (target) target.focus();
    return;
  }

  const row = Number(cell.dataset.row) + (key === 'ArrowDown' ? 1 : -1);
  const target = cells.find((item) => item.dataset.key === cell.dataset.key && Number(item.dataset.row) === row);
  if (target) target.focus();
}

/* ------------------------------------------------------------------ */
/* Celdas                                                              */
/* ------------------------------------------------------------------ */

function getCellValue(cell) {
  const type = cell.dataset.tt;
  const row = Number(cell.dataset.row);

  if (type === 'premise') return table().premises[Number(cell.dataset.col)]?.[row] ?? null;
  if (type === 'aux') {
    const column = table().aux.find((item) => item.id === cell.dataset.aux);
    return column?.cells[row] ?? null;
  }
  return null;
}

function setCellValue(cell, value) {
  const type = cell.dataset.tt;
  const row = Number(cell.dataset.row);

  if (type === 'premise') {
    const column = Number(cell.dataset.col);
    table().premises[column][row] = value;
  } else if (type === 'aux') {
    const column = table().aux.find((item) => item.id === cell.dataset.aux);
    if (!column) return;
    column.cells[row] = value;
  } else {
    return;
  }

  cell.textContent = value === null ? '' : String(value);
  cell.classList.toggle('is-empty', value === null);
  clearStatuses();
  updateDerivedRow(row);
  ctx.save();
}

function clearStatuses() {
  if (!rootEl) return;
  rootEl.querySelectorAll('.tt-cell[data-status]').forEach((cell) => {
    const value = getCellValue(cell);
    cell.textContent = value === null ? '' : String(value);
    cell.classList.toggle('is-empty', value === null);
  });
  rootEl.querySelectorAll('[data-status]').forEach((element) => element.removeAttribute('data-status'));
  rootEl.querySelectorAll('.expected').forEach((element) => element.remove());
  rootEl.querySelectorAll('.tt-derived').forEach((element) => element.classList.remove('is-ok', 'is-bad'));
  for (let row = 0; row < 8; row += 1) updateDerivedRow(row);
}

function derivedConjunction(data, row) {
  const values = data.premises.map((column) => column[row]);
  if (values.some((value) => value === null)) return null;
  return values.every((value) => value === 1) ? 1 : 0;
}

function derivedConditional(data, ref, row) {
  const conjunction = derivedConjunction(data, row);
  if (conjunction === null || !ref) return null;
  return conjunction === 1 && ref.cVals[row] === 0 ? 0 : 1;
}

function updateDerivedRow(row) {
  const data = table();
  const ref = getReference();
  const conjunction = derivedConjunction(data, row);
  const conditional = derivedConditional(data, ref, row);
  const conjCell = rootEl.querySelector(`[data-derived="conj"][data-row="${row}"]`);
  const condCell = rootEl.querySelector(`[data-derived="cond"][data-row="${row}"]`);
  if (conjCell) conjCell.textContent = conjunction === null ? '·' : String(conjunction);
  if (condCell) condCell.textContent = conditional === null ? '·' : String(conditional);
}

/* ------------------------------------------------------------------ */
/* Render                                                              */
/* ------------------------------------------------------------------ */

function render() {
  const container = $('#tt-container');
  if (!container || !ctx) return;

  const data = table();
  const aux = data.aux;
  const ref = getReference();
  const condLabel = ref?.condLabel || 'α → c';
  const conjLabel = 'α';

  const auxHeaders = aux.map((column) => `
    <th class="tt-aux-head group-start">
      <input class="tt-aux-input mono" data-aux-formula="${esc(column.id)}" value="${esc(column.formula)}"
             placeholder="¬a" spellcheck="false" autocomplete="off" title="${esc(column.formula)}"
             aria-label="Fórmula de la columna auxiliar">
      <button type="button" class="tt-aux-remove" data-aux-remove="${esc(column.id)}"
              title="Eliminar columna auxiliar" aria-label="Eliminar columna auxiliar">×</button>
    </th>`).join('');

  const auxGroup = aux.length
    ? `<th colspan="${aux.length}" class="group-start">Auxiliares</th>`
    : '';

  const rows = truthAssignments(VARS).map((assignment, row) => {
    const auxCells = aux.map((column) => cellHtml({
      kind: 'aux',
      row,
      value: column.cells[row],
      key: `aux:${column.id}`,
      aux: column.id,
      label: `Columna auxiliar ${column.formula || ''}, fila ${row + 1}`,
    })).join('');

    const premiseCells = [0, 1, 2, 3].map((column) => cellHtml({
      kind: 'premise',
      row,
      value: data.premises[column][row],
      key: `premise:${column}`,
      col: column,
      label: `Premisa ${column + 1}, fila ${row + 1}`,
    })).join('');

    const conjunction = derivedConjunction(data, row);
    const conditional = derivedConditional(data, ref, row);

    return `
      <tr>
        <th class="tt-index" scope="row" title="Asignación ${assignment.bits.join('')}">${row + 1}</th>
        <td class="tt-base">${assignment.bits[0]}</td>
        <td class="tt-base">${assignment.bits[1]}</td>
        <td class="tt-base">${assignment.bits[2]}</td>
        ${auxCells}
        ${premiseCells}
        <td class="tt-derived" data-derived="conj" data-row="${row}" title="Se calcula automáticamente">${conjunction === null ? '·' : conjunction}</td>
        <td class="tt-derived" data-derived="cond" data-row="${row}" title="Se calcula automáticamente">${conditional === null ? '·' : conditional}</td>
      </tr>`;
  }).join('');

  const auxCols = aux.map(() => '<col class="tt-col-aux">').join('');

  container.innerHTML = `
    <table class="tt">
      <colgroup>
        <col class="tt-col-index">
        <col span="3">
        ${auxCols}
        <col span="4">
        <col class="tt-col-conj">
        <col class="tt-col-cond">
      </colgroup>
      <thead>
        <tr class="tt-groups">
          <th rowspan="2" class="tt-index">#</th>
          <th colspan="3" class="group-start">Base</th>
          ${auxGroup}
          <th colspan="4" class="group-start">Premisas</th>
          <th colspan="2" class="group-start">Resultado</th>
        </tr>
        <tr>
          <th>a</th><th>b</th><th>c</th>
          ${auxHeaders}
          <th class="group-start">P1</th><th>P2</th><th>P3</th><th>P4</th>
          <th class="group-start tt-derived-head" title="α = P1 ∧ P2 ∧ P3 ∧ P4">${conjLabel}</th>
          <th class="tt-derived-head" title="${esc(condLabel)}">${esc(condLabel)}</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>`;

  syncClassification();
}

function cellHtml({ kind, row, value, key, col, aux, label }) {
  const dataCol = col === undefined ? '' : ` data-col="${col}"`;
  const dataAux = aux === undefined ? '' : ` data-aux="${esc(aux)}"`;
  return `
    <td class="tt-cell-td">
      <button type="button" class="tt-cell${value === null ? ' is-empty' : ''}"
              data-tt="${kind}" data-row="${row}" data-key="${esc(key)}"${dataCol}${dataAux}
              aria-label="${esc(label)}">${value === null ? '' : value}</button>
    </td>`;
}

function syncClassification() {
  const value = table()?.classification;
  document.querySelectorAll('#tt-classification [data-tt-class]').forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset.ttClass === value));
  });
}

function addAuxColumn() {
  if (table().aux.length >= 4) {
    ctx.toast('Puedes añadir como máximo cuatro columnas auxiliares.', 'warning');
    return;
  }
  table().aux.push({ id: uid(), formula: '¬a', cells: Array(8).fill(null) });
  render();
  ctx.save();
  const inputs = rootEl.querySelectorAll('[data-aux-formula]');
  const last = inputs[inputs.length - 1];
  if (last) {
    last.focus();
    last.select();
  }
}

function clearTable() {
  if (!window.confirm('¿Vaciar todos los valores de la tabla? Las columnas auxiliares se mantienen.')) return;
  const data = table();
  data.premises = [0, 1, 2, 3].map(() => Array(8).fill(null));
  data.aux.forEach((column) => { column.cells = Array(8).fill(null); });
  data.classification = null;
  render();
  ctx.save();
  ctx.toast('Tabla vaciada.', 'neutral');
}

/* ------------------------------------------------------------------ */
/* Corrección local                                                    */
/* ------------------------------------------------------------------ */

export function review(exercise, answers) {
  let ref;
  try {
    ref = buildReference(exercise);
  } catch (error) {
    return {
      score: 0,
      source: 'local',
      summary: 'No se pudo construir la tabla de referencia.',
      items: [],
      correct: 0,
      total: TOTAL_CELLS,
      classOk: false,
      expectedClass: null,
      ref: null,
      warning: error.message,
    };
  }

  const data = answers.table;
  let correct = 0;
  const total = TOTAL_CELLS;
  const premiseCorrect = [0, 0, 0, 0];
  let conjCorrect = 0;
  let condCorrect = 0;

  for (let row = 0; row < 8; row += 1) {
    for (let column = 0; column < 4; column += 1) {
      if (data.premises[column][row] === ref.pVals[row][column]) {
        correct += 1;
        premiseCorrect[column] += 1;
      }
    }

    const conjunction = derivedConjunction(data, row);
    if (conjunction !== null && conjunction === ref.conj[row]) {
      correct += 1;
      conjCorrect += 1;
    }

    const conditional = derivedConditional(data, ref, row);
    if (conditional !== null && conditional === ref.cond[row]) {
      correct += 1;
      condCorrect += 1;
    }
  }

  const classOk = data.classification === ref.cls;
  const score = round2(clamp(1.8 * (correct / total) + (classOk ? 0.2 : 0), 0, 2));

  const items = [
    {
      label: 'Premisas (P1–P4)',
      ok: premiseCorrect.every((count) => count === 8),
      detail: `${premiseCorrect.reduce((sum, count) => sum + count, 0)}/32 celdas correctas.`,
    },
    {
      label: 'Conjunción de premisas (α)',
      ok: conjCorrect === 8,
      detail: `${conjCorrect}/8 celdas correctas. Se calcula a partir de tus premisas.`,
    },
    {
      label: `Condicional final (${ref.condLabel})`,
      ok: condCorrect === 8,
      detail: `${condCorrect}/8 celdas correctas. Se calcula a partir de tu conjunción y de la conclusión del ejercicio.`,
    },
    {
      label: 'Clasificación',
      ok: classOk,
      detail: classOk
        ? 'La clasificación es correcta.'
        : `La clasificación correcta es: ${CLASS_LABELS[ref.cls]}.`,
    },
  ];

  const auxStats = checkAuxColumns(data);
  if (auxStats.total > 0) {
    items.push({
      label: 'Columnas auxiliares',
      ok: auxStats.ok,
      detail: auxStats.detail,
    });
  }

  let summary;
  if (correct === total && classOk) summary = '¡Tabla completa y correcta!';
  else if (correct === 0 && data.classification === null) summary = 'La tabla todavía está vacía.';
  else summary = `${correct} de ${total} celdas correctas y clasificación ${classOk ? 'acertada' : 'incorrecta'}.`;

  return {
    score,
    source: 'local',
    summary,
    items,
    correct,
    total,
    classOk,
    expectedClass: ref.cls,
    ref,
    warning: '',
  };
}

function checkAuxColumns(data) {
  if (!data.aux.length) return { total: 0, correct: 0, ok: true, detail: '' };

  let total = 0;
  let correct = 0;
  const errors = [];

  for (const column of data.aux) {
    const parsed = tryParseFormula(column.formula);
    if (!parsed.ok) {
      errors.push(`«${column.formula || 'sin fórmula'}» no se puede leer.`);
      continue;
    }

    for (let row = 0; row < 8; row += 1) {
      total += 1;
      const expected = evaluate(parsed.ast, truthAssignments(VARS)[row].env);
      if (column.cells[row] === expected) correct += 1;
    }
  }

  const detail = errors.length
    ? `Revisa la fórmula de la columna auxiliar: ${errors.join(' ')}`
    : `${correct}/${total} celdas correctas en las columnas auxiliares. No afectan a la puntuación.`;

  return { total, correct, ok: errors.length === 0 && correct === total, detail };
}

/* ------------------------------------------------------------------ */
/* Presentación                                                        */
/* ------------------------------------------------------------------ */

export function showFeedback(result) {
  const slot = $('#feedback-a3');
  if (!slot || !result) return;

  applyCellStatuses(result);

  const tone = scoreTone(result.score, 2);
  slot.innerHTML = `
    <article class="feedback" data-tone="${tone}">
      <header class="feedback-head">
        <div class="feedback-score">
          <strong>${formatScore(result.score)}</strong><span>/ 2.00</span>
        </div>
        <div class="feedback-tags">
          <span class="tag">Corrección local</span>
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
                <span class="check-detail">${esc(item.detail)}</span>
              </div>
            </li>`).join('')}
        </ul>
        ${result.ref ? referenceTable(result.ref) : ''}
        <p class="feedback-note">Las respuestas correctas se marcan en verde; las incorrectas muestran el valor esperado en rojo. Las columnas auxiliares no suman puntos.</p>
      </div>
    </article>`;
}

function applyCellStatuses(result) {
  clearStatuses();
  if (!result.ref || !ctx) return;

  const ref = result.ref;
  const data = table();

  for (let row = 0; row < 8; row += 1) {
    for (let column = 0; column < 4; column += 1) {
      const cell = rootEl.querySelector(`[data-tt="premise"][data-col="${column}"][data-row="${row}"]`);
      if (cell) applyStatus(cell, data.premises[column][row] === ref.pVals[row][column], ref.pVals[row][column]);
    }

    const conjunction = derivedConjunction(data, row);
    const conjCell = rootEl.querySelector(`[data-derived="conj"][data-row="${row}"]`);
    if (conjCell) applyDerivedStatus(conjCell, conjunction === ref.conj[row], ref.conj[row]);

    const conditional = derivedConditional(data, ref, row);
    const condCell = rootEl.querySelector(`[data-derived="cond"][data-row="${row}"]`);
    if (condCell) applyDerivedStatus(condCell, conditional === ref.cond[row], ref.cond[row]);

    for (const column of data.aux) {
      const parsed = tryParseFormula(column.formula);
      if (!parsed.ok) continue;
      const expected = evaluate(parsed.ast, truthAssignments(VARS)[row].env);
      const cell = rootEl.querySelector(`[data-tt="aux"][data-aux="${cssEscape(column.id)}"][data-row="${row}"]`);
      if (cell) applyStatus(cell, column.cells[row] === expected, expected);
    }
  }
}

function applyStatus(cell, ok, expected) {
  cell.dataset.status = ok ? 'ok' : 'bad';
  if (!ok) {
    cell.textContent = String(expected);
    cell.classList.remove('is-empty');
  }
}

function applyDerivedStatus(cell, ok, expected) {
  cell.classList.add(ok ? 'is-ok' : 'is-bad');
  if (!ok) cell.textContent = String(expected);
}

function cssEscape(value) {
  if (window.CSS && CSS.escape) return CSS.escape(value);
  return String(value).replace(/["\\]/g, '\\$&');
}

function referenceTable(ref) {
  const condLabel = ref.condLabel || 'α → c';
  const rows = ref.rows.map((assignment, index) => `
    <tr>
      <th>${assignment.bits.join('')}</th>
      ${ref.pVals[index].map((value) => `<td>${value}</td>`).join('')}
      <td>${ref.conj[index]}</td>
      <td>${ref.cond[index]}</td>
    </tr>`).join('');

  return `
    <details class="reference-table">
      <summary>Ver la tabla correcta</summary>
      <div class="table-wrap">
        <table class="tt tt-mini">
          <thead>
            <tr><th>a b c</th><th>P1</th><th>P2</th><th>P3</th><th>P4</th><th>α</th><th>${esc(condLabel)}</th></tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
      <p class="reference-caption">Clasificación de ${esc(condLabel)}: <strong>${CLASS_LABELS[ref.cls]}</strong>.</p>
    </details>`;
}
