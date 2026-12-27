/* Shared GrevingApp interface v2. No budget, shopping, fitness or health data access. */
(function (global) {
  'use strict';
  const schemes = ['energy','lavender','lagoon','apricot','verdelia','noctara','iriselle','marea','rosavelle'];
  const instances = new Map(), dirty = new Map();
  const read = key => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
  const write = (key,value) => { try { localStorage.setItem(key,JSON.stringify(value)); return true; } catch { return false; } };
  const owner = id => id || 'guest';
  const deviceKey = (app,id) => `grevingux.device.v1:${app}:${owner(id)}`;
  const colorKey = (app,id) => `grevingux.scheme.v1:${app}:${owner(id)}`;
  function display(app,id,fallback={}) {
    const key=deviceKey(app,id); let device=read(key);
    if (!device) {
      device={theme:fallback.theme||'light',font:fallback.font||fallback.fontSize||'standard',density:fallback.density||'comfortable',startPage:fallback.startPage};
      write(key,device);
    }
    const color=read(colorKey(app,id));
    return {...fallback,...device,fontSize:device.font,scheme:schemes.includes(color?.scheme)?color.scheme:fallback.scheme};
  }
  function saveDevice(app,id,values) {
    const current=display(app,id,values);
    const next={theme:values.theme==='dark'?'dark':'light',font:(values.font||values.fontSize)==='large'?'large':'standard',density:values.density==='compact'?'compact':'comfortable',startPage:values.startPage||current.startPage};
    write(deviceKey(app,id),next); return next;
  }
  function snapshot(form) { return [...form.elements].filter(e=>e.name && !e.disabled).map(e=>[e.name,e.type==='checkbox'?e.checked:e.value]); }
  function track(event) {
    const form=event.target.closest('form'); if (!form) return;
    if (!dirty.has(form)) dirty.set(form,JSON.stringify(snapshot(form))); // baseline is captured on focus, before input.
    if (JSON.stringify(snapshot(form))!==dirty.get(form)) form.dataset.uxDirty='true';
  }
  document.addEventListener('focusin',event=>{const form=event.target.closest('form');if(form&&!dirty.has(form))dirty.set(form,JSON.stringify(snapshot(form)));});
  document.addEventListener('input',track); document.addEventListener('change',track);
  document.addEventListener('reset',event=>{dirty.delete(event.target);delete event.target.dataset.uxDirty;},true);
  function changed() { return [...dirty.keys()].filter(f=>f.isConnected&&f.getClientRects().length&&f.dataset.uxDirty==='true'); }
  function clean(form) { if(form){dirty.delete(form);delete form.dataset.uxDirty;}else for(const f of changed()){dirty.delete(f);delete f.dataset.uxDirty;} }
  function confirmLeave() { if(!changed().length)return true; if(!confirm('Ungespeicherte Eingaben verwerfen?'))return false;clean();return true; }
  global.addEventListener('beforeunload',event=>{if(changed().length){event.preventDefault();event.returnValue='';}});
  const icons={install:'<path d="M12 3v12m-4-4 4 4 4-4M5 15v5h14v-5"/>',sync:'<path d="M20 11a8 8 0 0 0-14.9-3M4 5v3h3M4 13a8 8 0 0 0 14.9 3M20 19v-3h-3"/>'};
  function setIcon(button,name){if(!button)return;const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');svg.innerHTML=icons[name];for(const child of [...button.childNodes])if(child.nodeType===3||child.nodeName.toLowerCase()==='svg')child.remove();button.prepend(svg);}
  function passwordMessage(error) {
    const map={current_password_mismatch:'Das aktuelle Passwort ist nicht korrekt.',invalid_credentials:'Das aktuelle Passwort ist nicht korrekt.',weak_password:'Das neue Passwort erfüllt die Passwortregeln deines Kontos nicht.',same_password:'Bitte ein anderes neues Passwort wählen.',reauthentication_needed:'Bitte einen Bestätigungscode anfordern und zusammen mit deinen Passwörtern eingeben.',reauthentication_not_valid:'Der Code ist ungültig oder abgelaufen. Bitte einen neuen Code anfordern.',insufficient_aal:'Bitte mit Zwei-Faktor-Bestätigung erneut anmelden.'};
    return map[error.code] || (error.status===401?'Deine Sitzung ist abgelaufen. Bitte erneut anmelden.':error.status===429?'Zu viele Versuche. Bitte später erneut versuchen.':error instanceof TypeError?'Keine Verbindung. Bitte die Internetverbindung prüfen.':error.message||'Die Änderung konnte nicht gespeichert werden.');
  }
  function mount(config) {
    const q=s=>document.querySelector(s), id=()=>config.account()?.id||null;
    let lastAccount, checking=null, sending=false, sequence=0, settingsRoot;
    const header=q('.topbar'),profile=q(config.profile),brand=q(config.brand),menu=q(config.menu),sync=q(config.sync),install=q(config.install),update=q(config.update);
    if(!header||!profile||!brand)return;
    header.classList.add('ux-header');
    const group=document.createElement('div');group.className='ux-brand-group';
    const previous=profile.parentElement;
    group.append(brand);header.prepend(group);
    if(previous!==header&&!previous.childNodes.length)previous.remove();
    profile.classList.add('ux-avatar');brand.classList.add('ux-brand-name');
    const tools=document.createElement('div');tools.className='ux-header-tools';
    for(const button of [install,update,sync])if(button){button.classList.add('ux-icon');tools.append(button);}
    for(const empty of header.querySelectorAll('.header-tools'))if(!empty.childNodes.length)empty.remove();
    tools.append(profile);
    // The former menu is the tab bar now. Settings move behind the account button.
    const toggle=q(config.toggle);if(toggle)toggle.classList.add('ux-legacy-control');
    const settingsItem=menu?.querySelector('[data-route=settings],[data-view=settings],[data-page=settings],#settings-nav');
    if(settingsItem)settingsItem.classList.add('ux-legacy-control');
    const tabs=menu?[...menu.children].filter(item=>item!==settingsItem):[];
    if(menu){menu.classList.remove('menu-panel');menu.classList.add(tabs.length>1?'ux-tabs':'ux-legacy-control');document.documentElement.classList.toggle('ux-has-tabs',tabs.length>1);header.append(menu);}
    header.append(tools);
    // Both controls stay in the page because each app updates them; settings offer them as plain buttons.
    for(const button of [install,sync])if(button)button.classList.add('ux-legacy-control');
    const bar=document.createElement('div');bar.className='ux-sync-status';bar.setAttribute('role','status');bar.setAttribute('aria-live','polite');header.after(bar);
    if(q('#sessionBar'))q('#sessionBar').classList.add('ux-legacy-status');
    profile.onclick=()=>{if(settingsItem)settingsItem.click();else if(config.ownDirty||confirmLeave())config.home();global.scrollTo(0,0);};
    brand.onclick=event=>{event.preventDefault();if(config.state?.().busy)return;if(config.ownDirty||confirmLeave())config.home();};
    brand.title='Startseite öffnen';brand.setAttribute('aria-label','Startseite öffnen');
    async function auth(path,body,method='GET') {
      const account=id();if(!account)throw Error('Bitte zuerst anmelden.');
      const token=await config.token();if(id()!==account)throw Error('Das angemeldete Konto hat sich geändert.');
      const response=await fetch(config.url.replace(/\/$/,'')+'/auth/v1/'+path,{method,headers:{apikey:config.key,Authorization:'Bearer '+token,'Content-Type':'application/json'},cache:'no-store',...(method==='GET'?{}:{body:JSON.stringify(body)})});
      const data=await response.json().catch(()=>null);
      if(!response.ok){const error=Error('Supabase konnte die Anfrage nicht abschließen.');error.status=response.status;error.code=data?.code||data?.error_code;throw error;}
      if(id()!==account)throw Error('Das angemeldete Konto hat sich geändert.');
      return data;
    }
    function applyColor(scheme){if(!schemes.includes(scheme))return;document.documentElement.dataset.scheme=scheme;config.applyScheme?.(scheme);const select=settingsRoot?.querySelector('[name=scheme]');if(select&&!changed().includes(select.form))select.value=scheme;}
    function colorStatus(message){const label=settingsRoot?.querySelector('.ux-display-help');if(label&&label.textContent!==message)label.textContent=message;}
    async function saveScheme(scheme) {
      if(!schemes.includes(scheme))return;
      const account=id(),revision=++sequence,key=colorKey(config.app,account);
      write(key,{scheme,pending:Boolean(account),revision});applyColor(scheme);
      if(!account){colorStatus('Darstellung auf diesem Gerät gespeichert.');return;}
      await refreshColor();
    }
    async function refreshColor() {
      if(!id()||checking)return checking;
      const account=id(),key=colorKey(config.app,account),pending=read(key);
      checking=(async()=>{
        try{
          const user=await auth('user',pending?.pending?{data:{grevingapps_scheme:pending.scheme}}:undefined,pending?.pending?'PUT':'GET');
          if(user?.id!==account||id()!==account)return;
          const current=read(key);if(current?.revision!==pending?.revision)return;
          const scheme=user.user_metadata?.grevingapps_scheme;
          if(schemes.includes(scheme)){write(key,{scheme,pending:false,revision:current?.revision});applyColor(scheme);}
          colorStatus('Farbschema für dein Konto in allen GrevingApps. Design, Schriftgröße, Dichte und Startbereich gelten auf diesem Gerät.');
        }catch{if(id()===account)colorStatus(pending?.pending?'Farbschema lokal gespeichert · Synchronisierung wird erneut versucht.':'Farbschema derzeit lokal verfügbar.');}
        finally{checking=null;if(id()&&id()!==account){void refreshColor();return;}const next=read(key);if(id()===account&&next?.pending&&next.revision!==pending?.revision)void refreshColor();}
      })();return checking;
    }
    function createPassword(accountCard) {
      if(!id())return;
      let detail=accountCard.querySelector('.ux-password');if(detail)return;
      detail=document.createElement('details');detail.className='ux-password';
      detail.innerHTML='<summary>Passwort ändern</summary><p>Das neue Passwort gilt für dein Konto in allen GrevingApps. In anderen Apps kann eine erneute Anmeldung erforderlich sein.</p><form class="ux-password-form"><input name="username" type="email" autocomplete="username" hidden readonly><label>Aktuelles Passwort<input name="current" type="password" autocomplete="current-password" required></label><label>Neues Passwort<input name="password" type="password" autocomplete="new-password" minlength="8" required></label><label>Neues Passwort wiederholen<input name="repeat" type="password" autocomplete="new-password" minlength="8" required></label><p class="muted">Mindestens 8 Zeichen. Zusätzliche Kontoregeln werden beim Speichern geprüft.</p><div class="ux-verification" hidden><button type="button">Bestätigungscode senden</button><label>Bestätigungscode<input name="nonce" autocomplete="one-time-code" inputmode="numeric"></label></div><div class="actions"><button type="submit" class="primary button">Passwort speichern</button></div><p role="status" aria-live="polite"></p></form>';
      accountCard.append(detail);const form=detail.querySelector('form'),status=form.querySelector('[role=status]'),verification=form.querySelector('.ux-verification');
      form.elements.username.value=config.account()?.email||'';
      const setBusy=value=>{sending=value;form.querySelectorAll('input,button').forEach(e=>e.disabled=value);};
      const reset=()=>{form.reset();verification.hidden=true;form.elements.nonce.required=false;clean(form);};
      form.onsubmit=async event=>{
        event.preventDefault();if(sending||config.state?.().busy||!id())return;
        const current=form.elements.current.value,password=form.elements.password.value,repeat=form.elements.repeat.value,nonce=form.elements.nonce.value.trim();
        if(!current){status.textContent='Bitte das aktuelle Passwort eingeben.';return;}
        if(password.length<8){status.textContent='Bitte mindestens 8 Zeichen verwenden.';return;}
        if(password!==repeat){status.textContent='Die neuen Passwörter stimmen nicht überein.';return;}
        if(password===current){status.textContent='Bitte ein anderes neues Passwort wählen.';return;}
        setBusy(true);status.textContent='Passwort wird gespeichert …';
        try{await auth('user',{password,current_password:current,...(nonce?{nonce}:{})},'PUT');reset();status.textContent='Passwort für dein Konto in allen GrevingApps geändert.';}
        catch(error){for(const name of ['current','password','repeat','nonce'])form.elements[name].value='';if(['reauthentication_needed','reauthentication_not_valid'].includes(error.code)){verification.hidden=false;form.elements.nonce.required=true;}status.textContent=passwordMessage(error);}
        finally{setBusy(false);}
      };
      verification.querySelector('button').onclick=async()=>{if(sending||!id())return;setBusy(true);try{await auth('reauthenticate');status.textContent='Code gesendet. Gib ihn und deine Passwörter ein.';}catch(error){status.textContent=passwordMessage(error);}finally{setBusy(false);}};
    }
    function organize() {
      settingsRoot=typeof config.settings==='function'?config.settings():q(config.settings);if(!settingsRoot||!settingsRoot.getClientRects().length)return;
      settingsRoot.classList.add('ux-settings');
      if(tabs.length<2&&!settingsRoot.querySelector('.ux-back')){const back=document.createElement('button');back.type='button';back.className='ux-back';back.textContent='‹ '+(tabs[0]?.textContent.trim()||'Zurück');back.onclick=()=>{if(config.ownDirty||confirmLeave())config.home();};settingsRoot.prepend(back);}
      const title=settingsRoot.querySelector('h1');if(title&&title.textContent!=='Einstellungen')title.textContent='Einstellungen';
      let appearance,account;const extras=[];
      for(const heading of settingsRoot.querySelectorAll('h2')){
        const card=heading.closest('.card,.panel');if(!card||card.classList.contains('ux-help'))continue;
        if(/Personalisierung|Deine Darstellung|^Darstellung$/.test(heading.textContent)){appearance=card;if(heading.textContent!=='Darstellung')heading.textContent='Darstellung';}
        else if(/Login|Konto/.test(heading.textContent)){account=card;if(heading.textContent!=='Konto')heading.textContent='Konto';}
        else if(card.id!=='password-panel')extras.push(card);
      }
      if(appearance){appearance.classList.add('ux-appearance');
        const form=appearance.querySelector('form'),grid=form?.querySelector('.form-grid,.settings-grid')||form;
        if(form&&grid&&!form.querySelector('[name=theme]')){const label=document.createElement('label');label.innerHTML='Design<select name="theme"><option value="light">Hell</option><option value="dark">Dunkel</option></select>';label.querySelector('select').value=document.documentElement.dataset.theme||'light';grid.append(label);}
        for(const button of appearance.querySelectorAll('#theme,[data-theme-toggle],[data-action="settings-theme"]'))button.classList.add('ux-replaced-theme');
        for(const p of appearance.querySelectorAll('p'))if(!p.classList.contains('ux-display-help')&&/Das Farbschema wird|Deine Darstellung wird|Wird mit diesem Profil/.test(p.textContent))p.classList.add('ux-legacy-display-help');
if(!appearance.querySelector('.ux-display-help')){const p=document.createElement('p');p.className='ux-display-help muted';p.textContent='Farbschema für dein Konto in allen GrevingApps. Design, Schriftgröße, Dichte und Startbereich gelten auf diesem Gerät.';appearance.append(p);}}
      if(account){account.classList.add('ux-account');for(const old of account.querySelectorAll('.settings-password,[data-change-password],[data-action="password"],[data-action="change-password"]'))old.classList.add('ux-replaced-password');createPassword(account);}
      const old=settingsRoot.querySelector('#password-panel');if(old)old.classList.add('ux-replaced-password');
      if(appearance&&account&&appearance.parentElement===account.parentElement&&appearance.nextElementSibling!==account)appearance.after(account);
      // Account and display come first; domain-specific controls and data tools stay intact.
      if(account&&appearance&&account.parentElement===appearance.parentElement)for(const card of extras)if(card.parentElement===account.parentElement&&card.compareDocumentPosition(account)&Node.DOCUMENT_POSITION_FOLLOWING)account.after(card);
      if(!settingsRoot.querySelector('.ux-help')){const help=document.createElement('section');help.className='card panel ux-help';help.innerHTML='<h2>App und Hilfe</h2><p class="ux-help-status"></p><div class="ux-help-actions"><button type="button" class="ux-help-sync">Jetzt synchronisieren</button><button type="button" class="ux-help-install">App installieren</button></div><p class="ux-version"></p><p>Installation: Im Browsermenü „App installieren“ oder auf iPhone/iPad in Safari „Teilen → Zum Home-Bildschirm hinzufügen“ wählen.</p><p class="ux-offline-help"></p>';settingsRoot.append(help);help.querySelector('.ux-help-sync').onclick=()=>sync?.click();help.querySelector('.ux-help-install').onclick=()=>install?.click();help.querySelector('.ux-version').textContent=config.name+' · Version '+config.version;help.querySelector('.ux-offline-help').textContent=config.offline||'Zum Synchronisieren benötigst du eine Internetverbindung.';}
    }
    // Android's back gesture: one history entry per open sub-view. config.level() counts them, config.back() closes the top one.
    let depth=global.history.state?.grevingDepth||0,rewinding=false;
    function syncHistory(){
      if(!config.level||rewinding)return;
      const level=config.level();
      if(depth>level){rewinding=true;global.history.go(level-depth);}
      else while(depth<level)global.history.pushState({grevingDepth:++depth},'');
    }
    if(config.level)global.addEventListener('popstate',event=>{
      depth=event.state?.grevingDepth||0;
      if(rewinding)rewinding=false;
      else if(depth<config.level())config.back();
      queue();
    });
    let queued=false;
    function paint(){
      queued=false;for(const form of dirty.keys())if(!form.isConnected)dirty.delete(form);const account=id();if(lastAccount!==account){lastAccount=account;sequence++;void refreshColor();}
      const state=config.state?.()||{},text=!navigator.onLine?'Offline':sending||state.busy?'Wird gespeichert / synchronisiert …':state.error?'Synchronisierung fehlgeschlagen':account?(state.ready?'Synchronisiert':'Noch nicht synchronisiert'):'Nicht angemeldet';
      const detail=state.error?String(state.error):state.time?'Stand '+new Date(state.time).toLocaleTimeString('de-DE',{hour:'2-digit',minute:'2-digit'}):'';
      if(bar.textContent!==text+(detail?' · '+detail:''))bar.textContent=text+(detail?' · '+detail:'');
      const mode=!navigator.onLine?'offline':sending||state.busy?'busy':state.error?'error':!account?'signed-out':state.ready?'ready':'idle';
      if(bar.dataset.state!==mode)bar.dataset.state=mode;
      if(profile.dataset.sync!==mode)profile.dataset.sync=mode;
      const check=sync?.querySelector('#cloudCheck,#cloud-check,.cloud-check');if(check){const hidden=!account||!state.ready||Boolean(state.busy)||!navigator.onLine;if(check.hidden!==hidden)check.hidden=hidden;}
      if(sync){sync.title=account?'Jetzt synchronisieren':'Anmelden und synchronisieren';sync.setAttribute('aria-label',sync.title);sync.setAttribute('aria-busy',String(Boolean(state.busy)));}
      if(install){const hidden=matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;if(install.hidden!==hidden)install.hidden=hidden;}
      const label='Konto und Einstellungen · '+text;if(profile.title!==label){profile.title=label;profile.setAttribute('aria-label',label);}
      organize();syncHistory();
      const help=settingsRoot?.querySelector('.ux-help');
      if(help){const line=help.querySelector('.ux-help-status'),full=text+(detail?' · '+detail:''),syncButton=help.querySelector('.ux-help-sync'),installButton=help.querySelector('.ux-help-install');
        if(line.textContent!==full)line.textContent=full;
        if(syncButton.hidden!==(!account||!sync))syncButton.hidden=!account||!sync;
        if(syncButton.disabled!==Boolean(state.busy))syncButton.disabled=Boolean(state.busy);
        if(installButton.hidden!==(!install||install.hidden))installButton.hidden=!install||install.hidden;}
    }
    function queue(){if(!queued){queued=true;requestAnimationFrame(paint);}}
    const observer=new MutationObserver(queue);observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden','data-ux-settings']});
    // Avoid feedback loops: all text writes above compare before changing the DOM.
    document.addEventListener('submit',event=>{
      const form=event.target;if(!settingsRoot?.contains(form)||!form.querySelector('[name=scheme]'))return;
      const values=Object.fromEntries(new FormData(form));if(values.fontSize&&!values.font)values.font=values.fontSize;const device=saveDevice(config.app,id(),{...display(config.app,id(),config.defaults?.()||{}),...values});document.documentElement.dataset.theme=device.theme;document.documentElement.dataset.font=device.font;document.documentElement.dataset.fontSize=device.font;document.documentElement.dataset.density=device.density;void saveScheme(values.scheme);
    },true);
    document.addEventListener('click',event=>{
      const button=event.target.closest('button,a');if(!button)return;
      const themeButton=button.matches('[data-theme-toggle],[data-action="settings-theme"],#theme');
      if(themeButton)setTimeout(()=>{saveDevice(config.app,id(),{...display(config.app,id(),config.defaults?.()||{}),theme:document.documentElement.dataset.theme});},0);
      if(sending&&!button.closest('.ux-password-form')){event.preventDefault();event.stopImmediatePropagation();return;}
      const navigation=button.closest('nav')||button.matches('[data-close],[data-action="close-modal"],#cloudLogout,#logout,[data-action=logout],#applyUpdate,#updateNow,#update-now');
      if(navigation&&!config.ownDirty&&!confirmLeave()){event.preventDefault();event.stopImmediatePropagation();}
    },true);
    document.addEventListener('cancel',event=>{if(!config.ownDirty&&!confirmLeave())event.preventDefault();},true);
    const syncColor=()=>{if(!document.hidden)void refreshColor();};
    global.addEventListener('online',syncColor);global.addEventListener('focus',syncColor);document.addEventListener('visibilitychange',syncColor);
    const timer=setInterval(()=>{queue();if(!document.hidden)void refreshColor();},30000);
    const instance={saveScheme,refreshColor,paint,auth,confirmLeave:()=>!sending&&confirmLeave(),clean};instances.set(config.app,instance);paint();return instance;
  }
  global.GrevingUX={display,saveDevice,mount,clean,confirmLeave,passwordMessage,schemes};
})(window);
