"""Loopback HTTP integration tests for the Wimo platform."""

import io
import json
import tempfile
import unittest
from http.client import HTTPConnection
from http.cookies import SimpleCookie
from pathlib import Path
from threading import Thread
from unittest.mock import patch

import server


PASSWORD = 'example-test-password'
TICKET = {
    'name': 'Example Customer',
    'email': 'customer@example.test',
    'subject': 'Order question',
    'message': 'When will my order arrive?',
}


class QuietHandler(server.Handler):
    def log_request(self, code='-', size='-'):
        pass


class PlatformTests(unittest.TestCase):
    def setUp(self):
        temp = self.enterContext(tempfile.TemporaryDirectory())
        self.enterContext(patch.multiple(
            server, DB=Path(temp) / 'test.sqlite3', ORIGIN='', GEMINI_KEY='', ADMIN_SLUG='', GOOGLE_VAULT=None,
        ))
        self.enterContext(patch.object(
            server.OUTBOUND_CLIENT, 'open', side_effect=AssertionError('External HTTP is disabled'),
        ))
        server.init()
        httpd = self.enterContext(server.ThreadingHTTPServer(('127.0.0.1', 0), QuietHandler))
        self.host, self.port = httpd.server_address
        self.origin = f'http://{self.host}:{self.port}'
        thread = Thread(target=httpd.serve_forever, kwargs={'poll_interval': 0.05})
        thread.start()
        self.addCleanup(thread.join)
        self.addCleanup(httpd.shutdown)

    def request(self, method, path, expected, *, data=None, cookie=None, headers=None):
        request_headers = {}
        body = None
        if data is not None:
            body = json.dumps(data).encode('utf-8')
            request_headers['Content-Type'] = 'application/json'
            if path != '/api/v1/tickets':
                request_headers.update({'X-Wimo-Request': '1', 'Origin': self.origin})
        if cookie is not None:
            request_headers['Cookie'] = cookie
        request_headers.update(headers or {})
        connection = HTTPConnection(self.host, self.port, timeout=5)
        try:
            connection.request(method, path, body=body, headers=request_headers)
            response = connection.getresponse()
            payload = response.read()
            self.assertEqual(response.status, expected, f'{method} {path}: {payload[:500]!r}')
            if response.headers.get_content_type() == 'application/json':
                payload = json.loads(payload)
            return payload, response.headers
        finally:
            connection.close()

    def session_cookie(self, headers):
        self.assertIn('Set-Cookie', headers)
        cookie = SimpleCookie(headers['Set-Cookie'])['wimo_session']
        self.assertTrue(cookie.value)
        self.assertTrue(cookie['httponly'])
        self.assertEqual(cookie['samesite'], 'Lax')
        return f'{cookie.key}={cookie.coded_value}'

    def register(self, account):
        _, headers = self.request('POST', '/api/register', 201, data={
            'email': f'{account}@example.test', 'password': PASSWORD,
            'name': account.title(), 'sector': 'retail',
        })
        return self.session_cookie(headers)

    def workspace(self, cookie):
        return self.request('GET', '/api/workspace', 200, cookie=cookie)[0]

    def settings(self, cookie, expected=200, **data):
        return self.request('PATCH', '/api/workspace', expected, data=data, cookie=cookie)[0]

    def tickets(self, cookie):
        return self.request('GET', '/api/tickets', 200, cookie=cookie)[0]['tickets']

    def rotate_key(self, cookie):
        return self.request('POST', '/api/keys/rotate', 200, data={}, cookie=cookie)[0]['key']

    def api_ticket(self, key, expected=201, *, subject='Integration question'):
        return self.request('POST', '/api/v1/tickets', expected, data={**TICKET, 'subject': subject},
                            headers={'Authorization': f'Bearer {key}'} if key is not None else {})[0]

    def test_registration_login_and_session_isolation(self):
        alice = self.register('alice')
        bob = self.register('bob')
        alice_workspace, bob_workspace = self.workspace(alice), self.workspace(bob)
        self.assertNotEqual(alice_workspace['slug'], bob_workspace['slug'])
        self.assertEqual(alice_workspace['login_email'], 'alice@example.test')
        self.assertEqual(bob_workspace['login_email'], 'bob@example.test')

        credentials = {'email': 'ALICE@EXAMPLE.TEST', 'password': PASSWORD}
        self.request('POST', '/api/register', 409, data={
            **credentials, 'name': 'Duplicate', 'sector': 'retail',
        })
        _, denied = self.request('POST', '/api/login', 401, data={**credentials, 'password': 'wrong'})
        self.assertNotIn('Set-Cookie', denied)
        _, headers = self.request('POST', '/api/login', 200, data=credentials, cookie=alice)
        new_alice = self.session_cookie(headers)
        self.assertNotEqual(new_alice, alice)
        self.request('GET', '/api/workspace', 401, cookie=alice)
        self.assertEqual(self.workspace(new_alice), alice_workspace)
        self.assertEqual(self.workspace(bob), bob_workspace)

        _, headers = self.request('POST', '/api/logout', 200, data={}, cookie=new_alice)
        self.assertEqual(SimpleCookie(headers['Set-Cookie'])['wimo_session']['max-age'], '0')
        self.request('GET', '/api/workspace', 401, cookie=new_alice)
        self.assertEqual(self.workspace(bob), bob_workspace)

    def test_settings_require_session_and_same_origin(self):
        alice = self.register('alice')
        bob = self.register('bob')
        alice_before, bob_before = self.workspace(alice), self.workspace(bob)
        self.request('GET', '/api/workspace', 401)
        self.request('GET', '/api/tickets', 401)
        self.request('POST', '/api/keys/rotate', 401, data={})
        self.settings(None, 401, enabled=True)
        for headers in ({'X-Wimo-Request': ''}, {'Origin': 'https://other.example.test'},
                        {'Sec-Fetch-Site': 'cross-site'}):
            with self.subTest(headers=headers):
                self.request('PATCH', '/api/workspace', 403, cookie=alice, data={'enabled': True},
                             headers=headers)
        self.assertEqual(self.workspace(alice), alice_before)
        changed = self.settings(alice, name='Alice Support', color='#123abc', enabled=True)['config']
        self.assertEqual(changed, {**alice_before['config'], 'name': 'Alice Support',
                                  'color': '#123abc', 'enabled': True})
        self.assertEqual(self.workspace(alice)['config'], changed)
        self.assertEqual(self.workspace(bob), bob_before)

    def test_publication_and_profile_expose_only_public_fields(self):
        alice = self.register('alice')
        bob = self.register('bob')
        page = f"/p/{self.workspace(alice)['slug']}"
        bob_page = f"/p/{self.workspace(bob)['slug']}"
        for suffix in ('', '/embed', '/profile'):
            with self.subTest(unpublished=suffix):
                self.request('GET', page + suffix, 404)
        self.request('POST', page + '/chat', 404, data={'question': 'What is your policy?'})
        self.request('POST', page + '/tickets', 404, data=TICKET)

        public_profile = {
            'name': 'Alice Support', 'sector': 'retail', 'phone': '+1 555 0100',
            'whatsapp': '15550100', 'email': 'support@example.test',
            'website': 'https://support.example.test/help', 'hours': 'Weekdays',
            'greeting': 'Welcome!', 'color': '#123abc', 'logo': '',
            'embed_position': 'right', 'embed_label': '', 'help_enabled': True,
        }
        question = 'What is your policy?'
        self.rotate_key(alice)
        self.settings(alice, **public_profile, enabled=True, instructions='Private instruction',
                      embed_origins=['https://embed.example.test'],
                      faqs=[{'question': question, 'answer': 'Stored answer'}])
        self.assertTrue(self.workspace(alice)['has_key'])
        self.request('GET', page, 200)
        profile, headers = self.request('GET', page + '/profile', 200)
        self.assertEqual(profile, {'profile': public_profile, 'questions': [question]})
        self.assertEqual(headers['Access-Control-Allow-Origin'], '*')
        self.request('GET', bob_page + '/profile', 404)

        self.settings(alice, enabled=False)
        for suffix in ('', '/embed', '/profile'):
            with self.subTest(unpublished_again=suffix):
                self.request('GET', page + suffix, 404)

    def test_ticket_sources_and_tenant_scoped_updates(self):
        alice = self.register('alice')
        bob = self.register('bob')
        self.settings(alice, enabled=True)
        self.settings(bob, enabled=True)
        alice_path = f"/p/{self.workspace(alice)['slug']}/tickets"
        bob_path = f"/p/{self.workspace(bob)['slug']}/tickets"
        page_ticket, _ = self.request('POST', alice_path, 201, data=TICKET)
        api_ticket = self.api_ticket(self.rotate_key(alice))
        bob_ticket, _ = self.request('POST', bob_path, 201, data={**TICKET, 'subject': 'Bob only'})
        alice_items = {item['id']: item for item in self.tickets(alice)}
        self.assertEqual(set(alice_items), {page_ticket['id'], api_ticket['id']})
        for created, source, subject in ((page_ticket, 'page', TICKET['subject']),
                                         (api_ticket, 'api', 'Integration question')):
            with self.subTest(source=source):
                self.assertEqual(created, {'id': created['id'], 'status': 'new'})
                item = alice_items[created['id']]
                self.assertEqual(item['source'], source)
                self.assertEqual(item['status'], 'new')
                self.assertEqual({key: item[key] for key in TICKET}, {**TICKET, 'subject': subject})
        self.assertEqual([item['id'] for item in self.tickets(bob)], [bob_ticket['id']])

        update_path = f"/api/tickets/{page_ticket['id']}"
        self.request('PATCH', update_path, 401, data={'status': 'closed'})
        self.request('PATCH', update_path, 404, data={'status': 'closed'}, cookie=bob)
        self.request('PATCH', update_path, 400, data={'status': 'invalid'}, cookie=alice)
        self.assertEqual({item['id']: item['status'] for item in self.tickets(alice)},
                         {page_ticket['id']: 'new', api_ticket['id']: 'new'})
        updated, _ = self.request('PATCH', update_path, 200, data={'status': 'working'}, cookie=alice)
        self.assertEqual(updated, {'status': 'working'})
        self.assertEqual({item['id']: item['status'] for item in self.tickets(alice)},
                         {page_ticket['id']: 'working', api_ticket['id']: 'new'})
        self.assertEqual(self.tickets(bob)[0]['status'], 'new')
        self.assertEqual(self.workspace(alice)['stats'], {'new': 1, 'working': 1, 'closed': 0})
        self.assertEqual(self.workspace(bob)['stats'], {'new': 1, 'working': 0, 'closed': 0})

    def test_api_token_rotation_and_revocation(self):
        alice = self.register('alice')
        bob = self.register('bob')
        self.assertFalse(self.workspace(alice)['has_key'])
        self.api_ticket(None, 401)
        first = self.rotate_key(alice)
        self.assertTrue(self.workspace(alice)['has_key'])
        initial = self.api_ticket(first)
        bob_key = self.rotate_key(bob)

        second = self.rotate_key(alice)
        self.assertNotEqual(first, second)
        self.api_ticket(first, 401)
        rotated = self.api_ticket(second)
        self.request('POST', '/api/keys/revoke', 401, data={})
        self.request('POST', '/api/keys/revoke', 200, data={}, cookie=alice)
        self.assertFalse(self.workspace(alice)['has_key'])
        self.api_ticket(second, 401)
        self.api_ticket(first, 401)
        bob_created = self.api_ticket(bob_key)
        self.assertEqual({item['id'] for item in self.tickets(alice)}, {initial['id'], rotated['id']})
        self.assertEqual([item['id'] for item in self.tickets(bob)], [bob_created['id']])

    def assert_frame_ancestors(self, headers, expected):
        csp = headers.get('Content-Security-Policy', '')
        directives = [part.strip().split() for part in csp.split(';')]
        self.assertEqual([part[1:] for part in directives if part and part[0] == 'frame-ancestors'],
                         [expected])

    def test_iframe_csp_uses_only_configured_origins(self):
        alice = self.register('alice')
        page = f"/p/{self.workspace(alice)['slug']}"
        self.settings(alice, enabled=True)
        _, default_embed = self.request('GET', page + '/embed', 200)
        self.assert_frame_ancestors(default_embed, ["'self'", 'https:'])
        self.assertNotIn('X-Frame-Options', default_embed)

        origins = ['https://portal.example.test', 'https://app.example.test:8443']
        config = self.settings(alice, embed_origins=[
            'https://PORTAL.example.test:443/', origins[1], origins[0],
        ])['config']
        self.assertEqual(config['embed_origins'], origins)
        _, restricted_embed = self.request('GET', page + '/embed', 200)
        self.assert_frame_ancestors(restricted_embed, ["'self'", *origins])
        self.assertNotIn('X-Frame-Options', restricted_embed)
        _, normal_page = self.request('GET', page, 200)
        self.assert_frame_ancestors(normal_page, ["'none'"])
        self.assertEqual(normal_page['X-Frame-Options'], 'DENY')

    def test_invalid_urls_do_not_change_settings(self):
        alice = self.register('alice')
        original = self.settings(alice, website='https://example.test/support',
                                 embed_origins=['https://portal.example.test'])['config']
        for invalid in (
            {'website': 'http://example.test/support'},
            {'website': 'javascript:alert(1)'},
            {'website': 'https://user@example.test/support'},
            {'embed_origins': ['https://portal.example.test/path']},
            {'embed_origins': ['https://portal.example.test?query=1']},
            {'embed_origins': ['https://portal.example.test:99999']},
            {'embed_origins': ['https://portal.example.test; frame-ancestors https:']},
        ):
            with self.subTest(invalid=invalid):
                self.settings(alice, 400, name='Do not save this', **invalid)
                self.assertEqual(self.workspace(alice)['config'], original)

    def test_exact_faq_answer_is_scoped_to_the_published_workspace(self):
        alice = self.register('alice')
        bob = self.register('bob')
        question = 'مَتَى يبدأ الشحن؟'
        for cookie, expected in ((alice, 'يبدأ الشحن يوم الأحد.'), (bob, 'يبدأ الشحن يوم الثلاثاء.')):
            with self.subTest(answer=expected):
                config = self.settings(cookie, enabled=True, faqs=[{'question': question, 'answer': expected}])
                self.assertEqual(config['config']['faqs'][0]['question'], question)
                chat = f"/p/{self.workspace(cookie)['slug']}/chat"
                answer, _ = self.request('POST', chat, 200, data={'question': question})
                self.assertEqual(answer, {'answer': expected})
        self.assertEqual(self.workspace(alice)['chats'], 1)
        self.assertEqual(self.workspace(bob)['chats'], 1)


    def test_conversation_tracking_and_analytics(self):
        alice = self.register('alice')
        bob = self.register('bob')
        pages = [f"/p/{self.workspace(cookie)['slug']}" for cookie in (alice, bob)]
        self.settings(alice, enabled=True, auto_reply='We received your request')
        self.settings(bob, enabled=True)
        created, _ = self.request('POST', pages[0] + '/tickets', 201, data=TICKET)
        self.assertEqual(created['auto_reply'], 'We received your request')
        credentials = {'id': created['id'].lower(), 'email': TICKET['email'].upper()}
        detail = f"/api/tickets/{created['id']}"
        self.request('GET', detail, 404, cookie=bob)
        self.request('POST', detail + '/messages', 404, data={'body': 'Other account'}, cookie=bob)
        self.request('POST', pages[1] + '/ticket/view', 404, data=credentials)
        self.request('POST', pages[0] + '/ticket/reply', 404,
                     data={**credentials, 'email': 'wrong@example.test', 'message': 'Wrong address'})
        self.request('POST', detail + '/messages', 200, data={'body': 'Private', 'internal': True}, cookie=alice)
        self.assertEqual(self.tickets(alice)[0]['status'], 'new')
        before, _ = self.request('GET', '/api/analytics?days=7', 200, cookie=alice)
        self.assertIsNone(before['avg_response'])  # Auto-replies and notes do not count.
        self.request('POST', detail + '/messages', 200, data={'body': 'Public reply'}, cookie=alice)
        self.assertEqual(self.tickets(alice)[0]['status'], 'working')
        self.request('PATCH', detail, 200, data={'status': 'closed'}, cookie=alice)
        self.request('POST', pages[0] + '/ticket/reply', 200, data={**credentials, 'message': 'Thank you'})
        for rating in (True, 6, 0):
            self.request('POST', pages[0] + '/ticket/rate', 400, data={**credentials, 'rating': rating})
        self.request('POST', pages[0] + '/ticket/rate', 200, data={**credentials, 'rating': 5})
        public, _ = self.request('POST', pages[0] + '/ticket/view', 200, data=credentials)
        thread = public['ticket']
        self.assertEqual((thread['status'], thread['rating']), ('working', 5))
        self.assertEqual([item['author'] for item in thread['messages']], ['customer', 'system', 'agent', 'customer'])
        private, _ = self.request('GET', detail, 200, cookie=alice)
        self.assertIn('Private', [item['body'] for item in private['ticket']['messages']])
        for days in (7, 30, 90):
            report, _ = self.request('GET', f'/api/analytics?days={days}', 200, cookie=alice)
            self.assertEqual((report['total'], report['csat'], report['csat_count']), (1, 5, 1))
            self.assertEqual(len(report['series']), days)
            self.assertEqual(sum(point['count'] for point in report['series']), 1)
            self.assertIsNotNone(report['avg_response'])
        self.request('GET', '/api/analytics?days=8', 400, cookie=alice)
        empty, _ = self.request('GET', '/api/analytics', 200, cookie=bob)
        self.assertEqual(empty['total'], 0)
        for cookie, expected in ((alice, True), (bob, False)):
            payload, headers = self.request('GET', '/api/export.csv', 200, cookie=cookie)
            self.assertIn('attachment', headers['Content-Disposition'])
            self.assertEqual(created['id'].encode() in payload, expected)
            self.assertNotIn(b'Private', payload)

    def test_team_permissions_assignment_and_session_revocation(self):
        alice, bob = self.register('alice'), self.register('bob')
        agent = {'email': 'agent@example.test', 'name': 'Agent', 'password': PASSWORD}
        member, _ = self.request('POST', '/api/team', 200, data=agent, cookie=alice)
        member_id = member['member']['id']
        self.assertNotIn('password', member['member'])
        self.request('POST', '/api/team', 409, data=agent, cookie=bob)
        _, headers = self.request('POST', '/api/login', 200, data=agent)
        agent_cookie = self.session_cookie(headers)
        self.settings(alice, notify_email='notify@example.test', instructions='Private instruction')
        space = self.workspace(agent_cookie)
        self.assertEqual((space['role'], space['slug']), ('agent', self.workspace(alice)['slug']))
        self.assertFalse(space['config']['notify_email'])
        self.assertFalse(space['config']['instructions'])
        self.settings(agent_cookie, 403, enabled=True)
        self.request('POST', '/api/team', 403, data=agent, cookie=agent_cookie)
        self.request('POST', '/api/keys/rotate', 403, data={}, cookie=agent_cookie)
        self.request('DELETE', f'/api/team/{member_id}', 403, cookie=alice)
        self.request('DELETE', f'/api/team/{member_id}', 404, data={}, cookie=bob)
        created = self.api_ticket(self.rotate_key(alice))
        other = self.api_ticket(self.rotate_key(bob))
        self.request('PATCH', f"/api/tickets/{other['id']}", 400, data={'assignee': member_id}, cookie=bob)
        self.request('PATCH', f"/api/tickets/{created['id']}", 200, data={'assignee': member_id}, cookie=agent_cookie)
        self.assertEqual(self.tickets(alice)[0]['assignee_name'], 'Agent')
        self.request('DELETE', f'/api/team/{member_id}', 200, data={}, cookie=alice)
        self.request('GET', '/api/tickets', 401, cookie=agent_cookie)
        self.assertIsNone(self.tickets(alice)[0]['assignee'])

    def test_help_branding_and_notification_settings(self):
        owner = self.register('alice')
        page = f"/p/{self.workspace(owner)['slug']}"
        self.request('GET', page + '/help', 404)
        faq = {'question': 'How to order?', 'answer': 'Contact support.'}
        logo = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jgG0AAAAASUVORK5CYII='
        self.settings(owner, enabled=True, faqs=[faq], logo=logo, embed_position='left', embed_label='Ask us')
        html, headers = self.request('GET', page + '/help', 200)
        self.assertIn(b'/assets/js/help.js', html)
        self.assertIn("img-src 'self' data:", headers['Content-Security-Policy'])
        data, _ = self.request('GET', page + '/help/data', 200)
        self.assertEqual(data['faqs'], [faq])
        self.assertEqual([data['profile'][key] for key in ('logo', 'embed_position', 'embed_label')], [logo, 'left', 'Ask us'])
        self.settings(owner, 400, logo='data:image/svg+xml;base64,AAAA')
        self.settings(owner, 400, webhook_url='https://unapproved.example.test/hook')
        self.settings(owner, help_enabled=False)
        self.request('GET', page + '/help/data', 404)
        self.request('GET', page + '/profile', 200)


    def test_platform_admin_gemini_keys_are_write_only_and_workspace_scoped(self):
        admin, owner, unconfigured = (self.register(name) for name in ('admin', 'owner', 'unconfigured'))
        admin_slug, owner_slug, unconfigured_slug = (self.workspace(cookie)['slug'] for cookie in (admin, owner, unconfigured))
        self.enterContext(patch.multiple(server, ADMIN_SLUG=admin_slug,
                                          GOOGLE_VAULT=server.AESGCM(server.AESGCM.generate_key(bit_length=256)),
                                          GEMINI_KEY='legacy-key-must-not-be-used'))
        listing = '/api/admin/workspaces'
        key_path = f'{listing}/{owner_slug}/google-key'
        agent = {'name': 'Agent', 'email': 'agent@example.test', 'password': PASSWORD}
        self.request('POST', '/api/team', 200, data=agent, cookie=admin)
        _, headers = self.request('POST', '/api/login', 200, data=agent)
        agent_cookie = self.session_cookie(headers)
        self.request('GET', '/admin', 302)
        self.request('GET', listing, 401)
        self.request('GET', '/admin', 200, cookie=admin)
        for denied in (owner, agent_cookie):
            self.request('GET', '/admin', 403, cookie=denied)
            self.request('GET', listing, 403, cookie=denied)
            self.request('PATCH', key_path, 403, data={'key': 'not-authorized'}, cookie=denied)
            self.assertFalse(self.workspace(denied)['platform_admin'])
        self.assertTrue(self.workspace(admin)['platform_admin'])
        self.request('PATCH', key_path, 403, data={'key': 'A' * 39}, cookie=admin, headers={'Origin': 'https://other.example.test'})
        self.request('PATCH', key_path, 400, data={'key': 'too short'}, cookie=admin)

        keys = ('AIza' + 'A' * 35, 'AIza' + 'B' * 35)
        for cookie, slug, key in ((owner, owner_slug, keys[0]), (admin, admin_slug, keys[1])):
            saved, _ = self.request('PATCH', f'{listing}/{slug}/google-key', 200, data={'key': key}, cookie=admin)
            self.assertEqual(saved, {'has_google_key': True})
            self.assertTrue(self.workspace(cookie)['ai'])
        matches, _ = self.request('GET', listing + '?q=owner%40example.test', 200, cookie=admin)
        self.assertEqual(len(matches['workspaces']), 1)
        keys_to_check = ('slug', 'name', 'email', 'has_google_key')
        self.assertEqual(tuple(matches['workspaces'][0][key] for key in keys_to_check),
                         (owner_slug, 'Owner', 'owner@example.test', 1))
        for key in keys:
            self.assertNotIn(key, json.dumps(matches))
            self.assertNotIn(key, json.dumps(self.workspace(owner)))
        with server.db() as con:
            stored = con.execute('SELECT ciphertext FROM workspace_google_keys').fetchall()
        self.assertEqual(len(stored), 2)
        self.assertTrue(all(all(key.encode() not in row['ciphertext'] for key in keys) for row in stored))

        for cookie in (owner, admin, unconfigured):
            self.settings(cookie, enabled=True, faqs=[{'question': 'Delivery?', 'answer': 'In two days.'}])
        sent = []
        def fake_google(request, timeout):
            sent.append(request.get_header('X-goog-api-key'))
            return io.BytesIO(b'{"candidates":[{"content":{"parts":[{"text":"Google test answer"}]}}]}')
        with patch.object(server.OUTBOUND_CLIENT, 'open', side_effect=fake_google):
            for slug in (owner_slug, admin_slug, unconfigured_slug):
                answer, _ = self.request('POST', f'/p/{slug}/chat', 200, data={'question': 'Something different?'})
                self.assertEqual(answer['answer'] == 'Google test answer', slug != unconfigured_slug)
            replacement = 'AIza' + 'C' * 35
            self.request('PATCH', key_path, 200, data={'key': replacement}, cookie=admin)
            self.request('POST', f'/p/{owner_slug}/chat', 200, data={'question': 'Something different?'})
            self.request('PATCH', f'{listing}/{owner_slug}/settings', 200, cookie=admin, data={
                'plan': 'pro', 'expires_on': '', 'suspended': False, 'published': True,
                'allow_public': True, 'allow_api': True, 'allow_team': True, 'allow_gemini': False,
            })
            self.request('POST', f'/p/{owner_slug}/chat', 200, data={'question': 'Something different?'})
            self.assertFalse(self.workspace(owner)['ai'])
            self.request('DELETE', key_path, 200, data={}, cookie=admin)
            self.request('POST', f'/p/{owner_slug}/chat', 200, data={'question': 'Something different?'})
        self.assertEqual(sent, [*keys, replacement])
        self.assertFalse(self.workspace(owner)['ai'])
        self.assertTrue(self.workspace(admin)['ai'])


    def test_platform_admin_can_manage_subscriptions_permissions_and_sessions(self):
        admin, customer, other = (self.register(name) for name in ('admin', 'customer', 'other'))
        admin_slug, slug, other_slug = (self.workspace(cookie)['slug'] for cookie in (admin, customer, other))
        self.enterContext(patch.object(server, 'ADMIN_SLUG', admin_slug))
        listing = '/api/admin/workspaces'
        endpoint = f'{listing}/{slug}'
        page = f'/p/{slug}'
        flags = dict(plan='pro', expires_on='', suspended=False, published=True, allow_public=True,
                     allow_api=True, allow_team=True, allow_gemini=True)
        change = lambda expected=200, **fields: self.request('PATCH', endpoint + '/settings', expected,
                                                               data={**flags, **fields}, cookie=admin)
        self.settings(customer, enabled=True)
        self.settings(other, enabled=True)
        key, other_key = (self.rotate_key(cookie) for cookie in (customer, other))
        ticket = self.api_ticket(key)
        self.request('PATCH', endpoint + '/settings', 403, data=flags, cookie=other)
        self.request('GET', endpoint + '/history', 403, cookie=customer)
        self.request('PATCH', f'{listing}/{admin_slug}/settings', 409, data={**flags, 'suspended': True}, cookie=admin)
        for fields in ({'plan': 'unknown'}, {'expires_on': '2024-02-30'}, {'suspended': 'false'}):
            change(400, **fields)
        change(expires_on='2000-01-01')
        subscription = self.workspace(customer)['subscription']
        self.assertEqual((subscription['plan'], subscription['expires_on'], subscription['expired']), ('pro', '2000-01-01', True))
        self.request('GET', page + '/help', 404)
        self.request('POST', page + '/tickets', 404, data=TICKET)
        self.api_ticket(key, 401)
        self.assertEqual(self.tickets(customer)[0]['id'], ticket['id'])
        result, _ = self.request('GET', listing + '?status=expired', 200, cookie=admin)
        self.assertEqual([item['slug'] for item in result['workspaces']], [slug])
        self.assertEqual((result['totals']['total'], result['totals']['expired']), (3, 1))
        self.request('GET', f'/p/{other_slug}/profile', 200)
        self.api_ticket(other_key)
        change(allow_public=False, allow_api=False)
        self.request('GET', page + '/profile', 404)
        self.settings(customer, 403, enabled=True)
        self.request('POST', '/api/keys/rotate', 403, data={}, cookie=customer)
        credentials = {'name': 'Agent', 'email': 'agent@example.test', 'password': PASSWORD}
        self.request('POST', '/api/team', 200, data=credentials, cookie=customer)
        _, headers = self.request('POST', '/api/login', 200, data=credentials)
        agent_cookie = self.session_cookie(headers)
        change(allow_team=False)
        self.request('GET', '/api/workspace', 401, cookie=agent_cookie)
        self.request('POST', '/api/login', 403, data=credentials)
        self.request('POST', '/api/team', 403, data={**credentials, 'email': 'new@example.test'}, cookie=customer)
        self.request('GET', page + '/profile', 200)
        self.api_ticket(key)
        change(suspended=True)
        self.request('GET', '/api/workspace', 401, cookie=customer)
        login = {'email': 'customer@example.test', 'password': PASSWORD}
        self.request('POST', '/api/login', 403, data=login)
        self.request('GET', page + '/embed', 404)
        self.api_ticket(key, 401)
        change()
        _, headers = self.request('POST', '/api/login', 200, data=login)
        customer = self.session_cookie(headers)
        self.request('POST', endpoint + '/api-key', 200, data={}, cookie=admin)
        self.api_ticket(key, 401)
        self.request('POST', endpoint + '/sessions', 403, data={}, cookie=other)
        self.request('POST', endpoint + '/sessions', 200, data={}, cookie=admin)
        self.request('GET', '/api/workspace', 401, cookie=customer)
        history, _ = self.request('GET', endpoint + '/history', 200, cookie=admin)
        self.assertEqual([event['action'] for event in history['events'][:3]], ['sessions', 'api-key', 'settings'])
        self.assertNotIn(key, json.dumps(history))
        self.assertTrue(self.workspace(admin)['platform_admin'])
        self.assertEqual(self.workspace(other)['subscription']['plan'], 'free')


if __name__ == '__main__':
    unittest.main()
