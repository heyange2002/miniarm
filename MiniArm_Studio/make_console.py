from pathlib import Path
root=Path(__file__).resolve().parent
p=root/'console'
s=(p/'index.html').read_text(encoding='utf-8').replace('<link rel="stylesheet" href="studio.css">','<style>'+(p/'studio.css').read_text(encoding='utf-8')+'</style>')
for a in ['three.min.js','rig.js','../../MiniArm_V4/studio-rig.js','../../MiniArm_V4/quickview.js','twin.js','fence-wasm.js','fence.js','studio.js']:
    t=(p/a).read_text(encoding='utf-8').replace('</script>','<\\/script>')
    if a=='three.min.js':t='/*'+(p/'THREE-LICENSE.txt').read_text(encoding='utf-8')+'*/\n'+t
    s=s.replace('<script src="'+a+'"></script>','<script>'+t+'</script>')
(root/'MiniArm_Studio.html').write_text(s,encoding='utf-8')
