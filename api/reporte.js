// Función de Vercel: sincroniza el reporte OPU entre dispositivos que usan el mismo código.
// Hace lo mismo que netlify/functions/reporte.ts, pero con una base Postgres de Neon conectada desde Vercel.
//   GET /api/reporte?codigo=XXXX&desde=N  -> devuelve el reporte si su versión es mayor que N (si no, 204)
//   PUT /api/reporte  { codigo, datos, dispositivo } -> guarda el reporte y devuelve la nueva versión
// Necesita la variable de entorno DATABASE_URL (la crea Vercel al conectar Neon en Storage).

import { neon } from "@neondatabase/serverless";

const CODIGO_VALIDO = /^[A-Z0-9]{4,24}$/;
const sinCache = { "Cache-Control": "no-store" };

let sqlCliente = null;
let tablaLista = null;

export function _usarSql(cliente) {
  // Solo para pruebas: permite usar otra conexión.
  sqlCliente = cliente;
  tablaLista = null;
}

function obtenerSql() {
  if (!sqlCliente) {
    const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
    if (!url) throw new Error("Falta DATABASE_URL");
    sqlCliente = neon(url);
  }
  return sqlCliente;
}

// La misma tabla que crea la migración de Netlify; se crea sola la primera vez.
function asegurarTabla(sql) {
  if (!tablaLista) {
    tablaLista = sql`
      CREATE TABLE IF NOT EXISTS reportes (
        codigo text PRIMARY KEY,
        datos jsonb NOT NULL,
        version integer DEFAULT 1 NOT NULL,
        dispositivo text DEFAULT '' NOT NULL,
        updated_at timestamp DEFAULT now() NOT NULL
      )`.catch((e) => {
      tablaLista = null;
      throw e;
    });
  }
  return tablaLista;
}

function normalizarCodigo(valor) {
  if (typeof valor !== "string") return null;
  const codigo = valor.trim().toUpperCase();
  return CODIGO_VALIDO.test(codigo) ? codigo : null;
}

function errorServidor(e) {
  console.error("reporte:", e);
  return Response.json({ error: "No se pudo conectar con la base de datos" }, { status: 500, headers: sinCache });
}

export async function GET(req) {
  const url = new URL(req.url);
  const codigo = normalizarCodigo(url.searchParams.get("codigo"));
  if (!codigo) return Response.json({ error: "Código inválido" }, { status: 400, headers: sinCache });
  const desde = Number(url.searchParams.get("desde")) || 0;

  try {
    const sql = obtenerSql();
    await asegurarTabla(sql);
    const filas = await sql`
      SELECT version, datos, dispositivo, updated_at FROM reportes WHERE codigo = ${codigo}`;
    const fila = filas[0];
    if (!fila) return Response.json({ version: 0, datos: null }, { headers: sinCache });
    if (fila.version <= desde) return new Response(null, { status: 204, headers: sinCache });
    return Response.json(
      { version: fila.version, datos: fila.datos, dispositivo: fila.dispositivo, updatedAt: fila.updated_at },
      { headers: sinCache }
    );
  } catch (e) {
    return errorServidor(e);
  }
}

export async function PUT(req) {
  let body;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "JSON inválido" }, { status: 400, headers: sinCache });
  }
  const codigo = normalizarCodigo(body && body.codigo);
  if (!codigo) return Response.json({ error: "Código inválido" }, { status: 400, headers: sinCache });
  if (!body.datos || typeof body.datos !== "object") {
    return Response.json({ error: "Faltan los datos" }, { status: 400, headers: sinCache });
  }
  const dispositivo = typeof body.dispositivo === "string" ? body.dispositivo.slice(0, 64) : "";
  const datos = JSON.stringify(body.datos);

  try {
    const sql = obtenerSql();
    await asegurarTabla(sql);
    const filas = await sql`
      INSERT INTO reportes (codigo, datos, dispositivo, version)
      VALUES (${codigo}, ${datos}::jsonb, ${dispositivo}, 1)
      ON CONFLICT (codigo) DO UPDATE SET
        datos = EXCLUDED.datos,
        dispositivo = EXCLUDED.dispositivo,
        version = reportes.version + 1,
        updated_at = now()
      RETURNING version`;
    return Response.json({ version: filas[0].version }, { headers: sinCache });
  } catch (e) {
    return errorServidor(e);
  }
}
