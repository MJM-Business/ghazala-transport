'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const app=fs.readFileSync(path.join(root,'static/app.js'),'utf8');
const pos=fs.readFileSync(path.join(root,'static/pos.js'),'utf8');
const section=(source,start,end)=>source.slice(source.indexOf(start),source.indexOf(end,source.indexOf(start)));
const esc=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const p=vm.createContext({esc,t:x=>x});
vm.runInContext(section(pos,'function posVerified(','const t=k=>'),p);
const record={awb:'GHZ-TEST',verification_state:'requested',verification_request:'Check <parcel>',verification_reply:'<reply>'};
assert.equal(p.posVerified(record),false);
assert.equal(p.posVerified({...record,verification_state:'approved'}),true);
assert.match(p.posVerificationMarkup(record),/data-verify-reply="GHZ-TEST"/);
assert.match(p.posVerificationMarkup(record),/Check &lt;parcel&gt;/);
assert.doesNotMatch(p.posVerificationMarkup(record),/<parcel>/);
assert.doesNotMatch(p.posVerificationMarkup({...record,verification_state:'approved'}),/data-verify-reply/);
assert.doesNotMatch(pos,/data-edit-shipment|function editShipment\(|\/records\/'\+encodeURIComponent\(awb\)\+'\/edit|data-delete-shipment/);
assert.match(pos,/const awaiting=pending.filter\(s=>!posVerified\(s\)\)/);
assert.match(pos,/const approved=pending.filter\(s=>posVerified\(s\)\)/);
assert.match(pos,/\/api\/pos\/dispatch-verification/);
assert.match(pos,/for\(const s of approved\)/);
assert.match(p.posVerificationMarkup({...record,verification_dispatch_requested_at:'2026-12-28'}),/reviewRequested/);
assert.doesNotMatch(p.posVerificationMarkup({...record,verification_state:'approved',verification_dispatch_requested_at:'2026-12-28'}),/reviewRequested/);
const ops=fs.readFileSync(path.join(root,'static/ops.js'),'utf8');
assert.match(ops,/n\?\.type==='pos_dispatch_verification'\)return nt\('posDispatchVerification'\)/);
assert.match(ops,/item\?\.type==='pos_dispatch_verification'&&shipment\?\.can_verify_pos_shipment/);
assert.match(pos,/posVerified\(s\)\?'<button class="btn orange" data-dispatch/);
assert.match(pos,/\/api\/pos\/verification-summary/);
const a=vm.createContext({currentLang:'en',esc,user:{username:'manager'}});
vm.runInContext(section(app,'function verificationLabels(','async function shipmentVerificationModal('),a);
for(const lang of ['en','ar','ur','hi','bn']){
 a.currentLang=lang;
 assert.match(a.shipmentVerificationButton({awb:'GHZ-TEST',pos_verification_state:'confirmed',can_verify_pos_shipment:true}),/data-verify-shipment="GHZ-TEST"/);
 assert.doesNotMatch(a.shipmentVerificationButton({awb:'GHZ-TEST',pos_verification_state:'confirmed',can_verify_pos_shipment:false}),/data-verify-shipment/);
}
a.user={username:'pos.jeddah'};
assert.equal(a.shipmentVerificationButton({awb:'GHZ-TEST',pos_verification_state:'confirmed',can_verify_pos_shipment:true}),'');
console.log('POS edit/delete removal, verified-only dispatch, reply visibility, escaped messages, and admin verification labels passed.');

// Execute the actual Dispatch All click handler, not just its markup.
async function runDispatchAll(rows,{confirmAction=true,failRequest=false}={}){
 const calls=[],toasts=[];
 const button={disabled:false,isConnected:true,textContent:'Dispatch All'};
 const context=vm.createContext({
  rows,$:()=>button,t:x=>x,todayKey:()=> 'today',recordDateKey:s=>s.date,
  isDispatchedStatus:s=>!!s.dispatched_at,posVerified:p.posVerified,
  confirm:()=>confirmAction,toast:message=>toasts.push(message),posView:'records',
  refresh:async()=>{},recordsPanel:async()=>{},
  api:async(url,options)=>{
   calls.push({url,data:JSON.parse(options.body)});
   if(failRequest)throw new Error('connection failed');
   return {requested:1,already_requested:0,skipped:0};
  }
 });
 vm.runInContext(section(pos,'   const dispatchAllBtn=','   const syncLatest='),context);
 await button.onclick();
 return {calls,toasts,disabled:button.disabled};
}
(async()=>{
 const rows=[
  {awb:'GHZ-PENDING',date:'today',verification_state:'pending'},
  {awb:'GHZ-APPROVED',date:'today',verification_state:'approved'},
  {awb:'GHZ-DISPATCHED',date:'today',verification_state:'approved',dispatched_at:'now'},
  {awb:'GHZ-OLD',date:'yesterday',verification_state:'pending'}
 ];
 const mixed=await runDispatchAll(rows);
 assert.deepEqual(mixed.calls,[
  {url:'/api/pos/dispatch-verification',data:{awbs:['GHZ-PENDING']}},
  {url:'/api/pos/records/GHZ-APPROVED/dispatch',data:{}}
 ]);
 assert.match(mixed.toasts[0],/reviewSent: 1.*dispatchAllDone: 1/);
 assert.equal(mixed.disabled,false);
 const pending=await runDispatchAll([rows[0]]);
 assert.equal(pending.calls.length,1);
 assert.equal(pending.calls[0].url,'/api/pos/dispatch-verification');
 const cancelled=await runDispatchAll(rows,{confirmAction:false});
 assert.equal(cancelled.calls.length,0);
 const failed=await runDispatchAll(rows,{failRequest:true});
 assert.equal(failed.calls.length,1);
 assert.equal(failed.disabled,false);
 assert.equal(failed.toasts[0],'connection failed');
 console.log('Dispatch All sends review-only notifications for unapproved shipments and dispatches approved shipments only.');
})().catch(err=>{console.error(err);process.exitCode=1});
