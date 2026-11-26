"""Prototipo v2 – OT Consulting. Lee la base enriquecida del equipo (no la modifica)
y genera dashboard_OT_Consulting_v2.html. Uso: python generar_datos_v2.py"""
import json, pandas as pd, numpy as np
from pathlib import Path
AQUI = Path(__file__).parent
BASE = AQUI / "OT_Consulting_Base_Datos_Enriquecida.xlsx"
col = pd.read_excel(BASE, "Colaboradores analisis")
asig = pd.read_excel(BASE, "Asignaciones estimadas")
proy = pd.read_excel(BASE, "Proyectos escenarios")
hab = pd.read_excel(BASE, "Habilidades referencia")
cat = pd.read_excel(AQUI / "Catalogo_Habilidades.xlsx")
params = dict(zip(col["Parámetro"].dropna(), col["Valor"].dropna()))

n = lambda v: None if pd.isna(v) else (round(float(v), 6))
s = lambda v: None if pd.isna(v) else str(v)
niv = {"Básico": 1, "Intermedio": 2, "Avanzado": 3, "Experto": 4}
cols_hab = [c for c in hab.columns if c != "ID"]
tec = dict(zip(cat["codigo"], cat["tecnologia"]))
datos = {
  "params": {"horas": params["Horas mensuales"], "carga": params["Carga administrativa"],
             "ded_asig": params["Dedicación Asignación SIM"], "ded_proy": params["Dedicación Proyecto SIM"],
             "ocupacion": params["Ocupación facturable SIM"], "margen": params["Margen objetivo SIM"]},
  # Datos originales/integrados (las columnas SIM se recalculan en el dashboard con los parámetros)
  "colaboradores": [[r.ID, s(r[2]), s(r[3]), n(r[4]), int(r[11]), s(r[14]), s(r[15])] for r in col.itertuples()],
  "asignaciones": [[r.ID, r.Cliente, r.Proyecto, s(r[4]), s(r[7])] for r in asig.itertuples()],
  "proyectos": [[r.Cliente, r.Proyecto, s(r[3]), int(r[4]), s(r[5]), s(r[6])] for r in proy.itertuples()],
  "hab_cat": [[c, c.split(" - ", 1)[1], tec.get(c.split(" - ")[0], "Otra")] for c in cols_hab],
  "habilidades": [[r[0], j, niv[v]] for r in hab.itertuples(index=False) for j, v in enumerate(r[1:]) if v in niv],
  # Valores del Excel para verificar que el dashboard calcula igual
  "control": {"costo_hora_ajustado": {r.ID: n(r[6]) for r in col.itertuples()},
              "horas_asignadas": {r.ID: n(r[12]) for r in col.itertuples()},
              "tarifa_sugerida": {r.ID: n(r[17]) for r in col.itertuples()},
              "costo_equipo": {f"{r.Cliente}|{r.Proyecto}": n(r[8]) for r in proy.itertuples()}},
}
plantilla = (AQUI / "plantilla_dashboard_v2.html").read_text(encoding="utf-8")
(AQUI / "dashboard_OT_Consulting_v2.html").write_text(
    plantilla.replace("/*__DATOS__*/null", json.dumps(datos, ensure_ascii=False)), encoding="utf-8")
print("Colaboradores:", len(col), "| Asignaciones:", len(asig), "| Proyectos:", len(proy),
      "| Con matriz:", hab["ID"].nunique(), "| Parámetros:", datos["params"])
