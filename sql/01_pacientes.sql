-- 01_pacientes.sql | Módulo 1: pacientes, categorías, aseguradoras y convenios (HU 1-6)
-- Proyecto Centro Médico "Salud Vital" - PostgreSQL 15+
-- Responsable: John Freddy Hurtado. Se ejecuta ANTES que los demás módulos.

CREATE TABLE paciente (
    id_paciente       INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    tipo_documento    VARCHAR(2)  NOT NULL CHECK (tipo_documento IN ('CC','TI','CE','PA','RC')),
    numero_documento  VARCHAR(20) NOT NULL,
    primer_nombre     VARCHAR(50) NOT NULL,
    segundo_nombre    VARCHAR(50),
    primer_apellido   VARCHAR(50) NOT NULL,
    segundo_apellido  VARCHAR(50),
    -- Columna generada: la usa la aplicación y PostgreSQL la mantiene sola
    nombre_completo   VARCHAR(203) GENERATED ALWAYS AS (
        primer_nombre || COALESCE(' ' || segundo_nombre, '') || ' ' ||
        primer_apellido || COALESCE(' ' || segundo_apellido, '')) STORED,
    fecha_nacimiento  DATE NOT NULL CHECK (fecha_nacimiento <= CURRENT_DATE),
    correo            VARCHAR(120),
    ciudad            VARCHAR(60)  NOT NULL,
    barrio            VARCHAR(60)  NOT NULL,
    calle             VARCHAR(100) NOT NULL,
    categoria         VARCHAR(10)  NOT NULL CHECK (categoria IN ('afiliado','particular','convenio')),
    UNIQUE (tipo_documento, numero_documento),
    UNIQUE (id_paciente, categoria)
);

CREATE TABLE telefono_paciente (
    id_paciente INT NOT NULL REFERENCES paciente ON DELETE CASCADE ON UPDATE CASCADE,
    telefono    VARCHAR(20) NOT NULL,
    PRIMARY KEY (id_paciente, telefono)
);

CREATE TABLE aseguradora (
    id_aseguradora INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nit            VARCHAR(20)  NOT NULL UNIQUE,
    nombre         VARCHAR(100) NOT NULL,
    telefono       VARCHAR(20),
    activo         BOOLEAN NOT NULL DEFAULT true
);

CREATE TABLE empresa (
    id_empresa   INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nit          VARCHAR(20)  NOT NULL UNIQUE,
    razon_social VARCHAR(120) NOT NULL,
    telefono     VARCHAR(20),
    correo       VARCHAR(120)
);

CREATE TABLE convenio (
    id_convenio  INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id_empresa   INT NOT NULL REFERENCES empresa ON DELETE RESTRICT ON UPDATE CASCADE,
    nombre       VARCHAR(100) NOT NULL,
    fecha_inicio DATE NOT NULL,
    fecha_fin    DATE NOT NULL,
    estado       VARCHAR(10) NOT NULL DEFAULT 'activo' CHECK (estado IN ('activo','inactivo')),
    beneficios   VARCHAR(500),
    UNIQUE (id_empresa, nombre),
    CHECK (fecha_fin >= fecha_inicio)
);

CREATE TABLE descuento (
    id_descuento     INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id_convenio      INT NOT NULL REFERENCES convenio ON DELETE CASCADE ON UPDATE CASCADE,
    id_tipo_consulta INT NOT NULL,  -- FK en 99_foreign_keys_pacientes.sql
    porcentaje       NUMERIC(5,2) NOT NULL CHECK (porcentaje BETWEEN 0 AND 100),
    descripcion      VARCHAR(200),
    UNIQUE (id_convenio, id_tipo_consulta)
);

-- Subtipos: la FK (id_paciente, categoria) garantiza que la especialización sea disjunta
CREATE TABLE afiliado (
    id_paciente       INT PRIMARY KEY,
    categoria         VARCHAR(10) NOT NULL DEFAULT 'afiliado' CHECK (categoria = 'afiliado'),
    id_aseguradora    INT NOT NULL REFERENCES aseguradora ON DELETE RESTRICT ON UPDATE CASCADE,
    numero_afiliacion VARCHAR(30) NOT NULL,
    regimen           VARCHAR(15) NOT NULL CHECK (regimen IN ('contributivo','subsidiado','especial')),
    UNIQUE (id_aseguradora, numero_afiliacion),
    FOREIGN KEY (id_paciente, categoria) REFERENCES paciente (id_paciente, categoria) ON DELETE CASCADE
);

CREATE TABLE convenio_empresa (
    id_paciente        INT PRIMARY KEY,
    categoria          VARCHAR(10) NOT NULL DEFAULT 'convenio' CHECK (categoria = 'convenio'),
    id_convenio        INT NOT NULL REFERENCES convenio ON DELETE RESTRICT ON UPDATE CASCADE,
    carnet_empresarial VARCHAR(30) NOT NULL,
    UNIQUE (id_convenio, carnet_empresarial),
    FOREIGN KEY (id_paciente, categoria) REFERENCES paciente (id_paciente, categoria) ON DELETE CASCADE
);

CREATE TABLE particular (
    id_paciente INT PRIMARY KEY,
    categoria   VARCHAR(10) NOT NULL DEFAULT 'particular' CHECK (categoria = 'particular'),
    FOREIGN KEY (id_paciente, categoria) REFERENCES paciente (id_paciente, categoria) ON DELETE CASCADE
);

-- HU 1 y HU 3: al confirmar la transacción, el paciente debe tener teléfono y fila en su categoría
CREATE FUNCTION fn_validar_paciente() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM paciente WHERE id_paciente = NEW.id_paciente) THEN
        RETURN NULL;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM telefono_paciente WHERE id_paciente = NEW.id_paciente) THEN
        RAISE EXCEPTION 'El paciente % debe tener al menos un telefono', NEW.id_paciente;
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM paciente p WHERE p.id_paciente = NEW.id_paciente AND (
            (p.categoria = 'afiliado'   AND EXISTS (SELECT 1 FROM afiliado a WHERE a.id_paciente = p.id_paciente)) OR
            (p.categoria = 'convenio'   AND EXISTS (SELECT 1 FROM convenio_empresa c WHERE c.id_paciente = p.id_paciente)) OR
            (p.categoria = 'particular' AND EXISTS (SELECT 1 FROM particular x WHERE x.id_paciente = p.id_paciente)))
    ) THEN
        RAISE EXCEPTION 'Faltan los datos de la categoria del paciente %', NEW.id_paciente;
    END IF;
    RETURN NULL;
END $$;

CREATE CONSTRAINT TRIGGER trg_validar_paciente
AFTER INSERT OR UPDATE ON paciente
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION fn_validar_paciente();
