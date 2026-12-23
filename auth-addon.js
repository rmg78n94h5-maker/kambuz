(() => {
  'use strict';
  const cfg=window.KAMBUZ_CONFIG||{}; let client=null;
  const endpoint=()=>`${String(cfg.SUPABASE_URL||'').replace(/\/$/,'')}/functions/v1/kambuz-pin-auth`;
  const esc=v=>String(v??'').replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));
  const nameOf=u=>String(u?.user_metadata?.display_name||u?.user_metadata?.login||'').trim();
  const cachedName=()=>String(localStorage.getItem('kambuz_user')||'').trim();
  function loadSupabase(){return window.CREWSTOCK_OFFLINE.library()}
  function style(){if(document.getElementById('kambuz-auth-style'))return;const s=document.createElement('style');s.id='kambuz-auth-style';s.textContent=`.kauth-overlay{position:fixed;inset:0;z-index:100000;background:#f3f7f5;display:flex;align-items:center;justify-content:center;padding:24px;font-family:system-ui;color:#18322c}.kauth-card{width:min(430px,100%);background:#fff;border-radius:24px;padding:24px;box-shadow:0 18px 60px #0f372c29}.kauth-logo{font-size:30px;font-weight:800}.kauth-sub{color:#61766f;line-height:1.4}.kauth-tabs{display:grid;grid-template-columns:1fr 1fr;background:#edf3f0;border-radius:14px;padding:4px;margin:18px 0}.kauth-tab{border:0;background:transparent;border-radius:11px;padding:10px;font-weight:700}.kauth-tab.active{background:#fff;color:#0b5d4b}.kauth-field{display:block;margin:12px 0}.kauth-field span{display:block;font-size:13px;font-weight:700;margin-bottom:6px}.kauth-field input{box-sizing:border-box;width:100%;font-size:18px;padding:13px 14px;border:1px solid #cbd8d3;border-radius:13px}.kauth-submit{width:100%;border:0;border-radius:14px;background:#0b5d4b;color:#fff;font-size:16px;font-weight:800;padding:14px}.kauth-msg{font-size:13px;margin-top:12px;color:#9b3d36}.kauth-pill{display:none!important}.kauth-offline{font-size:10px;color:#9a6a18;margin-left:4px}.kauth-sheet{position:fixed;inset:0;z-index:100001;background:#0006;display:flex;align-items:flex-end}.kauth-sheet-card{width:100%;background:#fff;border-radius:22px 22px 0 0;padding:22px;padding-bottom:calc(env(safe-area-inset-bottom) + 22px);font-family:system-ui;color:#18322c}.kauth-sheet-card button{width:100%;padding:13px;border-radius:13px;border:0;margin-top:9px;font-weight:800}`;document.head.appendChild(s)}
  async function call(action,login,pin,display_name=''){const r=await fetch(endpoint(),{method:'POST',headers:{'Content-Type':'application/json','apikey':cfg.SUPABASE_ANON_KEY},body:JSON.stringify({action,login,pin,display_name})});const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.error||'Ошибка входа');return j}
  async function acceptSession(session){const {error}=await client.auth.setSession({access_token:session.access_token,refresh_token:session.refresh_token});if(error)throw error;const n=nameOf(session.user);if(n)localStorage.setItem('kambuz_user',n);if(session.user?.id)window.KAMBUZ_CONTRACTS.accountReady(session.user.id);location.reload()}
  function loginScreen(message=''){style();document.querySelector('.kauth-overlay')?.remove();const r=document.createElement('div');r.className='kauth-overlay';r.innerHTML=`<div class="kauth-card"><div class="kauth-logo"><img src="icons/crewstock-192.png" alt="" width="56" height="56" style="display:block;margin-bottom:12px;border-radius:14px"/>CrewStock</div><p class="kauth-sub">Общий склад команды. Никакой почты — только свой логин и PIN.</p><div class="kauth-tabs"><button class="kauth-tab active" data-m="login">Войти</button><button class="kauth-tab" data-m="signup">Создать</button></div><form><label class="kauth-field kauth-name" style="display:none"><span>Имя в истории</span><input name="name" placeholder="Никита"></label><label class="kauth-field"><span>Логин</span><input name="login" autocapitalize="none" autocomplete="username" required placeholder="nikita"></label><label class="kauth-field"><span>PIN</span><input name="pin" type="password" inputmode="numeric" pattern="[0-9]{4,8}" minlength="4" maxlength="8" required placeholder="4–8 цифр"></label><button class="kauth-submit">Войти в CrewStock</button><div class="kauth-msg">${esc(message)}</div></form></div>`;document.body.appendChild(r);if(window.CREWSTOCK_OFFLINE.voyageEnabled()){const b=document.createElement("button");b.type="button";b.className="kauth-submit";b.style.marginTop="12px";b.textContent="Режим «В рейсе» / выйти из режима";b.onclick=()=>window.CREWSTOCK_OFFLINE.openPreparation();r.querySelector(".kauth-card").appendChild(b)}let mode='login';r.querySelectorAll('.kauth-tab').forEach(b=>b.onclick=()=>{mode=b.dataset.m;r.querySelectorAll('.kauth-tab').forEach(x=>x.classList.toggle('active',x===b));r.querySelector('.kauth-name').style.display=mode==='signup'?'block':'none';r.querySelector('.kauth-submit').textContent=mode==='signup'?'Создать пользователя':'Войти в CrewStock';r.querySelector('.kauth-msg').textContent=''});r.querySelector('form').onsubmit=async e=>{e.preventDefault();if(!window.CREWSTOCK_OFFLINE.isOnline()){r.querySelector('.kauth-msg').textContent='Для первого входа нужен интернет. После успешного входа CrewStock работает офлайн.';return}const b=r.querySelector('.kauth-submit');b.disabled=true;const f=new FormData(e.currentTarget);try{const j=await call(mode,String(f.get('login')||''),String(f.get('pin')||''),String(f.get('name')||''));await acceptSession(j.session)}catch(x){r.querySelector('.kauth-msg').textContent=x.message||'Ошибка'}finally{b.disabled=false}}}
  function openAccountSheet({name,role='user',offline=false}){
    style();
    document.querySelector('.kauth-sheet')?.remove();
    const s=document.createElement('div');
    s.className='kauth-sheet';
    const status=offline
      ? (window.CREWSTOCK_OFFLINE.voyageEnabled()?'Режим «В рейсе» · без синхронизации, пока режим не выключен.':'Офлайн-режим · изменения сохранятся на устройстве и синхронизируются после появления сети.')
      : (role==='admin'?'Администратор':'Пользователь');
    s.innerHTML=`<div class="kauth-sheet-card"><b style="font-size:20px">${esc(name||'Пользователь')}</b><div style="color:#61766f;margin:5px 0 12px">${esc(status)}</div>${offline?'':'<button class="out" style="background:#fff0ef;color:#a33">Выйти</button>'}<button class="close" style="background:#edf3f0">Закрыть</button></div>`;
    s.querySelector('.close').onclick=()=>s.remove();
    const out=s.querySelector('.out');
    if(out)out.onclick=async()=>{try{await client?.auth?.signOut()}finally{localStorage.removeItem('kambuz_user');localStorage.removeItem('kambuz_contract_owner_v2');location.reload()}};
    s.onclick=e=>{if(e.target===s)s.remove()};
    document.body.appendChild(s);
  }
  function setAccountApi(name,role='user',offline=false){
    window.KAMBUZ_AUTH={
      openAccount:()=>openAccountSheet({name,role,offline}),
      name,
      role,
      offline
    };
    window.dispatchEvent(new CustomEvent('kambuz-auth-ready',{detail:{name,role,offline}}));
  }
  function offlineAccount(name){
    style();
    localStorage.setItem('kambuz_user',name);
    setAccountApi(name,'user',true);
  }
  async function account(user){
    if(!window.KAMBUZ_CONTRACTS.accountReady(user.id)){location.reload();return}
    style();
    const n=nameOf(user)||'Пользователь';
    localStorage.setItem('kambuz_user',n);
    let role='user';
    try{const q=await client.from('crew_members').select('role').eq('user_id',user.id).maybeSingle();role=q.data?.role||role}catch{}
    setAccountApi(n,role,false);
  }
  async function start(){style();const localName=cachedName();if(!window.CREWSTOCK_OFFLINE.isOnline()){if(localName)return offlineAccount(localName);return loginScreen('Для первого входа нужен интернет.')}try{const lib=await loadSupabase();client=lib.createClient(cfg.SUPABASE_URL,cfg.SUPABASE_ANON_KEY,window.CREWSTOCK_OFFLINE.options());const {data}=await client.auth.getSession();if(!data?.session?.user){if(localName)return offlineAccount(localName);return loginScreen()}await account(data.session.user)}catch(e){if(localName)return offlineAccount(localName);loginScreen(e.message||'Ошибка входа')}}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
})();