# staywith.tech (영어권 사이트)

rorlabs.ai 의 영어 사이트를 staywith.tech 로 옮긴 Docker 구성입니다. 한국어 페이지는 rorlabs.ai/ko/ 에 그대로 두고, 이 사이트의 "한국어" 링크가 그쪽으로 연결됩니다.

## 구성
| 경로 | 내용 |
|---|---|
| `site/` | 정적 사이트 (영어만) |
| `api/` | Node API (무의존성, 점수 계산·저장) |
| `docker-compose.yml` | caddy(HTTPS) + nginx + node |
| `Caddyfile` | 도메인·HTTPS·/api 라우팅 |
| `.env.example` | 선택 기능용 환경변수 견본 |

## 새 VPS(Ubuntu)에 올리는 순서
1. 도메인 DNS: `staywith.tech` 와 `www` 의 A 레코드를 VPS IP로 지정 (전파 확인: `dig +short staywith.tech`)
2. VPS에 Docker 설치 확인: `docker --version`, `docker compose version`
3. 이 폴더 전체를 VPS의 `/root/staywith_site/` 로 복사
4. `cd /root/staywith_site && cp .env.example .env`
5. 방화벽에서 80, 443 허용
6. `docker compose up -d`
7. `docker compose logs -f caddy` 에서 인증서 발급 성공 확인 → https://staywith.tech 접속

## 참고
- 이 VPS에 다른 사이트(Traefik 등)가 이미 80/443을 쓰고 있으면 충돌합니다. 새 VPS 단독 사용을 전제로 했습니다.
- 정적 스크립트를 고칠 때는 페이지의 `?v=` 값을 올려야 브라우저가 새 파일을 받습니다.
- `api_data/` 에는 점수·푸시 구독 등이 쌓이므로 백업 대상입니다.
