-- Expand the stage constraint in place, preserving thumbnail IDs and all child rows.
ALTER TABLE client_prices ADD COLUMN medias REAL CHECK(medias>=0 AND medias<=100);
ALTER TABLE miniaturas RENAME COLUMN etapa TO etapa_anterior;
ALTER TABLE miniaturas ADD COLUMN etapa TEXT CHECK(etapa IN ('SKETCH','IMAGEN','MEDIAS','FULL'));
UPDATE miniaturas SET etapa=etapa_anterior;
ALTER TABLE miniaturas DROP COLUMN etapa_anterior;
