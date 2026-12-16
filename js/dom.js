/** Pequeñas utilidades de DOM compartidas por la aplicación. */

export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

const ESCAPES = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ESCAPES[char]);
}

export function uid() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function toast(message, tone = 'neutral', duration = 3800) {
  const region = $('#toast-region');
  if (!region) return;

  const element = document.createElement('div');
  element.className = 'toast';
  element.dataset.tone = tone;
  element.setAttribute('role', 'status');
  element.textContent = message;
  region.append(element);

  window.setTimeout(() => {
    element.classList.add('is-out');
    window.setTimeout(() => element.remove(), 260);
  }, duration);
}

export function debounce(fn, wait = 250) {
  let timer = null;
  return (...args) => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => fn(...args), wait);
  };
}

export function scoreTone(score, max) {
  const ratio = max ? score / max : 0;
  if (ratio >= 0.85) return 'success';
  if (ratio >= 0.5) return 'warning';
  return 'error';
}

export function formatScore(value) {
  return Number(value || 0).toFixed(2);
}
