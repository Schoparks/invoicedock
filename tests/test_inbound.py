"""Signed domain receipts exercise the real app, parser and tenant boundaries."""
from email.message import EmailMessage
from datetime import datetime, timedelta, timezone
import base64
import hashlib
import hmac
import os
from pathlib import Path
import tempfile
import time
import unittest
from unittest.mock import patch

from fastapi import HTTPException
from fastapi.testclient import TestClient
from app import db, main, inbound


class InboundTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.data = Path(temporary.name)
        for module in (db, main):
            p = patch.object(module, 'DATA', self.data)
            p.start(); self.addCleanup(p.stop)
        p = patch.dict(os.environ, {'INVOICE_RECEIPT_DOMAIN':'example.test',
            'INVOICE_INBOUND_SECRET':'test-only-inbound-key-at-least-32-characters',
            'INVOICE_INBOUND_WORKER':'0', 'INVOICE_MAIL_WORKER':'0',
            'COOKIE_SECURE':'false', 'ALLOW_REGISTRATION':'true'})
        p.start(); self.addCleanup(p.stop)
        self.client = TestClient(main.app, headers={'X-Requested-With':'InvoiceDesk'})
        self.client.__enter__(); self.addCleanup(self.client.__exit__, None, None, None)
        self.other = TestClient(main.app, headers={'X-Requested-With':'InvoiceDesk'})
        self.addCleanup(self.other.close)
        for n, client in enumerate((self.client, self.other)):
            self.ok(client.post('/api/auth/register', json={'email':f'inbound{n}@example.test',
                'name':f'收票用户{n}', 'password':'only-test-password-123'}))
        self.service = TestClient(main.app)
        self.addCleanup(self.service.close)

    def ok(self, response, status=200):
        self.assertEqual(response.status_code, status, response.text)
        return response.json()

    def address(self, prefix='receipts', **scope):
        return self.ok(self.client.post('/api/receipt-addresses', json={
            'prefix':prefix, 'name':'测试收票地址', **scope}))

    def mail(self, *attachments):
        mail = EmailMessage()
        mail['From'] = 'fixture@example.test'
        mail['To'] = 'forged-destination@example.test'
        mail['Subject'] = '联调样例（非真实发票）'
        mail.set_content('附件用于验证发票自动识别。')
        for filename, data in attachments:
            mail.add_attachment(data, maintype='application', subtype='octet-stream', filename=filename)
        return mail.as_bytes()

    def signature(self, raw, recipient, stamp=None):
        stamp = str(stamp or int(time.time()))
        value = stamp+'\n'+recipient+'\n'+hashlib.sha256(raw).hexdigest()
        signature = hmac.new(os.environ['INVOICE_INBOUND_SECRET'].encode(), value.encode(), hashlib.sha256).hexdigest()
        return {'X-Invoice-Timestamp':stamp, 'X-Invoice-Recipient':recipient, 'X-Invoice-Signature':signature}

    def send(self, raw, recipient):
        return self.ok(self.service.post('/api/inbound/email', content=raw,
            headers=self.signature(raw, recipient)), 202)

    def xml(self, number):
        return f'<Invoice><InvoiceNumber>{number}</InvoiceNumber><SellerName>测试餐厅</SellerName><BuyerName>测试买方</BuyerName><InvoiceDate>2026-10-15</InvoiceDate><TotalTaxIncludedAmount>128.50</TotalTaxIncludedAmount></Invoice>'.encode()

    def test_envelope_routing_real_import_dedup_and_private_scope(self):
        address = self.address()
        raw = self.mail(('测试发票.xml', self.xml('INBOUND0001')))
        event = self.send(raw, address['address'])
        self.assertEqual(event['status'], 'queued')
        self.assertEqual(inbound.process_pending(), 1)
        invoices = self.ok(self.client.get('/api/state'))['invoices']
        self.assertEqual(len(invoices), 1)
        item = invoices[0]
        self.assertEqual((item['number'],item['amount_cents'],item['date']), ('INBOUND0001',12850,'2026-10-15'))
        self.assertFalse(item['verified'])
        self.assertEqual(self.client.get(item['file_url']).content, self.xml('INBOUND0001'))
        self.assertEqual(self.ok(self.other.get('/api/state'))['invoices'], [])
        self.assertTrue(self.send(raw,address['address'])['duplicate'])
        self.assertEqual(inbound.process_pending(), 0)
        records = self.ok(self.client.get(f"/api/receipt-addresses/{address['id']}/deliveries"))['deliveries']
        self.assertEqual((records[0]['status'],records[0]['results'][0]['status']), ('completed','imported'))
        self.assertTrue((self.data/'inbound'/f"{event['id']}.eml").exists())

    def test_original_email_with_inline_qr_is_private_and_expires_after_completion(self):
        from io import BytesIO
        from PIL import Image
        image = BytesIO()
        Image.new('RGB', (32, 32), 'black').save(image, format='PNG')
        mail = EmailMessage()
        mail['From'] = '开票平台 <issuer@example.test>'
        mail['To'] = 'header-only@example.test'
        mail['Subject'] = '<电子发票> 扫码查看'
        mail.set_content('请扫描二维码查看发票。')
        mail.add_alternative('<html><head><style>hidden css</style></head><body><p>请扫描二维码查看发票。</p><img src="cid:qr"><script>untrusted()</script><img alt="远程二维码" src="https://issuer.example.test/qr?code=fixture"><a href="javascript:alert(1)">不可执行</a></body></html>', subtype='html')
        mail.get_payload()[1].add_related(image.getvalue(), maintype='image', subtype='png', cid='<qr>')
        raw = mail.as_bytes()
        group = self.ok(self.client.post('/api/groups', json={'name':'邮件权限组'}))
        invite = self.ok(self.client.post('/api/groups/'+group['id']+'/invites'))['token']
        self.ok(self.other.post('/api/groups/join', json={'token':invite}))
        address = self.address(group_id=group['id'])
        event = self.send(raw, address['address'])
        inbound.process_pending()
        base = f"/api/receipt-addresses/{address['id']}/deliveries"
        url = base+'/'+event['id']+'/original'
        record = self.ok(self.client.get(base))['deliveries'][0]
        self.assertTrue(record['original_available'])
        self.assertNotIn('raw_path', record)
        data = self.ok(self.client.get(url))
        self.assertEqual(data['subject'], '<电子发票> 扫码查看')
        self.assertIn('请扫描二维码', data['body'])
        self.assertNotIn('untrusted()', data['body'])
        self.assertNotIn('hidden css', data['body'])
        self.assertNotIn('javascript:', data['body'])
        self.assertEqual(data['images'], [{'name':'邮件图片', 'src':'data:image/png;base64,'+base64.b64encode(image.getvalue()).decode()}])
        self.assertEqual(data['remote_images'], [{'name':'远程二维码','url':'https://issuer.example.test/qr?code=fixture'}])
        downloaded = self.client.get(url, params={'download':'true'})
        self.assertEqual(downloaded.content, raw)
        self.assertIn('attachment', downloaded.headers['content-disposition'])
        self.assertEqual(downloaded.headers['cache-control'], 'no-store')
        for client in (self.other, self.service):
            for query in ('', '?download=true'):
                self.assertEqual(client.get(url+query).status_code, 404 if client is self.other else 401)
        other_address = self.address('different')
        self.assertEqual(self.client.get(url.replace(address['id'],other_address['id'])).status_code,404)
        self.assertEqual(self.client.get(url.replace(event['id'],'missing')).status_code,404)
        with db.connection(write=True) as connection:
            connection.execute("UPDATE inbound_deliveries SET received_at='2020-01-01T00:00:00+00:00' WHERE id=?",(event['id'],))
        self.assertEqual(self.ok(self.client.get(base))['deliveries'],[])
        self.assertEqual(self.client.get(url).status_code,410)
        inbound.process_pending()
        self.assertFalse((self.data/'inbound'/f"{event['id']}.eml").exists())
        self.assertEqual(self.ok(self.client.get(base))['deliveries'],[])
        self.assertEqual(self.client.get(url).status_code,404)

    def test_failed_original_retained_within_30_days_and_old_cleaned_record_is_unavailable(self):
        address = self.address()
        raw = self.mail(('retry.xml', self.xml('ORIGINAL-FAILED')))
        inbound.configure_importer(lambda *args: (_ for _ in ()).throw(ValueError('测试失败')))
        event = self.send(raw,address['address'])
        inbound.process_pending()
        with db.connection(write=True) as connection:
            connection.execute('UPDATE inbound_deliveries SET received_at=? WHERE id=?',
                               ((datetime.now(timezone.utc)-timedelta(days=29)).isoformat(timespec='seconds'),event['id']))
        inbound.process_pending()
        url = f"/api/receipt-addresses/{address['id']}/deliveries/{event['id']}/original"
        self.assertEqual(self.client.get(url+'?download=true').content,raw)
        with db.connection(write=True) as connection:
            connection.execute("UPDATE inbound_deliveries SET status='completed',raw_path='' WHERE id=?",(event['id'],))
        self.assertEqual(self.client.get(url).status_code,410)

    def test_30_day_cleanup_removes_all_expired_mail_states_and_results_but_keeps_invoices(self):
        address = self.address()
        events = []
        for index in range(6):
            raw = self.mail() if index == 4 else self.mail((f'fixture-{index}.xml',self.xml(f'RETENTION-{index}')))
            events.append(self.send(raw,address['address']))
        inbound.process_pending()
        invoices = self.ok(self.client.get('/api/state'))['invoices']
        self.assertEqual(len(invoices),5)
        cutoff_time = datetime.now(timezone.utc).replace(microsecond=0)-timedelta(days=30)
        cutoff = cutoff_time.isoformat(timespec='seconds')
        inside_window = (cutoff_time+timedelta(seconds=1)).isoformat(timespec='seconds')
        with db.connection(write=True) as connection:
            for event,status in zip(events[:5],('completed','failed','queued','processing','completed')):
                connection.execute('UPDATE inbound_deliveries SET status=?,received_at=? WHERE id=?',
                                   (status,cutoff,event['id']))
            connection.execute("UPDATE inbound_deliveries SET raw_path='' WHERE id=?",(events[4]['id'],))
            connection.execute('UPDATE inbound_deliveries SET received_at=? WHERE id=?',(inside_window,events[5]['id']))
        inbound._raw_path(events[4]['id']).unlink()
        base = '/api/receipt-addresses/'+address['id']
        with patch.object(inbound,'_retention_cutoff',return_value=cutoff):
            rows = self.ok(self.client.get(base+'/deliveries'))['deliveries']
            self.assertEqual([row['id'] for row in rows],[events[5]['id']])
            self.assertTrue(rows[0]['original_available'])
            self.assertEqual(self.client.get(base+'/deliveries/'+events[0]['id']+'/original').status_code,410)
            self.assertEqual(self.client.post(base+'/retry',json={'delivery_id':events[1]['id']}).status_code,410)
            self.assertEqual(inbound.process_pending(),0)
            with db.connection() as connection:
                self.assertEqual([row['id'] for row in connection.execute('SELECT id FROM inbound_deliveries')],[events[5]['id']])
                self.assertEqual({row['delivery_id'] for row in connection.execute('SELECT delivery_id FROM inbound_results')},{events[5]['id']})
                self.assertEqual(connection.execute('PRAGMA foreign_key_check').fetchall(),[])
            for event in events[:5]:
                self.assertFalse(inbound._raw_path(event['id']).exists())
            self.assertTrue(inbound._raw_path(events[5]['id']).exists())
            self.assertEqual(self.client.get(base+'/deliveries/'+events[5]['id']+'/original').status_code,200)
        self.assertEqual({item['id'] for item in self.ok(self.client.get('/api/state'))['invoices']},{item['id'] for item in invoices})
        for item in invoices:
            self.assertEqual(self.client.get(item['file_url']).status_code,200)

    def test_expired_backlog_is_not_imported_while_cleanup_runs_in_batches(self):
        address = self.address()
        with db.connection(write=True) as connection:
            connection.executemany('INSERT INTO inbound_deliveries(id,address_id,raw_hash,raw_path,received_at,status) VALUES (?,?,?,?,?,?)',
                [(f'{index:032x}',address['id'],f'{index:064x}','','2020-01-01T00:00:00+00:00','queued') for index in range(51)])
        recent = self.send(self.mail(('recent.xml',self.xml('RECENT-AFTER-BACKLOG'))),address['address'])
        self.assertEqual(inbound.process_pending(limit=1),1)
        self.assertEqual([item['number'] for item in self.ok(self.client.get('/api/state'))['invoices']],['RECENT-AFTER-BACKLOG'])
        with db.connection() as connection:
            self.assertEqual(connection.execute("SELECT COUNT(*) FROM inbound_deliveries WHERE status='queued'").fetchone()[0],1)
        self.assertEqual(inbound.process_pending(),0)
        with db.connection() as connection:
            self.assertEqual([row['id'] for row in connection.execute('SELECT id FROM inbound_deliveries')],[recent['id']])

    def test_same_invoice_formats_keep_only_pdf_regardless_of_attachment_order(self):
        import pymupdf
        import zipfile
        from io import BytesIO
        address = self.address()
        for index, pdf_first in enumerate((True, False)):
            with self.subTest(pdf_first=pdf_first):
                number = '2661200000000000001' + str(index)
                xml = self.xml(number)
                with pymupdf.open() as document:
                    page = document.new_page()
                    page.insert_text((40,40), f'Invoice Number: {number}\nIssue Date: 2026-10-15\nGrand Total: 128.50')
                    pdf = document.tobytes()
                files = [('invoice.pdf', pdf), ('invoice.xml', xml)]
                if not pdf_first:
                    files.reverse()
                event = self.send(self.mail(*files), address['address'])
                inbound.process_pending()
                items = self.ok(self.client.get('/api/state'))['invoices']
                self.assertEqual(len(items), 1)
                item = items[0]
                self.assertEqual((item['number'], item['seller'], item['amount_cents']), (number, '测试餐厅', 12850))
                records = self.ok(self.client.get('/api/receipt-addresses/'+address['id']+'/deliveries'))['deliveries']
                record = next(r for r in records if r['id'] == event['id'])
                self.assertEqual([r['status'] for r in record['results']], ['imported', 'duplicate'])
                self.assertEqual({r['invoice_id'] for r in record['results']}, {item['id']})
                self.assertEqual(self.client.get(item['file_url']).content, pdf)
                self.assertEqual(list((self.data/'originals').iterdir()), [self.data/'originals'/f"{item['id']}.pdf"])
                self.assertEqual(main.persist_import(xml, 'resend.xml', item['owner_id'])['status'], 'duplicate')
                with patch('app.main.parse_invoice', side_effect=AssertionError('already stored')):
                    result = main.persist_import(pdf, 'renamed.pdf', item['owner_id'])
                self.assertEqual((result['status'], result['invoice']['id']), ('duplicate', item['id']))
                backup = self.client.get('/api/backup')
                self.assertEqual(backup.status_code, 200)
                with zipfile.ZipFile(BytesIO(backup.content)) as archive:
                    self.assertEqual([archive.read(n) for n in archive.namelist() if n.startswith('原件/')], [pdf])
                self.ok(self.client.delete('/api/invoices/'+item['id']))
                self.assertEqual(list((self.data/'originals').iterdir()), [])

    def test_format_merge_fills_blanks_but_preserves_verified_fields_and_owner_scope(self):
        owner = self.ok(self.client.get('/api/state'))['user']['id']
        other_owner = self.ok(self.other.get('/api/state'))['user']['id']
        number = '26612000000000000002'
        partial = f'<Invoice><InvoiceNumber>{number}</InvoiceNumber></Invoice>'.encode()
        original = main.persist_import(partial, 'partial.xml', owner)['invoice']
        complete = self.xml(number)
        merged = main.persist_import(complete, 'complete.xml', owner)
        self.assertEqual(merged['status'], 'duplicate')
        self.assertEqual((merged['invoice']['seller'], merged['invoice']['date'], merged['invoice']['amount_cents']), ('测试餐厅', '2026-10-15', 12850))
        self.assertFalse(merged['invoice']['verified'])
        self.ok(self.client.patch('/api/invoices/'+original['id'], json={'seller':'用户已核对商家', 'verified':True}))
        third = complete.replace(b'</Invoice>', b'<Extra>third</Extra></Invoice>')
        self.assertEqual(main.persist_import(third, 'third.xml', owner)['invoice']['seller'], '用户已核对商家')
        independent = main.persist_import(third, 'other.xml', other_owner)
        self.assertEqual(independent['status'], 'imported')
        self.assertNotEqual(independent['invoice']['id'], original['id'])
        distinct = main.persist_import(self.xml('26612000000000000003'), 'distinct.xml', owner)
        self.assertEqual(distinct['status'], 'imported')

    def test_signature_and_unknown_address_rejection(self):
        address = self.address()
        raw = self.mail(('test.xml',self.xml('INBOUND0002')))
        signed = self.signature(raw,address['address'])
        for body, headers in ((raw+b'tamper',signed), (raw,{**signed,'X-Invoice-Recipient':'other@example.test'}),
            (raw,self.signature(raw,address['address'],int(time.time())-600))):
            self.assertEqual(self.service.post('/api/inbound/email',content=body,headers=headers).status_code,401)
        self.assertEqual(self.service.post('/api/inbound/email',content=raw,
            headers=self.signature(raw,'missing@example.test')).status_code,404)
        self.assertEqual(self.service.get('/api/inbound/email').status_code,401)
        self.assertEqual(self.service.post('/api/inbound/email',content=raw).status_code,401)
        with db.connection() as connection:
            self.assertEqual(connection.execute('SELECT COUNT(*) FROM inbound_deliveries').fetchone()[0],0)

    def test_dissolve_pauses_receivers_and_delivers_already_queued_mail_to_owner(self):
        group = self.ok(self.client.post('/api/groups', json={'name':'收票团队'}))
        address = self.address('dissolving-team', group_id=group['id'])
        raw = self.mail(('queued.xml', self.xml('QUEUED-RETURN')))
        self.send(raw, address['address'])
        self.ok(self.client.delete('/api/groups/'+group['id']))
        returned = self.ok(self.client.get('/api/receipt-addresses'))['addresses'][0]
        self.assertIsNone(returned['group_id'])
        self.assertFalse(returned['enabled'])
        self.assertEqual(returned['owner_id'], address['owner_id'])
        self.assertEqual(self.other.get('/api/receipt-addresses').json()['addresses'], [])
        self.assertEqual(inbound.process_pending(), 1)
        invoices = self.ok(self.client.get('/api/state'))['invoices']
        self.assertEqual((invoices[0]['number'],invoices[0]['owner_id'],invoices[0]['shared_group_ids']), ('QUEUED-RETURN',address['owner_id'],[]))
        self.assertEqual(self.client.get(invoices[0]['file_url']).status_code, 200)
        records = self.ok(self.client.get(f"/api/receipt-addresses/{address['id']}/deliveries"))['deliveries']
        self.assertEqual(records[0]['status'], 'completed')
        self.assertEqual(self.service.post('/api/inbound/email', content=raw, headers=self.signature(raw,address['address'])).status_code, 404)

    def test_inflight_mail_import_after_departure_uses_personal_scope(self):
        group = self.ok(self.client.post('/api/groups', json={'name':'转让团队'}))
        owner = self.ok(self.client.get('/api/state'))['user']['id']
        next_owner = self.ok(self.other.get('/api/state'))['user']['id']
        invite = self.ok(self.client.post(f"/api/groups/{group['id']}/invites"))['token']
        self.ok(self.other.post('/api/groups/join', json={'token':invite}))
        self.ok(self.client.post(f"/api/groups/{group['id']}/transfer", json={'member_id':next_owner}))
        parse = main.parse_invoice
        def depart_during_parse(data, filename):
            self.ok(self.client.delete(f"/api/groups/{group['id']}/members/{owner}"))
            return parse(data, filename)
        with patch.object(main, 'parse_invoice', side_effect=depart_during_parse):
            item = main.persist_mail_import(self.xml('INFLIGHT-RETURN'), 'inflight.xml', owner, group['id'])['invoice']
        self.assertEqual((item['owner_id'],item['shared_group_ids']), (owner,[]))
        self.assertEqual(self.ok(self.other.get('/api/state', params={'group_id':group['id']}))['invoices'], [])
        self.assertEqual(self.other.get(item['file_url']).status_code, 403)
        with self.assertRaises(HTTPException) as caught:
            main.persist_import(self.xml('HTTP-REJECT'), 'manual.xml', owner, group['id'])
        self.assertEqual(caught.exception.status_code, 403)

    def test_group_permission_and_stopped_address_keeps_ownership(self):
        group = self.ok(self.client.post('/api/groups',json={'name':'收票组'}))
        token = self.ok(self.client.post(f"/api/groups/{group['id']}/invites"))['token']
        self.ok(self.other.post('/api/groups/join',json={'token':token}))
        address = self.address('team',group_id=group['id'])
        self.assertEqual(self.ok(self.other.get('/api/receipt-addresses'))['addresses'], [])
        self.assertEqual(self.other.patch('/api/receipt-addresses/'+address['id'],json={'enabled':False}).status_code,404)
        self.assertEqual(self.other.get('/api/receipt-addresses/'+address['id']+'/deliveries').status_code,404)
        raw = self.mail(('group.xml',self.xml('INBOUND0003')))
        self.send(raw,address['address']); inbound.process_pending()
        team = self.ok(self.other.get('/api/state',params={'group_id':group['id']}))
        item, = team['invoices']
        self.assertTrue(item['can_review'])
        self.assertFalse(item['can_edit'])
        self.assertEqual(team['summary']['pending_review'], 1)
        reviewed = self.ok(self.other.patch('/api/invoices/'+item['id'], json={
            'seller':'核对后的商家', 'amount_cents':12800, 'category':'餐饮', 'verified':True, 'if_unverified':True}))
        self.assertFalse(reviewed['can_review'])
        self.assertEqual(reviewed['shared_group_ids'], [])
        personal = self.ok(self.client.get('/api/state'))
        saved, = personal['invoices']
        self.assertEqual((saved['owner_id'], saved['shared_group_ids']), (address['owner_id'], [group['id']]))
        self.assertEqual((saved['seller'], saved['amount_cents'], saved['category'], saved['verified']),
                         ('核对后的商家', 12800, '餐饮', True))
        self.assertEqual(personal['summary']['pending_review'], 0)
        self.assertEqual(self.other.get('/api/receipt-addresses/'+address['id']+'/deliveries').status_code,404)
        self.ok(self.client.patch('/api/receipt-addresses/'+address['id'],json={'enabled':False}))
        self.assertEqual(self.service.post('/api/inbound/email',content=raw,
            headers=self.signature(raw,address['address'])).status_code,404)
        self.assertEqual(self.other.post('/api/receipt-addresses',json={'prefix':'team','name':'抢占'}).status_code,409)

    def test_failed_attachment_retry_and_empty_mail_record(self):
        address = self.address()
        raw = self.mail(('good.xml',self.xml('INBOUND0004')),('retry.xml',self.xml('INBOUND0005')))
        def importer(data, filename, owner_id, group_id):
            if filename == 'retry.xml': raise ValueError('测试暂时失败')
            return main.persist_import(data,filename,owner_id,group_id)
        inbound.configure_importer(importer)
        event = self.send(raw,address['address']); inbound.process_pending()
        self.assertEqual(len(self.ok(self.client.get('/api/state'))['invoices']),1)
        inbound.configure_importer(main.persist_import)
        self.ok(self.client.post('/api/receipt-addresses/'+address['id']+'/retry',json={'delivery_id':event['id']}))
        inbound.process_pending()
        self.assertEqual(len(self.ok(self.client.get('/api/state'))['invoices']),2)
        empty = self.send(self.mail(),address['address']); inbound.process_pending()
        records = self.ok(self.client.get('/api/receipt-addresses/'+address['id']+'/deliveries'))['deliveries']
        ignored = next(row for row in records if row['id']==empty['id'])
        self.assertEqual((ignored['status'],ignored['results'][0]['status']),('completed','ignored'))

    def test_pdf_text_and_scanned_pdf_are_automatically_recognized(self):
        import pymupdf
        address = self.address()
        files = []
        for number, scanned in (('26000000000000000011',False),('26000000000000000012',True)):
            doc = pymupdf.open(); page = doc.new_page(width=595,height=350)
            lines = ['联调样例（非真实发票）','发票号码：'+number,'开票日期：2026年10月15日',
                '销售方名称：测试餐厅','购买方名称：测试买方','价税合计（小写）：￥128.50']
            for index, line in enumerate(lines):
                page.insert_text((40,45+index*40),line,fontname='china-s',fontsize=16)
            if scanned:
                image=page.get_pixmap(dpi=200).tobytes('png')
                doc.close(); doc=pymupdf.open(); page=doc.new_page(width=595,height=350)
                page.insert_image(page.rect,stream=image)
            files.append((('scan' if scanned else 'text')+'.pdf',doc.tobytes())); doc.close()
        self.send(self.mail(*files),address['address']); inbound.process_pending()
        items=self.ok(self.client.get('/api/state'))['invoices']
        self.assertEqual(len(items),2)
        self.assertEqual({i['number'] for i in items},{'26000000000000000011','26000000000000000012'})
        for item in items:
            self.assertEqual((item['date'],item['amount_cents'],item['verified']),('2026-10-15',12850,False))
        self.assertTrue(any('OCR' in i['source'] for i in items))

    def test_member_address_privacy_edit_delete_and_frozen_queue(self):
        group = self.ok(self.client.post('/api/groups', json={'name':'归属组'}))
        token = self.ok(self.client.post(f"/api/groups/{group['id']}/invites"))['token']
        self.ok(self.other.post('/api/groups/join', json={'token':token}))
        address = self.ok(self.other.post('/api/receipt-addresses', json={'prefix':'member-owned','name':'组收票','group_id':group['id']}))
        self.assertEqual(self.ok(self.client.get('/api/receipt-addresses'))['addresses'], [])
        base = '/api/receipt-addresses/'+address['id']
        for response in (self.client.patch(base,json={'name':'forbidden'}), self.client.delete(base), self.client.get(base+'/deliveries'), self.client.post(base+'/retry',json={'delivery_id':'unknown'})):
            self.assertEqual(response.status_code, 404, response.text)
        self.send(self.mail(('before.xml',self.xml('BEFORE-EDIT'))),address['address'])
        self.ok(self.other.patch(base, json={'name':'个人收票','group_id':None}))
        self.send(self.mail(('after.xml',self.xml('AFTER-EDIT'))),address['address'])
        self.ok(self.other.delete(base))
        self.assertEqual(self.ok(self.other.get('/api/receipt-addresses'))['addresses'], [])
        self.assertEqual(self.other.patch(base,json={'enabled':True}).status_code,404)
        self.assertEqual(self.other.post('/api/receipt-addresses',json={'prefix':'member-owned','name':'抢占'}).status_code,409)
        raw = self.mail(('deleted.xml',self.xml('DELETED')))
        self.assertEqual(self.service.post('/api/inbound/email',content=raw,headers=self.signature(raw,address['address'])).status_code,404)
        self.assertEqual(inbound.process_pending(),2)
        invoices = self.ok(self.other.get('/api/state'))['invoices']
        shares = {i['number']:i['shared_group_ids'] for i in invoices}
        self.assertEqual(shares, {'BEFORE-EDIT':[group['id']], 'AFTER-EDIT':[]})
        self.assertEqual([i['number'] for i in self.ok(self.client.get('/api/state',params={'unified':'true'}))['invoices']], ['BEFORE-EDIT'])

    def test_receipt_migration_preserves_old_queued_destination(self):
        group = self.ok(self.client.post('/api/groups',json={'name':'迁移组'}))
        address = self.address('migration',group_id=group['id'])
        self.send(self.mail(('queued.xml',self.xml('MIGRATE-QUEUED'))),address['address'])
        with db.connection(write=True) as connection:
            connection.execute('ALTER TABLE inbound_deliveries DROP COLUMN group_id')
            connection.execute('ALTER TABLE receipt_addresses DROP COLUMN deleted_at')
        inbound.initialize_inbound()
        self.ok(self.client.patch('/api/receipt-addresses/'+address['id'],json={'group_id':None}))
        inbound.process_pending()
        invoice = self.ok(self.client.get('/api/state'))['invoices'][0]
        self.assertEqual(invoice['shared_group_ids'], [group['id']])


if __name__ == '__main__': unittest.main()
