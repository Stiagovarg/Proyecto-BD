-- =====================================================
-- Archivo: 99_foreign_keys_facturacion.sql
-- FK de facturación hacia tablas de otros módulos.
-- Se ejecuta AL FINAL, cuando ya existen paciente y cita.
-- =====================================================

ALTER TABLE factura
    ADD CONSTRAINT fk_factura_paciente FOREIGN KEY (id_paciente)
        REFERENCES paciente (id_paciente) ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT fk_factura_cita FOREIGN KEY (id_cita)
        REFERENCES cita (id_cita) ON DELETE RESTRICT ON UPDATE CASCADE;

-- El paciente de la factura debe ser el de la cita (evita inconsistencias)
CREATE FUNCTION fn_factura_paciente_coincide() RETURNS trigger AS $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM cita WHERE id_cita = NEW.id_cita AND id_paciente = NEW.id_paciente) THEN
        RAISE EXCEPTION 'El paciente de la factura no coincide con el paciente de la cita.';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_factura_paciente_coincide
BEFORE INSERT OR UPDATE OF id_paciente, id_cita ON factura
FOR EACH ROW EXECUTE FUNCTION fn_factura_paciente_coincide();
