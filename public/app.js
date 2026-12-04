(function(){
"use strict";
var CFG = window.APP_CONFIG;
var sb = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true } });

/* ---------- estado en memoria ---------- */
var S = { local:null, locales:[], areas:[], tareas:[], responsables:[], estados:[], prioridades:[], bloques:[], fotosCount:{} };
var ME = { email:'', rol:null };
var UI = { q:'', area:'', resp:'', estado:'', prio:'', orden:'', venc:false, open:{} };
try { var u = JSON.parse(sessionStorage.getItem('tm_ui')||'null'); if(u) UI = Object.assign(UI,u); } catch(e){}
function saveUI(){ try{ sessionStorage.setItem('tm_ui', JSON.stringify(UI)); }catch(e){} }
var pendingReload = false, reloadTimer = null, channel = null, online = true;

var PRIO = {alta:'Alta', media:'Media', baja:'Baja'}; var PRANK={alta:0,media:1,baja:2,'':3};
var ESTADOS = {pendiente:'Pendiente', proceso:'En proceso', ok:'Completado', na:'No aplica'};
var IC={
 resp:'<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/></svg>',
 date:'<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
 foto:'<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M4 7h3l2-3h6l2 3h3v13H4z"/><circle cx="12" cy="13" r="4"/></svg>',
 nota:'<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M5 3h10l4 4v14H5z"/><path d="M9 12h6M9 16h6"/></svg>'};

/* ---------- utilidades ---------- */
function $(s,r){return (r||document).querySelector(s);}
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
function today(){var d=new Date();d.setHours(0,0,0,0);return d;}
function pd(s){if(!s)return null;var p=s.split('-');return new Date(+p[0],p[1]-1,+p[2]);}
function fmt(s){var d=pd(s);if(!d)return '';return d.toLocaleDateString('es-CL',{day:'2-digit',month:'short'});}
function fmtDT(s){return s?new Date(s).toLocaleString('es-CL',{dateStyle:'short',timeStyle:'short'}):'';}
function vencida(t){var d=pd(t.fecha_limite);return d && d<today() && t.estado!=='ok' && t.estado!=='na';}
function area(id){return S.areas.find(function(a){return a.id===id;});}
function task(id){return S.tareas.find(function(t){return t.id===id;});}
function respName(id){var r=S.responsables.find(function(x){return x.id===id;});return r?r.nombre:'';}
function bloqueName(id){var b=S.bloques.find(function(x){return x.id===id;});return b?b.nombre:'';}
function canEdit(){return ME.rol==='admin'||ME.rol==='editor';}
function isAdmin(){return ME.rol==='admin';}
function toast(msg,err){var t=$('#toast');t.textContent=msg;t.className='toast show'+(err?' err':'');clearTimeout(toast.t);toast.t=setTimeout(function(){t.className='toast';},err?5000:2500);}
function errMsg(e){
  if(!e) return 'Error desconocido';
  var c=e.code||'', m=e.message||String(e);
  if(c==='23505') return 'Ya existe un registro con ese nombre.';
  if(c==='23503') return 'No se puede: hay registros relacionados.';
  if(c==='23514') return 'Dato no válido (revisa longitud o formato).';
  if(c==='42501' || /row-level security/i.test(m)) return 'No tienes permiso para esta acción.';
  if(c==='P0001') return m;
  if(/Failed to fetch|NetworkError/i.test(m)) return 'Sin conexión. Revisa tu internet e intenta de nuevo.';
  return m;
}
function fail(e){ console.error(e); toast(errMsg(e), true); }
function setStatus(txt,cls){var el=$('#saveState');if(el){el.textContent=txt;el.className='save '+(cls||'');}}

/* ---------- AUTENTICACIÓN ---------- */
function renderLogin(mode, msg, msgCls){
  mode = mode||'login';
  var t = {login:['Iniciar sesión','Ingresa con tu correo autorizado','Entrar'], signup:['Crear cuenta','Después de crearla, el administrador debe autorizar tu correo','Crear cuenta'], reset:['Recuperar contraseña','Te enviaremos un enlace a tu correo','Enviar enlace'], newpass:['Nueva contraseña','Escribe tu nueva contraseña','Guardar contraseña']}[mode];
  $('#root').innerHTML = hero() +
   '<form class="login" id="fLogin" autocomplete="on"><h2>'+t[0]+'</h2><p class="sub">'+t[1]+'</p>'+
   (msg?'<div class="msg '+(msgCls||'err')+'">'+esc(msg)+'</div>':'')+
   (mode!=='newpass'?'<label class="fld">Correo<input type="email" id="lEmail" required autocomplete="username"></label>':'')+
   (mode!=='reset'?'<label class="fld">Contraseña<input type="password" id="lPass" required minlength="8" autocomplete="'+(mode==='login'?'current-password':'new-password')+'"></label>':'')+
   (mode==='signup'||mode==='newpass'?'<label class="fld">Repite la contraseña<input type="password" id="lPass2" required minlength="8" autocomplete="new-password"></label>':'')+
   '<button class="btn" type="submit">'+t[2]+'</button>'+
   '<div class="links">'+(mode==='login'?'<a data-m="signup">Crear cuenta</a><a data-m="reset">Olvidé mi contraseña</a>':(mode==='newpass'?'':'<a data-m="login">Volver a iniciar sesión</a>'))+'</div></form>';
  $('#fLogin').querySelectorAll('[data-m]').forEach(function(a){a.onclick=function(){renderLogin(a.getAttribute('data-m'));};});
  $('#fLogin').onsubmit = function(ev){
    ev.preventDefault();
    var f=$('#fLogin'); var email=$('#lEmail')?$('#lEmail').value.trim().toLowerCase():''; var p=$('#lPass')?$('#lPass').value:''; var p2=$('#lPass2')?$('#lPass2').value:'';
    if((mode==='signup'||mode==='newpass') && p!==p2) return renderLogin(mode,'Las contraseñas no coinciden.');
    if((mode==='signup'||mode==='newpass') && p.length<8) return renderLogin(mode,'La contraseña debe tener al menos 8 caracteres.');
    f.classList.add('busy');
    var pr;
    if(mode==='login') pr=sb.auth.signInWithPassword({email:email,password:p}).then(function(r){ if(r.error) throw r.error; });
    else if(mode==='signup') pr=sb.auth.signUp({email:email,password:p,options:{emailRedirectTo:location.origin}}).then(function(r){ if(r.error) throw r.error; renderLogin('login','Cuenta creada. Revisa tu correo para confirmarla y pide al administrador que autorice tu acceso.','ok'); });
    else if(mode==='reset') pr=sb.auth.resetPasswordForEmail(email,{redirectTo:location.origin}).then(function(r){ if(r.error) throw r.error; renderLogin('login','Si el correo existe, recibirás un enlace para cambiar tu contraseña.','ok'); });
    else pr=sb.auth.updateUser({password:p}).then(function(r){ if(r.error) throw r.error; toast('Contraseña actualizada'); boot(); });
    pr.catch(function(e){
      var m=e.message||'';
      if(/Invalid login/i.test(m)) m='Correo o contraseña incorrectos.';
      else if(/Email not confirmed/i.test(m)) m='Primero confirma tu correo con el enlace que te enviamos.';
      else if(/already registered/i.test(m)) m='Ese correo ya tiene cuenta. Inicia sesión.';
      renderLogin(mode,m);
    });
  };
}
function hero(){return '<header class="hero"><div class="brand"><span class="b1">TRATTORIA</span><span class="b2">MAMBRINO</span></div><div class="hsub">'+esc(S.local?(S.local.nombre+' · '+(S.local.ciudad||'')+(S.local.pais?' de '+S.local.pais:'')):'Check List de Apertura')+'</div></header>';}
function logout(){ if(channel){ sb.removeChannel(channel); channel=null; } sb.auth.signOut().then(function(){ ME={email:'',rol:null}; renderLogin('login','Sesión cerrada.','ok'); }); }

/* ---------- CARGA DE DATOS ---------- */
function q(p){ return p.then(function(r){ if(r.error) throw r.error; return r.data; }); }
function loadAll(){
  return Promise.all([
    q(sb.from('locales').select('*').order('codigo')),
    q(sb.from('estados').select('*').order('orden')),
    q(sb.from('prioridades').select('*').order('orden')),
    q(sb.from('bloques').select('*').order('orden')),
    q(sb.from('responsables').select('*').order('nombre'))
  ]).then(function(r){
    S.locales=r[0]; S.estados=r[1]; S.prioridades=r[2]; S.bloques=r[3]; S.responsables=r[4];
    ESTADOS={}; S.estados.forEach(function(e){ESTADOS[e.codigo]=e.nombre;});
    PRIO={}; S.prioridades.forEach(function(p){PRIO[p.codigo]=p.nombre;});
    var want = sessionStorage.getItem('tm_local') || CFG.LOCAL_POR_DEFECTO;
    S.local = S.locales.find(function(l){return l.codigo===want||l.id===want;}) || S.locales[0] || null;
    if(!S.local){ S.areas=[]; S.tareas=[]; return; }
    return q(sb.from('areas').select('*').eq('local_id',S.local.id).order('orden')).then(function(areas){
      S.areas=areas; var ids=areas.map(function(a){return a.id;});
      if(!ids.length){ S.tareas=[]; S.fotosCount={}; return; }
      return q(sb.from('tareas').select('id,area_id,padre_id,texto,responsable_id,fecha_limite,estado,prioridad,nota,orden,completada_en,updated_at,updated_by').in('area_id',ids).order('orden').limit(5000)).then(function(ts){
        S.tareas=ts;
        return q(sb.from('tarea_fotos').select('tarea_id').in('tarea_id', ts.map(function(t){return t.id;})).limit(10000)).catch(function(){return [];});
      }).then(function(fs){ S.fotosCount={}; (fs||[]).forEach(function(f){S.fotosCount[f.tarea_id]=(S.fotosCount[f.tarea_id]||0)+1;}); });
    });
  });
}
function reload(silent){
  if(modalOpen()){ pendingReload=true; return Promise.resolve(); }
  pendingReload=false;
  return loadAll().then(function(){ render(); if(!silent) setStatus('Datos actualizados','ok'); }).catch(fail);
}
function scheduleReload(){ clearTimeout(reloadTimer); reloadTimer=setTimeout(function(){reload(true);},700); }
function subscribe(){
  if(channel) sb.removeChannel(channel);
  channel = sb.channel('checklist-cambios');
  ['tareas','areas','locales','responsables','tarea_fotos'].forEach(function(tb){
    channel.on('postgres_changes',{event:'*',schema:'public',table:tb},function(){ scheduleReload(); });
  });
  channel.subscribe(function(st){ online = (st==='SUBSCRIBED'); var d=$('#syncDot'); if(d) d.className='sync'+(online?'':' off'); });
}

/* ---------- ARRANQUE ---------- */
function boot(){
  $('#root').innerHTML='<div class="boot">Cargando…</div>';
  sb.auth.getSession().then(function(r){
    var s=r.data && r.data.session;
    if(!s) return renderLogin('login');
    ME.email = (s.user.email||'').toLowerCase();
    return q(sb.rpc('mi_rol')).then(function(rol){
      ME.rol = rol;
      if(!rol){
        $('#root').innerHTML = hero()+'<div class="login"><h2>Acceso pendiente</h2><p class="sub">Tu cuenta <b>'+esc(ME.email)+'</b> existe, pero aún no está autorizada.</p><div class="msg err">Pide al administrador que agregue tu correo en Administración → Usuarios.</div><button class="btn" id="bOut">Cerrar sesión</button></div>';
        $('#bOut').onclick=logout; return;
      }
      return loadAll().then(function(){ render(); subscribe(); });
    });
  }).catch(function(e){ fail(e); renderLogin('login', errMsg(e)); });
}
sb.auth.onAuthStateChange(function(ev){
  if(ev==='PASSWORD_RECOVERY') return renderLogin('newpass');
  if(ev==='SIGNED_IN' && !ME.rol) boot();
  if(ev==='SIGNED_OUT'){ ME={email:'',rol:null}; }
});

/* ---------- filtros ---------- */
function pasa(t){
  if(UI.area && t.area_id!==UI.area) return false;
  if(UI.resp && t.responsable_id!==UI.resp) return false;
  if(UI.estado && t.estado!==UI.estado) return false;
  if(UI.prio && (t.prioridad||'')!==(UI.prio==='sin'?'':UI.prio)) return false;
  if(UI.venc && !vencida(t)) return false;
  if(UI.q){ var s=UI.q.toLowerCase(); if((t.texto+' '+respName(t.responsable_id)+' '+(t.nota||'')).toLowerCase().indexOf(s)<0) return false; }
  return true;
}
function filtrando(){return !!(UI.q||UI.area||UI.resp||UI.estado||UI.prio||UI.venc);}
function stats(list){
  var s={total:0,ok:0,proceso:0,pendiente:0,na:0,venc:0,alta:0};
  list.forEach(function(t){s.total++;s[t.estado]=(s[t.estado]||0)+1;if(vencida(t))s.venc++;if(t.prioridad==='alta'&&t.estado!=='ok'&&t.estado!=='na')s.alta++;});
  s.base = s.total - s.na; s.pct = s.base? Math.round(s.ok*100/s.base):0; return s;
}

/* ---------- render ---------- */
function render(){
  if(!S.local){ $('#root').innerHTML=hero()+userbar()+'<p class="empty">No hay locales registrados.'+(isAdmin()?' Créalo desde Administración.':'')+'</p>'+(isAdmin()?'<p style="text-align:center"><button class="btn" id="bAdmin2">Administración</button></p>':'')+'<div id="modal" class="modal"><div class="mbox"></div></div>'; bindUserbar(); var b2=$('#bAdmin2'); if(b2) b2.onclick=function(){adminPanel('locales');}; return; }
  var all = stats(S.tareas);
  var dias='';
  if(S.local.fecha_apertura){ var d=Math.round((pd(S.local.fecha_apertura)-today())/864e5); dias = d>0? d+' días para la apertura' : (d===0?'¡Hoy es la apertura!':'Abierto hace '+(-d)+' días'); }
  var ro=!canEdit();
  var h = hero() + userbar();
  h += '<section class="intro"><h1>'+esc(S.local.titulo_checklist||'Check List de Apertura').toUpperCase()+'</h1>'+
       '<div class="meta">'+(S.locales.length>1?'<label>Local <select id="fLocal">'+S.locales.map(function(l){return '<option value="'+l.id+'"'+(l.id===S.local.id?' selected':'')+'>'+esc(l.marca+' · '+l.nombre)+'</option>';}).join('')+'</select></label>':'')+
       '<label>Fecha de apertura <input type="date" id="fApertura" value="'+esc(S.local.fecha_apertura||'')+'" '+(ro?'disabled':'')+'></label>'+
       (dias?'<span class="countdown">'+dias+'</span>':'')+
       '<span id="saveState" class="save"></span></div>'+
       '<div class="prog big"><div style="width:'+all.pct+'%"></div></div>'+
       '<div class="kpis">'+kpi(all.pct+'%','Avance')+kpi(all.ok,'Completadas','ok')+kpi(all.proceso,'En proceso','proceso')+
       kpi(all.pendiente,'Pendientes','pendiente')+kpi(all.alta,'Prioridad alta abiertas','alta')+kpi(all.venc,'Vencidas','venc')+kpi(all.total,'Total tareas')+'</div></section>';
  var rs = S.responsables.filter(function(r){return S.tareas.some(function(t){return t.responsable_id===r.id;});});
  h += '<section class="toolbar">'+
    '<input type="search" id="fQ" placeholder="Buscar tarea, responsable o nota…" value="'+esc(UI.q)+'">'+
    '<select id="fArea"><option value="">Todas las áreas</option>'+S.areas.map(function(a){return '<option value="'+a.id+'"'+(UI.area===a.id?' selected':'')+'>'+esc(a.nombre)+'</option>';}).join('')+'</select>'+
    '<select id="fResp"><option value="">Todos los responsables</option>'+rs.map(function(r){return '<option value="'+r.id+'"'+(UI.resp===r.id?' selected':'')+'>'+esc(r.nombre)+'</option>';}).join('')+'</select>'+
    '<select id="fEstado"><option value="">Todos los estados</option>'+Object.keys(ESTADOS).map(function(k){return '<option value="'+k+'"'+(UI.estado===k?' selected':'')+'>'+esc(ESTADOS[k])+'</option>';}).join('')+'</select>'+
    '<select id="fPrio"><option value="">Todas las prioridades</option>'+Object.keys(PRIO).map(function(k){return '<option value="'+k+'"'+(UI.prio===k?' selected':'')+'>Prioridad '+esc(PRIO[k].toLowerCase())+'</option>';}).join('')+'<option value="sin"'+(UI.prio==='sin'?' selected':'')+'>Sin prioridad</option></select>'+
    '<select id="fOrden"><option value="">Orden original</option><option value="prio"'+(UI.orden==='prio'?' selected':'')+'>Ordenar por prioridad</option><option value="fecha"'+(UI.orden==='fecha'?' selected':'')+'>Ordenar por fecha límite</option></select>'+
    '<label class="chk"><input type="checkbox" id="fVenc"'+(UI.venc?' checked':'')+'> Solo vencidas</label>'+
    (filtrando()?'<button class="btn ghost" id="fClear">Limpiar filtros</button>':'')+
    '<span class="grow"></span>'+
    '<button class="btn ghost" id="bExpand">Expandir todo</button>'+
    '<button class="btn ghost" id="bCollapse">Contraer todo</button>'+
    '<button class="btn ghost" id="bCsv">Copiar para Excel</button>'+
    '<button class="btn ghost" id="bDlCsv">Descargar CSV</button>'+
    (ro?'':'<button class="btn" id="bArea">+ Nueva área</button>')+
    '</section>';
  h += '<main id="areas">';
  var shown=0;
  S.areas.forEach(function(a){
    var ts = S.tareas.filter(function(t){return t.area_id===a.id;});
    var vis = ts.filter(function(t){ if(pasa(t)) return true; if(!t.padre_id){ return ts.some(function(c){return c.padre_id===t.id && pasa(c);}); } return false; });
    if(filtrando() && !vis.length) return;
    shown++;
    var st = stats(ts);
    var open = filtrando() || UI.open[a.id];
    h += '<article class="area'+(open?' open':'')+'" data-area="'+a.id+'">'+
      '<div class="ahead" data-toggle="'+a.id+'"><span class="caret">›</span><h2>'+esc(a.nombre)+'</h2>'+
      '<span class="acount">'+st.ok+' / '+st.base+'</span>'+
      (st.alta?'<span class="tag palta">'+st.alta+' alta'+(st.alta>1?'s':'')+'</span>':'')+
      (st.venc?'<span class="tag venc">'+st.venc+' vencida'+(st.venc>1?'s':'')+'</span>':'')+
      '<div class="prog"><div style="width:'+st.pct+'%"></div></div><span class="apct">'+st.pct+'%</span>'+
      (ro?'':'<button class="icon" data-amenu="'+a.id+'" title="Opciones del área">⋯</button>')+'</div>';
    if(open){
      h += '<div class="abody">';
      sortList(vis.filter(function(t){return !t.padre_id;})).forEach(function(t){
        h += row(t,false);
        sortList(vis.filter(function(c){return c.padre_id===t.id;})).forEach(function(c){ h += row(c,true); });
      });
      if(!ro) h += '<button class="addtask" data-add="'+a.id+'">+ Agregar tarea</button>';
      h += '</div>';
    }
    h += '</article>';
  });
  if(!shown) h += '<p class="empty">'+(S.areas.length?'No hay tareas que coincidan con los filtros.':'Aún no hay áreas. Crea la primera con “+ Nueva área”.')+'</p>';
  var last = S.tareas.reduce(function(m,t){return t.updated_at>m?t.updated_at:m;},'');
  h += '</main><footer>Trattoria Mambrino · Check list de apertura · Datos en Supabase'+(last?' · Último cambio '+fmtDT(last):'')+'</footer>';
  h += '<datalist id="dlResp">'+S.responsables.filter(function(r){return r.activo;}).map(function(r){return '<option value="'+esc(r.nombre)+'">';}).join('')+'</datalist>';
  h += '<div id="modal" class="modal"><div class="mbox" role="dialog" aria-modal="true"></div></div>';
  var y=window.scrollY;
  $('#root').innerHTML = h;
  window.scrollTo(0,y);
  setStatus(ro?'Solo lectura':'Los cambios se guardan en la base de datos', ro?'warn':'ok');
  bind();
}
function userbar(){
  return '<div class="userbar"><span title="Sincronización en tiempo real"><span id="syncDot" class="sync'+(online?'':' off')+'"></span>'+esc(ME.email)+'</span><span class="rol">'+esc(ME.rol||'')+'</span>'+
    (isAdmin()||canEdit()?'<a id="bAdmin">Administración</a>':'')+'<a id="bHist">Historial</a><a id="bReload">Actualizar</a><a id="bOut">Salir</a></div>';
}
function bindUserbar(){
  var a=$('#bAdmin'); if(a) a.onclick=function(){adminPanel(isAdmin()?'usuarios':'responsables');};
  var hb=$('#bHist'); if(hb) hb.onclick=function(){adminPanel('historial');};
  var r=$('#bReload'); if(r) r.onclick=function(){reload();};
  $('#bOut').onclick=logout;
}
function sortList(l){
  if(!UI.orden) return l;
  return l.slice().sort(function(a,b){
    if(UI.orden==='prio'){ var d=PRANK[a.prioridad||'']-PRANK[b.prioridad||'']; if(d) return d; }
    if(UI.orden==='fecha'){ var fa=a.fecha_limite||'9999', fb=b.fecha_limite||'9999'; if(fa!==fb) return fa<fb?-1:1; }
    return (a.orden||0)-(b.orden||0);
  });
}
function kpi(v,l,c){return '<div class="kpi '+(c||'')+'"><b>'+v+'</b><span>'+l+'</span></div>';}
function row(t,sub){
  var v=vencida(t), ro=!canEdit(), rn=respName(t.responsable_id), nf=S.fotosCount[t.id]||0;
  return '<div class="task '+t.estado+(sub?' sub':'')+(v?' isvenc':'')+'" data-task="'+t.id+'">'+
    '<button class="tick" data-tick="'+t.id+'" '+(ro?'disabled':'')+' aria-label="Marcar completada">'+(t.estado==='ok'?'✓':t.estado==='na'?'–':'')+'</button>'+
    '<div class="tmain" data-edit="'+t.id+'"><div class="ttext">'+esc(t.texto)+'</div><div class="tmeta">'+
      (t.prioridad?'<span class="tag p'+t.prioridad+'">'+esc(PRIO[t.prioridad])+'</span>':'')+
      (rn?'<span class="tag resp">'+IC.resp+' '+esc(rn)+'</span>':'<span class="tag muted">Sin responsable</span>')+
      (t.fecha_limite?'<span class="tag '+(v?'venc':'date')+'">'+IC.date+' '+fmt(t.fecha_limite)+'</span>':'')+
      (nf?'<span class="tag tfoto">'+IC.foto+' '+nf+'</span>':'')+
      (t.nota?'<span class="tag nota" title="'+esc(t.nota)+'">'+IC.nota+' Nota</span>':'')+
    '</div></div>'+
    '<select class="est '+t.estado+'" data-est="'+t.id+'" '+(ro?'disabled':'')+'>'+Object.keys(ESTADOS).map(function(k){return '<option value="'+k+'"'+(t.estado===k?' selected':'')+'>'+esc(ESTADOS[k])+'</option>';}).join('')+'</select></div>';
}

/* ---------- escritura con control de concurrencia ---------- */
// Actualiza solo si nadie modificó la tarea desde que la cargamos (updated_at igual).
function updateTarea(t, cambios){
  setStatus('Guardando…','pend');
  return sb.from('tareas').update(cambios).eq('id',t.id).eq('updated_at',t.updated_at).select('id,area_id,padre_id,texto,responsable_id,fecha_limite,estado,prioridad,nota,orden,completada_en,updated_at,updated_by').then(function(r){
    if(r.error) throw r.error;
    if(!r.data || !r.data.length){ var e=new Error('Otra persona modificó esta tarea hace un momento. Se recargaron los datos; revisa y vuelve a intentar.'); e.code='CONFLICT'; throw e; }
    var i=S.tareas.indexOf(t); var nuevo=r.data[0]; S.tareas[i]=nuevo;
    // si cambió el área, las subtareas se mueven en la BD (trigger): reflejarlo
    if(cambios.area_id) S.tareas.forEach(function(x){ if(x.padre_id===t.id) x.area_id=nuevo.area_id; });
    setStatus('Guardado','ok'); return nuevo;
  }).catch(function(e){ setStatus('No se guardó','err'); if(e.code==='CONFLICT'){ toast(e.message,true); pendingReload=false; return loadAll().then(render).then(function(){throw e;}); } throw e; });
}
function resolverResponsable(nombre){
  nombre=(nombre||'').trim().replace(/\s+/g,' ');
  if(!nombre) return Promise.resolve(null);
  var ex=S.responsables.find(function(r){return r.nombre.toLowerCase()===nombre.toLowerCase();});
  if(ex) return Promise.resolve(ex.id);
  if(nombre.length<2) return Promise.reject(new Error('El nombre del responsable es muy corto.'));
  return q(sb.from('responsables').insert({nombre:nombre}).select().single()).then(function(r){ S.responsables.push(r); S.responsables.sort(function(a,b){return a.nombre.localeCompare(b.nombre);}); return r.id; });
}

/* ---------- eventos ---------- */
function bind(){
  var r=$('#root');
  bindUserbar();
  var fl=$('#fLocal'); if(fl) fl.onchange=function(){ sessionStorage.setItem('tm_local',fl.value); UI.area=''; saveUI(); reload(); };
  var fa=$('#fApertura'); if(fa) fa.onchange=function(){
    var val=fa.value||null;
    q(sb.from('locales').update({fecha_apertura:val}).eq('id',S.local.id).select().single()).then(function(l){ S.local=l; render(); toast('Fecha de apertura guardada'); }).catch(function(e){ fail(e); render(); });
  };
  var fq=$('#fQ'); fq.oninput=function(){UI.q=fq.value;saveUI();clearTimeout(bind.t);bind.t=setTimeout(function(){render();var n=$('#fQ');n.focus();n.setSelectionRange(n.value.length,n.value.length);},250);};
  $('#fArea').onchange=function(){UI.area=this.value;saveUI();render();};
  $('#fResp').onchange=function(){UI.resp=this.value;saveUI();render();};
  $('#fEstado').onchange=function(){UI.estado=this.value;saveUI();render();};
  $('#fPrio').onchange=function(){UI.prio=this.value;saveUI();render();};
  $('#fOrden').onchange=function(){UI.orden=this.value;saveUI();render();};
  $('#fVenc').onchange=function(){UI.venc=this.checked;saveUI();render();};
  var fc=$('#fClear'); if(fc) fc.onclick=function(){UI.q='';UI.area='';UI.resp='';UI.estado='';UI.prio='';UI.venc=false;saveUI();render();};
  $('#bExpand').onclick=function(){S.areas.forEach(function(a){UI.open[a.id]=true;});saveUI();render();};
  $('#bCollapse').onclick=function(){UI.open={};saveUI();render();};
  $('#bCsv').onclick=copyCsv;
  $('#bDlCsv').onclick=downloadCsv;
  var ba=$('#bArea'); if(ba) ba.onclick=function(){editArea(null);};
  r.onclick=function(e){
    var el;
    if((el=e.target.closest('[data-amenu]'))){ e.stopPropagation(); editArea(el.getAttribute('data-amenu')); return; }
    if((el=e.target.closest('[data-toggle]'))){ var id=el.getAttribute('data-toggle'); UI.open[id]=!UI.open[id]; saveUI(); render(); return; }
    if((el=e.target.closest('[data-tick]'))){ var t=task(el.getAttribute('data-tick')); updateTarea(t,{estado: t.estado==='ok'?'pendiente':'ok'}).then(render).catch(function(e){ if(e.code!=='CONFLICT') fail(e); }); return; }
    if((el=e.target.closest('[data-edit]'))){ editTask(el.getAttribute('data-edit')); return; }
    if((el=e.target.closest('[data-add]'))){ editTask(null,{area_id:el.getAttribute('data-add'),padre_id:null}); return; }
  };
  r.onchange=function(e){
    var el=e.target.closest('[data-est]'); if(!el) return;
    var t=task(el.getAttribute('data-est'));
    updateTarea(t,{estado:el.value}).then(render).catch(function(e){ if(e.code!=='CONFLICT'){ fail(e); render(); } });
  };
}

/* ---------- modal ---------- */
function modalOpen(){ var m=$('#modal'); return !!(m && m.classList.contains('show')); }
function openModal(html,wide){ var m=$('#modal'); var b=$('.mbox',m); b.className='mbox'+(wide?' wide':''); b.innerHTML=html; m.classList.add('show'); document.body.classList.add('noscroll'); m.onclick=function(e){ if(e.target===m) closeModal(); }; }
function closeModal(){ var m=$('#modal'); if(!m) return; m.classList.remove('show'); document.body.classList.remove('noscroll'); if(pendingReload) reload(true); }
document.addEventListener('keydown',function(e){ if(e.key==='Escape' && modalOpen()){ var lb=$('.lightbox'); if(lb){lb.remove();return;} closeModal(); }});
function confirmBox(msg,okTxt,cb,typeToConfirm){
  openModal('<h3>Confirmar</h3><p>'+esc(msg)+'</p>'+(typeToConfirm?'<label class="fld">Para confirmar escribe: <b>'+esc(typeToConfirm)+'</b><input id="cType" autocomplete="off"></label>':'')+'<div class="mfoot"><span class="grow"></span><button class="btn ghost" id="cNo">Cancelar</button><button class="btn danger" id="cYes" '+(typeToConfirm?'disabled':'')+'>'+esc(okTxt)+'</button></div>');
  $('#cNo').onclick=closeModal;
  if(typeToConfirm){ $('#cType').oninput=function(){ $('#cYes').disabled = this.value.trim()!==typeToConfirm; }; $('#cType').focus(); }
  $('#cYes').onclick=function(){ this.disabled=true; cb(); };
}

/* ---------- editar / crear tarea ---------- */
function editTask(id, nuevo){
  var esNueva=!id;
  var t = esNueva ? {id:null,area_id:nuevo.area_id,padre_id:nuevo.padre_id||null,texto:'',responsable_id:null,fecha_limite:null,estado:'pendiente',prioridad:null,nota:''} : task(id);
  if(!t) return toast('La tarea ya no existe (fue eliminada).',true);
  var ro=!canEdit(), a=area(t.area_id);
  var subs=esNueva?[]:S.tareas.filter(function(x){return x.padre_id===t.id;});
  var parents=S.tareas.filter(function(x){return x.area_id===t.area_id && !x.padre_id && x.id!==t.id;});
  var h='<div class="mhead"><span class="mcrumb">'+esc(a?a.nombre:'')+(esNueva?' · Nueva tarea':'')+'</span><button class="icon x" id="mClose">✕</button></div>'+
  '<label class="fld">Tarea *<textarea id="eTexto" rows="2" maxlength="500" '+(ro?'disabled':'')+' placeholder="Describe la tarea">'+esc(t.texto)+'</textarea></label>'+
  '<div class="grid2">'+
   '<label class="fld">Responsable<input id="eResp" list="dlResp" maxlength="80" value="'+esc(respName(t.responsable_id))+'" placeholder="Nombre o área" '+(ro?'disabled':'')+'></label>'+
   '<label class="fld">Fecha límite<input id="eFecha" type="date" value="'+esc(t.fecha_limite||'')+'" '+(ro?'disabled':'')+'></label>'+
   '<label class="fld">Estado<select id="eEstado" '+(ro?'disabled':'')+'>'+Object.keys(ESTADOS).map(function(k){return '<option value="'+k+'"'+(t.estado===k?' selected':'')+'>'+esc(ESTADOS[k])+'</option>';}).join('')+'</select></label>'+
   '<label class="fld">Prioridad<select id="ePrio" '+(ro?'disabled':'')+'><option value="">Sin prioridad</option>'+Object.keys(PRIO).map(function(k){return '<option value="'+k+'"'+((t.prioridad||'')===k?' selected':'')+'>'+esc(PRIO[k])+'</option>';}).join('')+'</select></label>'+
   '<label class="fld span2">Área<select id="eArea" '+(ro||t.padre_id?'disabled':'')+'>'+S.areas.map(function(x){return '<option value="'+x.id+'"'+(x.id===t.area_id?' selected':'')+'>'+esc(x.nombre)+'</option>';}).join('')+'</select>'+(t.padre_id?'<span class="hint">Una subtarea siempre pertenece al área de su tarea principal.</span>':'')+'</label>'+
  '</div>'+
  (subs.length?'<div class="hint" style="margin-bottom:10px">Tiene '+subs.length+' subtarea(s).</div>':'<label class="fld">Es subtarea de<select id="ePadre" '+(ro?'disabled':'')+'><option value="">— Ninguna (tarea principal) —</option>'+parents.map(function(p){return '<option value="'+p.id+'"'+(t.padre_id===p.id?' selected':'')+'>'+esc(p.texto.slice(0,80))+'</option>';}).join('')+'</select></label>')+
  '<label class="fld">Notas / observaciones<textarea id="eNota" rows="3" maxlength="4000" '+(ro?'disabled':'')+' placeholder="Detalles, pendientes, contactos…">'+esc(t.nota||'')+'</textarea></label>'+
  (esNueva?'<div class="hint">Podrás agregar fotos después de crear la tarea.</div>':'<div class="fld">Fotos / evidencia<div class="fotos" id="eFotos"><span class="hint">Cargando fotos…</span></div><div class="hint" id="fotoMsg"></div></div>')+
  (!esNueva?'<div class="hint">'+(t.completada_en&&t.estado==='ok'?'Completada el '+fmtDT(t.completada_en)+' · ':'')+'Última modificación '+fmtDT(t.updated_at)+(t.updated_by?' por '+esc(t.updated_by):'')+'</div>':'')+
  '<div id="eErr"></div><div class="mfoot">'+
   (ro||esNueva?'':'<button class="btn danger ghost" id="eDel">Eliminar</button>'+(t.padre_id?'':'<button class="btn ghost" id="eSub">+ Subtarea</button>'))+
   '<span class="grow"></span>'+(ro?'<button class="btn" id="eCancel">Cerrar</button>':'<button class="btn ghost" id="eCancel">Cancelar</button><button class="btn" id="eOk">'+(esNueva?'Crear tarea':'Guardar')+'</button>')+'</div>';
  openModal(h);
  if(esNueva) $('#eTexto').focus();
  $('#mClose').onclick=$('#eCancel').onclick=closeModal;
  if(!esNueva) loadFotos(t);
  if(ro) return;

  function leer(){
    var c={
      texto:$('#eTexto').value.trim(),
      fecha_limite:$('#eFecha').value||null,
      estado:$('#eEstado').value,
      prioridad:$('#ePrio').value||null,
      nota:$('#eNota').value.trim()||null,
      area_id:$('#eArea').value
    };
    var pp=$('#ePadre'); c.padre_id = pp ? (pp.value||null) : t.padre_id;
    return c;
  }
  function validar(c){
    if(!c.texto) return 'Escribe el nombre de la tarea.';
    if(c.texto.length>500) return 'La tarea no puede superar 500 caracteres.';
    if(c.nota && c.nota.length>4000) return 'La nota no puede superar 4000 caracteres.';
    if(c.fecha_limite && !/^\d{4}-\d{2}-\d{2}$/.test(c.fecha_limite)) return 'Fecha no válida.';
    if(c.padre_id && c.area_id!==t.area_id) return 'Para cambiar de área, primero quita la relación de subtarea.';
    return '';
  }
  function guardar(){
    var c=leer(); var v=validar(c);
    if(v){ $('#eErr').innerHTML='<div class="msg err">'+esc(v)+'</div>'; return Promise.reject(null); }
    var box=$('.mbox'); box.classList.add('busy');
    return resolverResponsable($('#eResp').value).then(function(rid){
      c.responsable_id=rid;
      if(esNueva){
        if(c.padre_id) delete c.area_id;
        else c.area_id=c.area_id||t.area_id;
        if(!c.area_id) c.area_id=t.area_id;
        return q(sb.from('tareas').insert(c).select().single()).then(function(n){ S.tareas.push(n); UI.open[n.area_id]=true; saveUI(); toast('Tarea creada'); return n; });
      }
      // enviar solo campos que cambiaron
      var diff={}; Object.keys(c).forEach(function(k){ if((c[k]||null)!==(t[k]||null)) diff[k]=c[k]; });
      if(!Object.keys(diff).length) return t;
      if(diff.area_id){ UI.open[diff.area_id]=true; saveUI(); }
      return updateTarea(t,diff).then(function(n){ toast('Cambios guardados'); return n; });
    }).catch(function(e){ box.classList.remove('busy'); if(e && e.code==='CONFLICT') { closeModal(); throw null; } if(e){ $('#eErr').innerHTML='<div class="msg err">'+esc(errMsg(e))+'</div>'; } throw null; });
  }
  $('#eOk').onclick=function(){ guardar().then(function(){ closeModal(); render(); }).catch(function(){}); };
  var es=$('#eSub'); if(es) es.onclick=function(){ guardar().then(function(n){ closeModal(); render(); editTask(null,{area_id:n.area_id,padre_id:n.id}); }).catch(function(){}); };
  var ed=$('#eDel'); if(ed) ed.onclick=function(){
    confirmBox('¿Eliminar la tarea "'+t.texto+'"'+(subs.length?' y sus '+subs.length+' subtareas':'')+'? Quedará registrada en el historial.','Eliminar',function(){
      var ids=[t.id].concat(subs.map(function(s){return s.id;}));
      // borrar primero las fotos de Storage para no dejar archivos huérfanos
      q(sb.from('tarea_fotos').select('storage_path').in('tarea_id',ids)).then(function(fs){
        if(fs.length) return sb.storage.from(CFG.BUCKET_FOTOS).remove(fs.map(function(f){return f.storage_path;}));
      }).then(function(){ return q(sb.from('tareas').delete().eq('id',t.id).select('id')); }).then(function(d){
        if(!d.length) throw new Error('No se pudo eliminar (quizá ya fue eliminada o no tienes permiso).');
        S.tareas=S.tareas.filter(function(x){return ids.indexOf(x.id)<0;}); closeModal(); render(); toast('Tarea eliminada');
      }).catch(function(e){ closeModal(); fail(e); });
    });
  };
}

/* ---------- fotos (Supabase Storage) ---------- */
function loadFotos(t){
  q(sb.from('tarea_fotos').select('*').eq('tarea_id',t.id).order('created_at')).then(function(fs){
    if(!fs.length) return {fs:fs,urls:{}};
    return sb.storage.from(CFG.BUCKET_FOTOS).createSignedUrls(fs.map(function(f){return f.storage_path;}),3600).then(function(r){
      var urls={}; (r.data||[]).forEach(function(x){ urls[x.path]=x.signedUrl; }); return {fs:fs,urls:urls};
    });
  }).then(function(o){
    var box=$('#eFotos'); if(!box) return;
    S.fotosCount[t.id]=o.fs.length;
    box.innerHTML = o.fs.map(function(f){return '<div class="foto"><img src="'+esc(o.urls[f.storage_path]||'')+'" data-view alt="'+esc(f.nombre_archivo||'Foto')+'">'+(canEdit()?'<button class="icon fdel" data-fdel="'+f.id+'" title="Quitar foto">✕</button>':'')+'</div>';}).join('')+
      (canEdit()?'<label class="addfoto"><input type="file" accept="image/*" multiple id="eFile" hidden><span>＋<br>Agregar foto</span></label>':'')+(!o.fs.length&&!canEdit()?'<span class="hint">Sin fotos</span>':'');
    box.onclick=function(e){
      var d=e.target.closest('[data-fdel]');
      if(d){ e.preventDefault(); var f=o.fs.find(function(x){return x.id===d.getAttribute('data-fdel');}); if(!confirm('¿Quitar esta foto?')) return;
        sb.storage.from(CFG.BUCKET_FOTOS).remove([f.storage_path]).then(function(){ return q(sb.from('tarea_fotos').delete().eq('id',f.id)); }).then(function(){ toast('Foto eliminada'); loadFotos(t); }).catch(fail); return; }
      var v=e.target.closest('[data-view]');
      if(v){ var lb=document.createElement('div'); lb.className='lightbox'; lb.innerHTML='<img src="'+esc(v.getAttribute('src'))+'">'; lb.onclick=function(){lb.remove();}; $('#modal').appendChild(lb); }
    };
    var fi=$('#eFile'); if(fi) fi.onchange=function(){ addFotos(t,this.files); };
  }).catch(function(e){ var box=$('#eFotos'); if(box) box.innerHTML='<span class="hint">No se pudieron cargar las fotos: '+esc(errMsg(e))+'</span>'; });
}
function resize(file,max,qy){
  return new Promise(function(res,rej){
    var img=new Image(); var url=URL.createObjectURL(file);
    img.onload=function(){ var s=Math.min(1,max/Math.max(img.width,img.height)); var c=document.createElement('canvas');
      c.width=Math.round(img.width*s); c.height=Math.round(img.height*s); c.getContext('2d').drawImage(img,0,0,c.width,c.height);
      URL.revokeObjectURL(url); c.toBlob(function(b){ b?res(b):rej(new Error('No se pudo procesar la imagen')); },'image/jpeg',qy); };
    img.onerror=function(){URL.revokeObjectURL(url);rej(new Error('Archivo de imagen no válido'));}; img.src=url;
  });
}
function addFotos(t,files){
  var msg=$('#fotoMsg'); var list=Array.prototype.slice.call(files||[]); if(!list.length) return;
  if(list.length>10) return toast('Máximo 10 fotos por vez',true);
  msg.textContent='Subiendo '+list.length+' foto(s)…';
  var p=Promise.resolve();
  list.forEach(function(file){
    p=p.then(function(){
      return resize(file,1600,0.82).then(function(blob){
        var path=t.id+'/'+Date.now().toString(36)+Math.random().toString(36).slice(2,8)+'.jpg';
        return sb.storage.from(CFG.BUCKET_FOTOS).upload(path,blob,{contentType:'image/jpeg',upsert:false}).then(function(r){
          if(r.error) throw r.error;
          return q(sb.from('tarea_fotos').insert({tarea_id:t.id,storage_path:path,nombre_archivo:file.name.slice(0,200)}));
        });
      });
    });
  });
  p.then(function(){ msg.textContent=''; toast('Foto(s) guardada(s)'); loadFotos(t); })
   .catch(function(e){ msg.textContent='No se pudo subir alguna foto: '+errMsg(e); loadFotos(t); });
}

/* ---------- áreas ---------- */
function editArea(id){
  var a = id ? area(id) : null;
  var n = a ? S.tareas.filter(function(t){return t.area_id===id;}).length : 0;
  var i = a ? S.areas.indexOf(a) : -1;
  openModal('<div class="mhead"><span class="mcrumb">'+(a?'Opciones del área':'Nueva área')+'</span><button class="icon x" id="mClose">✕</button></div>'+
    '<label class="fld">Nombre del área *<input id="aNom" maxlength="80" value="'+esc(a?a.nombre:'')+'" placeholder="Ej. CALIDAD / DIGESA"></label>'+
    '<label class="fld">Bloque<select id="aBloque"><option value="">— Sin bloque —</option>'+S.bloques.map(function(b){return '<option value="'+b.id+'"'+(a&&a.bloque_id===b.id?' selected':'')+'>'+esc(b.nombre)+'</option>';}).join('')+'</select></label>'+
    (a?'<label class="fld">Asignar un responsable a todas las tareas sin responsable<input id="aResp" list="dlResp" maxlength="80" placeholder="Nombre o área"></label>'+
    '<label class="fld">Asignar prioridad a todas las tareas sin prioridad<select id="aPrio"><option value="">— No cambiar —</option>'+Object.keys(PRIO).map(function(k){return '<option value="'+k+'">'+esc(PRIO[k])+'</option>';}).join('')+'</select></label>'+
    '<div class="row-btns"><button class="btn ghost" id="aUp" '+(i===0?'disabled':'')+'>↑ Subir</button><button class="btn ghost" id="aDown" '+(i===S.areas.length-1?'disabled':'')+'>↓ Bajar</button></div>':'')+
    '<div id="aErr"></div><div class="mfoot">'+(a&&isAdmin()?'<button class="btn danger ghost" id="aDel">Eliminar área</button>':'')+'<span class="grow"></span><button class="btn ghost" id="aNo">Cancelar</button><button class="btn" id="aOk">'+(a?'Guardar':'Crear')+'</button></div>');
  $('#aNom').focus();
  $('#mClose').onclick=$('#aNo').onclick=closeModal;
  function err(m){ $('#aErr').innerHTML='<div class="msg err">'+esc(m)+'</div>'; $('.mbox').classList.remove('busy'); }
  $('#aOk').onclick=function(){
    var nom=$('#aNom').value.trim().toUpperCase().replace(/\s+/g,' '); var bl=$('#aBloque').value?+$('#aBloque').value:null;
    if(nom.length<2) return err('El nombre debe tener al menos 2 caracteres.');
    if(S.areas.some(function(x){return x.id!==id && x.nombre.toLowerCase()===nom.toLowerCase();})) return err('Ya existe un área con ese nombre.');
    $('.mbox').classList.add('busy');
    var p;
    if(!a){
      var ord=(S.areas.reduce(function(m,x){return Math.max(m,x.orden||0);},0))+10;
      p=q(sb.from('areas').insert({local_id:S.local.id,nombre:nom,bloque_id:bl,orden:ord}).select().single()).then(function(na){ S.areas.push(na); UI.open[na.id]=true; saveUI(); toast('Área creada'); });
    } else {
      var ops=[];
      if(nom!==a.nombre || bl!==a.bloque_id) ops.push(q(sb.from('areas').update({nombre:nom,bloque_id:bl}).eq('id',a.id).select().single()).then(function(x){ Object.assign(a,x); }));
      var rn=$('#aResp').value.trim(), pv=$('#aPrio').value;
      if(rn) ops.push(resolverResponsable(rn).then(function(rid){ return q(sb.from('tareas').update({responsable_id:rid}).eq('area_id',a.id).is('responsable_id',null).select('id')); }));
      if(pv) ops.push(q(sb.from('tareas').update({prioridad:pv}).eq('area_id',a.id).is('prioridad',null).select('id')));
      p=Promise.all(ops).then(function(){ toast('Área actualizada'); if(rn||pv) return loadAll(); });
    }
    p.then(function(){ closeModal(); render(); }).catch(function(e){ err(errMsg(e)); });
  };
  if(!a) return;
  function mover(dir){
    var b=S.areas[i+dir]; if(!b) return;
    var oa=a.orden, ob=b.orden; if(oa===ob){ ob=oa+dir; }
    $('.mbox').classList.add('busy');
    Promise.all([q(sb.from('areas').update({orden:ob}).eq('id',a.id)), q(sb.from('areas').update({orden:oa}).eq('id',b.id))])
      .then(function(){ a.orden=ob; b.orden=oa; S.areas.sort(function(x,y){return x.orden-y.orden;}); closeModal(); render(); })
      .catch(function(e){ err(errMsg(e)); });
  }
  $('#aUp').onclick=function(){mover(-1);}; $('#aDown').onclick=function(){mover(1);};
  var ad=$('#aDel'); if(ad) ad.onclick=function(){
    confirmBox('¿Eliminar el área "'+a.nombre+'"'+(n?' y sus '+n+' tareas':'')+'? Esta acción no se puede deshacer (queda en el historial).','Eliminar área',function(){
      var ids=S.tareas.filter(function(t){return t.area_id===a.id;}).map(function(t){return t.id;});
      (ids.length?q(sb.from('tarea_fotos').select('storage_path').in('tarea_id',ids)):Promise.resolve([])).then(function(fs){
        if(fs.length) return sb.storage.from(CFG.BUCKET_FOTOS).remove(fs.map(function(f){return f.storage_path;}));
      }).then(function(){ return q(sb.from('areas').delete().eq('id',a.id).select('id')); }).then(function(d){
        if(!d.length) throw new Error('No se pudo eliminar el área (sin permiso).');
        S.areas=S.areas.filter(function(x){return x!==a;}); S.tareas=S.tareas.filter(function(t){return t.area_id!==a.id;}); closeModal(); render(); toast('Área eliminada');
      }).catch(function(e){ closeModal(); fail(e); });
    }, n ? a.nombre : null);
  };
}

/* ---------- ADMINISTRACIÓN ---------- */
function adminPanel(tab){
  var tabs=[];
  if(isAdmin()) tabs.push(['usuarios','Usuarios']);
  if(canEdit()) tabs.push(['responsables','Responsables']);
  if(canEdit()) tabs.push(['locales','Local']);
  tabs.push(['historial','Historial']);
  if(!tabs.some(function(x){return x[0]===tab;})) tab=tabs[0][0];
  openModal('<div class="mhead"><span class="mcrumb">Administración</span><button class="icon x" id="mClose">✕</button></div>'+
    '<div class="tabs">'+tabs.map(function(x){return '<button data-tab="'+x[0]+'" class="'+(x[0]===tab?'on':'')+'">'+x[1]+'</button>';}).join('')+'</div><div id="admBody"><p class="hint">Cargando…</p></div>', true);
  $('#mClose').onclick=closeModal;
  $('.tabs').onclick=function(e){ var b=e.target.closest('[data-tab]'); if(b) adminPanel(b.getAttribute('data-tab')); };
  ({usuarios:admUsuarios,responsables:admResponsables,locales:admLocales,historial:admHistorial})[tab]();
}
function admUsuarios(){
  q(sb.from('usuarios_autorizados').select('*').order('email')).then(function(us){
    var b=$('#admBody'); if(!b) return;
    b.innerHTML='<p class="hint">Solo estos correos pueden entrar. <b>Admin</b>: todo · <b>Editor</b>: crear/editar/eliminar tareas, áreas y responsables · <b>Lector</b>: solo ver. La persona debe crear su cuenta con ese mismo correo.</p>'+
     '<table class="list"><tr><th>Correo</th><th>Nombre</th><th>Rol</th><th>Activo</th><th></th></tr>'+us.map(function(u){
      return '<tr data-u="'+esc(u.email)+'"><td>'+esc(u.email)+'</td><td><input data-f="nombre" value="'+esc(u.nombre||'')+'" maxlength="80"></td><td><select data-f="rol">'+['admin','editor','lector'].map(function(r){return '<option'+(u.rol===r?' selected':'')+'>'+r+'</option>';}).join('')+'</select></td><td><input type="checkbox" data-f="activo"'+(u.activo?' checked':'')+'></td><td><button class="icon" data-udel title="Eliminar">✕</button></td></tr>';}).join('')+'</table>'+
     '<div class="inline-add"><input id="nuEmail" type="email" placeholder="correo@empresa.com"><input id="nuNom" placeholder="Nombre" maxlength="80"><select id="nuRol"><option>editor</option><option>lector</option><option>admin</option></select><button class="btn" id="nuAdd">Autorizar</button></div>';
    b.onchange=function(e){
      var tr=e.target.closest('[data-u]'), f=e.target.getAttribute('data-f'); if(!tr||!f) return;
      var val = f==='activo' ? e.target.checked : e.target.value.trim();
      var em=tr.getAttribute('data-u');
      if(em===ME.email && (f==='rol'||f==='activo') && !confirm('Vas a cambiar tu propio acceso. ¿Continuar?')) return admUsuarios();
      var c={}; c[f]=val;
      q(sb.from('usuarios_autorizados').update(c).eq('email',em)).then(function(){ toast('Usuario actualizado'); }).catch(function(e){ fail(e); admUsuarios(); });
    };
    b.onclick=function(e){
      var d=e.target.closest('[data-udel]');
      if(d){ var em=d.closest('[data-u]').getAttribute('data-u'); if(em===ME.email) return toast('No puedes eliminarte a ti mismo.',true); if(!confirm('¿Quitar el acceso de '+em+'?')) return;
        q(sb.from('usuarios_autorizados').delete().eq('email',em)).then(function(){ toast('Acceso eliminado'); admUsuarios(); }).catch(fail); }
      if(e.target.id==='nuAdd'){
        var em2=$('#nuEmail').value.trim().toLowerCase();
        if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em2)) return toast('Correo no válido',true);
        q(sb.from('usuarios_autorizados').insert({email:em2,nombre:$('#nuNom').value.trim()||null,rol:$('#nuRol').value})).then(function(){ toast('Correo autorizado'); admUsuarios(); }).catch(fail);
      }
    };
  }).catch(fail);
}
function admResponsables(){
  q(sb.from('responsables').select('*').order('nombre')).then(function(rs){
    S.responsables=rs;
    var uso={}; S.tareas.forEach(function(t){ if(t.responsable_id) uso[t.responsable_id]=(uso[t.responsable_id]||0)+1; });
    var b=$('#admBody'); if(!b) return;
    b.innerHTML='<table class="list"><tr><th>Nombre</th><th>Cargo</th><th>Correo</th><th>Activo</th><th>Tareas</th><th></th></tr>'+rs.map(function(r){
      return '<tr data-r="'+r.id+'"><td><input data-f="nombre" value="'+esc(r.nombre)+'" maxlength="80"></td><td><input data-f="cargo" value="'+esc(r.cargo||'')+'" maxlength="80"></td><td><input data-f="email" type="email" value="'+esc(r.email||'')+'"></td><td><input type="checkbox" data-f="activo"'+(r.activo?' checked':'')+'></td><td>'+(uso[r.id]||0)+'</td><td>'+(isAdmin()?'<button class="icon" data-rdel title="Eliminar">✕</button>':'')+'</td></tr>';}).join('')+(rs.length?'':'<tr><td colspan="6" class="hint">Aún no hay responsables. También se crean solos al escribir un nombre nuevo en una tarea.</td></tr>')+'</table>'+
     '<div class="inline-add"><input id="nrNom" placeholder="Nombre *" maxlength="80"><input id="nrCargo" placeholder="Cargo" maxlength="80"><input id="nrEmail" type="email" placeholder="Correo"><button class="btn" id="nrAdd">Agregar</button></div>';
    b.onchange=function(e){
      var tr=e.target.closest('[data-r]'), f=e.target.getAttribute('data-f'); if(!tr||!f) return;
      var val = f==='activo' ? e.target.checked : (e.target.value.trim()||null);
      if(f==='nombre' && (!val||val.length<2)) { toast('El nombre debe tener al menos 2 caracteres',true); return admResponsables(); }
      if(f==='email' && val && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(val)) { toast('Correo no válido',true); return; }
      var c={}; c[f]=val;
      q(sb.from('responsables').update(c).eq('id',tr.getAttribute('data-r')).select().single()).then(function(x){ var i=S.responsables.findIndex(function(r){return r.id===x.id;}); S.responsables[i]=x; toast('Responsable actualizado'); }).catch(function(e){ fail(e); admResponsables(); });
    };
    b.onclick=function(e){
      var d=e.target.closest('[data-rdel]');
      if(d){ var id=d.closest('[data-r]').getAttribute('data-r'); var nn=uso[id]||0;
        if(!confirm(nn?'Este responsable tiene '+nn+' tarea(s). Quedarán "Sin responsable". ¿Eliminar?':'¿Eliminar responsable?')) return;
        q(sb.from('responsables').delete().eq('id',id)).then(function(){ S.tareas.forEach(function(t){ if(t.responsable_id===id) t.responsable_id=null; }); toast('Responsable eliminado'); admResponsables(); }).catch(fail); }
      if(e.target.id==='nrAdd'){
        var nom=$('#nrNom').value.trim(), em=$('#nrEmail').value.trim()||null;
        if(nom.length<2) return toast('Escribe el nombre',true);
        if(em && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) return toast('Correo no válido',true);
        q(sb.from('responsables').insert({nombre:nom,cargo:$('#nrCargo').value.trim()||null,email:em})).then(function(){ toast('Responsable agregado'); admResponsables(); }).catch(fail);
      }
    };
  }).catch(fail);
}
function admLocales(){
  var b=$('#admBody'); var l=S.local||{};
  b.innerHTML='<div class="grid2">'+
   '<label class="fld">Código *<input id="lCod" maxlength="20" value="'+esc(l.codigo||'')+'" '+(isAdmin()?'':'disabled')+'></label>'+
   '<label class="fld">Marca *<input id="lMarca" maxlength="60" value="'+esc(l.marca||'Trattoria Mambrino')+'"></label>'+
   '<label class="fld">Nombre del local *<input id="lNom" maxlength="120" value="'+esc(l.nombre||'')+'"></label>'+
   '<label class="fld">Título del check list<input id="lTit" maxlength="120" value="'+esc(l.titulo_checklist||'Check List de Apertura')+'"></label>'+
   '<label class="fld">Ciudad<input id="lCiu" maxlength="60" value="'+esc(l.ciudad||'')+'"></label>'+
   '<label class="fld">País<input id="lPais" maxlength="60" value="'+esc(l.pais||'')+'"></label>'+
   '<label class="fld">Fecha de apertura<input id="lFec" type="date" value="'+esc(l.fecha_apertura||'')+'"></label></div>'+
   '<div class="mfoot">'+(isAdmin()?'<button class="btn ghost" id="lNew">+ Nuevo local (vacío)</button>':'')+'<span class="grow"></span><button class="btn" id="lSave" '+(S.local?'':'disabled')+'>Guardar local</button></div>';
  function datos(){ return {codigo:$('#lCod').value.trim().toUpperCase(),marca:$('#lMarca').value.trim(),nombre:$('#lNom').value.trim(),titulo_checklist:$('#lTit').value.trim()||'Check List de Apertura',ciudad:$('#lCiu').value.trim()||null,pais:$('#lPais').value.trim()||null,fecha_apertura:$('#lFec').value||null}; }
  function valida(d){ if(d.codigo.length<2) return 'Código muy corto'; if(d.marca.length<2) return 'Escribe la marca'; if(d.nombre.length<2) return 'Escribe el nombre del local'; return ''; }
  $('#lSave').onclick=function(){ var d=datos(), v=valida(d); if(v) return toast(v,true); if(!isAdmin()) delete d.codigo;
    q(sb.from('locales').update(d).eq('id',S.local.id).select().single()).then(function(x){ S.local=x; toast('Local guardado'); closeModal(); render(); }).catch(fail); };
  var ln=$('#lNew'); if(ln) ln.onclick=function(){ var d=datos(); d.codigo=prompt('Código del nuevo local (ej. TM-XYZ):','')||''; d.codigo=d.codigo.trim().toUpperCase(); d.nombre=prompt('Nombre del nuevo local:','')||''; d.nombre=d.nombre.trim(); d.fecha_apertura=null; var v=valida(d); if(v) return toast(v,true);
    q(sb.from('locales').insert(d).select().single()).then(function(x){ sessionStorage.setItem('tm_local',x.id); toast('Local creado'); closeModal(); reload(); }).catch(fail); };
}
var TBL={tareas:'Tarea',areas:'Área',locales:'Local',responsables:'Responsable',tarea_fotos:'Foto',usuarios_autorizados:'Usuario'};
var ACC={INSERT:'creó',UPDATE:'modificó',DELETE:'eliminó'};
var CAMPOS={texto:'texto',estado:'estado',prioridad:'prioridad',responsable_id:'responsable',fecha_limite:'fecha límite',nota:'nota',area_id:'área',padre_id:'tarea principal',nombre:'nombre',fecha_apertura:'fecha de apertura',rol:'rol',activo:'activo',orden:'orden',bloque_id:'bloque',cargo:'cargo',email:'correo'};
function admHistorial(){
  q(sb.from('historial').select('*').order('fecha',{ascending:false}).limit(300)).then(function(hs){
    var b=$('#admBody'); if(!b) return;
    function nombre(h){ var d=h.datos_despues||h.datos_antes||{}; return d.texto||d.nombre||d.email||d.nombre_archivo||h.registro_id; }
    function val(k,v){ if(v==null||v==='') return '—'; if(k==='estado') return ESTADOS[v]||v; if(k==='prioridad') return PRIO[v]||v; if(k==='responsable_id') return respName(v)||'(otro)'; if(k==='area_id'){var a=area(v);return a?a.nombre:'(otra)';} if(k==='padre_id'){var t=task(v);return t?t.texto.slice(0,40):'(otra)';} return String(v).slice(0,80); }
    b.innerHTML='<div class="hist">'+(hs.length?hs.map(function(h){
      var det='';
      if(h.accion==='UPDATE'&&h.datos_antes&&h.datos_despues){ det=Object.keys(CAMPOS).filter(function(k){ return k in h.datos_despues && JSON.stringify(h.datos_antes[k])!==JSON.stringify(h.datos_despues[k]); }).map(function(k){ return CAMPOS[k]+': '+esc(val(k,h.datos_antes[k]))+' → <b>'+esc(val(k,h.datos_despues[k]))+'</b>'; }).join(' · '); }
      return '<div class="h"><small>'+fmtDT(h.fecha)+' · '+esc(h.usuario_email||'sistema')+'</small><br>'+ACC[h.accion]+' '+(TBL[h.tabla]||h.tabla).toLowerCase()+' <b>'+esc(String(nombre(h)).slice(0,90))+'</b>'+(det?'<br><small>'+det+'</small>':'')+'</div>';
    }).join(''):'<p class="hint">Aún no hay cambios registrados.</p>')+'</div><p class="hint">Se muestran los últimos 300 cambios.</p>';
  }).catch(fail);
}

/* ---------- exportar ---------- */
function filas(){
  var rows=[['Local','Bloque','Área','Tarea','Subtarea de','Prioridad','Responsable','Fecha límite','Estado','Notas','Fotos','Completada el','Última modificación','Modificado por']];
  S.areas.forEach(function(a){
    S.tareas.filter(function(t){return t.area_id===a.id && !t.padre_id;}).forEach(function(t){
      [t].concat(S.tareas.filter(function(c){return c.padre_id===t.id;})).forEach(function(x){
        var p=x.padre_id?task(x.padre_id):null;
        rows.push([S.local.codigo,bloqueName(a.bloque_id),a.nombre,x.texto,p?p.texto:'',PRIO[x.prioridad]||'',respName(x.responsable_id),x.fecha_limite||'',ESTADOS[x.estado],x.nota||'',S.fotosCount[x.id]||0,x.completada_en?fmtDT(x.completada_en):'',fmtDT(x.updated_at),x.updated_by||'']);
      });
    });
  });
  return rows;
}
function copyCsv(){
  var txt=filas().map(function(r){return r.map(function(c){return String(c==null?'':c).replace(/\t|\n/g,' ');}).join('\t');}).join('\n');
  var b=$('#bCsv');
  navigator.clipboard.writeText(txt).then(function(){b.textContent='¡Copiado! Pega en Excel';setTimeout(function(){b.textContent='Copiar para Excel';},2500);})
  .catch(function(){ openModal('<div class="mhead"><span class="mcrumb">Copiar para Excel</span><button class="icon x" id="mClose">✕</button></div><p>Selecciona todo (Ctrl+A), copia y pega en Excel:</p><textarea class="csv" rows="12">'+esc(txt)+'</textarea>'); $('#mClose').onclick=closeModal; });
}
function downloadCsv(){
  var csv='﻿'+filas().map(function(r){return r.map(function(c){c=String(c==null?'':c);return /[";\n]/.test(c)?'"'+c.replace(/"/g,'""')+'"':c;}).join(';');}).join('\r\n');
  var d=new Date(); var name='Check_List_Apertura_'+S.local.codigo+'_'+d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')+'.csv';
  var a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'})); a.download=name; document.body.appendChild(a); a.click();
  setTimeout(function(){URL.revokeObjectURL(a.href);a.remove();},1000);
}

window.addEventListener('online',function(){ toast('Conexión restablecida'); reload(true); });
window.addEventListener('offline',function(){ toast('Sin conexión: los cambios no se guardarán hasta que vuelva internet',true); });
boot();
})();
