'use strict';
/* Offline fixtures only: no HTTP requests, server starts, or database writes. */
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.resolve(__dirname,'..');
const ops=fs.readFileSync(path.join(root,'static','ops.js'),'utf8');
const app=fs.readFileSync(path.join(root,'static','app.js'),'utf8');
const section=(source,start,end)=>source.slice(source.indexOf(start),source.indexOf(end,source.indexOf(start)));
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function field(value=''){
  const classes=new Set();
  return {value,dataset:{},disabled:false,isConnected:true,innerHTML:'',textContent:'',
    classList:{add:value=>classes.add(value),remove:value=>classes.delete(value),contains:value=>classes.has(value)},
    click(){},dispatchEvent(){},getBoundingClientRect(){return {width:320,height:160,top:0,left:0}}};
}
function makeForm(){
  const names=['proofAwb','receiverName','receiverId','otp','podNote','podPhoto','podPhotoButton','podPhotoLabel','podPhotoButtonLabel','podSmsState','podLocationLabel','sendOtp','podGps','submitPod','clearSignature'];
  const fields=Object.fromEntries(names.map(name=>['#'+name,field()]));
  fields['#proofAwb'].value='GHZ-A';
  const photo=fields['#podPhoto'];photo.files=[];
  let photoValue='';
  Object.defineProperty(photo,'value',{get:()=>photoValue,set:value=>{photoValue=value;if(value==='')photo.files=[]}});
  const draws=[];
  const ctx={scale(){},beginPath(){},moveTo(){},lineTo(){},stroke(){},clearRect(){draws.push('clear')},drawImage(){draws.push('image')}};
  const canvas=field();canvas.getContext=()=>ctx;canvas.setPointerCapture=()=>{};canvas.toDataURL=()=>'data:image/png;base64,signature';
  fields['#signatureCanvas']=canvas;fields['.ops-recipient-card']=field();
  const controls=['receiverName','receiverId','otp','podNote','podPhoto','podPhotoButton','sendOtp','podGps','submitPod','clearSignature'].map(id=>fields['#'+id]);
  const form={dataset:{},isConnected:true,querySelector:selector=>fields[selector]||null,querySelectorAll:()=>controls};
  return {form,fields,canvas,draws};
}
const shipments=[
  {awb:'GHZ-A',recipient:'Recipient A',origin:'جدة',destination:'جازان',eta:'ETA A',status:'قيد التوصيل',driver_latitude:21,driver_longitude:39},
  {awb:'GHZ-B',recipient:'Recipient B',origin:'جازان',destination:'جدة',eta:'ETA B',status:'قيد التوصيل',driver_latitude:16,driver_longitude:42}
];
async function podTests(){
  const fixture=makeForm(),{form,fields,canvas}=fixture,requests=[],messages=[],images=[];
  let apiHandler=async()=>{throw Object.assign(new Error('No saved proof'),{status:404})};
  let photoHandler=async()=>'',gpsCallback;
  const context={shipments,hasPermission:()=>true,requirePermission:()=>true,window:{devicePixelRatio:1},Image:class{set src(value){this.value=value;images.push(this)}},
    $:(selector,scope)=>scope.querySelector(selector),$$:(selector,scope)=>[...scope.querySelectorAll(selector)],
    opsTr:value=>value,tr:value=>value,safe:value=>String(value||'').replace(/</g,'&lt;'),fmt:value=>String(value),localizeNow(){},
    gps:callback=>{gpsCallback=callback},toast:message=>messages.push(message),load:async()=>{},
    compressPhoto:file=>photoHandler(file),
    api:async(url,opts)=>{requests.push({url,opts});return apiHandler(url,opts)}};
  vm.createContext(context);
  vm.runInContext(section(ops,'  function bindPodForm(','  function bindOps('),context);
  context.bindPodForm(form);await tick();
  assert.equal(fields['#submitPod'].disabled,false);
  assert.equal(requests[0].url,'/api/shipments/GHZ-A/pod');
  fields['#otp'].value='111111';fields['#receiverId'].value='4321';fields['#podNote'].value='A note';
  fields['#podPhoto'].files=[{name:'A.jpg',size:100}];fields['#podPhoto'].value='A.jpg';fields['#podPhoto'].onchange();
  canvas.onpointerdown({pointerId:1,clientX:5,clientY:5});canvas.onpointermove({clientX:20,clientY:20});canvas.onpointerup();
  fields['#podGps'].onclick();gpsCallback('21.5','39.1');
  context.bindPodForm(form);
  assert.equal(form.podDraft.hasInk,true,'Rebinding the same form retains signature validity');
  assert.equal(fields['#otp'].value,'111111');
  fields['#proofAwb'].value='GHZ-B';fields['#proofAwb'].onchange();await tick();
  assert.equal(fields['#receiverName'].value,'Recipient B');
  assert.match(fields['.ops-recipient-card'].innerHTML,/Recipient B.*ETA B/);
  for(const selector of ['#otp','#receiverId','#podNote','#podPhoto'])assert.equal(fields[selector].value,'');
  assert.equal(fields['#podPhoto'].files.length,0);
  assert.equal(form.podDraft.hasInk,false);assert.equal(form.podDraft.location,null);
  assert.equal(fields['#podSmsState'].textContent,'');
  const count=requests.length;await form.onsubmit({preventDefault(){}});
  assert.equal(requests.length,count,'Unsigned proof does not send a request');

  fields['#proofAwb'].value='GHZ-A';fields['#proofAwb'].onchange();await tick();
  let resolveOtp;
  apiHandler=async(url,opts)=>{
    if(opts?.method==='POST'&&url.endsWith('/otp'))return new Promise(resolve=>{resolveOtp=resolve});
    throw Object.assign(new Error('No saved proof'),{status:404});
  };
  const otpPending=fields['#sendOtp'].onclick();fields['#podGps'].onclick();
  const staleGps=gpsCallback;
  fields['#proofAwb'].value='GHZ-B';fields['#proofAwb'].onchange();
  resolveOtp({delivery:'demo',demo_code:'999999'});staleGps('55','44');await otpPending;await tick();
  assert.equal(fields['#podSmsState'].textContent,'');
  assert.equal(form.podDraft.location,null,'Delayed GPS for A cannot attach to B');

  let resolveProof;
  apiHandler=async(url)=>url.includes('GHZ-A')?new Promise(resolve=>{resolveProof=resolve}):Promise.reject(Object.assign(new Error('No saved proof'),{status:404}));
  fields['#proofAwb'].value='GHZ-A';fields['#proofAwb'].onchange();
  fields['#proofAwb'].value='GHZ-B';fields['#proofAwb'].onchange();await tick();
  resolveProof({recipient_name:'Old A',signature_data:'data:A',note:'Stale A'});await tick();
  assert.equal(fields['#receiverName'].value,'Recipient B');
  assert.equal(fields['#podNote'].value,'');
  const saved={recipient_name:'Verified B',recipient_id_suffix:'1234',signature_data:'data:B',photo_data:'photo:B',note:'B only',latitude:16.8,longitude:42.5};
  apiHandler=async()=>saved;
  fields['#proofAwb'].onchange();await tick();
  assert.equal(fields['#receiverName'].value,'Verified B');assert.equal(fields['#podNote'].value,'B only');
  assert.equal(fields['#submitPod'].disabled,true);assert.equal(fields['#podPhotoButton'].disabled,true);
  assert.equal(fields['#proofAwb'].disabled,false);
  images.at(-1).onload();assert.equal(form.podDraft.hasInk,true);
  const beforeSavedSubmit=requests.length;await form.onsubmit({preventDefault(){}});
  assert.equal(requests.length,beforeSavedSubmit,'Saved proof stays read only');

  apiHandler=async()=>{throw Object.assign(new Error('No saved proof'),{status:404})};
  fields['#proofAwb'].value='GHZ-A';fields['#proofAwb'].onchange();await tick();
  assert.equal(fields['#receiverName'].value,'Recipient A');assert.equal(fields['#podNote'].value,'');
  assert.equal(fields['#submitPod'].disabled,false);assert.equal(form.podDraft.location,null);
  images.at(-1).onload();assert.equal(form.podDraft.hasInk,false,'A delayed saved signature cannot attach to a new AWB');
  canvas.onpointerdown({pointerId:2,clientX:5,clientY:5});canvas.onpointermove({clientX:30,clientY:20});canvas.onpointerup();
  fields['#otp'].value='222222';fields['#podPhoto'].files=[{name:'New A.jpg',size:100}];
  let resolvePhoto;photoHandler=()=>new Promise(resolve=>{resolvePhoto=resolve});
  apiHandler=async()=>({ok:true});
  const pendingSubmit=form.onsubmit({preventDefault(){}});
  assert.equal(fields['#proofAwb'].disabled,true);
  fields['#proofAwb'].value='GHZ-B';fields['#proofAwb'].onchange();
  assert.equal(fields['#proofAwb'].value,'GHZ-A','An in-flight submission remains pinned to A');
  await form.onsubmit({preventDefault(){}});
  resolvePhoto('photo:New A');await pendingSubmit;
  const writes=requests.filter(request=>request.opts?.method==='POST'&&request.url.endsWith('/pod'));
  assert.equal(writes.length,1,'Double submit causes one POD request');
  assert.equal(writes[0].url,'/api/shipments/GHZ-A/pod');
  const payload=JSON.parse(writes[0].opts.body);
  assert.equal(payload.photo_data,'photo:New A');assert.equal(payload.recipient_name,'Recipient A');
  assert.equal(payload.latitude,null);assert.equal(payload.longitude,null,'No driver-location fallback');
  context.hasPermission=()=>false;context.requirePermission=()=>false;
  apiHandler=async()=>{throw Object.assign(new Error('No saved proof'),{status:404})};
  fields['#proofAwb'].onchange();await tick();
  assert.equal(fields['#submitPod'].disabled,true,'Read-only POD permission cannot enable completion');
  assert.equal(fields['#sendOtp'].disabled,true);assert.equal(fields['#podPhotoButton'].disabled,true);
  assert.equal(fields['#proofAwb'].disabled,false,'Read-only users retain shipment selection');
  const readonlyCount=requests.length;await form.onsubmit({preventDefault(){}});
  assert.equal(requests.length,readonlyCount,'Read-only proof cannot submit a write request');
  return {requests:requests.length,podWrites:writes.length};
}
async function pdfTests(){
  const saves=[],requests=[],messages=[];
  let mode='valid';
  const headers={get:name=>name==='Content-Type'?(mode==='html'?'text/html':'application/pdf'):'attachment; filename="WB-GHZ-A.pdf"'};
  const context={
    fetch:async(url,opts)=>{requests.push({url,opts});return {ok:mode!=='error',headers,blob:async()=>new Blob([mode==='valid'?'%PDF-1.7':'<html>error</html>']),json:async()=>({error:'File unavailable'})}},
    Blob,document:{body:{appendChild(){}},createElement:()=>({click(){saves.push(this.download)},remove(){}})},
    URL:{createObjectURL:()=> 'blob:test',revokeObjectURL(){}},setTimeout(){},
    dt:value=>value,opsTr:value=>value,toast:message=>messages.push(message),console:{warn(){}}
  };
  vm.createContext(context);
  vm.runInContext(section(ops,'  function documentFilename(','  async function openServerPdf('),context);
  vm.runInContext(section(ops,'  async function triggerWaybillPdfDownload(','  async function triggerWaybillParentPrint('),context);
  await context.triggerWaybillPdfDownload('GHZ-A');
  assert.equal(requests[0].url,'/api/shipments/GHZ-A/waybill/pdf');
  assert.equal(requests[0].opts.credentials,'same-origin');
  assert.equal(saves[0],'WB-GHZ-A.pdf');
  for(const invalid of ['html','bad-pdf','error']){
    mode=invalid;await context.triggerWaybillPdfDownload('GHZ-A');
    assert.equal(saves.length,1,'Invalid response cannot be downloaded as a PDF');
  }
  assert.match(messages.at(-1),/File unavailable/);
  return {serverPdf:true,invalidResponsesRejected:3};
}
async function statusTests(){
  const fields={'#modalRoot':field(),'#newStatus':field('تم الاستلام'),'#saveStatus':field()};
  const opened=[],context={shipments,document:{querySelector:id=>fields[id],querySelectorAll:()=>[]},
    requirePermission:()=>true,window:{openDeliveryProof:awb=>opened.push(awb)},localize(){},phrase:value=>value,esc:String,
    closeModal(){fields['#modalRoot'].innerHTML=''},api:async()=>assert.fail('Delivered status must open POD'),toast(){},load:async()=>{}};
  vm.createContext(context);
  vm.runInContext(app.split('\n').find(line=>line.startsWith('function statusModal(')),context);
  context.statusModal('GHZ-B');await fields['#saveStatus'].onclick();
  assert.deepEqual(opened,['GHZ-B']);
}
function shipmentSenderTitleTests(){
  const record={awb:'GHZ-TITLE',sender_name:'Sender & Co',sender_phone:'111111',recipient:'Receiver Name',phone:'222222',origin:'Jeddah',destination:'Jazan',status:'created'};
  const context={currentLang:'en',esc:value=>String(value).replace(/&/g,'&amp;').replace(/</g,'&lt;'),phrase:value=>value,money:String,
    isDeliveredRecord:()=>false,badge:()=>'',ghazalaCityDisplay:value=>value,canReceiveAtCurrentBranch:()=>false,canUpdateAtCurrentBranch:()=>false,hasPermission:()=>false,shipmentOperationalLabel:value=>value||'',
    shipments:[record],filter:'الكل',query:'',user:null,accessRole:()=>context.user?.access_role};
  vm.createContext(context);
  vm.runInContext(section(app,'function shipmentSenderTitle(','function shipmentsPage('),context);
  vm.runInContext(app.split('\n').find(line=>line.startsWith('function filtered(')),context);
  vm.runInContext(section(app,'function shipmentCard(','function filtered('),context);
  assert.doesNotMatch(context.simpleShipmentCard(record),/data-delete-shipment/);
  context.user={access_role:'branch_manager',global_scope:false};
  assert.doesNotMatch(context.simpleShipmentCard(record),/data-delete-shipment/);
  context.user={access_role:'system_admin',global_scope:false};
  assert.doesNotMatch(context.simpleShipmentCard(record),/data-delete-shipment/);
  context.user={access_role:'system_admin',global_scope:true};
  assert.match(context.simpleShipmentCard(record),/data-delete-shipment="GHZ-TITLE"/);
  context.hasPermission=permission=>permission==='shipments.edit';
  assert.match(context.simpleShipmentCard(record),/data-change-shipment="GHZ-TITLE"/);
  const pending={...record,pos_verification_state:'pending',can_verify_pos_shipment:true};
  assert.match(context.simpleShipmentCard(pending),/Shipment Verification · Pending verification/);
  assert.match(context.simpleShipmentCard(pending),/data-verify-shipment/);
  context.user={access_role:'office_employee',username:'pos.jeddah',branches:[{id:1}]};
  assert.doesNotMatch(context.simpleShipmentCard(pending),/data-change-shipment|data-verify-shipment|data-delete-shipment/);
  const scoped={...record,origin_branch_id:1,destination_branch_id:2};
  for(const id of [1,2]){context.user={access_role:'branch_manager',branches:[{id}]};assert.match(context.simpleShipmentCard(scoped),/data-change-shipment/);}
  context.user={access_role:'branch_manager',branches:[{id:3}]};assert.doesNotMatch(context.simpleShipmentCard(scoped),/data-change-shipment/);
  context.user={access_role:'system_admin',global_scope:true};
  assert.doesNotMatch(context.simpleShipmentCard({...record,status:'delivered'}),/data-change-shipment/);
  const legacyCard=context.shipmentCard(record);
  assert.match(legacyCard,/data-delete-shipment="GHZ-TITLE"/);
  assert.match(legacyCard,/<span class="push ship-name">Sender &amp; Co<\/span>/);
  assert.match(legacyCard,/Receiver Name/);
  const card=context.simpleShipmentCard(record);
  assert.match(card,/<h3>Sender &amp; Co<\/h3>/);
  assert.match(card,/<small>111111<\/small>/);
  assert.doesNotMatch(card,/<h3>Receiver Name<\/h3>/);
  assert.match(context.simpleShipmentCard({...record,sender_name:'  ',sender_phone:''}),/<h3>—<\/h3>/);
  for(const term of ['Sender','111111','Receiver','222222']){
    context.query=term;assert.equal(context.filtered().length,1);
  }
  assert.ok(app.includes("shipmentDetailRow(ar?'اسم المستلم':'Recipient Name',s.recipient)"),'Recipient name remains in shipment details');
}

async function shipmentDeletionModalTests(){
  const record={awb:'GHZ/TEST',sender_name:'Test sender'};
  const input=field(),submit=field(),error=field();
  const form={elements:{password:input},querySelector:()=>submit};
  const root={innerHTML:'',querySelector:selector=>selector==='#deleteShipmentForm'?form:error};
  const calls=[],messages=[];
  let rejected=true,reloads=0,closed=0;
  const context={user:{access_role:'system_admin',global_scope:true},accessRole:()=>context.user?.access_role,
    currentLang:'en',shipments:[record],esc:String,document:{querySelector:()=>root},
    wireModal(){},closeModal(){closed++},load:async()=>{reloads++},toast:text=>messages.push(text),
    api:async (path,options)=>{calls.push([path,options]);if(rejected)throw Error('Incorrect password');return {ok:true};}};
  vm.createContext(context);
  vm.runInContext(section(app,'function shipmentSenderTitle(','function simpleShipmentCard('),context);
  context.deleteShipmentModal(record.awb);
  assert.match(root.innerHTML,/type="password"/);
  assert.match(root.innerHTML,/GHZ\/TEST/);
  input.value='incorrect';
  await form.onsubmit({preventDefault(){}});
  assert.match(error.textContent,/Incorrect password/);
  assert.equal(input.value,'');
  assert.equal(submit.disabled,false);
  assert.equal(reloads,0);
  rejected=false;
  input.value='test-password';
  await form.onsubmit({preventDefault(){}});
  assert.equal(calls[1][0],'/api/shipments/GHZ%2FTEST');
  assert.equal(calls[1][1].method,'DELETE');
  assert.equal(JSON.parse(calls[1][1].body).password,'test-password');
  assert.equal(reloads,1);
  assert.equal(closed,1);
  assert.equal(messages[0],'Shipment deleted');
}

async function shipmentChangeModalTests(){
  const record={awb:'GHZ/EDIT',status:'created',sender_name:'Old sender',sender_phone:'123',recipient:'Receiver',phone:'456',pieces:1};
  const elements=Object.fromEntries(['sender_name','sender_phone','sender_address','recipient','phone','recipient_address','pieces','package_description'].map(key=>[key,field(String(record[key]??''))]));
  const submit=field(),error=field(),form={elements,querySelector:()=>submit},root={innerHTML:'',querySelector:selector=>selector==='#changeShipmentForm'?form:error};
  let requests=[],reloads=0,closed=0,reject=true;
  const context={user:{access_role:'system_admin',global_scope:true},accessRole:()=>context.user.access_role,
    hasPermission:()=>true,currentLang:'en',shipments:[record],esc:String,document:{querySelector:()=>root},wireModal(){},
    closeModal(){closed++},load:async()=>{reloads++},toast(){},
    api:async(path,options)=>{requests.push([path,options]);if(reject)throw Error('Try again');return {ok:true};}};
  vm.createContext(context);
  vm.runInContext(section(app,'function shipmentSenderTitle(','function simpleShipmentCard('),context);
  context.changeShipmentModal(record.awb);
  assert.match(root.innerHTML,/Old sender/);
  assert.match(root.innerHTML,/Edit Shipment/);
  elements.sender_name.value='New sender';elements.pieces.value='2';
  await form.onsubmit({preventDefault(){}});
  assert.match(error.textContent,/Try again/);
  assert.equal(submit.disabled,false);
  assert.equal(reloads,0);
  reject=false;
  await form.onsubmit({preventDefault(){}});
  assert.equal(requests[1][0],'/api/shipments/GHZ%2FEDIT/details');
  assert.equal(requests[1][1].method,'PATCH');
  assert.deepEqual(JSON.parse(requests[1][1].body),{sender_name:'New sender',pieces:2});
  assert.equal(reloads,1);assert.equal(closed,1);
}
async function customerAppLaunchTests(){
  for(const pathname of ['/customer-app','/customer-app/','/']){
    const dedicated=pathname!=='/';
    const location={pathname,hash:''};
    const context={window:{location,scrollTo(){}},location,URLSearchParams,localStorage:{getItem:()=>null},
      sessionStorage:{getItem:()=>null,removeItem(){}},api:async()=>({user:null}),render(){},
      renderCustomerPortal(){},toast(){},staffPortalRequested:()=>false,customerLanguageBar:null};
    vm.createContext(context);
    vm.runInContext(section(app,'const icons=','let customerProfile=null;'),context);
    vm.runInContext("var customerProfile=null,customerShipments=[],customerNotifications=[],customerOffers=[],customerTrackingResult=null,customerCommercialProfile=null,customerInvoices=[],customerPayments=[],customerPickupRequests=[];",context);
    const start=app.indexOf('function customerTrackingAwbFromHash(){');
    const end=app.indexOf('\n}\n',app.indexOf('async function load(){'))+3;
    vm.runInContext(app.slice(start,end),context);
    vm.runInContext(section(app,'function customerGo(next){','function wireCustomerCommon(){'),context);
    vm.runInContext(section(app,'async function customerLogout(){','function bindShipmentButtons(){'),context);
    await context.load();
    assert.equal(vm.runInContext('customerMode',context),dedicated);
    assert.equal(vm.runInContext('customerPage',context),dedicated?'login':'entry');
    if(dedicated){
      context.customerGo('register');
      assert.equal(vm.runInContext('customerPage',context),'register');
      context.customerGo('entry');
      assert.equal(vm.runInContext('customerPage',context),'login');
      await context.customerLogout();
      assert.equal(vm.runInContext('customerPage',context),'login');
      assert.equal(vm.runInContext('customerMode',context),true);
      context.api=async()=>({user:{role:'customer'}});
      context.accessRole=()=> 'customer';
      context.customerRefresh=async()=>{};
      await context.load();
      assert.equal(vm.runInContext('customerPage',context),'home');
    }
  }
}
(async()=>{
  await customerAppLaunchTests();
  shipmentSenderTitleTests();
  await shipmentDeletionModalTests();
  await shipmentChangeModalTests();
  const localeContext={window:{}};vm.createContext(localeContext);
  for(const name of ['locales.js','ops-locales.js','landing-locales.js','workflow-locales.js'])vm.runInContext(fs.readFileSync(path.join(root,'static',name),'utf8'),localeContext);
  for(const key of ['مبالغ التحصيل المطلوبة','قيمة رسوم الشحن المسجلة (شاملة الضريبة)','إثبات التسليم محفوظ (للقراءة فقط)','Complete delivery through the POD screen with a valid OTP and signature.'])for(const language of ['ar','en','ur','hi'])assert.ok(localeContext.window.LOCALES[language].phrases[key]);
  const pod=await podTests(),pdf=await pdfTests();await statusTests();
  console.log(JSON.stringify({ok:true,offline:true,pod,pdf,status:'delivered opens correct POD',shipmentTitle:'sender',shipmentDeletion:'password and scope',shipmentChange:'role, branch and saved details',locales:4},null,2));
})().catch(error=>{console.error(error);process.exitCode=1});
