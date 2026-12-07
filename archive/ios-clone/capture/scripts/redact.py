import json, re, sys, hashlib, hmac, os
SALT = open(os.path.expanduser('~/.rp-capture/redact-salt'),'rb').read() if os.path.exists(os.path.expanduser('~/.rp-capture/redact-salt')) else os.urandom(16)
from urllib.parse import urlsplit, urlunsplit, parse_qsl, urlencode
HDR = {'authorization','cookie','set-cookie','x-api-key','x-auth-token','x-csrf-token','x-xsrf-token','x-amz-security-token','proxy-authorization'}
KEY = re.compile(r'(?i)password|^pass$|token|secret|jwt|api[-_]?key|authorization|credential|^otp$|code_verifier')
JWT = re.compile(r'eyJ[\w-]+\.[\w-]+\.[\w-]*')
EMAIL = re.compile(r'[\w.+-]+@[\w-]+\.[\w.-]+')
tag = lambda s: 'REDACTED:' + hmac.new(SALT, s.encode(), hashlib.sha256).hexdigest()[:10]  # keyed: stable, not brute-forceable
def scrub_str(s): return EMAIL.sub('user@example.com', JWT.sub(lambda m: tag(m.group()), s))
def scrub(o, k=''):
    if isinstance(o, dict): return {kk: scrub(v, kk) for kk, v in o.items()}
    if isinstance(o, list): return [scrub(v, k) for v in o]
    if isinstance(o, str): return tag(o) if KEY.search(k) else scrub_str(o)
    return o
def body(t):
    try: return json.dumps(scrub(json.loads(t)))
    except Exception: return scrub_str(t)
def url(u):
    p = urlsplit(u); q = [(k, tag(v) if KEY.search(k) else v) for k, v in parse_qsl(p.query, keep_blank_values=True)]
    return urlunsplit(p._replace(query=urlencode(q)))
har = json.load(open(sys.argv[1]))
for e in har['log']['entries']:
    for side in ('request', 'response'):
        r = e[side]; r['cookies'] = []
        r['headers'] = [{**h, 'value': re.sub(r'^((?:Bearer|Basic|Token) )?(.+)$', lambda m: (m.group(1) or '') + tag(m.group(2)), h['value'])} if h['name'].lower() in HDR else h for h in r.get('headers', [])]
    rq, rs = e['request'], e['response']
    rq['url'] = url(rq['url']); rq['queryString'] = [{**q, 'value': tag(q['value'])} if KEY.search(q['name']) else q for q in rq.get('queryString', [])]
    if rq.get('postData', {}).get('text'): rq['postData']['text'] = body(rq['postData']['text'])
    c = rs.get('content', {})
    if c.get('text') and c.get('encoding') != 'base64': c['text'] = body(c['text'])
json.dump(har, open(sys.argv[2], 'w'), indent=1)
