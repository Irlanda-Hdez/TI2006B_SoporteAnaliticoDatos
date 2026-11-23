
# OT Consulting – Etapa 3: Corrección y acondicionamiento de datos
# Aplica los métodos de corrección (Tabla 2) y las fórmulas (Tabla 3) del documento del equipo

import pandas as pd
import numpy as np
from pathlib import Path

FECHA_CORTE = pd.Timestamp.today().normalize()
HORAS_MES = 176          # horas laborales al mes (Tabla 3)
CARGA_ADMIN = 1.20       # carga administrativa (Tabla 3)

def mostrar(df, titulo):
    print(f"\n{'=' * 70}")
    print(titulo)
    print(f"{'=' * 70}")
    print(df.to_string(index=False, na_rep="—", float_format=lambda x: f"{x:.2f}"))
    print()

# 1. Importar archivos
archivos = {
    "Colaboradores": "Catalogo_Colaboradores",
    "Clientes": "Catalogo_Clientes",
    "Asignaciones": "Asignaciones_Colaboradores",
    "Matriz": "Matriz_Habilidades",
    "Habilidades": "Catalogo_Habilidades"
}

if not all(Path(a + ".xlsx").exists() for a in archivos.values()):
    raise FileNotFoundError("Faltan archivos Excel en la carpeta del proyecto.")

originales = {n: pd.read_excel(a + ".xlsx") for n, a in archivos.items()}

# 2. Validación general: espacios, textos vacíos y duplicados
datos = {}
for n, df in originales.items():
    df = df.copy()
    df.columns = df.columns.str.strip()
    datos[n] = df.apply(
        lambda s: s.map(lambda x: x.strip() if isinstance(x, str) else x)
    ).replace("", np.nan)

mostrar(pd.DataFrame([
    {"Tabla": n, "Registros": len(df), "Duplicados": int(df.duplicated().sum())}
    for n, df in datos.items()
]), "Validación general")

col, cli, asig, matriz, hab = (datos[n] for n in archivos)

# 3. Estandarizar fechas a AAAA-MM-DD ("Indefinido" queda vacío)
asig["Fecha Fin"] = asig["Fecha Fin"].replace("Indefinido", np.nan)

for df, campos in [
    (asig, ["Fecha Inicio", "Fecha Fin"]),
    (cli, ["Fecha Inicio", "Fecha Fin"]),
    (col, ["Fecha Incorporación", "Fecha de Baja"])
]:
    for c in campos:
        df[c] = pd.to_datetime(df[c], errors="coerce")

# 4. Colaboradores: los PENDIENTE se conservan y se marcan
col["Puesto_Definido"] = np.where(
    col["Puesto"].notna() & col["Puesto"].ne("PENDIENTE"), 1, 0
)
col["Departamento_Registrado"] = np.where(
    col["Departamento"].notna(), 1, 0
)
col["Baja_Sin_Fecha"] = np.where(
    col["Estatus"].eq("Baja") & col["Fecha de Baja"].isna(), 1, 0
)

sueldo = col["Sueldo Total Integrado"].where(
    col["Sueldo Total Integrado"] > 0
)
col["Costo_Por_Hora"] = (sueldo / HORAS_MES).round(2)
col["Costo_Hora_Con_Carga"] = (
    col["Costo_Por_Hora"] * CARGA_ADMIN
).round(2)

# 5. Asignaciones: estatus, días restantes y proyectos simultáneos
asig["Estatus_Asignacion"] = np.select(
    [asig["Fecha Inicio"] > FECHA_CORTE, asig["Fecha Fin"] < FECHA_CORTE],
    ["Por iniciar", "Finalizada"],
    default="En curso"
)   # sin fecha de fin = vigente

asig["Dias_Restantes"] = (asig["Fecha Fin"] - FECHA_CORTE).dt.days

vigentes = asig[asig["Estatus_Asignacion"].eq("En curso")]
simultaneos = vigentes.groupby("ID Colaborador")["Proyecto"].nunique()

col["Proyectos_Simultaneos"] = (
    col["ID"].map(simultaneos).fillna(0).astype(int)
)
col["Disponible"] = np.where(
    col["Estatus"].eq("Activo") & col["Proyectos_Simultaneos"].eq(0),
    "Sí", "No"
)

# 6. Integridad referencial y habilidades
asig["ID_Valido"] = np.where(
    asig["ID Colaborador"].isin(col["ID"]), 1, 0
)
col["Tiene_Habilidades"] = np.where(
    col["ID"].isin(matriz["ID Colaborador"]), 1, 0
)

cols_hab = [
    c for c in matriz.columns
    if c.split(" - ")[0] in set(hab["codigo"])
]

habilidades = matriz.melt(
    id_vars="ID Colaborador",
    value_vars=cols_hab,
    var_name="Habilidad",
    value_name="Nivel"
).dropna(subset=["Nivel"])

habilidades["Nivel_Dominio"] = habilidades["Nivel"].map({
    "Básico": 1,
    "Intermedio": 2,
    "Avanzado": 3,
    "Experto": 4
})

# 7. Tabla acondicionada (asignaciones como tabla de hechos)
tabla = asig.drop(columns="Nombre Colaborador").merge(
    col[[
        "ID", "Estatus", "Departamento", "Puesto",
        "Puesto_Definido", "Costo_Por_Hora",
        "Costo_Hora_Con_Carga", "Proyectos_Simultaneos",
        "Tiene_Habilidades"
    ]],
    left_on="ID Colaborador",
    right_on="ID",
    how="left"
).drop(columns="ID")

# 8. Evidencia: antes y después
activos = col["Estatus"].eq("Activo")
oc, oa = originales["Colaboradores"], originales["Asignaciones"]

resumen = pd.DataFrame([
    [
        "Colaboradores sin departamento",
        oc["Departamento"].isna().sum(),
        "Se conservan; Departamento_Registrado = 0",
        (col["Departamento_Registrado"] == 0).sum()
    ],
    [
        "Puestos PENDIENTE",
        oc["Puesto"].eq("PENDIENTE").sum(),
        "Se conservan; Puesto_Definido = 0",
        (col["Puesto_Definido"] == 0).sum()
    ],
    [
        "Asignaciones sin fecha de fin",
        oa["Fecha Fin"].eq("Indefinido").sum(),
        "Se consideran vigentes (En curso)",
        (
            asig["Fecha Fin"].isna()
            & asig["Estatus_Asignacion"].eq("En curso")
        ).sum()
    ],
    [
        "Colaboradores activos sin habilidades",
        (
            activos & ~col["ID"].isin(matriz["ID Colaborador"])
        ).sum(),
        "Se conservan; Tiene_Habilidades = 0",
        (activos & col["Tiene_Habilidades"].eq(0)).sum()
    ],
    [
        "Bajas sin fecha de salida",
        col["Baja_Sin_Fecha"].sum(),
        "Se conservan vacías; Baja_Sin_Fecha = 1",
        col["Baja_Sin_Fecha"].sum()
    ],
    [
        "Colaboradores activos con sueldo en cero",
        (activos & oc["Sueldo Total Integrado"].eq(0)).sum(),
        "Costo por hora queda vacío",
        (activos & col["Costo_Por_Hora"].isna()).sum()
    ],
    [
        "Asignaciones con ID no encontrado",
        (asig["ID_Valido"] == 0).sum(),
        "Se identifican para revisión",
        (asig["ID_Valido"] == 0).sum()
    ],
    [
        "Fechas guardadas como texto",
        sum(
            not pd.api.types.is_datetime64_any_dtype(oa[c])
            for c in ["Fecha Inicio", "Fecha Fin"]
        ),
        "Convertidas a fecha AAAA-MM-DD",
        sum(
            str(asig[c].dtype).startswith("datetime")
            for c in ["Fecha Inicio", "Fecha Fin"]
        )
    ]
], columns=[
    "Inconsistencia", "Antes", "Tratamiento", "Registros tratados"
])

mostrar(resumen, "Antes y después del tratamiento")

mostrar(pd.DataFrame({
    "Indicador": [
        "Colaboradores activos",
        "Con asignación vigente",
        "Disponibles",
        "Asignaciones en curso",
        "Promedio costo por hora (activos)"
    ],
    "Valor": [
        int(activos.sum()),
        int((activos & col["Proyectos_Simultaneos"].gt(0)).sum()),
        int((col["Disponible"] == "Sí").sum()),
        int((asig["Estatus_Asignacion"] == "En curso").sum()),
        f'${col.loc[activos, "Costo_Por_Hora"].mean():,.2f}'
    ]
}), "Atributos calculados")

mostrar(pd.DataFrame({
    "Atributo": tabla.columns,
    "Tipo de dato": tabla.dtypes.astype(str).values,
    "Faltantes": tabla.isna().sum().values
}), "Metadata de la tabla acondicionada")

# 9. Exportar (sin datos personales)
with pd.ExcelWriter("OT_Consulting_Acondicionado.xlsx") as w:
    tabla.to_excel(w, sheet_name="Tabla_Acondicionada", index=False)
    habilidades.to_excel(w, sheet_name="Habilidades", index=False)
    resumen.to_excel(w, sheet_name="Antes_y_Despues", index=False)

print("Archivo generado: OT_Consulting_Acondicionado.xlsx")
