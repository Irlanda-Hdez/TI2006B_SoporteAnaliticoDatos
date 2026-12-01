#!/usr/bin/env python3
from pathlib import Path
import json
p=Path(__file__).resolve().parent
html=(p/'index.html').read_text(encoding='utf-8')
css=(p/'styles.css').read_text(encoding='utf-8')+'\n'+(p/'assistant.css').read_text(encoding='utf-8')
html=html.replace('<link rel="stylesheet" href="styles.css">','<style>\n'+css+'</style>')
html=html.replace('<link rel="stylesheet" href="assistant.css">','')
data=json.dumps(json.loads((p/'data.json').read_text(encoding='utf-8')),ensure_ascii=False).replace('<','\\u003c')
scripts=['<script>window.OTC_INITIAL_DATA='+data+';</script>']
for name in ['calculations.js','validations.js','app.js','forms.js','assistant.js']:
 scripts.append('<script>\n'+(p/name).read_text(encoding='utf-8')+'\n</script>')
scripts.append('<script>render();</script>')
html=html.replace('<script src="bootstrap.js"></script>','\n'.join(scripts))
(p/'OT_Consulting_Prototipo.html').write_text(html,encoding='utf-8')
print('Versión independiente generada.')
