(()=>{
const $=s=>document.querySelector(s);
const app=$('#app'),toastEl=$('#toast');
let me=null,shipments=[],branches=[],posView='create';
let posRecordsSyncTimer=null,posVerificationTimer=null,posVerificationRevision=0;
let lang=localStorage.getItem('ghz-pos-lang')==='ar'?'ar':'en';
const deviceId=localStorage.getItem('ghz-pos-device-id')||('POS-'+Math.random().toString(36).slice(2,8).toUpperCase());
window.onerror=function(message,source,line){
  try{
    var box=document.createElement('div');
    box.style.cssText='position:fixed;left:8px;right:8px;bottom:8px;z-index:9999;background:#7f1d1d;color:#fff;padding:10px;border-radius:8px;font:12px Arial';
    box.textContent='POS JS error: '+String(message||'Unknown error')+' @ '+String(line||'');
    document.body.appendChild(box);
  }catch(_){}
};
localStorage.setItem('ghz-pos-device-id',deviceId);
const api=async(path,options={})=>{
  const requestOptions=Object.assign({},options||{});
  requestOptions.credentials='same-origin';
  requestOptions.headers=Object.assign({'Content-Type':'application/json'},(options&&options.headers)||{});
  const res=await fetch(path,requestOptions);
  let data={};try{data=await res.json()}catch(_){}
  if(!res.ok)throw new Error(data.error||('Request failed ('+res.status+')'));
  return data;
};
function validateShipmentForm(form){
 const required=Array.prototype.slice.call(form.querySelectorAll('[required]'));
 for(var i=0;i<required.length;i++){
   var el=required[i];
   if(el.type==='radio')continue;
   if(String(el.value||'').trim()===''){
     try{el.focus();el.scrollIntoView({block:'center'});}catch(_){}
     const statusBox=document.querySelector('#createStatus');
     if(statusBox){statusBox.className='create-status error';statusBox.textContent='Please complete all required shipment fields: '+(el.name||'field');}
     toast('Please complete all required shipment fields.');
     return false;
   }
 }
 var checked=form.querySelector('[name="payment_method"]:checked');
 if(!checked){
   const statusBox=document.querySelector('#createStatus');
   if(statusBox){statusBox.className='create-status error';statusBox.textContent='Please select a payment method.';}
   toast('Please select a payment method.');
   return false;
 }
 return true;
}
function formObject(form){
 const data={};
 const els=Array.prototype.slice.call(form.elements||[]);
 els.forEach(function(el){
   if(!el.name||el.disabled)return;
   if((el.type==='radio'||el.type==='checkbox')&&!el.checked)return;
   data[el.name]=el.value;
 });
 return data;
}
const TXT={
 en:{
  dedicated:'Dedicated shipment terminal',username:'Username',password:'Password',login:'Login to POS',
  denied:'This account cannot use the POS portal.',logout:'Logout',create:'Create Shipment',
  sub:'Fill details and print receipt',newShipment:'Create New Shipment',senderName:'Sender Name',
  senderMobile:'Sender Mobile',senderId:'Sender ID / Iqama (Optional)',recipientId:'Recipient ID / Iqama (Optional)',
  pickup:'Pickup Address',recipientName:'Recipient Name',recipientMobile:'Recipient Mobile',parcelDescription:'Parcel Description',
  fromCity:'From City',toCity:'To City',destinationBranch:'Destination Branch',
  chooseBranch:'Choose Destination Branch',shipmentValue:'Shipment Price',cod:'Cash on Delivery',
  senderPays:'Sender Pays',collection:'Collection Amount',pieces:'Pieces',createPrint:'Create Shipment & Print',dashboard:'Dashboard',totalShipments:'Total Shipments',todayShipments:'Today Shipments',todayIncome:'Today Income',selectedDate:'Selected Date',dateShipments:'Date Shipments',dateIncome:'Date Income',shipmentList:'Shipment List',noDateShipments:'No shipments for this date',
  creating:'Creating Shipment...',created:'Shipment created',createdTitle:'Shipment Created',
  printSent:'Receipt print command has been sent.',newAgain:'Create New Shipment',printAgain:'Print Again',
  sentPrinter:'Sent to POS printer',qrError:'Could not generate',language:'Language',settings:'Settings',records:'Records',profile:'Profile & Account',name:'Name',account:'Account',branch:'Relevant Branch',save:'Save Changes',currentPassword:'Current Password',newPassword:'New Password',passwordHint:'Leave password fields empty if you do not want to change it.',recordsTitle:'Shipment Records',noRecords:'No POS shipments yet.',search:'Search AWB / sender',backCreate:'Create Shipment',saved:'Settings saved',dispatch:'Dispatch Shipment',dispatching:'Dispatching...',dispatched:'Dispatched',dispatchConfirm:'Dispatch this shipment to the destination branch?',dispatchDone:'Shipment dispatched successfully',dispatchAll:'Dispatch All Shipments',dispatchAllConfirm:'Dispatch all of today\'s pending shipments?',dispatchAllDone:'All eligible shipments dispatched',dispatchAllNone:'No pending shipments for today',delivered:'Delivered',incoming:'Incoming Shipments',receive:'Shipment Received',receiving:'Receiving...',receiveConfirm:'Mark this shipment as received at this destination branch?',receiveDone:'Shipment received successfully',noIncoming:'No incoming shipments ready to receive.'
 },
 ar:{
  dedicated:'جهاز مخصص لإنشاء الشحنات',username:'اسم المستخدم',password:'كلمة المرور',login:'تسجيل الدخول',
  denied:'هذا الحساب غير مخول لاستخدام بوابة نقاط البيع.',logout:'تسجيل الخروج',create:'إنشاء شحنة',
  sub:'أدخل البيانات واطبع الإيصال',newShipment:'إنشاء شحنة جديدة',senderName:'اسم المرسل',
  senderMobile:'جوال المرسل',senderId:'هوية / إقامة المرسل (اختياري)',recipientId:'هوية / إقامة المستلم (اختياري)',
  pickup:'عنوان الاستلام',recipientName:'اسم المستلم',recipientMobile:'جوال المستلم',parcelDescription:'وصف محتويات الطرد',
  fromCity:'من مدينة',toCity:'إلى مدينة',destinationBranch:'فرع الوجهة',
  chooseBranch:'اختر فرع الوجهة',shipmentValue:'سعر الشحنة',cod:'الدفع عند الاستلام',
  senderPays:'يدفع المرسل',collection:'مبلغ التحصيل',pieces:'عدد القطع',createPrint:'إنشاء الشحنة والطباعة',dashboard:'لوحة المعلومات',totalShipments:'إجمالي الشحنات',todayShipments:'شحنات اليوم',todayIncome:'دخل اليوم',selectedDate:'التاريخ المحدد',dateShipments:'شحنات التاريخ',dateIncome:'دخل التاريخ',shipmentList:'قائمة الشحنات',noDateShipments:'لا توجد شحنات في هذا التاريخ',
  creating:'جارٍ إنشاء الشحنة...',created:'تم إنشاء الشحنة',createdTitle:'تم إنشاء الشحنة',
  printSent:'تم إرسال أمر الطباعة.',newAgain:'إنشاء شحنة جديدة',printAgain:'طباعة مرة أخرى',
  sentPrinter:'تم الإرسال إلى طابعة الجهاز',qrError:'تعذر إنشاء',language:'اللغة',settings:'الإعدادات',records:'السجلات',profile:'الملف والحساب',name:'الاسم',account:'الحساب',branch:'الفرع المرتبط',save:'حفظ التغييرات',currentPassword:'كلمة المرور الحالية',newPassword:'كلمة المرور الجديدة',passwordHint:'اترك حقول كلمة المرور فارغة إذا لم ترغب في تغييرها.',recordsTitle:'سجلات الشحنات',noRecords:'لا توجد شحنات POS حتى الآن.',search:'بحث برقم الشحنة / المرسل',backCreate:'إنشاء شحنة',saved:'تم حفظ الإعدادات',dispatch:'ترحيل الشحنة',dispatching:'جارٍ الترحيل...',dispatched:'تم الترحيل',dispatchConfirm:'هل تريد ترحيل هذه الشحنة إلى فرع الوجهة؟',dispatchDone:'تم ترحيل الشحنة بنجاح',dispatchAll:'ترحيل جميع الشحنات',dispatchAllConfirm:'هل تريد ترحيل جميع شحنات اليوم المعلقة؟',dispatchAllDone:'تم ترحيل جميع الشحنات المؤهلة',dispatchAllNone:'لا توجد شحنات معلقة لليوم',delivered:'تم التسليم',incoming:'الشحنات الواردة',receive:'تم استلام الشحنة',receiving:'جارٍ الاستلام...',receiveConfirm:'هل تريد تأكيد استلام هذه الشحنة في فرع الوجهة؟',receiveDone:'تم استلام الشحنة بنجاح',noIncoming:'لا توجد شحنات واردة جاهزة للاستلام.'
 }
};
Object.assign(TXT.en,{verification:'Shipment Verification',pending:'Waiting for admin verification',requested:'Admin verification request',confirmed:'POS confirmed — waiting for approval',issue:'Correction requested',approved:'Admin approved',legacy:'Previously dispatched',verifyReply:'Reply to Admin',confirmDetails:'Confirm shipment details',reportIssue:'Report correction needed',replyNote:'Your reply (optional for confirmation)',replyRequired:'Describe the correction needed.',adminMessage:'Admin message',yourReply:'Your reply',sendReply:'Send reply',returnRecords:'Back to records',waitingApproval:'Waiting for approval',dispatchAllConfirm:'Send today’s pending shipments to your branch admin for verification, and dispatch approved shipments?',dispatchAllNone:'No pending shipments for today',reviewSending:'Sending verification requests...',reviewSent:'Sent to branch admin',reviewWaiting:'Already awaiting verification',reviewRequested:'Verification requested from branch admin',reviewSkipped:'Already updated',dispatchFailed:'Dispatch failed',dispatchAllDone:'Dispatched'});
Object.assign(TXT.ar,{verification:'التحقق من الشحنة',pending:'بانتظار تحقق المدير',requested:'طلب تحقق من المدير',confirmed:'تم التأكيد — بانتظار الاعتماد',issue:'مطلوب تصحيح',approved:'اعتمدها المدير',legacy:'تم ترحيلها سابقاً',verifyReply:'الرد على المدير',confirmDetails:'تأكيد بيانات الشحنة',reportIssue:'الإبلاغ عن تصحيح مطلوب',replyNote:'ردك (اختياري عند التأكيد)',replyRequired:'صف التصحيح المطلوب.',adminMessage:'رسالة المدير',yourReply:'ردك',sendReply:'إرسال الرد',returnRecords:'العودة للسجلات',waitingApproval:'بانتظار الاعتماد',dispatchAllConfirm:'إرسال شحنات اليوم المعلقة إلى مدير فرعك للتحقق وترحيل الشحنات المعتمدة؟',dispatchAllNone:'لا توجد شحنات معلقة اليوم',reviewSending:'جارٍ إرسال طلبات التحقق...',reviewSent:'تم الإرسال إلى مدير الفرع',reviewWaiting:'بانتظار التحقق مسبقاً',reviewRequested:'تم طلب التحقق من مدير الفرع',reviewSkipped:'تم تحديثها مسبقاً',dispatchFailed:'تعذر الترحيل',dispatchAllDone:'تم الترحيل'});
function posVerified(s){return ['approved','legacy'].includes(s.verification_state)}
function posVerificationMarkup(s){
 if(!s.verification_state)return '';
 return '<div class="pos-verification"><b>'+esc(t('verification'))+' · '+esc(t(s.verification_state))+'</b>'+
 (s.verification_dispatch_requested_at&&!posVerified(s)?'<p>'+esc(t('reviewRequested'))+'</p>':'')+
 (s.verification_request?'<p>'+esc(t('adminMessage'))+': '+esc(s.verification_request)+'</p>':'')+
 (s.verification_reply?'<p>'+esc(t('yourReply'))+': '+esc(s.verification_reply)+'</p>':'')+
 (s.verification_state==='requested'?'<button class="btn orange" type="button" data-verify-reply="'+esc(s.awb)+'">'+esc(t('verifyReply'))+'</button>':'')+'</div>';
}
const t=k=>(TXT[lang]&&TXT[lang][k])||TXT.en[k]||k;
function applyLanguage(){
 document.documentElement.lang=lang;
 document.documentElement.dir=lang==='ar'?'rtl':'ltr';
 document.body.dir=document.documentElement.dir;
}
function languageSelect(id='posLanguage'){
 return '<select id="'+id+'" class="pos-language" aria-label="'+esc(t('language'))+'"><option value="en" '+(lang==='en'?'selected':'')+'>English</option><option value="ar" '+(lang==='ar'?'selected':'')+'>العربية</option></select>';
}
function bindLanguage(id='posLanguage'){
 const el=$('#'+id);if(!el)return;
 el.onchange=()=>{lang=el.value==='ar'?'ar':'en';localStorage.setItem('ghz-pos-lang',lang);applyLanguage();render()};
}
function toast(msg){toastEl.textContent=msg;toastEl.hidden=false;clearTimeout(toast._t);toast._t=setTimeout(()=>toastEl.hidden=true,2600)}
function esc(v){return String(v==null?'':v).replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]))}
function saudiPhone(value){
 const raw=String(value||'').trim();
 if(!raw)return '';
 const digits=raw.replace(/\D/g,'');
 if(raw.indexOf('+966')===0)return '+966'+digits.slice(3);
 if(digits.indexOf('00966')===0)return '+966'+digits.slice(5);
 if(digits.indexOf('966')===0)return '+966'+digits.slice(3);
 if(digits.indexOf('0')===0)return '+966'+digits.slice(1);
 return '+966'+digits;
}
function userRole(u){return (u&&u.role)||(u&&u.access_role)||''}
function canUsePos(u){return !!u&&String((u&&u.username)||'').trim().toLowerCase().indexOf('pos.')===0}
function primaryBranch(u){const list=Array.isArray(u&&u.branches)?u.branches:[];return list.find(b=>Number(b.id)===Number(u&&u.primary_branch_id))||list[0]||null}
function userBranch(u){const b=primaryBranch(u);return b?localBranchName(b):'Ghazala Branch'}
function defaultCity(){const b=primaryBranch(me);return (b&&b.city)||(branches[0]&&branches[0].city)||'Jeddah'}
function localCity(value){
 const v=String(value||'').trim();
 const map={
  'جدة':{en:'Jeddah',ar:'جدة'},'Jeddah':{en:'Jeddah',ar:'جدة'},
  'جازان':{en:'Jazan',ar:'جازان'},'Jazan':{en:'Jazan',ar:'جازان'},
  'جيزان':{en:'Jazan',ar:'جازان'}
 };
 return (map[v]&&map[v][lang])||v;
}
function localBranchName(branch){
 if(!branch)return '';
 const code=String(branch.code||'').toUpperCase();
 if(code==='JED-MAIN')return lang==='ar'?'المقر الرئيسي جدة':'Jeddah Main Branch';
 if(code==='JAZ-MAIN')return lang==='ar'?'مركز جازان':'Jazan Branch';
 return branch.name||branch.code||'';
}
function cityOptions(selected=''){const cities=Array.from(new Set(branches.filter(b=>b.is_active!==0).map(b=>b.city).filter(Boolean)));return cities.map(c=>'<option value="'+esc(c)+'" '+(c===selected?'selected':'')+'>'+esc(localCity(c))+'</option>').join('')}
function branchOptions(city,selected=''){return '<option value="">'+esc(t('chooseBranch'))+'</option>'+branches.filter(b=>b.city===city&&b.is_active!==0).map(b=>'<option value="'+esc(b.code)+'" '+(b.code===selected?'selected':'')+'>'+esc(localBranchName(b))+'</option>').join('')}
function loginView(){
 ++posVerificationRevision;
 if(posVerificationTimer){clearTimeout(posVerificationTimer);posVerificationTimer=null;}
 applyLanguage();
 app.innerHTML='<section class="screen login"><div class="login-card"><div class="login-language">'+languageSelect('loginLanguage')+'</div><div class="login-brand-mark"><img class="logo" src="/ghazala-logo.png?v=2" alt="Ghazala Transport"></div><h1>Ghazala POS</h1><p>'+esc(t('dedicated'))+' · '+esc(deviceId)+'</p><form id="loginForm"><label class="field"><span>'+esc(t('username'))+'</span><input name="username" autocomplete="username" required></label><label class="field"><span>'+esc(t('password'))+'</span><input name="password" type="password" autocomplete="current-password" required></label><button class="btn primary">'+esc(t('login'))+'</button><div id="loginStatus" class="status"></div></form></div></section>';
 bindLanguage('loginLanguage');
 $('#loginForm').onsubmit=async e=>{e.preventDefault();const f=e.currentTarget,s=$('#loginStatus');s.textContent='';const b=f.querySelector('button');b.disabled=true;try{const r=await api('/api/login',{method:'POST',body:JSON.stringify({username:f.username.value,password:f.password.value})});if(!canUsePos(r.user))throw new Error(t('denied'));me=r.user;await refresh();render()}catch(err){s.textContent=err.message}finally{b.disabled=false}};
}
async function refresh(){const [auth,br]=await Promise.all([api('/api/me'),api('/api/public/branch-directory')]);me=auth.user;branches=Array.isArray(br)?br:(br.branches||[]);if(me&&canUsePos(me)){try{shipments=await api('/api/shipments')}catch(_){shipments=[]}}}
function refreshVerificationBadge(){
 if(posVerificationTimer){clearTimeout(posVerificationTimer);posVerificationTimer=null;}
 const actor=me&&me.id,revision=++posVerificationRevision;
 const update=async()=>{
   if(!me||me.id!==actor||revision!==posVerificationRevision)return;
   try{
     const r=await api('/api/pos/verification-summary');
     const badge=$('#posVerificationBadge');
     if(me&&me.id===actor&&revision===posVerificationRevision&&badge){badge.hidden=!r.pending;badge.textContent=r.pending?String(r.pending):'';}
   }catch(_){}
   if(me&&me.id===actor&&revision===posVerificationRevision)posVerificationTimer=setTimeout(update,8000);
 };
 update();
}
function shell(){
 if(posRecordsSyncTimer){clearTimeout(posRecordsSyncTimer);posRecordsSyncTimer=null;}
 applyLanguage();
 app.innerHTML='<header class="top"><div class="top-brand-mark"><img src="/ghazala-logo.png?v=2" alt="Ghazala Transport"></div><div class="identity"><b>Ghazala POS</b><small>'+esc(userBranch(me))+' · '+esc(deviceId)+'</small></div><div class="top-controls">'+languageSelect()+'<button id="logout" class="btn light logout">'+esc(t('logout'))+'</button></div></header><div class="pos-nav"><button class="nav-btn '+(posView==='dashboard'?'active':'')+'" data-pos-view="dashboard">'+esc(t('dashboard'))+'</button><button class="nav-btn '+(posView==='create'?'active':'')+'" data-pos-view="create">'+esc(t('backCreate'))+'</button><button class="nav-btn '+(posView==='records'?'active':'')+'" data-pos-view="records">'+esc(t('records'))+' <span id="posVerificationBadge" class="pos-verification-badge" hidden></span></button><button class="nav-btn '+(posView==='settings'?'active':'')+'" data-pos-view="settings">'+esc(t('settings'))+'</button></div><div class="content"><section id="panel" class="panel"></section></div>';
 bindLanguage();refreshVerificationBadge();
 $('#logout').onclick=async()=>{try{await api('/api/logout',{method:'POST',body:'{}'})}catch(_){}me=null;shipments=[];loginView()};
 document.querySelectorAll('[data-pos-view]').forEach(b=>b.onclick=()=>{posView=b.dataset.posView;render()});
 if(posView==='dashboard')dashboardPanel();
 else if(posView==='records')recordsPanel();
 else if(posView==='settings')settingsPanel();
 else createPanel();
}
function etaDefault(){const d=new Date(Date.now()+24*3600*1000);return d.toISOString().slice(0,16)}
function createPanel(){
 const origin=defaultCity(),destBranch=branches.find(b=>b.city&&b.city!==origin),dest=(destBranch&&destBranch.city)||origin;
 $('#panel').innerHTML='<div class="section-title">'+esc(t('newShipment'))+'</div><form id="shipmentForm"><div class="split"><label class="field"><span>'+esc(t('senderName'))+'</span><input name="sender_name" required></label><label class="field"><span>'+esc(t('senderMobile'))+'</span><input name="sender_phone" type="tel" required></label></div><div class="split"><label class="field"><span>'+esc(t('recipientName'))+'</span><input name="recipient" required></label><label class="field"><span>'+esc(t('recipientMobile'))+'</span><input name="phone" type="tel" required></label></div><label class="field"><span>'+esc(t('pieces'))+'</span><input name="pieces" type="number" min="1" value="1" required></label><label class="field"><span>'+esc(t('parcelDescription'))+'</span><textarea name="package_description" maxlength="2000"></textarea></label><div class="split"><label class="field"><span>'+esc(t('fromCity'))+'</span><input value="'+esc(localCity(origin))+'" readonly><input type="hidden" name="origin" value="'+esc(origin)+'"></label><label class="field"><span>'+esc(t('toCity'))+'</span><select name="destination" required>'+cityOptions(dest)+'</select></label></div><label class="field"><span>'+esc(t('destinationBranch'))+'</span><select name="recipient_branch">'+branchOptions(dest)+'</select></label><label class="field"><span>'+esc(t('shipmentValue'))+'</span><input name="shipment_price" type="number" min="0" step="0.01" value="0"></label><div class="checks"><label class="check"><input type="radio" name="payment_method" value="cod" checked> '+esc(t('cod'))+'</label><label class="check"><input type="radio" name="payment_method" value="sender"> '+esc(t('senderPays'))+'</label></div><label id="codWrap" class="field"><span>'+esc(t('collection'))+'</span><input name="cod" type="number" min="0.01" step="0.01" value="1"></label><input type="hidden" name="eta" value="'+etaDefault()+'"><input type="hidden" name="package_type" value="طرد تجاري سريع"><input type="hidden" name="weight" value="1"><input type="hidden" name="length_cm" value="0"><input type="hidden" name="width_cm" value="0"><input type="hidden" name="height_cm" value="0"><div id="createStatus" class="create-status" aria-live="polite"></div><div class="actions single"><button type="button" id="createShipmentBtn" class="btn orange">'+esc(t('createPrint'))+'</button></div></form>';
 const f=$('#shipmentForm');
 const syncDest=()=>{f.recipient_branch.innerHTML=branchOptions(f.destination.value);if(f.elements.origin.value===f.destination.value){const other=Array.from(f.destination.options).find(o=>o.value!==f.elements.origin.value);if(other)f.destination.value=other.value;f.recipient_branch.innerHTML=branchOptions(f.destination.value)}};
 f.destination.onchange=syncDest;
 f.querySelectorAll('[name=payment_method]').forEach(x=>x.onchange=()=>{const cod=f.payment_method.value==='cod';$('#codWrap').style.display=cod?'grid':'none';f.cod.required=cod;if(!cod)f.cod.value='0'});
 async function saveAndPrint(){
 if(!validateShipmentForm(f))return;
 const b=$('#createShipmentBtn');
 const statusBox=$('#createStatus');
 if(statusBox){statusBox.className='create-status';statusBox.textContent='Sending shipment to server...'}
 b.disabled=true;b.textContent=t('creating');
 try{
   const data=formObject(f);
   ['shipment_price','cod','pieces','weight','length_cm','width_cm','height_cm'].forEach(k=>data[k]=Number(data[k]||0));
   if(data.payment_method!=='cod')data.cod=0;
   data.pos_device_id=deviceId;
   data.notification_language=lang;
   data.document_language=lang;
   const created=await api('/api/shipments',{method:'POST',body:JSON.stringify(data)});
   const waCreate=whatsappResultText(created);
   if(statusBox){statusBox.className=waCreate&&waCreate!=='WhatsApp: Sent'?'create-status error':'create-status ok';statusBox.textContent='Shipment saved: '+created.awb+(waCreate?' · '+waCreate:'')}
   toast(t('created')+': '+created.awb+(waCreate?' · '+waCreate:''));
   await refresh();
   showSuccess(created.awb,created.documents);
   setTimeout(function(){printWaybill(created.awb)},250);
 }catch(err){
   const message='Create failed: '+(err&&err.message?err.message:String(err));
   if(statusBox){statusBox.className='create-status error';statusBox.textContent=message}
   toast(message);
   b.disabled=false;b.textContent=t('createPrint');
 }
}
 const createBtn=$('#createShipmentBtn');
 if(createBtn){
   createBtn.onclick=function(){
     const statusBox=$('#createStatus');
     if(statusBox){statusBox.className='create-status';statusBox.textContent='Checking shipment details...';}
     saveAndPrint();
   };
 }
 f.onsubmit=function(e){e.preventDefault();saveAndPrint();return false};
}
function showSuccess(awb,documents){
 const panel=$('#panel');if(!panel)return;
 const stickers=Array.isArray(documents&&documents.stickers)?documents.stickers:[];
 const multiple=stickers.length>1;
 const cartonList=multiple?'<div class="carton-serials"><strong>'+(lang==='ar'?'أرقام الكراتين':'Carton Serials')+'</strong>'+stickers.map(s=>'<span>'+esc(s.sticker_number)+'</span>').join('')+'</div>':'';
 panel.innerHTML='<div class="success-card"><div class="success-icon">✓</div><h2>'+esc(t('createdTitle'))+'</h2><div class="success-awb">'+esc(awb)+'</div><p>'+esc(t('printSent'))+'</p>'+cartonList+'<button id="newShipmentBtn" class="btn primary">'+esc(t('newAgain'))+'</button><button id="reprintBtn" class="btn light">'+esc(t('printAgain'))+'</button>'+(multiple?'<button id="printCartonsBtn" class="btn orange">'+esc(lang==='ar'?'طباعة ملصقات الكراتين':'Print Carton Labels')+'</button>':'')+'</div>';
 $('#newShipmentBtn').onclick=()=>{posView='create';render()};
 $('#reprintBtn').onclick=()=>printWaybill(awb);
 const cartonBtn=$('#printCartonsBtn');
 if(cartonBtn)cartonBtn.onclick=()=>printCartonLabels(awb);
}
function printCartonLabels(awb){
 const url='/api/shipments/'+encodeURIComponent(awb)+'/stickers/pdf';
 const popup=window.open(url,'_blank');
 if(!popup)location.href=url;
}
function recordDateKey(row){
 const raw=String(row.pos_created_at||row.created_at||'').trim();
 if(!raw)return '';
 const m=raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
 if(m)return m[1]+'-'+m[2]+'-'+m[3];
 const d=new Date(raw);
 if(Number.isNaN(d.getTime()))return '';
 const y=d.getFullYear(),mo=String(d.getMonth()+1).padStart(2,'0'),da=String(d.getDate()).padStart(2,'0');
 return y+'-'+mo+'-'+da;
}
function todayKey(){
 const d=new Date(),y=d.getFullYear(),m=String(d.getMonth()+1).padStart(2,'0'),day=String(d.getDate()).padStart(2,'0');
 return y+'-'+m+'-'+day;
}
function money(v){const n=Number(v||0);return (Number.isFinite(n)?n:0).toFixed(2)+' SAR'}
function whatsappResultText(result){
 const w=result&&result.whatsapp_delivery;
 if(!w)return '';
 const status=String(w.delivery||w.status||'').toLowerCase();
 if(status==='sent')return 'WhatsApp: Sent';
 const err=String(w.error||w.provider_error||'').trim();
 return 'WhatsApp: '+(status||'unknown')+(err?' · '+err:'');
}
async function dashboardPanel(){
 const panel=$('#panel');if(!panel)return;
 panel.innerHTML='<div class="section-title">'+esc(t('dashboard'))+'</div><div class="empty">...</div>';
 try{
   const rows=await api('/api/pos/records');
   const today=todayKey();
   const todayRows=rows.filter(r=>recordDateKey(r)===today);
   const todayIncome=todayRows.reduce((sum,r)=>sum+Number(r.total_fee||0),0);
   panel.innerHTML=
     '<div class="section-title">'+esc(t('dashboard'))+'</div>'+
     '<div class="dashboard-kpis">'+
       '<div class="dash-card"><span>'+esc(t('totalShipments'))+'</span><b>'+esc(rows.length)+'</b></div>'+
       '<div class="dash-card"><span>'+esc(t('todayShipments'))+'</span><b>'+esc(todayRows.length)+'</b></div>'+
       '<div class="dash-card income"><span>'+esc(t('todayIncome'))+'</span><b>'+esc(money(todayIncome))+'</b></div>'+
     '</div>'+
     '<label class="field"><span>'+esc(t('selectedDate'))+'</span><input id="dashboardDate" type="date" value="'+esc(today)+'"></label>'+
     '<div class="dashboard-kpis two">'+
       '<div class="dash-card"><span>'+esc(t('dateShipments'))+'</span><b id="dateShipmentCount">0</b></div>'+
       '<div class="dash-card income"><span>'+esc(t('dateIncome'))+'</span><b id="dateIncomeValue">0.00 SAR</b></div>'+
     '</div>'+
     '<div class="section-title dashboard-list-title">'+esc(t('shipmentList'))+'</div>'+
     '<div id="dashboardShipmentList" class="shipment-list"></div>';
   const drawDate=()=>{
     const key=$('#dashboardDate').value;
     const dayRows=rows.filter(r=>recordDateKey(r)===key);
     const total=dayRows.reduce((sum,r)=>sum+Number(r.total_fee||0),0);
     $('#dateShipmentCount').textContent=String(dayRows.length);
     $('#dateIncomeValue').textContent=money(total);
     $('#dashboardShipmentList').innerHTML=dayRows.length?dayRows.map(s=>
       '<article class="shipment dashboard-shipment">'+
         '<div class="shipment-head"><div><div class="awb">'+esc(s.awb)+'</div><b>'+esc(s.sender_name||'—')+'</b></div><strong class="shipment-income">'+esc(money(s.total_fee))+'</strong></div>'+
         '<p>'+esc(localCity(s.origin||''))+' → '+esc(localCity(s.destination||''))+' · '+esc(s.phone||'')+'</p>'+
         '<div class="record-meta"><span>'+esc(s.pos_created_at||s.created_at||'')+'</span><span>'+esc(s.payment_status||'')+'</span></div>'+
       '</article>'
     ).join(''):'<div class="empty">'+esc(t('noDateShipments'))+'</div>';
   };
   $('#dashboardDate').onchange=drawDate;
   drawDate();
 }catch(err){
   panel.innerHTML='<div class="empty">'+esc(err.message)+'</div>';
 }
}
async function recordsPanel(){
 if(posRecordsSyncTimer){clearTimeout(posRecordsSyncTimer);posRecordsSyncTimer=null;}
 const panel=$('#panel');if(!panel)return;
 panel.innerHTML='<div class="section-title">'+esc(t('recordsTitle'))+'</div><div class="mini-actions" style="margin-bottom:10px"><button id="dispatchAllBtn" class="btn orange" type="button">'+esc(t('dispatchAll'))+'</button><button id="refreshRecordsBtn" class="btn light" type="button">Refresh Records</button></div><label class="field"><span>'+esc(t('search'))+'</span><input id="recordSearch" placeholder="GHZ-..."></label><div class="section-title" style="margin-top:18px">'+esc(t('incoming'))+'</div><div id="incomingList" class="shipment-list"><div class="empty">...</div></div><div class="section-title" style="margin-top:18px">'+esc(t('recordsTitle'))+'</div><div id="recordList" class="shipment-list"><div class="empty">...</div></div>';
 try{
   let rows=await api('/api/pos/records');
   let incoming=(Array.isArray(shipments)?shipments:[]).filter(s=>s&&s.can_receive_at_branch);

   const isDeliveredStatus=status=>{
     const value=String(status||'').trim().toLowerCase();
     return value.includes('delivered')||value.includes('تم الاستلام')||value.includes('تم التسليم');
   };
   const isDispatchedStatus=s=>{
     const value=String((s&&s.status)||'').toLowerCase();
     return !!(s&&s.dispatched_at)||value.includes('الترحيل')||value.includes('dispatch')||value.includes('in transit')||value.includes('قيد النقل')||value.includes('في الطريق')||isDeliveredStatus(value);
   };

   const detailLabel=lang==='ar'?'تفاصيل الشحنة':'Shipment Details';
   const expanded=new Set();
   const details=s=>{
     const key=String(s.awb||'');
     const fields=[['senderName',s.sender_name],['senderMobile',s.sender_phone],['recipientName',s.recipient],['recipientMobile',s.phone],['pieces',s.pieces],['parcelDescription',s.package_description]];
     return '<details data-shipment-details="'+esc(key)+'" '+(expanded.has(key)?'open':'')+' style="margin-top:10px"><summary class="btn light" style="cursor:pointer;list-style:none;width:100%;box-sizing:border-box;text-align:center">'+esc(detailLabel)+'</summary><div style="padding:10px 4px;display:grid;gap:8px;overflow-wrap:anywhere">'+fields.map(([label,value])=>'<div><small>'+esc(t(label))+'</small><br><b>'+esc(value==null||value===''?'—':value)+'</b></div>').join('')+'</div></details>';
   };
   const bindDetails=target=>target.querySelectorAll('[data-shipment-details]').forEach(el=>el.addEventListener('toggle',()=>{if(!el.isConnected)return;const key=el.dataset.shipmentDetails;if(el.open)expanded.add(key);else expanded.delete(key)}));
   const drawIncoming=()=>{
     const target=$('#incomingList');if(!target)return;
     target.innerHTML=incoming.length?incoming.map(s=>'<article class="shipment"><div class="shipment-head"><div><div class="awb">'+esc(s.awb)+'</div><b>'+esc(s.sender_name||'—')+'</b></div><span class="badge">'+esc(s.status||'')+'</span></div><p>'+esc(localCity(s.origin||''))+' → '+esc(localCity(s.destination||''))+' · '+esc(s.sender_phone||'—')+'</p><div class="record-meta"><span>'+esc(s.payment_status||'')+'</span><span>'+esc(s.package_description||'')+'</span></div><div class="mini-actions"><button class="btn orange" data-receive-shipment="'+esc(s.awb)+'">'+esc(t('receive'))+'</button></div>'+details(s)+'</article>').join(''):'<div class="empty">'+esc(t('noIncoming'))+'</div>';
     bindDetails(target);
     document.querySelectorAll('[data-receive-shipment]').forEach(b=>b.onclick=()=>receiveShipment(b.dataset.receiveShipment,b));
   };

   const draw=()=>{
     const list=$('#recordList');if(!list)return;
     const searchEl=$('#recordSearch');
     const q=String((searchEl&&searchEl.value)||'').trim().toLowerCase();
     const data=rows.filter(s=>!q||[s.awb,s.sender_name,s.sender_phone,s.recipient,s.phone].some(v=>String(v||'').toLowerCase().includes(q)));
     list.innerHTML=data.length?data.map(s=>{
       const delivered=isDeliveredStatus(s.status);
       const dispatched=isDispatchedStatus(s);
       const stateButton=delivered
         ?'<button class="btn delivered-btn" disabled>'+esc(t('delivered'))+'</button>'
         :(dispatched?'<button class="btn dispatched-btn" disabled>'+esc(t('dispatched'))+'</button>':(posVerified(s)?'<button class="btn orange" data-dispatch="'+esc(s.awb)+'">'+esc(t('dispatch'))+'</button>':'<button class="btn light" disabled>'+esc(t('waitingApproval'))+'</button>'));
       
       return '<article class="shipment"><div class="shipment-head"><div><div class="awb">'+esc(s.awb)+'</div><b>'+esc(s.sender_name||'—')+'</b></div><span class="badge '+(delivered?'delivered-badge':'')+'">'+esc(s.status||'')+'</span></div><p>'+esc(localCity(s.origin||''))+' → '+esc(localCity(s.destination||''))+' · '+esc(s.sender_phone||'—')+'</p><div class="record-meta"><span>'+esc(s.pos_created_at||s.created_at||'')+'</span><span>Prints: '+esc(s.print_count||0)+'</span><span>'+esc(s.payment_status||'')+'</span></div><div class="mini-actions"><button class="btn light" data-record-print="'+esc(s.awb)+'">'+esc(t('printAgain'))+'</button>'+stateButton+'</div>'+posVerificationMarkup(s)+details(s)+'</article>';
     }).join(''):'<div class="empty">'+esc(t('noRecords'))+'</div>';
     bindDetails(list);
     document.querySelectorAll('[data-record-print]').forEach(b=>b.onclick=()=>printWaybill(b.dataset.recordPrint));
     document.querySelectorAll('[data-verify-reply]').forEach(b=>b.onclick=()=>replyVerification(rows.find(s=>s.awb===b.dataset.verifyReply)));
     document.querySelectorAll('[data-dispatch]').forEach(b=>b.onclick=()=>dispatchShipment(b.dataset.dispatch,b));
   };

   $('#recordSearch').oninput=draw;
   const refreshRecordsBtn=$('#refreshRecordsBtn');
   if(refreshRecordsBtn)refreshRecordsBtn.onclick=async()=>{await refresh();await recordsPanel()};

   const dispatchAllBtn=$('#dispatchAllBtn');
   if(dispatchAllBtn)dispatchAllBtn.onclick=async()=>{
     const today=todayKey();
     const pending=rows.filter(s=>recordDateKey(s)===today&&!isDispatchedStatus(s));
     if(!pending.length){toast(t('dispatchAllNone'));return}
     if(!confirm(t('dispatchAllConfirm')))return;
     const awaiting=pending.filter(s=>!posVerified(s));
     const approved=pending.filter(s=>posVerified(s));
     dispatchAllBtn.disabled=true;dispatchAllBtn.textContent=t('reviewSending');
     try{
       const review=awaiting.length?await api('/api/pos/dispatch-verification',{method:'POST',body:JSON.stringify({awbs:awaiting.map(s=>s.awb)})}):null;
       dispatchAllBtn.textContent=t('dispatching');
       let done=0,failed=0;
       for(const s of approved){
         try{
           await api('/api/pos/records/'+encodeURIComponent(s.awb)+'/dispatch',{method:'POST',body:'{}'});
           done++;
         }catch(_){failed++}
       }
       const summary=[];
       if(review){
         if(review.requested)summary.push(t('reviewSent')+': '+review.requested);
         if(review.already_requested)summary.push(t('reviewWaiting')+': '+review.already_requested);
         if(review.skipped)summary.push(t('reviewSkipped')+': '+review.skipped);
       }
       if(approved.length)summary.push(t('dispatchAllDone')+': '+done);
       if(failed)summary.push(t('dispatchFailed')+': '+failed);
       toast(summary.join(' · ')||t('dispatchAllNone'));
       await refresh();
       if(posView==='records')await recordsPanel();
     }catch(err){toast(err.message)}
     finally{
       if(dispatchAllBtn.isConnected){dispatchAllBtn.disabled=false;dispatchAllBtn.textContent=t('dispatchAll')}
     }
   };

   const syncLatest=async()=>{
     if(posView!=='records'||document.hidden)return;
     try{
       const [latestRows,latestShipments]=await Promise.all([
         api('/api/pos/records'),
         api('/api/shipments')
       ]);
       rows=Array.isArray(latestRows)?latestRows:[];
       shipments=Array.isArray(latestShipments)?latestShipments:[];
       incoming=shipments.filter(s=>s&&s.can_receive_at_branch);
       drawIncoming();
       draw();
     }catch(_){}
     if(posView==='records'){
       posRecordsSyncTimer=setTimeout(syncLatest,8000);
     }
   };

   drawIncoming();
   draw();
   posRecordsSyncTimer=setTimeout(syncLatest,8000);
 }catch(err){panel.innerHTML='<div class="empty">'+esc(err.message)+'</div>'}
}

function replyVerification(s){
 if(!s||s.verification_state!=='requested')return;
 if(posRecordsSyncTimer){clearTimeout(posRecordsSyncTimer);posRecordsSyncTimer=null;}
 const panel=$('#panel');if(!panel)return;
 panel.innerHTML='<div class="section-title">'+esc(t('verification'))+' · '+esc(s.awb)+'</div><div class="pos-verification"><b>'+esc(t('adminMessage'))+'</b><p>'+esc(s.verification_request)+'</p></div>'+
 '<form id="verificationReplyForm"><label class="field"><span>'+esc(t('replyNote'))+'</span><textarea name="message" maxlength="1000" rows="4"></textarea></label>'+
 '<div class="create-status" id="verificationReplyError" role="alert"></div><div class="mini-actions"><button type="button" class="btn orange" id="confirmVerification">'+esc(t('confirmDetails'))+'</button><button type="button" class="btn light" id="issueVerification">'+esc(t('reportIssue'))+'</button><button type="button" class="btn light" id="cancelVerification">'+esc(t('returnRecords'))+'</button></div></form>';
 const form=$('#verificationReplyForm'),error=$('#verificationReplyError');
 let busy=false;
 $('#cancelVerification').onclick=()=>{if(!busy)recordsPanel()};
 const submit=async(action)=>{
   if(busy)return;
   const message=form.elements.message.value.trim();
   if(action==='issue'&&!message){error.textContent=t('replyRequired');return}
   busy=true;const buttons=Array.from(form.querySelectorAll('button'));buttons.forEach(b=>b.disabled=true);
   try{await api('/api/pos/records/'+encodeURIComponent(s.awb)+'/verification',{method:'POST',body:JSON.stringify({action,message,version:s.verification_version})});toast(t(action==='confirm'?'confirmed':'issue'));await recordsPanel()}
   catch(err){error.textContent=err.message;buttons.forEach(b=>b.disabled=false)}
   finally{busy=false}
 };
 $('#confirmVerification').onclick=()=>submit('confirm');
 $('#issueVerification').onclick=()=>submit('issue');
}
async function dispatchShipment(awb,button){
 if(!confirm(t('dispatchConfirm')))return;
 button.disabled=true;button.textContent=t('dispatching');
 try{
   const res=await api('/api/pos/records/'+encodeURIComponent(awb)+'/dispatch',{method:'POST',body:'{}'});
   const waDispatch=whatsappResultText(res);
   toast(t('dispatchDone')+' · '+res.awb+(waDispatch?' · '+waDispatch:''));
   await refresh();
   await recordsPanel();
 }catch(err){
   toast(err.message);
   if(button&&button.isConnected){button.disabled=false;button.textContent=t('dispatch')}
 }
}
async function receiveShipment(awb,button){
 if(!confirm(t('receiveConfirm')))return;
 button.disabled=true;button.textContent=t('receiving');
 try{
   const res=await api('/api/shipments/'+encodeURIComponent(awb)+'/receive-branch',{method:'POST',body:'{}'});
   const waReceive=whatsappResultText(res);
   toast(t('receiveDone')+' · '+res.awb+(waReceive?' · '+waReceive:''));
   await refresh();
   await recordsPanel();
 }catch(err){
   toast(err.message);
   if(button&&button.isConnected){button.disabled=false;button.textContent=t('receive')}
 }
}
async function settingsPanel(){
 const panel=$('#panel');if(!panel)return;
 panel.innerHTML='<div class="empty">...</div>';
 try{
   const data=await api('/api/pos/profile');me=data.user||me;const branch=data.branch||primaryBranch(me)||{};
   panel.innerHTML='<div class="section-title">'+esc(t('profile'))+'</div><div class="settings-note"><b>Bridge:</b> <span id="bridgeVersion">Checking...</span><br><b>Printer:</b> <span id="printerStatus">Checking...</span><button id="printerTestBtn" type="button" class="btn orange" style="margin-top:8px">Printer Test</button></div><div class="settings-note"><b>WhatsApp Provider Test</b><label class="field" style="margin-top:8px"><span>Customer WhatsApp</span><input id="waTestPhone" type="tel" placeholder="+9665XXXXXXXX"></label><button id="waTestBtn" type="button" class="btn orange">Send WhatsApp Test</button><div id="waTestStatus" style="margin-top:8px"></div></div><form id="settingsForm"><label class="field"><span>'+esc(t('name'))+'</span><input name="display_name" value="'+esc(me.display_name||'')+'" required></label><label class="field"><span>'+esc(t('account'))+'</span><input value="'+esc(me.username||'')+'" readonly></label><label class="field"><span>'+esc(t('branch'))+'</span><input value="'+esc(localBranchName(branch)+(branch.city?' · '+localCity(branch.city):''))+'" readonly></label><div class="settings-note">'+esc(t('passwordHint'))+'</div><label class="field"><span>'+esc(t('currentPassword'))+'</span><input name="current_password" type="password" autocomplete="current-password"></label><label class="field"><span>'+esc(t('newPassword'))+'</span><input name="new_password" type="password" autocomplete="new-password"></label><button class="btn primary" type="submit">'+esc(t('save'))+'</button></form>';
   const waTestBtn=$('#waTestBtn');
   if(waTestBtn)waTestBtn.onclick=async()=>{
     const phone=String($('#waTestPhone').value||'').trim(),status=$('#waTestStatus');
     if(!phone){status.textContent='Enter WhatsApp number.';return}
     waTestBtn.disabled=true;status.textContent='Sending WhatsApp test...';
     try{
       const res=await api('/api/pos/whatsapp-test',{method:'POST',body:JSON.stringify({phone})});
       status.textContent='WhatsApp: '+String(res.delivery||'sent');
       toast('WhatsApp test sent');
     }catch(err){
       status.textContent='WhatsApp failed: '+err.message;
       toast('WhatsApp failed: '+err.message);
     }finally{waTestBtn.disabled=false}
   };
   const printerBridge=window.GhazalaPOSPrinter||window.AndroidPrinter||window.Android;
   const bridgeVersionEl=$('#bridgeVersion');
   if(bridgeVersionEl){
     try{
       bridgeVersionEl.textContent=printerBridge&&typeof printerBridge.getBridgeVersion==='function'
         ? String(printerBridge.getBridgeVersion())
         : 'BRIDGE_NOT_AVAILABLE';
     }catch(err){bridgeVersionEl.textContent='ERROR: '+err.message}
   }
   const printerStatusEl=$('#printerStatus');
   if(printerStatusEl){
     try{
       printerStatusEl.textContent=printerBridge&&typeof printerBridge.getPrinterStatus==='function'
         ? String(printerBridge.getPrinterStatus())
         : 'BRIDGE_NOT_AVAILABLE';
     }catch(err){printerStatusEl.textContent='ERROR: '+err.message}
   }
   const printerTestBtn=$('#printerTestBtn');
   if(printerTestBtn){
     printerTestBtn.onclick=()=>{try{
       if(!printerBridge||typeof printerBridge.testPrinter!=='function'){toast('Printer bridge not available');return}
       const result=String(printerBridge.testPrinter());
       if(printerStatusEl)printerStatusEl.textContent=result;
       toast(result==='OK'?'Printer test sent successfully':result);
     }catch(err){toast('Printer test failed: '+err.message)}};
   }
   $('#settingsForm').onsubmit=async e=>{e.preventDefault();const f=e.currentTarget,b=f.querySelector('button');b.disabled=true;try{const payload=formObject(f);const res=await api('/api/pos/profile',{method:'POST',body:JSON.stringify(payload)});me=res.user||me;toast(t('saved'));render()}catch(err){toast(err.message)}finally{if(b.isConnected)b.disabled=false}};
 }catch(err){panel.innerHTML='<div class="empty">'+esc(err.message)+'</div>'}
}
function recentPanel(){
 const rows=Array.from(shipments).sort((a,b)=>String(b.created_at||'').localeCompare(String(a.created_at||''))).slice(0,30);
 $('#panel').innerHTML='<div class="section-title">Recent Shipments / Reprint</div><label class="field"><span>Search AWB / Recipient</span><input id="search" placeholder="GHZ-..."></label><div id="list" class="shipment-list"></div>';
 const draw=()=>{const q=$('#search').value.trim().toLowerCase();const data=rows.filter(s=>!q||[s.awb,s.recipient,s.phone].some(v=>String(v||'').toLowerCase().includes(q)));$('#list').innerHTML=data.length?data.map(s=>'<article class="shipment"><div class="shipment-head"><div><div class="awb">'+esc(s.awb)+'</div><b>'+esc(s.recipient||'')+'</b></div><span class="badge">'+esc(s.status||'Created')+'</span></div><p>'+esc(s.origin||'')+' → '+esc(s.destination||'')+' · '+esc(s.phone||'')+'</p><div class="mini-actions"><button class="btn light" data-view="'+esc(s.awb)+'">View</button><button class="btn orange" data-print="'+esc(s.awb)+'">Print / Reprint</button></div></article>').join(''):'<div class="empty">No shipments found.</div>';document.querySelectorAll('[data-print]').forEach(b=>b.onclick=()=>printWaybill(b.dataset.print));document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>window.open('/#track='+encodeURIComponent(b.dataset.view),'_blank'))};
 $('#search').oninput=draw;draw();
}
async function codeSvg(awb,type){const r=await fetch('/api/shipments/'+encodeURIComponent(awb)+'/'+type,{credentials:'same-origin'});if(!r.ok)throw new Error(t('qrError')+' '+type);return await r.text()}
async function printWaybill(awb){
 try{
   try{await api('/api/pos/records/'+encodeURIComponent(awb)+'/printed',{method:'POST',body:'{}'})}catch(_){}
   const [doc,qr,bar]=await Promise.all([
     api('/api/shipments/'+encodeURIComponent(awb)+'/documents'),
     codeSvg(awb,'qr'),
     codeSvg(awb,'barcode')
   ]);
   const s=doc.shipment||shipments.find(x=>x.awb===awb)||{awb};
   const qrUrl='data:image/svg+xml;base64,'+btoa(unescape(encodeURIComponent(qr)));
   const barUrl='data:image/svg+xml;base64,'+btoa(unescape(encodeURIComponent(bar)));
   const trackingUrl=s.tracking_url||doc.tracking_url||(location.origin+'/#track='+encodeURIComponent(awb));
   const pieces=Number(s.pieces||1);
   const packageType=s.package_type||'Parcel';
   const description=s.package_description||'—';
   const payment=[s.payment_method||'',s.payment_status||''].filter(Boolean).join(' · ');
   const route=(s.origin||'')+' → '+(s.destination||'');
   const createdAt=s.created_at||new Date().toISOString();

   const html='<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>'+
   '@page{size:58mm auto;margin:0}html,body{margin:0;width:58mm;background:#fff;color:#111}body{font-family:Arial,"Noto Sans Arabic",sans-serif}.r{width:58mm;padding:2.2mm 2.5mm 3mm;box-sizing:border-box;text-align:center}.logo{width:17mm;height:17mm;object-fit:contain}.brand{font-weight:900;font-size:11px;margin:.5mm 0}.brand-ar{font-weight:700;font-size:9px}.rule{border-top:1px dashed #555;margin:1.8mm 0}.track-label{font-size:8px;font-weight:700}.awb{font:bold 14px monospace;letter-spacing:.4px;margin:1mm 0}.bar{width:50mm;height:11mm;object-fit:contain}.section{font-size:8px;text-align:left}.row{display:grid;grid-template-columns:20mm 1fr;gap:1mm;margin:1mm 0;align-items:start}.row span{font-weight:700}.row b{font-weight:700;text-align:right;word-break:break-word}.parcel{width:100%;border-collapse:collapse;font-size:7.5px;margin-top:1mm}.parcel th,.parcel td{border:1px solid #444;padding:1.2mm .8mm;text-align:center}.parcel th{font-weight:900}.qr{width:25mm;height:25mm;margin-top:1.5mm}.foot{font-size:7px;line-height:1.45}.no-print{margin:3mm}@media print{.no-print{display:none}}'+
   '</style></head><body><div class="no-print"><button onclick="print()">PRINT</button></div><main class="r">'+
   '<img class="logo" src="/ghazala-logo.png?v=2"><div class="brand">GHAZALA TRANSPORT</div><div class="brand-ar">غزالا ترانسبورت</div>'+
   '<div class="rule"></div><div class="track-label">TRACKING / رقم الشحنة والتتبع</div><div class="awb">'+esc(awb)+'</div>'+
   '<img class="bar" src="'+barUrl+'"><div class="rule"></div>'+
   '<section class="section">'+
   '<div class="row"><span>From / من</span><b>'+esc(s.origin||'')+'</b></div>'+
   '<div class="row"><span>To / إلى</span><b>'+esc(s.destination||'')+'</b></div>'+
   '<div class="row"><span>Date / التاريخ</span><b>'+esc(new Date(createdAt).toLocaleString('en-GB'))+'</b></div>'+
   '<div class="row"><span>Pieces / الطرود</span><b>'+esc(pieces)+'</b></div>'+
   '<div class="row"><span>Payment / الدفع</span><b>'+esc(payment||'—')+'</b></div>'+
   '</section><div class="rule"></div><section class="section">'+
   '<div class="row"><span>Sender / المرسل</span><b>'+esc(s.sender_name||'')+'</b></div>'+
   '<div class="row"><span>Sender Mobile</span><b>'+esc(saudiPhone(s.sender_phone||''))+'</b></div>'+
   '<div class="row"><span>Recipient / المستلم</span><b>'+esc(s.recipient||'')+'</b></div>'+
   '<div class="row"><span>Receiver Mobile</span><b>'+esc(saudiPhone(s.phone||''))+'</b></div>'+
   '</section><table class="parcel"><thead><tr><th>Qty / العدد</th><th>Shipment details / بيان الشحنة</th></tr></thead><tbody>'+
   '<tr><td>'+esc(pieces)+'</td><td>'+esc(packageType)+'</td></tr>'+
   '<tr><td colspan="2">'+esc(description)+'</td></tr>'+
   '</tbody></table><div class="rule"></div><img class="qr" src="'+qrUrl+'"><div class="foot">Scan QR to track shipment<br>امسح QR لتتبع الشحنة</div>'+
   '</main><script>setTimeout(()=>window.print(),350)<\/script></body></html>';

   const bridge=window.GhazalaPOSPrinter||window.AndroidPrinter||window.Android;
   if(bridge&&typeof bridge.printReceipt==='function'){
     const d=new Date(createdAt);
     const receiptData={
       awb,
       sender:s.sender_name||'',
       senderMobile:saudiPhone(s.sender_phone||''),
       recipient:s.recipient||'',
       recipientMobile:saudiPhone(s.phone||''),
       origin:s.origin||'',
       destination:s.destination||'',
       route,
       payment:payment||'—',
       paymentMethod:s.payment_method||'',
       paymentStatus:s.payment_status||'',
       pieces,
       weight:Number(s.weight||0),
       packageType,
       description,
       routeCode:s.recipient_branch||'',
       date:d.toLocaleDateString('en-GB'),
       time:d.toLocaleTimeString('en-US',{hour:'2-digit',minute:'2-digit'}),
       branch:userBranch(me),
       trackingUrl
     };
     const nativeResult=String(await Promise.resolve(bridge.printReceipt(JSON.stringify(receiptData))));
     if(nativeResult!=='OK')throw new Error('SUNMI '+nativeResult);
     toast(t('sentPrinter'));
     return;
   }
   if(bridge&&typeof bridge.printHtml==='function'){await Promise.resolve(bridge.printHtml(html,58));toast(t('sentPrinter'));return}
   const frame=document.createElement('iframe');frame.className='print-frame';document.body.appendChild(frame);frame.srcdoc=html;
   setTimeout(()=>{try{frame.contentWindow.focus();frame.contentWindow.print()}catch(_){window.open('/api/shipments/'+encodeURIComponent(awb)+'/waybill/pdf','_blank')}setTimeout(()=>frame.remove(),2500)},500);
 }catch(err){toast(err.message)}
}
async function boot(){applyLanguage();try{await refresh();if(me&&canUsePos(me))render();else loginView()}catch(_){loginView()}}
function render(){if(!me||!canUsePos(me))return loginView();shell()}
boot();
})();