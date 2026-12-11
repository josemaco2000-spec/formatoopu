import type { Config } from "@netlify/functions";
import { eq, sql } from "drizzle-orm";
import { db } from "../../db/index.js";
import { reportes } from "../../db/schema.js";

// Sincroniza el reporte OPU entre dispositivos que usan el mismo código.
//   GET  /api/reporte?codigo=XXXX&desde=N  -> devuelve el reporte si su versión es mayor que N (si no, 204)
//   PUT  /api/reporte  { codigo, datos, dispositivo } -> guarda el reporte y devuelve la nueva versión

const CODIGO_VALIDO = /^[A-Z0-9]{4,24}$/;

function normalizarCodigo(valor: unknown): string | null {
  if (typeof valor !== "string") return null;
  const codigo = valor.trim().toUpperCase();
  return CODIGO_VALIDO.test(codigo) ? codigo : null;
}

const sinCache = { "Cache-Control": "no-store" };

export default async (req: Request) => {
  if (req.method === "GET") {
    const url = new URL(req.url);
    const codigo = normalizarCodigo(url.searchParams.get("codigo"));
    if (!codigo) return Response.json({ error: "Código inválido" }, { status: 400, headers: sinCache });
    const desde = Number(url.searchParams.get("desde")) || 0;

    const [fila] = await db.select().from(reportes).where(eq(reportes.codigo, codigo));
    if (!fila) return Response.json({ version: 0, datos: null }, { headers: sinCache });
    if (fila.version <= desde) return new Response(null, { status: 204, headers: sinCache });

    return Response.json(
      { version: fila.version, datos: fila.datos, dispositivo: fila.dispositivo, updatedAt: fila.updatedAt },
      { headers: sinCache }
    );
  }

  if (req.method === "PUT") {
    let body: any;
    try {
      body = await req.json();
    } catch {
      return Response.json({ error: "JSON inválido" }, { status: 400, headers: sinCache });
    }
    const codigo = normalizarCodigo(body?.codigo);
    if (!codigo) return Response.json({ error: "Código inválido" }, { status: 400, headers: sinCache });
    if (!body.datos || typeof body.datos !== "object") {
      return Response.json({ error: "Faltan los datos" }, { status: 400, headers: sinCache });
    }
    const dispositivo = typeof body.dispositivo === "string" ? body.dispositivo.slice(0, 64) : "";

    const [fila] = await db
      .insert(reportes)
      .values({ codigo, datos: body.datos, dispositivo, version: 1 })
      .onConflictDoUpdate({
        target: reportes.codigo,
        set: {
          datos: body.datos,
          dispositivo,
          version: sql`${reportes.version} + 1`,
          updatedAt: sql`now()`,
        },
      })
      .returning({ version: reportes.version });

    return Response.json({ version: fila.version }, { headers: sinCache });
  }

  return new Response("Método no permitido", { status: 405 });
};

export const config: Config = {
  path: "/api/reporte",
};
