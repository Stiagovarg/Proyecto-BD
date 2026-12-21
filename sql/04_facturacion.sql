-- =====================================================
-- Proyecto: Centro Médico Salud Vital
-- Archivo: 04_facturacion.sql
-- Módulo: Servicios adicionales y facturación (HU 19-24)
-- Responsable: Santiago Alfonso Vargas Espitia
-- Motor: PostgreSQL 15+
-- Orden de ejecución: 4 de 5 (las FK hacia paciente y cita
-- están en 99_foreign_keys_facturacion.sql)
-- =====================================================

-- ---------- TABLAS ----------

CREATE TABLE servicio_adicional (
    id_servicio     INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre_servicio VARCHAR(100)  NOT NULL,
    categoria       VARCHAR(50)   NOT NULL,
    valor_unitario  NUMERIC(12,2) NOT NULL,
    CONSTRAINT uq_servicio_nombre UNIQUE (nombre_servicio),
    CONSTRAINT ck_servicio_valor  CHECK (valor_unitario >= 0)
);

CREATE TABLE factura (
    id_factura         INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id_paciente        INT           NOT NULL,           -- FK en 99_foreign_keys
    id_cita            INT           NOT NULL,           -- FK en 99_foreign_keys
    fecha_emision      DATE,
    estado_factura     VARCHAR(10)   NOT NULL DEFAULT 'abierta',
    subtotal_consulta  NUMERIC(12,2) NOT NULL DEFAULT 0,
    descuento_convenio NUMERIC(12,2) NOT NULL DEFAULT 0,
    CONSTRAINT uq_factura_cita     UNIQUE (id_cita),
    CONSTRAINT ck_factura_estado   CHECK (estado_factura IN ('abierta','pendiente','pagada')),
    CONSTRAINT ck_factura_subtotal CHECK (subtotal_consulta >= 0),
    CONSTRAINT ck_factura_desc     CHECK (descuento_convenio >= 0 AND descuento_convenio <= subtotal_consulta),
    CONSTRAINT ck_factura_emision  CHECK (estado_factura = 'abierta' OR fecha_emision IS NOT NULL)
);

CREATE TABLE detalle_factura (
    id_factura       INT           NOT NULL,
    numero_linea     INT           NOT NULL,
    id_servicio      INT           NOT NULL,
    cantidad         INT           NOT NULL,
    valor_cobrado    NUMERIC(12,2) NOT NULL,
    fecha_hora_cargo TIMESTAMP     NOT NULL DEFAULT now(),
    CONSTRAINT pk_detalle_factura PRIMARY KEY (id_factura, numero_linea),
    CONSTRAINT fk_detalle_factura FOREIGN KEY (id_factura)
        REFERENCES factura (id_factura) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_detalle_servicio FOREIGN KEY (id_servicio)
        REFERENCES servicio_adicional (id_servicio) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT ck_detalle_linea    CHECK (numero_linea > 0),
    CONSTRAINT ck_detalle_cantidad CHECK (cantidad > 0),
    CONSTRAINT ck_detalle_valor    CHECK (valor_cobrado >= 0)
);

CREATE TABLE pago (
    id_pago     INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id_factura  INT           NOT NULL,
    fecha_pago  DATE          NOT NULL DEFAULT CURRENT_DATE,
    monto_pago  NUMERIC(12,2) NOT NULL,
    metodo_pago VARCHAR(20)   NOT NULL,
    CONSTRAINT fk_pago_factura FOREIGN KEY (id_factura)
        REFERENCES factura (id_factura) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT ck_pago_monto  CHECK (monto_pago > 0),
    CONSTRAINT ck_pago_metodo CHECK (metodo_pago IN ('efectivo','tarjeta','transferencia'))
);

CREATE TABLE deuda (
    id_deuda        INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id_factura      INT           NOT NULL,
    monto_pendiente NUMERIC(12,2) NOT NULL,
    fecha_registro  DATE          NOT NULL DEFAULT CURRENT_DATE,
    estado_deuda    VARCHAR(10)   NOT NULL DEFAULT 'pendiente',
    CONSTRAINT uq_deuda_factura UNIQUE (id_factura),
    CONSTRAINT fk_deuda_factura FOREIGN KEY (id_factura)
        REFERENCES factura (id_factura) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT ck_deuda_monto  CHECK (monto_pendiente > 0),
    CONSTRAINT ck_deuda_estado CHECK (estado_deuda IN ('pendiente','saldada'))
);

-- ---------- VISTA: total, pagado y saldo (el total NO se guarda) ----------

CREATE VIEW v_factura_resumen AS
SELECT f.id_factura, f.id_paciente, f.id_cita, f.estado_factura, f.fecha_emision,
       f.subtotal_consulta, f.descuento_convenio,
       COALESCE(d.total_servicios, 0) AS total_servicios,
       f.subtotal_consulta + COALESCE(d.total_servicios, 0) - f.descuento_convenio AS total_factura,
       COALESCE(p.total_pagado, 0) AS total_pagado,
       f.subtotal_consulta + COALESCE(d.total_servicios, 0) - f.descuento_convenio
         - COALESCE(p.total_pagado, 0) AS saldo
FROM factura f
LEFT JOIN (SELECT id_factura, SUM(cantidad * valor_cobrado) AS total_servicios
           FROM detalle_factura GROUP BY id_factura) d ON d.id_factura = f.id_factura
LEFT JOIN (SELECT id_factura, SUM(monto_pago) AS total_pagado
           FROM pago GROUP BY id_factura) p ON p.id_factura = f.id_factura;

-- ---------- REGLAS DE NEGOCIO (triggers) ----------

-- HU19: no se cargan servicios a una factura ya pagada
CREATE FUNCTION fn_detalle_factura_valida() RETURNS trigger AS $$
DECLARE v_estado VARCHAR(10);
BEGIN
    SELECT estado_factura INTO v_estado FROM factura WHERE id_factura = NEW.id_factura FOR SHARE;
    IF v_estado = 'pagada' THEN
        RAISE EXCEPTION 'No se pueden cargar servicios a una factura que ya está pagada.';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_detalle_factura_valida
BEFORE INSERT OR UPDATE ON detalle_factura
FOR EACH ROW EXECUTE FUNCTION fn_detalle_factura_valida();

-- HU22: el pago solo aplica a facturas emitidas y no puede superar el saldo
CREATE FUNCTION fn_pago_valida() RETURNS trigger AS $$
DECLARE v_estado VARCHAR(10); v_saldo NUMERIC(12,2);
BEGIN
    SELECT estado_factura INTO v_estado FROM factura WHERE id_factura = NEW.id_factura FOR UPDATE;
    IF v_estado = 'abierta' THEN
        RAISE EXCEPTION 'La factura aún no ha sido emitida; no admite pagos.';
    ELSIF v_estado = 'pagada' THEN
        RAISE EXCEPTION 'La factura ya está pagada.';
    END IF;
    SELECT saldo INTO v_saldo FROM v_factura_resumen WHERE id_factura = NEW.id_factura;
    IF NEW.monto_pago > v_saldo THEN
        RAISE EXCEPTION 'El pago (%) supera el saldo pendiente de la factura (%).', NEW.monto_pago, v_saldo;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_pago_valida
BEFORE INSERT ON pago
FOR EACH ROW EXECUTE FUNCTION fn_pago_valida();

-- HU22 y HU23: si el pago cubre el total, la factura pasa a "pagada" y su deuda a "saldada"
CREATE FUNCTION fn_pago_actualiza_estados() RETURNS trigger AS $$
DECLARE v_saldo NUMERIC(12,2);
BEGIN
    SELECT saldo INTO v_saldo FROM v_factura_resumen WHERE id_factura = NEW.id_factura;
    IF v_saldo = 0 THEN
        UPDATE factura SET estado_factura = 'pagada' WHERE id_factura = NEW.id_factura;
        UPDATE deuda SET estado_deuda = 'saldada'
        WHERE id_factura = NEW.id_factura AND estado_deuda = 'pendiente';
    END IF;
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_pago_actualiza_estados
AFTER INSERT ON pago
FOR EACH ROW EXECUTE FUNCTION fn_pago_actualiza_estados();

-- HU23: la deuda solo se registra sobre facturas emitidas con saldo
CREATE FUNCTION fn_deuda_valida() RETURNS trigger AS $$
DECLARE v_estado VARCHAR(10); v_saldo NUMERIC(12,2);
BEGIN
    SELECT estado_factura INTO v_estado FROM factura WHERE id_factura = NEW.id_factura FOR UPDATE;
    SELECT saldo INTO v_saldo FROM v_factura_resumen WHERE id_factura = NEW.id_factura;
    IF v_estado IS DISTINCT FROM 'pendiente' OR v_saldo <= 0 THEN
        RAISE EXCEPTION 'Solo se registra deuda de una factura emitida con saldo pendiente.';
    END IF;
    IF NEW.monto_pendiente > v_saldo THEN
        RAISE EXCEPTION 'La deuda (%) no puede superar el saldo de la factura (%).', NEW.monto_pendiente, v_saldo;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_deuda_valida
BEFORE INSERT ON deuda
FOR EACH ROW EXECUTE FUNCTION fn_deuda_valida();
