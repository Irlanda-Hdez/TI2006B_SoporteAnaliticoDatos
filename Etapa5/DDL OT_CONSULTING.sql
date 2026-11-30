SELECT current_database();

CREATE SCHEMA bi;

-- ====== DIM DEPARTAMENTOS ========
CREATE TABLE bi.dim_departamentos (
    id_departamento VARCHAR(10) PRIMARY KEY,
    nombre_departamento VARCHAR(100) NOT NULL,
    responsable VARCHAR(150),
    tipo_departamento VARCHAR(20) NOT NULL,
    objetivo TEXT,
    estatus VARCHAR(20),
    CHECK (tipo_departamento IN (
        'Operativo',
        'Administrativo',
        'Comercial'
    ))
);

-- ====== DIM ROLES ========
CREATE TABLE bi.dim_roles (
    id_rol VARCHAR(10) PRIMARY KEY,
    nombre_rol VARCHAR(150) NOT NULL,
    nivel_experiencia VARCHAR(30) NOT NULL,
    orden_nivel INTEGER NOT NULL,
    id_departamento VARCHAR(10),
    descripcion TEXT,
    estatus VARCHAR(20),

    FOREIGN KEY (id_departamento)
        REFERENCES bi.dim_departamentos(id_departamento)
);

-- ====== DIM COLABORADORES ========
CREATE TABLE bi.dim_colaboradores (
    id_colaborador VARCHAR(10) PRIMARY KEY,
    nombre_colaborador VARCHAR(150) NOT NULL,
    id_rol VARCHAR(10) NOT NULL,
    id_departamento VARCHAR(10),
    estatus VARCHAR(20) NOT NULL,
    fecha_incorporacion DATE NOT NULL,
    fecha_baja DATE,
    sueldo_total_integrado NUMERIC(16,2) NOT NULL,
    horas_laborales_mes INTEGER NOT NULL,
    carga_administrativa NUMERIC(7,4) NOT NULL,
    costo_hora NUMERIC(16,6),
    costo_hora_integrado NUMERIC(16,6),

    FOREIGN KEY (id_rol)
        REFERENCES bi.dim_roles(id_rol),

    FOREIGN KEY (id_departamento)
        REFERENCES bi.dim_departamentos(id_departamento)
);

-- ====== DIM CLIENTES ========
CREATE TABLE bi.dim_clientes (
    id_cliente VARCHAR(10) PRIMARY KEY,
    nombre_cliente VARCHAR(150) NOT NULL,
    industria VARCHAR(100),
    estatus_cliente VARCHAR(20)
);

-- ====== DIM PROYECTOS ========
CREATE TABLE bi.dim_proyectos (
    id_proyecto VARCHAR(10) PRIMARY KEY,
    id_cliente VARCHAR(10) NOT NULL,
    nombre_proyecto VARCHAR(200) NOT NULL,
    pm_otc VARCHAR(150),
    fecha_inicio_proyecto DATE NOT NULL,
    fecha_fin_proyecto DATE,
    estatus_proyecto VARCHAR(30),
    es_asignacion_indefinida INTEGER NOT NULL,

    FOREIGN KEY (id_cliente)
        REFERENCES bi.dim_clientes(id_cliente),

    CHECK (es_asignacion_indefinida IN (0,1))
);

-- ====== DIM HABILIDADES ========
CREATE TABLE bi.dim_habilidades (
    id_habilidad VARCHAR(10) PRIMARY KEY,
    nombre_habilidad VARCHAR(150) NOT NULL,
    tipo_habilidad VARCHAR(30),
    tecnologia VARCHAR(100),
    estatus VARCHAR(20)
);

-- ====== DIM FECHAS ========
CREATE TABLE bi.dim_fechas (
    id_fecha DATE PRIMARY KEY,
    dia INTEGER NOT NULL,
    dia_semana VARCHAR(15) NOT NULL,
    es_dia_habil INTEGER NOT NULL,
    semana_anio INTEGER NOT NULL,
    mes INTEGER NOT NULL,
    nombre_mes VARCHAR(15) NOT NULL,
    trimestre INTEGER NOT NULL,
    semestre INTEGER NOT NULL,
    anio INTEGER NOT NULL
);

-- ====== COLABORADOR-HABILIDAD ========
CREATE TABLE bi.bridge_colaborador_habilidad (
    id_colaborador VARCHAR(10),
    id_habilidad VARCHAR(10),
    nivel_dominio VARCHAR(20) NOT NULL,
    nivel_dominio_num INTEGER NOT NULL,

    PRIMARY KEY (id_colaborador, id_habilidad),

    FOREIGN KEY (id_colaborador)
        REFERENCES bi.dim_colaboradores(id_colaborador),

    FOREIGN KEY (id_habilidad)
        REFERENCES bi.dim_habilidades(id_habilidad),

    CHECK (nivel_dominio_num BETWEEN 1 AND 4)
);

-- ====== PROYECTO-HABILIDAD ========
CREATE TABLE bi.bridge_proyecto_habilidad (
    id_proyecto VARCHAR(10),
    id_habilidad VARCHAR(10),
    nivel_requerido VARCHAR(20) NOT NULL,
    nivel_requerido_num INTEGER NOT NULL,

    PRIMARY KEY (id_proyecto, id_habilidad),

    FOREIGN KEY (id_proyecto)
        REFERENCES bi.dim_proyectos(id_proyecto),

    FOREIGN KEY (id_habilidad)
        REFERENCES bi.dim_habilidades(id_habilidad),

    CHECK (nivel_requerido_num BETWEEN 1 AND 4)
);

-- ====== FACT ASIGNACIONES ========
CREATE TABLE bi.fact_asignaciones (
    id_asignacion VARCHAR(10) PRIMARY KEY,
    id_colaborador VARCHAR(10) NOT NULL,
    id_proyecto VARCHAR(10) NOT NULL,
    id_cliente VARCHAR(10) NOT NULL,
    id_rol VARCHAR(10) NOT NULL,
    id_fecha_inicio DATE NOT NULL,
    id_fecha_fin DATE,
    tipo_asignacion VARCHAR(30),
    estatus_asignacion VARCHAR(30),
    cantidad_asignaciones INTEGER NOT NULL DEFAULT 1,
    dias_restantes INTEGER,
    horas_planeadas_periodo NUMERIC(12,2) NOT NULL,
    costo_proyectado_periodo NUMERIC(16,2) NOT NULL,
    ingreso_proyectado_periodo NUMERIC(16,2) NOT NULL,

    FOREIGN KEY (id_colaborador)
        REFERENCES bi.dim_colaboradores(id_colaborador),

    FOREIGN KEY (id_proyecto)
        REFERENCES bi.dim_proyectos(id_proyecto),

    FOREIGN KEY (id_cliente)
        REFERENCES bi.dim_clientes(id_cliente),

    FOREIGN KEY (id_rol)
        REFERENCES bi.dim_roles(id_rol)
);

-- ====== FACT REGISTRO HORAS ========
CREATE TABLE bi.fact_registro_horas (
    id_registro VARCHAR(10) PRIMARY KEY,
    id_asignacion VARCHAR(10) NOT NULL,
    id_colaborador VARCHAR(10) NOT NULL,
    id_proyecto VARCHAR(10) NOT NULL,
    id_rol VARCHAR(10) NOT NULL,
    id_mes DATE NOT NULL,
    horas_planeadas NUMERIC(12,2) NOT NULL,
    horas_facturables_planeadas NUMERIC(12,2) NOT NULL,
    horas_trabajadas NUMERIC(12,2),
    horas_facturables_trabajadas NUMERIC(12,2),
    tarifa_venta_hora NUMERIC(16,6) NOT NULL,
    costo_hora_integrado NUMERIC(16,6) NOT NULL,
    costo_proyectado NUMERIC(16,2) NOT NULL,
    ingreso_proyectado NUMERIC(16,2) NOT NULL,
    utilidad_proyectada NUMERIC(16,2) NOT NULL,
    costo_trabajado NUMERIC(16,2),
    ingreso_trabajado NUMERIC(16,2),

    FOREIGN KEY (id_asignacion)
        REFERENCES bi.fact_asignaciones(id_asignacion),

    FOREIGN KEY (id_colaborador)
        REFERENCES bi.dim_colaboradores(id_colaborador),

    FOREIGN KEY (id_proyecto)
        REFERENCES bi.dim_proyectos(id_proyecto),

    FOREIGN KEY (id_rol)
        REFERENCES bi.dim_roles(id_rol)
);

-- ====== CALIDAD DATOS ========
CREATE TABLE bi.fact_calidad_datos (
    id_hallazgo VARCHAR(10) PRIMARY KEY,
    id_fecha_corte DATE NOT NULL,
    entidad VARCHAR(50) NOT NULL,
    id_registro_afectado VARCHAR(50) NOT NULL,
    atributo VARCHAR(100) NOT NULL,
    tipo_hallazgo VARCHAR(50) NOT NULL,
    descripcion TEXT,
    severidad VARCHAR(20),
    cantidad_hallazgos INTEGER NOT NULL DEFAULT 1
);