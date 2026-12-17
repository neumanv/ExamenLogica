# Lógica · Cuaderno de prácticas

Aplicación web para practicar **lógica proposicional** con la metodología de un cuaderno universitario:

1. **Anotación del enunciado** y **formalización** (1.00 pt).
2. **Deducción natural estilo Fitch** con subpruebas (2.00 pt).
3. **Tabla de verdad binaria** 0/1 (2.00 pt).

La nota final se calcula sobre **5.00 puntos** y se muestra también su equivalente sobre 10. La aplicación incluye una **chuleta visual de reglas de inferencia** accesible desde el botón de la cabecera. Las actividades nuevas y las correcciones detalladas de los apartados 1 y 2 usan IA; la comprobación lógica de fondo (equivalencias, tablas de verdad y validez) se hace con un motor local determinista, por lo que la app también funciona sin conexión ni API Key con ejercicios de ejemplo y corrección local. La integración disponible actualmente usa la API de Google y admite los dos modelos indicados abajo.

## Cómo ejecutarla

No requiere instalación de dependencias ni paso de compilación. Necesitas Node.js (probado con Node 24).

Para usar las funciones de IA, configura primero el archivo `.env` siguiendo la sección siguiente. Los ejemplos y la corrección local funcionan sin clave.

```bash
npm start
```

Abre <http://localhost:5173>. También sirve `npm run dev`. El servidor local lee `.env` y mantiene la clave fuera del navegador.

> Abrir `index.html` directamente con doble clic (`file://`) no funciona porque los módulos ES y la configuración de IA necesitan el servidor local.

## Configurar la IA

1. Si todavía no existe `.env`, en PowerShell copia el ejemplo a la raíz del proyecto. Si ya existe, no lo sobrescribas: edítalo directamente.

   ```powershell
   if (-not (Test-Path .env)) { Copy-Item .env.example .env }
   ```

2. Abre `.env` en el editor de código y añade la clave y el modelo:

   ```dotenv
   AI_API_KEY=tu_clave
   AI_MODEL=gemini-3.5-flash-lite
   ```

   Obtén la clave en [Google AI Studio](https://aistudio.google.com/app/apikey). `AI_MODEL` debe ser `gemini-3.5-flash-lite` o `gemini-3-flash-preview`.

3. Guarda `.env` y ejecuta `npm start`. Si el servidor ya estaba abierto, reinícialo para aplicar los cambios.

La app no tiene opciones para configurar la IA desde la interfaz. La clave y el modelo solo se leen desde `.env` en el servidor: no se envían al navegador ni se guardan en `localStorage`. El archivo `.env` está excluido de Git; `.env.example` no contiene secretos y sí se puede subir. **No publiques ni compartas tu `.env`.**

## Modo sin API Key (ejemplos)

En la portada, **Cargar ejemplo** abre uno de los cuatro ejercicios integrados (dos Básico y dos Tipo Examen, con razonamientos válidos y no válidos). En este modo:

- Los apartados 1 y 2 se corrigen con el **corrector local** (avisando en el feedback).
- El apartado 3 siempre se corrige localmente.
- Si la IA no está configurada, **Generar actividad** muestra un aviso; los ejemplos siguen disponibles.

## Apartados y puntuación

| Apartado | Puntos | Cómo se corrige |
| --- | --- | --- |
| 01 · Formalización | 1.00 | Local + IA |
| 02 · Deducción natural Fitch | 2.00 | Local + IA |
| 03 · Tabla de verdad | 2.00 | Local (celda a celda) |
| **Total** | **5.00** | Equivalente sobre 10 y valoración cualitativa |

Al corregir un apartado con API Key configurada, se envía al proveedor de IA la respuesta del alumno junto con la verificación automática local; la IA devuelve la puntuación, el resumen, los errores y las sugerencias en JSON estructurado. Si la IA falla (red, cuota, clave, JSON inválido), la app muestra el aviso y mantiene la corrección local.

### Anotación y Apartado 1 · Formalización

- Barra **Anotación opcional** para etiquetar palabras del enunciado con `a`, `b`, `c`, `¬`, `→`, `∧`, `∨`, `↔` y `⊢`. Cada etiqueta tiene un color propio.
- Elige una etiqueta y **arrastra sobre varias palabras** para marcarlas; si empiezas sobre una palabra que ya tiene esa etiqueta, arrastrar las desmarca. Cada palabra admite **una sola etiqueta**: si aplicas otra distinta sobre una palabra ya marcada, se sustituye la anterior. También puedes hacer clic o tocar palabras de una en una, o usar `Enter`/`Espacio` con el teclado. La etiqueta se muestra encima de la palabra y se guarda con la sesión.
- Campos para todas las premisas del ejercicio y la conclusión. Los campos sobrantes permanecen ocultos. No se pide condicional completo ni explicación de conectivas.
- Cada ejercicio puede tener de 1 a 5 premisas; la cantidad de campos, líneas y columnas se adapta al enunciado.
- Puntuación local: se reparte 1.00 punto a partes iguales entre las premisas existentes y la conclusión.
- Los apartados 2 y 3 permanecen ocultos hasta corregir este apartado, porque muestran sus premisas formalizadas.

### Apartado 2 · Deducción natural estilo Fitch

- El ejercicio puede tener entre 1 y 5 premisas; se muestran las que aparecen en el enunciado y el objetivo `⊢ conclusión` en la columna izquierda.
- El botón **Chuleta de reglas** de la cabecera abre tres láminas de apoyo proposicionales, una pestaña con trucos para tablas de verdad y otra con ejemplos naturales para cada conector y símbolo (`¬`, `∧`, `∨`, `→`, `↔`, paréntesis, `⊥`, `⊤`, `⊢` y `∴`). Todo se adapta a la ventana y puede desplazarse cuando sea necesario; cambia de página con los botones y ciérrala con `Esc` o con **×**.
- Editor de pasos numerados desde la línea siguiente a la última premisa, con sangría visual y barra vertical de Fitch:
  - **+ Añadir línea**: añade un paso al nivel actual.
  - **+ Abrir subprueba**: añade un supuesto un nivel más adentro con la regla «Premisa adicional».
  - **Cerrar subprueba**: saca la línea siguiente al nivel exterior.
  - Flechas `←` / `→` para ajustar la sangría de cada línea y `×` para eliminarla (como máximo 4 niveles y 40 líneas).
- La columna **Regla** es un desplegable de opciones (no admite escritura): `Premisa adicional`, `Repetición`, `I→`, `E→`, `I¬`, `E¬`, `I∧`, `E∧`, `I∨`, `E∨`, `I↔`, `E↔`, `Modus Tollens`, `Transitiva condicional`, `Silogismo hipotético`, `Silogismo disyuntivo`, `Dilema constructivo`, `De Morgan`, `Doble negación`, `Reducción al absurdo`, `Ex falso quodlibet` y `Teorema`.
- Referencias como `1, 2` o rangos `6-8`.
- Corrector local: comprueba la sintaxis, que cada paso se siga semánticamente de las premisas y supuestos disponibles (respetando el ámbito de las subpruebas), que las referencias existan y sean anteriores, y que se alcance la conclusión en el ámbito principal. Puntuación: hasta 1.20 por los pasos derivados correctos + 0.80 por llegar a la conclusión si el razonamiento es válido (o por no pretender demostrarla si no es válido). No hay selector de validez.
- Al corregir se muestra siempre la **solución**: si el razonamiento es válido, la deducción de referencia (o una reducción al absurdo automática si el esquema de referencia no es válido). Si ya has empezado una deducción que coincide con el inicio de la solución y aún no has llegado a la conclusión, se muestran tus líneas y se continúa la solución desde la línea siguiente. En los razonamientos no válidos se explica que no existe deducción y se muestra el contraejemplo en una fila con los valores de las premisas y la conclusión.
- `⊥` (falso) y `⊤` (verdadero) se admiten para escribir reducción al absurdo (`Premisa adicional` + `I¬`), p. ej. en el ejemplo válido: supuesto `¬c`, derivar `¬a`, llegar a `⊥`, cerrar la subprueba y concluir `c` con `I¬`.
- No es obligatorio usar una regla concreta: el corrector local premia que el paso sea semánticamente válido; la IA revisa además la razonabilidad de la regla citada y las subpruebas.

### Apartado 3 · Tabla de verdad

- 8 filas en orden binario `000` → `111`; columnas base `a b c` ya resueltas.
- Tira de premisas fija en la parte superior del apartado con todas las premisas existentes (hasta 5) y la conclusión del ejercicio, visible mientras trabajas en la tabla.
- **+ Añadir columna auxiliar** para columnas como `¬a`, `¬c` o `a ∧ b` (se pueden renombrar; ocupan poco ancho y no puntúan, pero ayudan a calcular).
- Columnas para todas las premisas existentes (hasta 5): clic para alternar `0`/`1`, o escribe `0`/`1` con el teclado; las flechas mueven el foco entre celdas. No hay columna de conclusión.
- La **conjunción de premisas** `α` (con todas las premisas del ejercicio) y el **condicional final** `α → c` (usando la conclusión del ejercicio) se calculan automáticamente y se muestran como columnas derivadas.
- No se solicita clasificar el condicional como tautología, contingencia o contradicción.
- Corrección celda a celda: verde si coincide, rojo con el valor esperado debajo si no. Puntuación: 2.00 × (celdas correctas / celdas totales). Las celdas totales se adaptan al número de premisas: 8 por premisa, más 16 derivadas. «Vaciar tabla» limpia las respuestas de este apartado.
- Al corregir, la tabla de verdad correcta se abre automáticamente debajo del resultado para mostrar una solución posible completa.

### Nota final e historial

**Corregir todo y calcular nota** (o `Ctrl+Enter` / `Cmd+Enter`) corrige los tres apartados, muestra el desglose por apartado con su fuente (local o IA), la nota total sobre 5.00, su equivalente sobre 10 y una valoración cualitativa.

Cuando los tres apartados están corregidos, el ejercicio se guarda automáticamente en el **panel lateral «Ejercicios hechos»**. Cada entrada muestra la dificultad, la fecha, la hora y la nota sobre 5.00; al pulsarla se vuelve a cargar el ejercicio con sus respuestas y resultados. El historial se conserva en `localStorage` (`logica.history.v1`) y puede vaciarse desde el propio panel. La actividad mantiene siempre su ancho original: el panel se coloca a su derecha, en el margen lateral, cuando la ventana tiene espacio suficiente; si no, se abre como cajón desde el botón **Historial** de la cabecera.

## Atajos y detalles de uso

- `Ctrl+Enter` / `Cmd+Enter`: corregir todo y calcular la nota (requiere haber corregido antes el apartado 1).
- `0` / `1`: escribir el valor en la celda enfocada de la tabla; flechas para moverse.
- Barra flotante de símbolos: inserta `¬ → ↔ ∧ ∨ ( ) ⊢ ∴` en la posición del cursor del último campo de fórmula enfocado.
- `Esc`: desactivar la etiqueta de anotación activa.
- Las fórmulas aceptan `¬ ¬ ~`, `∧ &`, `∨ |`, `→ ->`, `↔ <->`, `⊥`, `⊤` y las palabras `no`, `y`, `o`, `v`.
- La sesión (ejercicio, respuestas, resultados y dificultad) y el historial de ejercicios se guardan en `localStorage` para recuperar el cuaderno al recargar. **La IA no utiliza `localStorage` en ningún caso**. **Reiniciar respuestas** vacía las respuestas pero mantiene la actividad; **Nueva actividad** vuelve a la portada (y **Volver al cuaderno** regresa sin perder nada).

## Estructura del proyecto

```text
index.html              Interfaz completa (portada y cuaderno)
css/styles.css          Diseño minimalista académico y reglas responsive / impresión
js/app.js               Orquestación: vistas, generación, corrección, nota y persistencia
js/logic.js             Motor lógico: parser, evaluación, tablas, equivalencia, consecuencia
js/gemini.js            Cliente de IA, prompts y validación de la generación
js/sample.js            Cuatro ejercicios de ejemplo con formalización y esquema de prueba
js/formalization.js     Apartado 1: montaje, corrección local y fusión con IA
js/fitch.js             Apartado 2: editor Fitch, subpruebas y corrección local
js/truthtable.js        Apartado 3: tabla editable, columnas auxiliares y corrección
js/dom.js               Utilidades de DOM, avisos y formato
assets/rules/           Tres láminas de referencia de lógica proposicional
server.mjs              Servidor estático sin dependencias (npm start)
```

## Notas

- El servidor local lee la clave desde `.env` y solo escucha en `localhost`; nunca la envía al navegador.
- Los ejemplos integrados son la referencia de formalización; el motor local recalcula la validez con tablas de verdad y las actividades generadas por IA se validan y normalizan antes de mostrarse (si la IA se equivoca en la validez, prevalece la tabla de verdad).
- Probado en Chromium/Edge (escritorio y móvil). En móvil el editor Fitch se apila en tarjetas y la tabla se desplaza horizontalmente dentro de su contenedor.
