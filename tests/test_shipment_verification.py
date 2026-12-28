"""HTTP tests using only a temporary, newly initialized Ghazala database."""
from contextlib import closing
from pathlib import Path
import http.client
import json
import os
import sqlite3
import sys
import tempfile
import threading
import unittest
from unittest.mock import patch

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import server
import shipment_verification as verification

class Client:
    def __init__(self,port):
        self.port=port; self.cookie=''
    def call(self,method,path,data=None):
        with closing(http.client.HTTPConnection('127.0.0.1',self.port,timeout=12)) as conn:
            headers={'Content-Type':'application/json','Cookie':self.cookie}
            conn.request(method,path,None if data is None else json.dumps(data),headers)
            r=conn.getresponse()
            if r.getheader('Set-Cookie'):self.cookie=r.getheader('Set-Cookie').split(';')[0]
            return r.status,json.loads(r.read())

class VerificationTests(unittest.TestCase):
    def test_admin_pos_verification_and_access(self):
        with tempfile.TemporaryDirectory() as folder, patch.object(server,'DB',Path(folder)/'fresh.sqlite3'), patch.dict(os.environ,{'APP_ENV':'development','TWILIO_ACCOUNT_SID':'','TWILIO_AUTH_TOKEN':'','TWILIO_FROM_NUMBER':''}):
            server.init_db()
            httpd=server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
            worker=threading.Thread(target=httpd.serve_forever,daemon=True);worker.start()
            def login(username,password):
                client=Client(httpd.server_address[1])
                status,result=client.call('POST','/api/login',{'username':username,'password':password})
                self.assertEqual(status,200,result)
                return client
            def check(client,method,path,data=None,expected=200):
                status,result=client.call(method,path,data);self.assertEqual(status,expected,result);return result
            try:
                admin=login('admin@ghazala.sa','Admin123!')
                pos=login('pos.jeddah','POSJeddah2026!')
                jazan=login('pos.jazan','POSJazan2026!')
                branch=login('jazan.manager@ghazala.sa','GhazalaJazan2026!')
                shipment=check(pos,'POST','/api/shipments',{'sender_name':'Test sender','sender_phone':'0500000001','recipient':'Test receiver','phone':'0500000002','origin':'جدة','destination':'جازان','eta':'Tomorrow','pieces':1,'weight':2,'payment_method':'cod','cod':100,'shipment_price':50,'package_description':'Test parcel'},201)
                awb=shipment['awb']; path='/api/shipments/'+awb; ppath='/api/pos/records/'+awb; vpath=path+'/verification'
                self.assertEqual(check(pos,'GET','/api/pos/records')[0]['verification_state'],'pending')
                review='/api/pos/dispatch-verification'
                kind=verification.DISPATCH_REVIEW_NOTIFICATION
                def review_alerts(client):
                    return [n for n in check(client,'GET','/api/notifications') if n['type']==kind]
                admin_unread=check(admin,'GET','/api/notifications/summary')['unread_count']
                branch_unread=check(branch,'GET','/api/notifications/summary')['unread_count']
                check(admin,'POST',review,{'awbs':[awb]},403)
                check(jazan,'POST',review,{'awbs':[awb]},403)
                check(pos,'POST',review,{'awbs':[awb,'UNKNOWN']},403)
                self.assertEqual(review_alerts(admin),[])
                check(pos,'POST',review,{'awbs':[awb],'branch_id':999},400)
                self.assertEqual(check(pos,'POST',review,{'awbs':[awb,awb]}),{'requested':1,'already_requested':0,'skipped':0})
                r=check(pos,'GET','/api/pos/records')[0]
                self.assertEqual(r['verification_state'],'pending')
                self.assertEqual(r['verification_version'],0)
                self.assertTrue(r['verification_dispatch_requested_at'])
                self.assertEqual(server.transitions.canonical(r['status']),'created')
                alerts=review_alerts(admin)
                self.assertEqual([n['awb'] for n in alerts],[awb])
                notice=alerts[0]
                self.assertFalse(notice['is_read'])
                self.assertEqual(check(admin,'GET','/api/notifications/summary')['unread_count'],admin_unread+1)
                self.assertEqual(check(branch,'GET','/api/notifications/summary')['unread_count'],branch_unread)
                self.assertEqual(review_alerts(branch),[])  # destination manager cannot see origin-admin alerts
                self.assertEqual(review_alerts(pos),[])
                self.assertFalse(any(n['id']==notice['id'] for n in check(branch,'GET','/api/notification-center')['notifications']))
                self.assertTrue(any(n['id']==notice['id'] for n in check(admin,'GET','/api/notification-center')['notifications']))
                check(branch,'POST','/api/notifications/'+notice['id']+'/read',{},404)
                check(branch,'POST','/api/notifications/read-all',{})
                check(admin,'POST','/api/notifications/'+notice['id']+'/read',{})
                self.assertTrue(review_alerts(admin)[0]['is_read'])
                self.assertEqual(check(pos,'POST',review,{'awbs':[awb]}),{'requested':0,'already_requested':1,'skipped':0})
                self.assertTrue(review_alerts(admin)[0]['is_read'])

                check(pos,'POST',ppath+'/edit',{'recipient':'forbidden'},403)
                check(pos,'PATCH',path+'/details',{'recipient':'forbidden'},403)
                check(pos,'DELETE',path,{'password':'POSJeddah2026!'},403)
                check(pos,'POST',ppath+'/dispatch',{},409)
                check(admin,'PATCH',path,{'status':'dispatched'},409)
                check(admin,'PATCH',path,{'status':'in_transit'},409)
                check(branch,'PATCH',path+'/details',{'recipient':'Jazan correction'})
                check(branch,'POST',vpath,{'action':'request','version':1,'message':'wrong origin'},403)
                v=check(admin,'GET',vpath);self.assertEqual(v['verification_state'],'pending')
                self.assertIsNone(v['verification_dispatch_requested_at'])
                self.assertEqual(check(pos,'POST',review,{'awbs':[awb]})['requested'],1)
                self.assertFalse(review_alerts(admin)[0]['is_read'])

                check(admin,'POST',vpath,{'action':'approve','version':v['verification_version']},409)
                check(pos,'POST',vpath,{'action':'request','version':0,'message':'bad'},403)
                check(jazan,'POST',ppath+'/verification',{'action':'confirm','version':0},403)
                v=check(admin,'POST',vpath,{'action':'request','version':v['verification_version'],'message':'Please verify contents and pieces.'})
                self.assertEqual(v['verification_state'],'requested')
                self.assertEqual(check(pos,'GET','/api/pos/verification-summary')['pending'],1)
                self.assertEqual(check(jazan,'GET','/api/pos/verification-summary')['pending'],0)
                self.assertEqual(check(pos,'GET','/api/pos/records')[0]['verification_request'],'Please verify contents and pieces.')
                self.assertFalse(any(r['awb']==awb for r in check(jazan,'GET','/api/pos/records')))
                check(pos,'POST',ppath+'/verification',{'action':'issue','version':v['verification_version']},400)
                v=check(pos,'POST',ppath+'/verification',{'action':'issue','version':v['verification_version'],'message':'Pieces should be two.'})
                check(admin,'POST',vpath,{'action':'approve','version':v['verification_version']},409)
                check(admin,'PATCH',path+'/details',{'pieces':2})
                v=check(admin,'GET',vpath);self.assertEqual(v['verification_state'],'pending')
                v=check(admin,'POST',vpath,{'action':'request','version':v['verification_version'],'message':'Confirm corrected parcel.'})
                check(pos,'POST',ppath+'/verification',{'action':'confirm','version':0},409)
                v=check(pos,'POST',ppath+'/verification',{'action':'confirm','version':v['verification_version'],'message':'Confirmed two pieces.'})
                check(pos,'POST',ppath+'/dispatch',{},409)
                v=check(admin,'POST',vpath,{'action':'approve','version':v['verification_version']})
                self.assertEqual(v['verification_state'],'approved')
                check(admin,'PATCH',path+'/details',{'package_description':'Changed after approval'})
                v=check(admin,'GET',vpath);self.assertEqual(v['verification_state'],'pending')
                check(pos,'POST',ppath+'/dispatch',{},409)
                v=check(admin,'POST',vpath,{'action':'request','version':v['verification_version'],'message':'Recheck parcel.'})
                v=check(pos,'POST',ppath+'/verification',{'action':'confirm','version':v['verification_version']})
                v=check(admin,'POST',vpath,{'action':'approve','version':v['verification_version']})
                self.assertEqual(check(admin,'GET',path)['pos_verification_state'],'approved')
                self.assertEqual(check(pos,'POST',review,{'awbs':[awb]})['skipped'],1)

                check(pos,'POST',ppath+'/dispatch',{})
                # The Jazan manager can verify its own branch's POS shipment.
                jaz_ship=check(jazan,'POST','/api/shipments',{'sender_name':'Jazan sender','sender_phone':'0500000001','recipient':'Jeddah receiver','phone':'0500000002','origin':'جازان','destination':'جدة','eta':'Tomorrow','pieces':1,'weight':2,'payment_method':'cod','cod':50,'shipment_price':25,'package_description':'Test parcel'},201)
                jaz_path='/api/shipments/'+jaz_ship['awb']+'/verification'
                jaz_awb=jaz_ship['awb']
                another=check(jazan,'POST','/api/shipments',{'sender_name':'Jazan sender 2','sender_phone':'0500000001','recipient':'Jeddah receiver','phone':'0500000002','origin':'جازان','destination':'جدة','eta':'Tomorrow','pieces':1,'weight':2,'payment_method':'cod','cod':50,'shipment_price':25,'package_description':'Second test parcel'},201)['awb']
                self.assertEqual(check(jazan,'POST',review,{'awbs':[jaz_awb,another]}),{'requested':2,'already_requested':0,'skipped':0})
                self.assertEqual({n['awb'] for n in review_alerts(branch)},{jaz_awb,another})
                self.assertEqual({n['awb'] for n in review_alerts(admin)},{awb,jaz_awb,another})
                self.assertEqual(check(jazan,'POST',review,{'awbs':[jaz_awb,another]})['already_requested'],2)
                check(jazan,'POST','/api/pos/records/'+jaz_awb+'/dispatch',{},409)
                for n in review_alerts(branch):
                    check(branch,'POST','/api/notifications/'+n['id']+'/read',{})
                self.assertTrue(all(n['is_read'] for n in review_alerts(branch)))
                self.assertTrue(all(not n['is_read'] for n in review_alerts(admin) if n['awb'] in (jaz_awb,another)))

                check(branch,'POST',jaz_path,{'action':'request','version':0,'message':'Check pieces.'})
                check(admin,'POST',vpath,{'action':'request','version':v['verification_version'],'message':'Too late'},409)
                check(pos,'POST',ppath+'/dispatch',{})
                with closing(server.connect()) as c:
                    self.assertGreaterEqual(c.execute("SELECT COUNT(*) FROM audit_events WHERE action LIKE 'shipment.verification.%'").fetchone()[0],8)
            finally:
                httpd.shutdown();httpd.server_close();worker.join(5)

    def test_migration_preserves_existing_dispatched_records(self):
        with closing(sqlite3.connect(':memory:')) as c:
            c.row_factory=sqlite3.Row
            c.executescript("CREATE TABLE users(id INTEGER PRIMARY KEY); CREATE TABLE shipments(id INTEGER PRIMARY KEY,status TEXT); CREATE TABLE shipment_events(shipment_id INTEGER,status TEXT); CREATE TABLE pos_shipment_records(shipment_id INTEGER,dispatched_at TEXT); INSERT INTO shipments VALUES(1,'created'),(2,'dispatched'),(3,'delayed'); INSERT INTO pos_shipment_records VALUES(1,NULL),(2,NULL),(3,NULL); INSERT INTO shipment_events VALUES(3,'in_transit');")
            verification.migration31(c)
            self.assertEqual([r[0] for r in c.execute('SELECT verification_state FROM pos_shipment_records ORDER BY shipment_id')],['pending','legacy','legacy'])

if __name__=='__main__':unittest.main()
