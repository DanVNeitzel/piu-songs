"""Run against php -S 127.0.0.1:8765 router.php. Only scans the real library."""
import json
import sys
sys.dont_write_bytecode = True
from html.parser import HTMLParser
from http_test import request, token

import urllib.request
anonymous = urllib.request.build_opener()
assert request('/api_optimize_media.php', opener=anonymous)[0] == 401
assert request('/optimize_media.php', opener=anonymous)[0] == 401
assert request('/api_optimize_media.php', {'action': 'scan'})[0] == 403
assert request('/api_optimize_media.php', {'action': 'convert', 'path': '../README.md'}, token)[0] == 400
assert request('/api_optimize_media.php', {'action': 'convert', 'path': 'Songs/test.mp3', 'profile': 'bad'}, token)[0] == 400
code, body = request('/api_optimize_media.php', {'action': 'scan'}, token)
data = json.loads(body)
assert code == 200 and data['success'] and len(data['files']) > 100
assert all(f['type'] in ['audio', 'image'] and f['path'].startswith('Songs/') for f in data['files'])
code, body = request('/optimize_media.php')
assert code == 200 and b'id="convert"' in body
class Assets(HTMLParser):
    def handle_starttag(self, tag, attrs):
        values = dict(attrs)
        path = values.get('src') if tag == 'script' else values.get('href') if tag == 'link' else None
        if path:
            assert request('/' + path)[0] == 200
Assets().feed(body.decode('utf-8'))
print('PASS: optimizer authentication, CSRF, traversal/profile rejection, real inventory, interface and assets over HTTP')
