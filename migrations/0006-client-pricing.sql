CREATE TABLE client_prices (
 id TEXT PRIMARY KEY, nombre TEXT NOT NULL UNIQUE COLLATE NOCASE,
 base REAL CHECK(base>=0 AND base<=999999999),
 sketch REAL CHECK(sketch>=0 AND sketch<=100),
 imagen REAL CHECK(imagen>=0 AND imagen<=100),
 full REAL CHECK(full>=0 AND full<=100),
 revision INTEGER NOT NULL DEFAULT 1,
 updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
ALTER TABLE miniaturas ADD COLUMN client_id TEXT REFERENCES client_prices(id);
ALTER TABLE miniaturas ADD COLUMN etapa TEXT CHECK(etapa IN ('SKETCH','IMAGEN','FULL'));
ALTER TABLE pagos ADD COLUMN origen TEXT NOT NULL DEFAULT 'manual' CHECK(origen IN ('manual','automatico'));
CREATE INDEX miniaturas_client ON miniaturas(client_id);
-- Existing amounts are manual. Only the designer's own confirmation counts.
UPDATE pagos SET pagado=CASE WHEN monto IS NOT NULL AND confirmado_disenador_at IS NOT NULL THEN 1 ELSE 0 END;

-- Consolidate known spelling variants without rewriting historical thumbnail data.
INSERT INTO client_prices(id,nombre)
SELECT lower(hex(randomblob(4))||'-'||hex(randomblob(2))||'-4'||substr(hex(randomblob(2)),2)||'-8'||substr(hex(randomblob(2)),2)||'-'||hex(randomblob(6))), nombre
FROM (SELECT CASE lower(trim(cliente))
 WHEN 'speedy' THEN 'Speedy' WHEN 'dano' THEN 'Dano' WHEN 'danomc' THEN 'Dano'
 WHEN 'fabian' THEN 'Fabián' WHEN 'fabián' THEN 'Fabián' WHEN 'franquito' THEN 'Franquito'
 WHEN 'jhonny' THEN 'Jhonny' WHEN 'jhonny bravo' THEN 'Jhonny'
 WHEN 'memo lag' THEN 'Memo Lag' WHEN 'memolag' THEN 'Memo Lag'
 WHEN 'sacer' THEN 'Sacer' WHEN 'saces' THEN 'Sacer'
 WHEN 'parce cuts' THEN 'Parcecuts' ELSE trim(cliente) END AS nombre FROM miniaturas WHERE trim(cliente)<>'' GROUP BY nombre COLLATE NOCASE);
UPDATE miniaturas SET client_id=(SELECT id FROM client_prices WHERE nombre=(CASE lower(trim(cliente))
 WHEN 'speedy' THEN 'Speedy' WHEN 'dano' THEN 'Dano' WHEN 'danomc' THEN 'Dano'
 WHEN 'fabian' THEN 'Fabián' WHEN 'fabián' THEN 'Fabián' WHEN 'franquito' THEN 'Franquito'
 WHEN 'jhonny' THEN 'Jhonny' WHEN 'jhonny bravo' THEN 'Jhonny'
 WHEN 'memo lag' THEN 'Memo Lag' WHEN 'memolag' THEN 'Memo Lag'
 WHEN 'sacer' THEN 'Sacer' WHEN 'saces' THEN 'Sacer'
 WHEN 'parce cuts' THEN 'Parcecuts' ELSE trim(cliente) END) COLLATE NOCASE);
