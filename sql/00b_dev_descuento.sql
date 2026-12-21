-- =====================================================
-- SOLO DESARROLLO: descuento por convenio y tipo de consulta (módulo de John).
-- Va después de 02_citas.sql porque referencia tipo_consulta. NO va en la entrega.
-- =====================================================

CREATE TABLE descuento (
    id_descuento     INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id_convenio      INT NOT NULL REFERENCES convenio,
    id_tipo_consulta INT NOT NULL REFERENCES tipo_consulta,
    porcentaje       NUMERIC(5,2) NOT NULL CHECK (porcentaje BETWEEN 0 AND 100),
    UNIQUE (id_convenio, id_tipo_consulta)
);
INSERT INTO descuento (id_convenio, id_tipo_consulta, porcentaje) VALUES
 (1,1,10),(1,2,15),(2,1,20);
