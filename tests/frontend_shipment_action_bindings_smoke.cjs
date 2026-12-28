'use strict';
// Exercise the actual initial render, filter rerender, and search replacement
// against a synthetic DOM. No production requests or browser data.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../static/app.js'),'utf8');
const section=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)));
const fixture={awb:'GHZ-TEST',sender_name:'Synthetic Sender',origin:'Jeddah',destination:'Jazan',status:'created',origin_branch_id:1,destination_branch_id:2,pos_verification_state:'pending',can_verify_pos_shipment:true};
const actions=['change-shipment','delete-shipment','verify-shipment','shipment-details','status'];
const keys=Object.fromEntries(actions.map(k=>[k,k.replace(/-([a-z])/g,(_,x)=>x.toUpperCase())]));
const calls=[];
const nodes=new Map(),buttons=new Map();
const element=()=>({hidden:false,textContent:'',innerHTML:'',dataset:{},classList:{remove(){},toggle(){}},focus(){},setSelectionRange(){}});
for(const sel of ['.sidebar','#mobileNav','#globalSearch','#logoutBtn','.notice','#passwordBtn','#sessionLabel','#sideNav','#sideLogoutBtn','#menuToggle','#sidebar','.topbar','.shipment-grid','#shipSearch'])nodes.set(sel,element());
function paint(html){
 for(const action of actions){
   const re=new RegExp('data-'+action+'="([^"]+)"','g');
   buttons.set('[data-'+action+']',Array.from(html.matchAll(re),match=>({dataset:{[keys[action]]:match[1]}})));
 }
}
const app=element();
Object.defineProperty(app,'innerHTML',{set:paint,get:()=>''});
Object.defineProperty(nodes.get('.shipment-grid'),'innerHTML',{set:paint,get:()=>''});
const filterButton={dataset:{filter:'created'}};
buttons.set('[data-filter]',[filterButton]);
const querySelector=sel=>nodes.get(sel)||null;
const querySelectorAll=sel=>buttons.get(sel)||[];
const c=vm.createContext({
 app,document:{body:element(),querySelector,querySelectorAll},window:{bindOps:()=>calls.push(['ops'])},
 user:{id:1,access_role:'system_admin',global_scope:true,username:'admin'},page:'shipments',query:'',filter:'الكل',
 customerMode:false,customerPortalRoot:null,customerMobileNav:null,currentLang:'en',GHZ_STAFF_PAGES:new Set(['shipments']),
 shipments:[fixture],accessRole:()=>c.user.access_role,canPage:()=>true,hasPermission:()=>true,canReceiveAtCurrentBranch:()=>false,
 canUpdateAtCurrentBranch:()=>true,isDeliveredRecord:()=>false,badge:()=>'',ghazalaCityDisplay:x=>x,phrase:x=>x,money:String,esc:String,
 filtered:()=>[fixture],applyLanguage(){},localize(){},layoutNav(){},applyPermissionControls(){},rememberStaffPage(){},sessionContext:()=>'',branchWorkspaceBanner:()=>'',syncPublicAuthButtons(){},
 landingPage:()=>'',home:()=>'',shipmentsPage:()=>c.simpleShipmentCard(fixture),trackingPage:()=>'',dispatchPage:()=>'',driversPage:()=>'',clientsPage:()=>'',pricingPage:()=>'',campaignsPage:()=>'',analyticsPage:()=>'',staffPage:()=>'',businessPage:()=>'',doLogout(){},doLogin(){},
});
vm.runInContext(section('function shipmentSenderTitle(','function shipmentsPage('),c);
vm.runInContext(section('function bindShipmentButtons(','function go('),c);
vm.runInContext(section('function render(){','function bindLandingInteractions('),c);
// Stub just the modal destinations: their real submit handlers are covered by
// frontend_baseline_smoke.cjs, the HTTP permission tests, and verification tests.
for(const [name,action] of [['changeShipmentModal','edit'],['deleteShipmentModal','delete'],['shipmentVerificationModal','verify'],['shipmentDetailsModal','details'],['statusModal','status']]){
 c[name]=awb=>calls.push([action,awb]);
}
function click(action,expected){
 const b=querySelectorAll('[data-'+action+']')[0];
 assert.ok(b,'Button exists: '+action);
 assert.equal(typeof b.onclick,'function','Button wired: '+action);
 b.onclick();
 assert.deepEqual(calls.at(-1),[expected,fixture.awb]);
}
function clickAll(){
 click('change-shipment','edit');click('delete-shipment','delete');click('verify-shipment','verify');click('shipment-details','details');click('status','status');
}
c.render();clickAll();
assert.equal(calls.filter(x=>x[0]==='ops').length,0,'Full render must not recursively bind Ops');
filterButton.onclick();clickAll();
const input=nodes.get('#shipSearch');input.value='Synthetic';input.selectionStart=9;input.oninput();clickAll();
assert.equal(calls.filter(x=>x[0]==='ops').length,1,'Search rebinds Ops exactly once');
c.user={id:2,access_role:'branch_manager',global_scope:false,username:'jazan.manager',branches:[{id:2}]};
c.render();
click('change-shipment','edit');
assert.equal(querySelectorAll('[data-delete-shipment]').length,0,'Branch manager has no permanent delete control');
console.log('Initial render, shipment filter and search bind Edit/Delete/Verification/Details/Status; branch manager edit works.');
