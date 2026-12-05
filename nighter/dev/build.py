import sys,os
root=os.path.dirname(os.path.abspath(__file__)); src=os.path.join(root,'src')
three=sys.argv[1] if len(sys.argv)>1 else 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.min.js'
out=sys.argv[2] if len(sys.argv)>2 else os.path.join(root,'index.html')
code='\n'.join(open(os.path.join(src,f),encoding='utf-8').read() for f in ['core.js','sim.js','match.js','audio.js','render.js','ui.js','net.js','game.js'])
code+="\nwindow.addEventListener('load',function(){ if(!window.THREE){ document.getElementById('screen').innerHTML='<div class=\"title\"><p>3Dの部品を読み込めませんでした。通信を確かめて、開き直してください</p></div>'; return; } BB.G.boot(); });\n"
head=open(sys.argv[3],encoding='utf-8').read() if len(sys.argv)>3 else ''
html=open(os.path.join(src,'index.template.html'),encoding='utf-8').read().replace('__HEAD__',head).replace('__THREE__',three).replace('__CODE__',code.replace('</script>','<\\/script>'))
if three.endswith('.module.min.js'):  # ページ公開用: 同じフォルダに置いた three.js(モジュール版)を読む
    html=html.replace('<script src="'+three+'"></script>','<script type="module">import * as THREE from "'+three+'"; window.THREE = THREE;</script>').replace('<script>\n'+code.replace('</script>','<\\/script>')[:40],'<script type="module">\n'+code.replace('</script>','<\\/script>')[:40])
    assert html.count('type="module"')==2
open(out,'w',encoding='utf-8').write(html); print('built',out,len(html))
