"""Offline UI + virtual serial tests. BROWSER can name a Chromium executable."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os,json
root=Path(__file__).resolve().parent
def compare_tcp(t,filename):
    poses=json.loads((root/filename).read_text())['poses']
    for x in poses:
        tcp=t.evaluate("a=>{twin.frame(a);return twin.tcp()}",x['q'])
        delta=max(abs(v-w) for v,w in zip(tcp,x['tcp']))
        print('TCP error mm',round(delta,6),flush=True);assert delta<.025

def run(t):
    errors=[]
    t.on('pageerror',lambda e:errors.append(str(e)))
    t.on('dialog',lambda d:d.accept())
    t.set_default_timeout(15000)
    t.add_init_script('''let input;window.tx=[];Object.defineProperty(navigator,'serial',{value:{
    async requestPort(){return {open:async()=>{},close:async()=>{},readable:new ReadableStream({start(c){input=c}}),writable:new WritableStream({write(b){window.tx.push(new TextDecoder().decode(b).trim())}})}}}});
    const vec=n=>Array(6).fill(n);
    window.M={v:1,fence:1,seq:0,ms:10,mode:"IDLE",alarm:"NONE",block:"NONE",motion:0,cal:1,pad:0,pair:0,lb:0,rb:0,b:0,live:0,addr:"01:11:22:33:44:55",raw:vec(2048),ok:vec(1),q:vec(0),target:vec(0),axis:vec(0),torque:vec(1),sm:vec(0),t:vec(30),u:vec(120),err:vec(0),i:vec(8),z:vec(2048),dir:vec(1),lo:[-1250,-450,-350,-600,-900,-130],hi:[1250,450,150,200,900,120]};
    window.feed=()=>{M.seq++;input.enqueue(new TextEncoder().encode(JSON.stringify(M)+'\\n'))}''')
    t.goto(os.environ.get('APP',(root.parent/'MiniArm_Studio.html').as_uri()))
    t.wait_for_function("document.getElementById('xyz').innerText.includes('284.9')")
    assert t.input_value('#model') == 'V4'
    compare_tcp(t,"final.json")
    # The detachable gripper is inspected separately from the moving twin.
    tcp_before=t.evaluate('()=>{twin.frame(q);return twin.tcp()}')
    t.click('#quickChange')
    t.wait_for_selector('#quickDialog[open] canvas')
    t.click('#quickFocus')
    t.locator('#quickSeek').evaluate("e=>{e.value=200;e.dispatchEvent(new Event('input'))}")
    assert t.inner_text('#quickStatus') == '夹爪已分离'
    t.click('#quickPlay')
    t.wait_for_function("document.getElementById('quickSeek').value==='0'")
    t.keyboard.press('Escape')
    assert t.is_hidden('#quickDialog') and not t.evaluate('locked')
    assert tcp_before==t.evaluate('twin.tcp()')
    # Per-model simulation preferences affect preflight, survive reload and reset.
    t.click('#openFence')
    t.fill('#floorLimit','0')
    t.click('#saveFence')
    assert t.is_visible('#fenceDialog')
    t.fill('#floorLimit','4')
    t.fill('#bodyLimit','8')
    t.fill('#lookahead','230')
    t.click('#saveFence')
    assert '桌面' in t.inner_text('#linestate')
    t.reload()
    t.wait_for_function("typeof fence !== 'undefined' && typeof model !== 'undefined'")
    assert t.evaluate('fence.settings(model)') == dict(floor=4,body=8,ms=230)
    assert t.evaluate("fence.settings('V3S')") == dict(floor=5,body=5,ms=150)
    assert '底座' in t.evaluate("fence.path(model,Z(),[0,6,14,0,0,0])")
    t.click('#openFence')
    t.click('#defaultFence')
    t.click('#saveFence')
    assert '通过' in t.inner_text('#linestate')
    assert not t.evaluate("fence.path(model,Z(),[0,6,14,0,0,0])")
    t.fill('#speed','100')
    # Both endpoints can be legal while the straight joint-space path is not.
    t.evaluate("""()=>{
      const a=[0,6,8,0,0,0], b=[90,6,8,0,0,0];
      const side=[0,6,2.5,0,0,0];
      if(fence.path(model,Z(),side)||fence.measure(model,side).floor<63)throw Error('side view');
      if(fence.path('V4',a,a)||fence.path('V4',b,b)||!fence.path('V4',a,b))
          throw Error('swept self collision');
      sw[1].value=45;
      sw[1].dispatchEvent(new Event('input'));
      if(locked||target[1]<22||target[1]>22.4||!runManual)throw Error('slider limit');
    }""")
    t.wait_for_function('locked && !runManual',timeout=60000)
    t.evaluate("""()=>{
      if(q[1]<22||fence.path(model,q,q)||!fenceAlarm.includes('桌面'))throw Error('jog');
      $('openFence').click();
      $('floorLimit').value=10;
      $('saveFence').click();
      if(!$('fenceError').textContent.includes('当前姿态'))throw Error('margin');
      $('closeFence').click();
      $('unlock').click();
      $('home').click();
    }""")
    t.wait_for_function('!runManual && !locked && q.every(x=>Math.abs(x)<.01)',timeout=60000)
    t.evaluate("""()=>{
      const saved=$('code').value;
      $('code').value='MOVE 10 0 0 0 0 0 2000\\nMOVE 45 6 8 0 0 0 2000';
      $('run').click();
      if(!locked||job||q.some(Boolean)||!fenceAlarm.includes('第 2 行'))throw Error('preflight');
      $('unlock').click();
      $('code').value=saved;
    }""")
    t.click('#demo')
    t.wait_for_function('replay && !job',timeout=30000)
    x,y,z=t.evaluate('twin.tcp()')
    assert abs(x+370)<.01 and abs(y)<.01 and abs(z-56.94)<.02
    assert '49.91 mm' in t.inner_text('#jogHint')
    t.select_option('#model','V3S')
    t.wait_for_function("document.getElementById('xyz').innerText.includes('161')")
    assert t.is_hidden('#quickChange')
    compare_tcp(t,'mujoco.json')
    t.click('#demo');t.wait_for_function('q[0]>.3')
    t.click('#stop');t.wait_for_function('locked && !job')
    t.click('#unlock')
    t.evaluate("""()=>{for(let s of ['MOVE 500 0 0 0 0 0 100','MOVE 0 0 0 0 0 0.25 500','WAIT 50','RESET']){let ok=false;try{parse(s,q)}catch{ok=true}if(!ok)throw Error(s)}}""")
    t.select_option('#model','V4')
    t.click('#connect');t.evaluate("()=>{feed();window.poll=setInterval(feed,80)}")
    t.wait_for_function("ready()&&!can()")
    assert t.input_value('#model') == 'V3S' and t.is_disabled('#model')
    t.click('#openFence')
    assert t.is_disabled('#floorLimit') and t.is_hidden('#saveFence')
    t.click('#closeFence')
    t.evaluate("()=>{M.fence=0;M.motion=1;feed()}")
    t.wait_for_function("!$('claim').hidden&&$('claim').disabled")
    t.evaluate("()=>{M.fence=1;feed()}")
    t.evaluate("()=>{M.q=[20,0,0,0,0,0];M.pad=2;M.mode='PAD';M.motion=1;feed()}")
    t.wait_for_function("q[0]===2&&!can()&&$('claim').disabled")
    t.evaluate("()=>{M.mode='IDLE';feed()}")
    t.wait_for_function("!$('claim').disabled")
    # Let software rendering of the last PAD pose settle before the simulated
    # handoff. A frame stall over 240 ms deliberately trips the PC watchdog.
    t.wait_for_function('''() => {
      const t=performance.now();
      if(!window.lastPaint || t-window.lastPaint>100)window.stableSince=t;
      window.lastPaint=t;
      return t-window.stableSince>500;
    }''')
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
        try:run(b.new_page(device_scale_factor=0.5,viewport={'width':1400,'height':920}))
        finally:b.close()
