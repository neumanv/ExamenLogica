/**
 * Ejercicios de ejemplo para practicar sin API Key y probar la aplicación.
 * Las formalizaciones son la referencia de corrección.
 */

export const DEMOS = [
  {
    id: 'demo-lluvia',
    fuente: 'demo',
    difficulty: 'basico',
    tema: 'El partido de fútbol',
    variables: [
      { simbolo: 'a', significado: 'Llueve' },
      { simbolo: 'b', significado: 'La calle se moja' },
      { simbolo: 'c', significado: 'Se cancela el partido' },
    ],
    enunciado:
      'Si llueve, la calle se moja. Si la calle se moja, se cancela el partido. Sabemos que llueve. Además, si el partido no se cancela, entonces no llueve. Por tanto, se cancela el partido.',
    premisas: [
      { texto: 'Si llueve, la calle se moja.', formal: 'a → b' },
      { texto: 'Si la calle se moja, se cancela el partido.', formal: 'b → c' },
      { texto: 'Llueve.', formal: 'a' },
      { texto: 'Si el partido no se cancela, entonces no llueve.', formal: '¬c → ¬a' },
    ],
    conclusion: { texto: 'Se cancela el partido.', formal: 'c' },
    validez: true,
    justificacion:
      'De la premisa 1 y la premisa 3 se sigue b por modus ponens. De la premisa 2 y b se sigue c. La premisa 4 es la contrapositiva de la 1 y no es necesaria para la deducción.',
    contraejemplo: '',
    esquema_prueba: [
      { nivel: 0, formula: 'b', regla: 'E→', referencias: '1, 3' },
      { nivel: 0, formula: 'c', regla: 'E→', referencias: '2, 5' },
    ],
  },
  {
    id: 'demo-sospechoso',
    fuente: 'demo',
    difficulty: 'examen',
    tema: 'La investigación policial',
    variables: [
      { simbolo: 'a', significado: 'El sospechoso estaba en la ciudad' },
      { simbolo: 'b', significado: 'El sospechoso tiene coartada' },
      { simbolo: 'c', significado: 'El sospechoso es culpable' },
    ],
    enunciado:
      'Si el sospechoso estaba en la ciudad, entonces tiene coartada. Tiene coartada o es culpable. No es cierto que tenga coartada y sea culpable. El sospechoso no estaba en la ciudad. Por tanto, el sospechoso es culpable.',
    premisas: [
      { texto: 'Si el sospechoso estaba en la ciudad, entonces tiene coartada.', formal: 'a → b' },
      { texto: 'Tiene coartada o es culpable.', formal: 'b ∨ c' },
      { texto: 'No es cierto que tenga coartada y sea culpable.', formal: '¬(b ∧ c)' },
      { texto: 'El sospechoso no estaba en la ciudad.', formal: '¬a' },
    ],
    conclusion: { texto: 'El sospechoso es culpable.', formal: 'c' },
    validez: false,
    justificacion:
      'No es válido. La coartada y la culpa se excluyen, pero el sospechoso puede tener coartada sin ser culpable. Las premisas no obligan a que sea culpable.',
    contraejemplo:
      'a=0, b=1, c=0: las cuatro premisas son verdaderas (tiene coartada, no es culpable y no estaba en la ciudad), pero la conclusión es falsa.',
    esquema_prueba: [],
  },
  {
    id: 'demo-estudiante',
    fuente: 'demo',
    difficulty: 'basico',
    tema: 'El estudiante',
    variables: [
      { simbolo: 'a', significado: 'El estudiante estudia' },
      { simbolo: 'b', significado: 'El estudiante aprueba' },
      { simbolo: 'c', significado: 'El estudiante celebra' },
    ],
    enunciado:
      'Si el estudiante estudia, aprueba. Si aprueba, celebra. El estudiante celebra. Si no celebra, entonces no aprueba. Por tanto, el estudiante estudia.',
    premisas: [
      { texto: 'Si el estudiante estudia, aprueba.', formal: 'a → b' },
      { texto: 'Si aprueba, celebra.', formal: 'b → c' },
      { texto: 'El estudiante celebra.', formal: 'c' },
      { texto: 'Si no celebra, entonces no aprueba.', formal: '¬c → ¬b' },
    ],
    conclusion: { texto: 'El estudiante estudia.', formal: 'a' },
    validez: false,
    justificacion:
      'No es válido: se afirma el consecuente. Que el estudiante celebre no permite concluir que haya estudiado; pudo celebrar por otro motivo.',
    contraejemplo:
      'a=0, b=0, c=1: estudia=falso, aprueba=falso y celebra=verdadero. Las cuatro premisas son verdaderas y la conclusión es falsa.',
    esquema_prueba: [],
  },
  {
    id: 'demo-contrato',
    fuente: 'demo',
    difficulty: 'examen',
    tema: 'La firma del contrato',
    variables: [
      { simbolo: 'a', significado: 'El contrato está firmado' },
      { simbolo: 'b', significado: 'El pago se autoriza' },
      { simbolo: 'c', significado: 'El proyecto comienza' },
    ],
    enunciado:
      'El contrato está firmado o el pago se autoriza. El contrato no está firmado. Si el pago se autoriza, el proyecto comienza. Si el proyecto no comienza, el pago no se autoriza. Por tanto, el proyecto comienza.',
    premisas: [
      { texto: 'El contrato está firmado o el pago se autoriza.', formal: 'a ∨ b' },
      { texto: 'El contrato no está firmado.', formal: '¬a' },
      { texto: 'Si el pago se autoriza, el proyecto comienza.', formal: 'b → c' },
      { texto: 'Si el proyecto no comienza, el pago no se autoriza.', formal: '¬c → ¬b' },
    ],
    conclusion: { texto: 'El proyecto comienza.', formal: 'c' },
    validez: true,
    justificacion:
      'De a ∨ b y ¬a se sigue b por silogismo disyuntivo. De b → c y b se sigue c por modus ponens. La premisa 4 es la contrapositiva de la 3.',
    contraejemplo: '',
    esquema_prueba: [
      { nivel: 0, formula: 'b', regla: 'Silogismo disyuntivo', referencias: '1, 2' },
      { nivel: 0, formula: 'c', regla: 'E→', referencias: '3, 5' },
    ],
  },
];

export function demoForDifficulty(difficulty, offset = 0) {
  const matches = DEMOS.filter((demo) => demo.difficulty === difficulty);
  const pool = matches.length ? matches : DEMOS;
  return pool[offset % pool.length];
}
