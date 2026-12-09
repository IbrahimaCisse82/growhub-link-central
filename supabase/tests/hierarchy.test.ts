// @vitest-environment node
/**
 * Hiérarchie portefeuille → programme → projet (migration 20261209220000),
 * testée dans un vrai Postgres en mémoire (PGlite) avec la migration chargée telle quelle.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const MIGRATION = readFileSync(
  path.resolve(__dirname, "../migrations/20261209220000_enforce_portfolio_program_project_hierarchy.sql"),
  "utf8",
);

// Schéma d'origine réduit : clés étrangères nullables en ON DELETE SET NULL, et une ligne orpheline existante.
const BASE_SCHEMA = `
CREATE TABLE public.portfolios (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL);
CREATE TABLE public.programs (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL,
  portfolio_id uuid REFERENCES public.portfolios(id) ON DELETE SET NULL);
CREATE TABLE public.projects (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL,
  program_id uuid REFERENCES public.programs(id) ON DELETE SET NULL);
INSERT INTO public.projects (name) VALUES ('orphelin historique');
`;

let db: PGlite;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(BASE_SCHEMA);
  await db.exec(MIGRATION);
  await db.exec(MIGRATION); // rejouable
});
afterAll(async () => { await db.close(); });

async function id(sql: string): Promise<string> {
  const r = await db.query<{ id: string }>(sql);
  return r.rows[0].id;
}

describe("hiérarchie portefeuille → programme → projet", () => {
  it("laisse en place les orphelins existants", async () => {
    const r = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM projects WHERE program_id IS NULL");
    expect(r.rows[0].n).toBe(1);
  });

  it("refuse un programme sans portefeuille et un projet sans programme", async () => {
    await expect(db.query("INSERT INTO programs (name) VALUES ('x')")).rejects.toThrow(/programs_portfolio_required/);
    await expect(db.query("INSERT INTO projects (name) VALUES ('x')")).rejects.toThrow(/projects_program_required/);
  });

  it("refuse de supprimer un parent qui a des enfants, avec un message clair", async () => {
    const pf = await id("INSERT INTO portfolios (name) VALUES ('PF') RETURNING id");
    const pg = await id(`INSERT INTO programs (name, portfolio_id) VALUES ('PAERID', '${pf}') RETURNING id`);
    await db.query(`INSERT INTO projects (name, program_id) VALUES ('P1', '${pg}')`);

    await expect(db.query(`DELETE FROM portfolios WHERE id = '${pf}'`)).rejects.toThrow(/contient 1 programme/);
    await expect(db.query(`DELETE FROM programs WHERE id = '${pg}'`)).rejects.toThrow(/contient 1 projet/);
  });

  it("autorise la suppression une fois vidé", async () => {
    const pf = await id("INSERT INTO portfolios (name) VALUES ('PF2') RETURNING id");
    const pg = await id(`INSERT INTO programs (name, portfolio_id) VALUES ('PG2', '${pf}') RETURNING id`);
    await db.query(`DELETE FROM programs WHERE id = '${pg}'`);
    await db.query(`DELETE FROM portfolios WHERE id = '${pf}'`);
    const r = await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM portfolios WHERE id = '${pf}'`);
    expect(r.rows[0].n).toBe(0);
  });
});
