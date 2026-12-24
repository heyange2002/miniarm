"""Offline UI + virtual serial tests. BROWSER can name a Chromium executable."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os,json
root=Path(__file__).resolve().parent
def run(t):
    errors=[]
    t.on('pageerror',lambda e:errors.append(str(e)))
    t.on('dialog',lambda d:d.accept())
    t.set_default_timeout(15000)
    t.add_init_script('''let input;window.tx=[];Object.defineProperty(navigator,'serial',{value:{
    async requestPort(){return {open:async()=>{},close:async()=>{},readable:new ReadableStream({start(c){input=c}}),writable:new WritableStream({write(b){window.tx.push(new TextDecoder().decode(b).trim())}})}}}});
    const vec=n=>Array(6).fill(n);
    window.M={v:1,seq:0,ms:10,mode:"IDLE",alarm:"NONE",block:"NONE",motion:0,cal:1,pad:0,pair:0,lb:0,rb:0,b:0,live:0,addr:"01:11:22:33:44:55",raw:vec(2048),ok:vec(1),q:vec(0),target:vec(0),axis:vec(0),torque:vec(1),sm:vec(0),t:vec(30),u:vec(120),err:vec(0),i:vec(8),z:vec(2048),dir:vec(1),lo:[-1250,-450,-350,-600,-900,-130],hi:[1250,450,150,200,900,120]};
    window.feed=()=>{M.seq++;input.enqueue(new TextEncoder().encode(JSON.stringify(M)+'\\n'))}''')
    t.goto(os.environ.get('APP',(root.parent/'MiniArm_Studio.html').as_uri()))
    t.wait_for_function("document.getElementById('xyz').innerText.includes('284.9')")
    assert t.input_value('#model') == 'V4'
    t.fill('#speed','100')
    t.click('#demo')
    t.wait_for_function('replay && !job',timeout=30000)
    x,y,z=t.evaluate('twin.tcp()')
    assert abs(x+370)<.01 and abs(y)<.01 and abs(z-56.94)<.02
    assert '49.91 mm' in t.inner_text('#jogHint')
    t.select_option('#model','V3S')
    t.wait_for_function("document.getElementById('xyz').innerText.includes('161')")
    poses=json.load(open(root/'mujoco.json'))['poses']
    for x in poses:
        tcp=t.evaluate("a=>{twin.frame(a);return twin.tcp()}",x['q'])
        delta=max(abs(v-w) for v,w in zip(tcp,x['tcp']))
        print('TCP error mm',round(delta,6),flush=True);assert delta<.025
    t.click('#demo');t.wait_for_function('q[0]>.3')
    t.click('#stop');t.wait_for_function('locked && !job')
    t.click('#unlock')
    t.evaluate("""()=>{for(let s of ['MOVE 500 0 0 0 0 0 100','MOVE 0 0 0 0 0 0.25 500','WAIT 50','RESET']){let ok=false;try{parse(s,q)}catch{ok=true}if(!ok)throw Error(s)}}""")
    t.select_option('#model','V4')
    t.click('#connect');t.evaluate("()=>{feed();window.poll=setInterval(feed,80)}")
    t.wait_for_function("ready()&&!can()")
    assert t.input_value('#model') == 'V3S' and t.is_disabled('#model')
    t.evaluate("()=>{M.q=[20,0,0,0,0,0];M.pad=2;M.mode='PAD';M.motion=1;feed()}")
    t.wait_for_function("q[0]===2&&!can()&&$('claim').disabled")
    t.evaluate("()=>{M.mode='IDLE';feed()}")
    t.wait_for_function("!$('claim').disabled")
    t.click('#claim')
    t.wait_for_function("tx.includes('CLAIM')")
    t.evaluate("()=>{M.mode='PC';feed()}")
    t.wait_for_function("can()&&tx.some(x=>x.startsWith('G '))")
    t.evaluate("()=>{clearInterval(poll)}")
    t.wait_for_function('stale&&!can()&&tx.includes("STOP")')
    print('serial: read-only, PAD exclusion, claim, targets, telemetry loss PASS',flush=True)
    t.click('#connect');t.wait_for_function('sim&&!locked')
    assert not errors,errors
if __name__=='__main__':
    with sync_playwright() as p:
        b=p.chromium.launch(executable_path=os.getenv('BROWSER'),args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
        try:run(b.new_page(viewport={'width':1400,'height':920}))
        finally:b.close()
