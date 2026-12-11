import { pgTable, text, integer, jsonb, timestamp } from "drizzle-orm/pg-core";

// Reporte OPU compartido entre dispositivos. Cada código de sincronización guarda un reporte.
export const reportes = pgTable("reportes", {
  codigo: text().primaryKey(),
  datos: jsonb().notNull(),
  version: integer().notNull().default(1),
  dispositivo: text().notNull().default(""),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});
