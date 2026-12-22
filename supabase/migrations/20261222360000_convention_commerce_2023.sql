-- Conventions collectives : alignement du schéma sur l'écran Conventions, puis convention Commerce (barème au 1er juillet 2023).
-- L'écran (useHrAgreements) lit nom, secteur, date_signature, libelle, statut, salaire_minima, sort_order ;
-- certaines bases ont été créées avec name, sector, label, minimum_salary. On ajoute les colonnes attendues
-- et, si les anciennes existent, on les garde synchronisées (aucune suppression de colonne).

ALTER TABLE public.hr_collective_agreements
  ADD COLUMN IF NOT EXISTS nom text,
  ADD COLUMN IF NOT EXISTS secteur text,
  ADD COLUMN IF NOT EXISTS date_signature date;
ALTER TABLE public.hr_salary_categories
  ADD COLUMN IF NOT EXISTS libelle text,
  ADD COLUMN IF NOT EXISTS statut text,
  ADD COLUMN IF NOT EXISTS salaire_minima numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS sort_order integer NOT NULL DEFAULT 0;

DO $do$
BEGIN
  -- Anciennes colonnes présentes : reprise des valeurs et synchronisation dans les deux sens
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='hr_collective_agreements' AND column_name='name') THEN
    UPDATE public.hr_collective_agreements SET nom = coalesce(nom, name), secteur = coalesce(secteur, sector);
    EXECUTE $f$
      CREATE OR REPLACE FUNCTION public.tg_hr_agreements_sync() RETURNS trigger LANGUAGE plpgsql AS $b$
      BEGIN
        NEW.nom := coalesce(NEW.nom, NEW.name); NEW.name := coalesce(NEW.nom, NEW.name);
        NEW.secteur := coalesce(NEW.secteur, NEW.sector); NEW.sector := coalesce(NEW.secteur, NEW.sector);
        RETURN NEW;
      END $b$ $f$;
    IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.hr_collective_agreements'::regclass AND tgname='trg_hr_agreements_sync') THEN
      CREATE TRIGGER trg_hr_agreements_sync BEFORE INSERT OR UPDATE ON public.hr_collective_agreements FOR EACH ROW EXECUTE FUNCTION public.tg_hr_agreements_sync();
    END IF;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='hr_salary_categories' AND column_name='label') THEN
    UPDATE public.hr_salary_categories SET libelle = coalesce(libelle, label), salaire_minima = CASE WHEN salaire_minima = 0 THEN minimum_salary ELSE salaire_minima END;
    EXECUTE $f$
      CREATE OR REPLACE FUNCTION public.tg_hr_categories_sync() RETURNS trigger LANGUAGE plpgsql AS $b$
      BEGIN
        NEW.libelle := coalesce(NEW.libelle, NEW.label); NEW.label := coalesce(NEW.libelle, NEW.label);
        IF TG_OP = 'INSERT' OR NEW.salaire_minima IS DISTINCT FROM OLD.salaire_minima THEN NEW.minimum_salary := NEW.salaire_minima;
        ELSIF NEW.minimum_salary IS DISTINCT FROM OLD.minimum_salary THEN NEW.salaire_minima := NEW.minimum_salary; END IF;
        RETURN NEW;
      END $b$ $f$;
    IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.hr_salary_categories'::regclass AND tgname='trg_hr_categories_sync') THEN
      CREATE TRIGGER trg_hr_categories_sync BEFORE INSERT OR UPDATE ON public.hr_salary_categories FOR EACH ROW EXECUTE FUNCTION public.tg_hr_categories_sync();
    END IF;
  END IF;
END $do$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_hr_salary_categories_agreement_code ON public.hr_salary_categories(agreement_id, code);

-- Convention collective nationale du commerce — barème au 1er juillet 2023
-- (Commission mixte paritaire du 22 juin 2023 ; données : src/lib/conventions/commerce2023.ts)
DO $do$
DECLARE aid uuid;
BEGIN
  SELECT id INTO aid FROM public.hr_collective_agreements WHERE code = 'CCN-COMMERCE';
  IF aid IS NULL THEN
    INSERT INTO public.hr_collective_agreements (code, nom, secteur, date_signature, description, is_active)
    VALUES ('CCN-COMMERCE', 'Commerce', 'Commerce général', DATE '2023-07-01', 'Convention collective nationale du commerce. Barème des salaires catégoriels applicable à compter du 1er juillet 2023 (Commission mixte paritaire du 22 juin 2023) : +10 % de la 1re à la 4e catégorie, +8 % de la 5e à la 8e C, +5 % à partir de la 9e A. Montants mensuels pour 173,33 heures.', true)
    RETURNING id INTO aid;
  ELSE
    UPDATE public.hr_collective_agreements SET nom = 'Commerce', secteur = 'Commerce général', date_signature = DATE '2023-07-01',
      description = 'Convention collective nationale du commerce. Barème des salaires catégoriels applicable à compter du 1er juillet 2023 (Commission mixte paritaire du 22 juin 2023) : +10 % de la 1re à la 4e catégorie, +8 % de la 5e à la 8e C, +5 % à partir de la 9e A. Montants mensuels pour 173,33 heures.', is_active = true WHERE id = aid;
  END IF;

  INSERT INTO public.hr_salary_categories (agreement_id, code, libelle, statut, salaire_minima, sort_order)
  SELECT aid, v.code, v.libelle, v.statut, v.minima, v.ordre FROM (VALUES
    ('1_er A', '1ère catégorie A', 'employés', 70706, 1),
    ('1_er B', '1ère catégorie B', 'employés', 74870, 2),
    ('2_ème', '2ème catégorie', 'employés', 75361, 3),
    ('3_ème', '3ème catégorie', 'employés', 77840, 4),
    ('4_ème', '4ème catégorie', 'employés', 82272, 5),
    ('5_ème', '5ème catégorie', 'employés', 89244, 6),
    ('6_ème', '6ème catégorie', 'employés', 93790, 7),
    ('7_ème A', '7ème catégorie A', 'agents de maîtrise', 105342, 8),
    ('7_ème B', '7ème catégorie B', 'agents de maîtrise', 113984, 9),
    ('8_ème A', '8ème catégorie A', 'agents de maîtrise', 115718, 10),
    ('8_ème B', '8ème catégorie B', 'agents de maîtrise', 123484, 11),
    ('8_ème C', '8ème catégorie C', 'cadres', 124255, 12),
    ('9_ème A', '9ème catégorie A', 'cadres', 125543, 13),
    ('9_ème B', '9ème catégorie B', 'cadres', 132498, 14),
    ('10_ème A', '10ème catégorie A', 'cadres', 141024, 15),
    ('10_ème B', '10ème catégorie B', 'cadres', 157097, 16),
    ('10_ème C', '10ème catégorie C', 'cadres', 174049, 17),
    ('11_ème', '11ème catégorie', 'cadres', 195119, 18)
  ) AS v(code, libelle, statut, minima, ordre)
  ON CONFLICT (agreement_id, code) DO UPDATE
    SET libelle = EXCLUDED.libelle, statut = EXCLUDED.statut, salaire_minima = EXCLUDED.salaire_minima, sort_order = EXCLUDED.sort_order;
END $do$;
