-- Hiérarchie obligatoire : un projet appartient à un programme, un programme à un portefeuille.
--
-- 1. Les nouvelles lignes (et toute modification) doivent avoir leur parent.
--    NOT VALID : les éventuelles lignes orphelines déjà en base ne bloquent pas la migration ;
--    elles devront être rattachées à leur prochaine modification.
-- 2. On ne peut plus supprimer un parent qui a encore des enfants (avant : les enfants
--    devenaient orphelins en silence, ON DELETE SET NULL).

-- 1. Parent obligatoire
ALTER TABLE public.programs DROP CONSTRAINT IF EXISTS programs_portfolio_required;
ALTER TABLE public.programs
  ADD CONSTRAINT programs_portfolio_required CHECK (portfolio_id IS NOT NULL) NOT VALID;

ALTER TABLE public.projects DROP CONSTRAINT IF EXISTS projects_program_required;
ALTER TABLE public.projects
  ADD CONSTRAINT projects_program_required CHECK (program_id IS NOT NULL) NOT VALID;

-- 2. Suppression d'un parent : message clair plutôt qu'une erreur de clé étrangère
CREATE OR REPLACE FUNCTION public.guard_hierarchy_delete()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  n integer;
BEGIN
  IF TG_TABLE_NAME = 'portfolios' THEN
    SELECT count(*) INTO n FROM public.programs WHERE portfolio_id = OLD.id;
    IF n > 0 THEN
      RAISE EXCEPTION 'Impossible de supprimer ce portefeuille : il contient % programme(s). Rattachez-les à un autre portefeuille ou supprimez-les d''abord.', n
        USING ERRCODE = 'foreign_key_violation';
    END IF;
  ELSIF TG_TABLE_NAME = 'programs' THEN
    SELECT count(*) INTO n FROM public.projects WHERE program_id = OLD.id;
    IF n > 0 THEN
      RAISE EXCEPTION 'Impossible de supprimer ce programme : il contient % projet(s). Rattachez-les à un autre programme ou supprimez-les d''abord.', n
        USING ERRCODE = 'foreign_key_violation';
    END IF;
  END IF;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS guard_portfolio_delete ON public.portfolios;
CREATE TRIGGER guard_portfolio_delete BEFORE DELETE ON public.portfolios
  FOR EACH ROW EXECUTE FUNCTION public.guard_hierarchy_delete();

DROP TRIGGER IF EXISTS guard_program_delete ON public.programs;
CREATE TRIGGER guard_program_delete BEFORE DELETE ON public.programs
  FOR EACH ROW EXECUTE FUNCTION public.guard_hierarchy_delete();

-- Filet de sécurité au niveau des clés étrangères : RESTRICT au lieu de SET NULL
DO $$
DECLARE
  c record;
BEGIN
  FOR c IN
    SELECT con.conname, rel.relname AS tbl
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    JOIN pg_namespace ns ON ns.oid = rel.relnamespace
    JOIN pg_attribute att ON att.attrelid = con.conrelid AND att.attnum = ANY (con.conkey)
    WHERE ns.nspname = 'public' AND con.contype = 'f'
      AND ((rel.relname = 'programs' AND att.attname = 'portfolio_id')
        OR (rel.relname = 'projects' AND att.attname = 'program_id'))
  LOOP
    EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT %I', c.tbl, c.conname);
  END LOOP;
END $$;

ALTER TABLE public.programs
  ADD CONSTRAINT programs_portfolio_id_fkey FOREIGN KEY (portfolio_id)
  REFERENCES public.portfolios(id) ON DELETE RESTRICT;
ALTER TABLE public.projects
  ADD CONSTRAINT projects_program_id_fkey FOREIGN KEY (program_id)
  REFERENCES public.programs(id) ON DELETE RESTRICT;
