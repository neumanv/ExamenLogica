import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));
const port = Number(process.env.PORT) || 5173;
const ENV_FILE = join(root, '.env');
const ALLOWED_MODELS = new Set(['gemini-3.5-flash-lite', 'gemini-3-flash-preview']);
const MAX_BODY = 1024 * 1024;

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
};

function sendJson(response, status, payload) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  response.end(JSON.stringify(payload));
}

function parseEnvValue(value) {
  const trimmed = value.trim();
  if (trimmed.startsWith('"')) {
    try {
      return JSON.parse(trimmed);
    } catch {
      return trimmed.slice(1, trimmed.lastIndexOf('"'));
    }
  }
  if (trimmed.startsWith("'")) return trimmed.slice(1, trimmed.lastIndexOf("'"));
  return trimmed.replace(/\s+#.*$/, '').trim();
}

function parseEnv(content) {
  const values = {};
  for (const line of content.split(/\r?\n/)) {
    const match = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (match) values[match[1]] = parseEnvValue(match[2]);
  }
  return values;
}

async function readProjectConfig() {
  let content = '';
  try {
    content = await readFile(ENV_FILE, 'utf8');
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }
  const values = parseEnv(content);
  const hasApiKey = typeof values.AI_API_KEY === 'string' && values.AI_API_KEY.trim().length > 0;
  const hasModel = ALLOWED_MODELS.has(values.AI_MODEL);
  return {
    configured: hasApiKey && hasModel,
  };
}

async function readJsonBody(request, limit = MAX_BODY) {
  let size = 0;
  const chunks = [];
  for await (const chunk of request) {
    size += chunk.length;
    if (size > limit) throw new Error('Cuerpo demasiado grande');
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

async function handleConfigApi(request, response) {
  if (request.method === 'GET') {
    sendJson(response, 200, await readProjectConfig());
    return;
  }

  response.writeHead(405, { 'Content-Type': 'application/json; charset=utf-8', Allow: 'GET' });
  response.end(JSON.stringify({ error: 'Método no permitido' }));
}

async function forwardAiRequest(body, response) {
  let content;
  try {
    content = await readFile(ENV_FILE, 'utf8');
  } catch (error) {
    if (error?.code !== 'ENOENT') {
      sendJson(response, 500, { error: { message: 'No se pudo leer el archivo .env' } });
      return;
    }
    content = '';
  }
  const values = parseEnv(content);
  const apiKey = values.AI_API_KEY?.trim();
  if (!apiKey) {
    sendJson(response, 400, { error: { message: 'No hay una clave de API configurada en .env' } });
    return;
  }
  if (!ALLOWED_MODELS.has(values.AI_MODEL)) {
    sendJson(response, 500, { error: { message: 'Define un AI_MODEL válido en .env' } });
    return;
  }
  const model = values.AI_MODEL;

  let upstream;
  try {
    upstream = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      },
    );
  } catch {
    sendJson(response, 502, { error: { message: 'No se pudo conectar con el proveedor de IA' } });
    return;
  }

  const text = await upstream.text();
  let payload;
  try {
    payload = JSON.parse(text);
  } catch {
    payload = { error: { message: text || 'El proveedor de IA devolvió una respuesta no válida' } };
  }
  sendJson(response, upstream.status, payload);
}

async function handleAiApi(request, response, pathname) {
  let body;
  try {
    body = await readJsonBody(request);
  } catch {
    sendJson(response, 400, { error: { message: 'Solicitud no válida' } });
    return;
  }

  if (pathname === '/api/ai/generate') {
    if (!body?.request || typeof body.request !== 'object') {
      sendJson(response, 400, { error: { message: 'La solicitud de generación no es válida' } });
      return;
    }
    await forwardAiRequest(body.request, response);
    return;
  }

  sendJson(response, 404, { error: { message: 'Ruta de IA no encontrada' } });
}

createServer(async (request, response) => {
  try {
    const url = new URL(request.url, `http://${request.headers.host || 'localhost'}`);
    let pathname = decodeURIComponent(url.pathname);

    if (pathname === '/api/config') {
      await handleConfigApi(request, response);
      return;
    }
    if (pathname.startsWith('/api/ai/')) {
      await handleAiApi(request, response, pathname);
      return;
    }

    if (pathname === '/') pathname = '/index.html';

    const filePath = normalize(join(root, pathname));
    if (filePath.toLowerCase() === ENV_FILE.toLowerCase()) {
      response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      response.end('No encontrado');
      return;
    }

    const base = root.endsWith(sep) ? root : `${root}${sep}`;
    if (!filePath.startsWith(base)) {
      response.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      response.end('Acceso denegado');
      return;
    }

    const data = await readFile(filePath);
    response.writeHead(200, {
      'Content-Type': TYPES[extname(filePath).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    response.end(data);
  } catch {
    response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    response.end('No encontrado');
  }
}).listen(port, '127.0.0.1', () => {
  console.log('Lógica · Cuaderno de prácticas');
  console.log(`http://localhost:${port}`);
});
