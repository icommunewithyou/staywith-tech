#!/usr/bin/env python3
# KVM2에서 받아온 배포본(/root/kvm2_src)으로 KVM4용 두 사이트 구성(/root/ror_sites)을 만든다.
import os, re, shutil, sys
SRC = os.environ.get('SRC', '/root/kvm2_src')
R = os.environ.get('R', '/root/ror_sites')

def rd(p): return open(p, encoding='utf-8').read()
def wr(p, s):
    os.makedirs(os.path.dirname(p), exist_ok=True)
    open(p, 'w', encoding='utf-8').write(s)
def sub(p, old, new, regex=False):
    s = rd(p)
    if regex:
        s2, n = re.subn(old, new, s, count=1, flags=re.S)
        assert n == 1, 'NO MATCH %s: %s' % (p, old[:40])
    else:
        assert old in s, 'NO MATCH %s: %s' % (p, old[:40])
        s2 = s.replace(old, new, 1)
    wr(p, s2)

# 1) 폴더 준비
for d in ('site_en', 'site_ko', 'api', 'data_ko', 'data_en'):
    shutil.rmtree(os.path.join(R, d), ignore_errors=True)
os.makedirs(R, exist_ok=True)
shutil.copytree(SRC + '/api', R + '/api')
shutil.copytree(SRC + '/site', R + '/site_en')
shutil.copytree(SRC + '/site', R + '/site_ko')
shutil.copytree(SRC + '/api_data', R + '/data_ko')
os.makedirs(R + '/data_en')
for f in os.listdir(R + '/data_ko'):
    os.chmod(R + '/data_ko/' + f, os.stat(SRC + '/api_data/' + f).st_mode & 0o777)

# 2) 영어 사이트 (staywith.tech)
E = R + '/site_en'
shutil.rmtree(E + '/ko')
sub(E + '/index.html', r"try\{\s*var saved=localStorage\.getItem\('ror-lang'\);.*?localStorage\.setItem\('ror-lang','en'\);\s*\}catch\(e\)\{\}",
    "try{localStorage.setItem('ror-lang','en');}catch(e){}", regex=True)
sub(E + '/index.html', '<link rel="canonical" href="https://rorlabs.ai/">\n<link rel="alternate" hreflang="ko" href="https://rorlabs.ai/ko/">',
    '<link rel="canonical" href="https://staywith.tech/">\n<link rel="alternate" hreflang="en" href="https://staywith.tech/">\n<link rel="alternate" hreflang="x-default" href="https://staywith.tech/">\n<link rel="alternate" hreflang="ko" href="https://rorlabs.ai/">')
sub(E + '/index.html', '<a class="lang" href="/ko/" onclick="try{localStorage.setItem(\'ror-lang\',\'ko\')}catch(e){}">한국어</a>',
    '<a class="lang" href="https://rorlabs.ai/" hreflang="ko">한국어</a>')
sub(E + '/sw.js', r"const CACHE = '[^']*';\nconst SHELL = \[[^\]]*\];", "const CACHE = 'staywith-v1';\nconst SHELL = ['/', '/manifest.json'];", regex=True)
wr(E + '/sitemap.xml', '''<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
  <url>
    <loc>https://staywith.tech/</loc>
    <xhtml:link rel="alternate" hreflang="en" href="https://staywith.tech/"/>
    <xhtml:link rel="alternate" hreflang="ko" href="https://rorlabs.ai/"/>
  </url>
</urlset>
''')
wr(E + '/robots.txt', 'User-agent: *\nAllow: /\n\nSitemap: https://staywith.tech/sitemap.xml\n')

# 3) 한국어 사이트 (rorlabs.ai) — 루트(/)와 /ko/ 모두 한국어
K = R + '/site_ko'
ko = rd(SRC + '/site/ko/index.html')
a = ko.index('<script>\n(function(){'); b = ko.index('</script>', a) + len('</script>')
ko = ko[:a] + "<script>try{localStorage.setItem('ror-lang','ko')}catch(e){}</script>" + ko[b:]
old = '<link rel="canonical" href="https://rorlabs.ai/ko/">\n<link rel="alternate" hreflang="en" href="https://rorlabs.ai/">'
assert old in ko
ko = ko.replace(old, '<link rel="canonical" href="https://rorlabs.ai/">\n<link rel="alternate" hreflang="ko" href="https://rorlabs.ai/">\n<link rel="alternate" hreflang="en" href="https://staywith.tech/">')
old = '<a class="lang" href="/" onclick="try{localStorage.setItem(\'ror-lang\',\'en\')}catch(e){}">EN</a>'
assert old in ko
ko = ko.replace(old, '<a class="lang" href="https://staywith.tech/" hreflang="en">EN</a>')
wr(K + '/index.html', ko)
wr(K + '/ko/index.html', ko)
sub(K + '/sw.js', r"const CACHE = '[^']*';", "const CACHE = 'rorlabs-ko-v1';", regex=True)
wr(K + '/sitemap.xml', '''<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
  <url>
    <loc>https://rorlabs.ai/</loc>
    <xhtml:link rel="alternate" hreflang="ko" href="https://rorlabs.ai/"/>
    <xhtml:link rel="alternate" hreflang="en" href="https://staywith.tech/"/>
  </url>
</urlset>
''')
wr(K + '/robots.txt', 'User-agent: *\nAllow: /\n\nSitemap: https://rorlabs.ai/sitemap.xml\n')

# 4) API 코드: staywith.tech 도 허용 (한국어 사이트와 같은 코드를 공유)
A = R + '/api'
sub(A + '/model.js', r"const SITES = [/^https:\/\/(www\.)?rorlabs\.ai(\/|$)/,",
    r"const SITES = [/^https:\/\/(www\.)?staywith\.tech(\/|$)/, /^https:\/\/(www\.)?rorlabs\.ai(\/|$)/,")

# 5) 도커 구성
wr(R + '/docker-compose.yml', '''# KVM4 — staywith.tech(영어) + rorlabs.ai(한국어) 두 사이트를 한 서버에서 운영
# 구성: Caddy(자동 HTTPS) -> nginx(정적) / node(API) 를 사이트별로 하나씩
services:
  caddy:
    image: caddy:2-alpine
    container_name: ror_caddy
    restart: unless-stopped
    ports:
      - "80:80"
      - "443:443"
      - "443:443/udp"
    volumes:
      - ./Caddyfile:/etc/caddy/Caddyfile:ro
      - caddy_data:/data
      - caddy_config:/config
    depends_on: [web_en, api_en, web_ko, api_ko]

  # ---------- staywith.tech (영어) ----------
  web_en:
    image: nginx:alpine
    container_name: ror_web_en
    restart: unless-stopped
    volumes:
      - ./site_en:/usr/share/nginx/html:ro
      - ./nginx.conf:/etc/nginx/conf.d/default.conf:ro

  api_en:
    image: node:20-alpine
    container_name: ror_api_en
    restart: unless-stopped
    working_dir: /app
    command: node server.js
    environment:
      - PORT=3000
      - DATA_DIR=/data
      - PUSH_ADMIN_KEY=${PUSH_ADMIN_KEY_EN:-}
      - PUSH_SUBJECT=https://staywith.tech
      - RESEND_API_KEY=${RESEND_API_KEY_EN:-}
      - MAIL_FROM=${MAIL_FROM_EN:-ROR Labs <no-reply@staywith.tech>}
    volumes:
      - ./api:/app:ro
      - ./data_en:/data

  # ---------- rorlabs.ai (한국어) ----------
  web_ko:
    image: nginx:alpine
    container_name: ror_web_ko
    restart: unless-stopped
    volumes:
      - ./site_ko:/usr/share/nginx/html:ro
      - ./nginx.conf:/etc/nginx/conf.d/default.conf:ro

  api_ko:
    image: node:20-alpine
    container_name: ror_api_ko
    restart: unless-stopped
    working_dir: /app
    command: node server.js
    environment:
      - PORT=3000
      - DATA_DIR=/data
      - PUSH_ADMIN_KEY=${PUSH_ADMIN_KEY:-}
      - PUSH_SUBJECT=https://rorlabs.ai
      - RESEND_API_KEY=${RESEND_API_KEY:-}
      - MAIL_FROM=${MAIL_FROM:-ROR Labs <no-reply@rorlabs.ai>}
      - DATA_GO_KR_KEY=${DATA_GO_KR_KEY:-}
      - JUSO_KEY=${JUSO_KEY:-}
      - APNS_KEY_ID=${APNS_KEY_ID:-}
      - APNS_TEAM_ID=${APNS_TEAM_ID:-}
      - APNS_BUNDLE_ID=${APNS_BUNDLE_ID:-ai.rorlabs.app}
      - APNS_SANDBOX=${APNS_SANDBOX:-0}
    volumes:
      - ./api:/app:ro
      - ./data_ko:/data

volumes:
  caddy_data:
  caddy_config:
''')
common = '''www.staywith.tech {
	redir https://staywith.tech{uri} permanent
}

staywith.tech {
	header Content-Security-Policy "default-src 'self'; script-src 'self' 'wasm-unsafe-eval' 'sha256-0RJQ7dOz/6u6MkGpY2lOSfHF/zS5ZQgV0vgxEoYfcvo=' 'sha256-6SYvcZlvzTQ7rJalOjCMfz/c2ULSocXhX7MQjwze874=' 'sha256-AqXtMP9dqTQCQjz0WdfN0DfN9pRCk812hZa/lNTsKu4=' 'sha256-LHORf2GK4G0VDohuOCwEY1UKShmR7DYxlsMA9d71r7I=' 'sha256-N8eS0P/yC0kl1EicQ2UqeEdQCojz/DNfQoCU6m+SOfo=' 'sha256-NjYt9DmkoQMMNgIu/UpNL6SyX5C2kgS+ix7NJSs+qJA=' 'sha256-OQmpB5ClRngZClfq2MaFcvl10HFCWFnPqdQhwzPv824=' 'sha256-TmPklbvZfzqNy/2VRx0PHN7zVbCR26bG7L0phXNWgeY=' 'sha256-WDWkgwLtiaKlc+ewAckph8wd540xw3rFgB3Bwk1rViQ=' 'sha256-eDvOEydFHZRTSQZ7aBFLWeCiadV4UfW5+didiGMBdZI=' 'sha256-sjnDz1Sc6vlMesnTKzrsqkbwrBWEuaDQv/6lWaJqnjQ=' 'sha256-tc3H8nCAMQtFe0SRK5eRz5xfEBpSx+Sg2cwnEOKwTMI=' 'sha256-yk88b0b62nLqD12rbKY0k9OOcwK+rMlTWSrfmFCYISg='; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: blob:; connect-src 'self' https://nominatim.openstreetmap.org; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'"
	header {
		Strict-Transport-Security "max-age=31536000"
		X-Content-Type-Options nosniff
		Referrer-Policy strict-origin-when-cross-origin
		Permissions-Policy "geolocation=(self), camera=(), microphone=(), payment=(), usb=()"
		defer
	}
	encode zstd gzip
	handle /api/* {
		reverse_proxy api_en:3000
	}
	handle {
		reverse_proxy web_en:80
	}
}
'''
wr(R + '/Caddyfile', '# staywith.tech(영어): 운영 중 / rorlabs.ai(한국어): 전환 전 테스트용(HTTP 전용)\n' + common + '''
http://rorlabs.ai, http://www.rorlabs.ai {
	handle /api/* {
		reverse_proxy api_ko:3000
	}
	handle {
		reverse_proxy web_ko:80
	}
}
''')
wr(R + '/nginx.conf', '''server {
    listen 80;
    server_name _;
    root /usr/share/nginx/html;
    index index.html;
    error_page 404 /404.html;

    location / {
        add_header Cache-Control "no-cache";
        try_files $uri $uri/ =404;
    }

    location = /sw.js {
        add_header Cache-Control "no-cache";
    }

    location = /manifest.json {
        default_type application/manifest+json;
    }

    location /assets/ {
        add_header Cache-Control "public, max-age=3600";
    }

    location /icons/ {
        add_header Cache-Control "public, max-age=604800";
    }
}
''')
wr(R + '/.gitignore', '.env\ndata_en/\ndata_ko/\n')
shutil.copy(SRC + '/.env', R + '/.env')
os.chmod(R + '/.env', 0o600)
print('SETUP_OK')
