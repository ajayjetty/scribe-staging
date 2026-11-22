#!/bin/sh
# The README's "set up for real use" and UPGRADING.md's backup and restore, run for real on a clean machine:
# DEMO_MODE=0, first admin made in the container, sign-in over https through a reverse proxy, a backup, the
# database thrown away, a restore into an empty one. All names and passwords here are made up. Run by CI.
set -eu

export DEMO_MODE=0 TRUST_PROXY=1 POSTGRES_PASSWORD=ci-made-up-database-password
ADMIN_PASSWORD_VALUE=ci-made-up-admin-password
PERSON_PASSWORD=ci-made-up-person-password
BASE=https://127.0.0.1:8443
WORK=$(mktemp -d)

wait_healthy() {
  for _ in $(seq 1 60); do
    if curl -fsS http://127.0.0.1:3000/healthz >/dev/null 2>&1; then return 0; fi
    sleep 2
  done
  docker compose logs app
  return 1
}
wait_db() {
  for _ in $(seq 1 30); do
    if docker compose exec -T db pg_isready -U scribe -d scribe >/dev/null 2>&1; then return 0; fi
    sleep 2
  done
  return 1
}
sign_in() { # email, password, jar: a right password answers with a redirect to the visits page
  code=$(curl -ksS -o /dev/null -w '%{http_code}' -c "$3" --data-urlencode "email=$1" --data-urlencode "password=$2" "$BASE/login")
  test "$code" = 302
  grep -q "TRUE" "$3" # the cookie jar marks the session cookie as https only
}

echo "== real use without a session secret is refused"
export SESSION_SECRET=
if docker compose run --rm --no-deps app >"$WORK/refused.log" 2>&1; then
  echo "started without a session secret"
  exit 1
fi
grep -q "SESSION_SECRET is not set" "$WORK/refused.log"

echo "== start for real use"
export SESSION_SECRET=ci-made-up-session-secret-of-enough-length
docker compose up -d --build
wait_healthy
if curl -fsS http://127.0.0.1:3000/login | grep -q "demo-scribe-only"; then
  echo "the demo password is shown with demo mode off"
  exit 1
fi

echo "== first admin, in the container, as the README says"
docker compose exec -T -e ADMIN_PASSWORD="$ADMIN_PASSWORD_VALUE" app npm run -s create-admin -- "Made Up Clinic" admin@example.org "Made Up Admin"

echo "== sign in over https behind a reverse proxy"
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=localhost -keyout "$WORK/key.pem" -out "$WORK/cert.pem" 2>/dev/null
cat >"$WORK/nginx.conf" <<'EOF'
events {}
http {
  server {
    listen 8443 ssl;
    ssl_certificate /certs/cert.pem;
    ssl_certificate_key /certs/key.pem;
    location / {
      proxy_pass http://127.0.0.1:3000;
      proxy_set_header Host $http_host;
      proxy_set_header X-Forwarded-For $remote_addr;
      proxy_set_header X-Forwarded-Proto https;
    }
  }
}
EOF
chmod a+r "$WORK/key.pem" "$WORK/cert.pem" "$WORK/nginx.conf"
docker run -d --name ci-proxy --network host -v "$WORK/nginx.conf:/etc/nginx/nginx.conf:ro" -v "$WORK:/certs:ro" nginx:1.27-alpine >/dev/null
sleep 2
sign_in admin@example.org "$ADMIN_PASSWORD_VALUE" "$WORK/admin.jar"

echo "== add a person, so the backup holds something made after the start"
csrf=$(curl -ksS -b "$WORK/admin.jar" "$BASE/team" | sed -n 's/.*name="_csrf" value="\([^"]*\)".*/\1/p' | head -1)
code=$(curl -ksS -o /dev/null -w '%{http_code}' -b "$WORK/admin.jar" --data-urlencode "_csrf=$csrf" -d "name=Made Up Clinician" \
  -d "email=clinician@example.org" -d role=clinician --data-urlencode "password=$PERSON_PASSWORD" "$BASE/team")
test "$code" = 302
sign_in clinician@example.org "$PERSON_PASSWORD" "$WORK/person.jar"

echo "== back up, throw the database away, restore (UPGRADING.md)"
docker compose exec -T db pg_dump -U scribe scribe >"$WORK/scribe-backup.sql"
test -s "$WORK/scribe-backup.sql"
docker compose down -v
docker compose up -d db
wait_db
docker compose exec -T db psql -U scribe scribe -c "CREATE ROLE scribe_app NOLOGIN"
docker compose exec -T db psql -v ON_ERROR_STOP=1 -q -U scribe scribe <"$WORK/scribe-backup.sql" >/dev/null
docker compose up -d app
wait_healthy

echo "== what was made before the backup is there, and the wall still holds"
sign_in clinician@example.org "$PERSON_PASSWORD" "$WORK/after.jar"
curl -fksS -b "$WORK/after.jar" "$BASE/" | grep -q "Made Up Clinic"
forced=$(docker compose exec -T db psql -At -U scribe scribe -c "SELECT count(*) FROM pg_class WHERE relname = 'patients' AND relrowsecurity AND relforcerowsecurity")
test "$forced" = 1

docker rm -f ci-proxy >/dev/null
docker compose down -v
echo "real use, https proxy, backup and restore: all passed"
