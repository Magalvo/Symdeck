#!/usr/bin/env bash
# Builds the production image (or pulls OPANEL_IMAGE, WS-195) and checks the example install of compose.production.yaml
# (WS-062 section 6). Runs in CI (.github/workflows/image.yml) and locally with Docker:
#   bash scripts/smoke-production.sh
# It uses its own Compose project, a throwaway env file (.env.smoke, ignored by git) and
# port 3999, and removes the containers and the volume at the end, whatever happens.
set -euo pipefail
cd "$(dirname "$0")/.."

PROJECT=opanel-smoke
PORT=3999
URL="http://localhost:${PORT}"
ENV_FILE=.env.smoke
export OPANEL_ENV_FILE="$ENV_FILE" OPANEL_PORT="$PORT"
compose() { docker compose -p "$PROJECT" -f compose.production.yaml "$@"; }

fail() {
  echo "FAIL: $*" >&2
  compose logs --no-color --tail 50 >&2 || true
  exit 1
}

cleanup() {
  compose down -v --remove-orphans >/dev/null 2>&1 || true
  rm -f "$ENV_FILE"
}
trap cleanup EXIT

secret() { od -An -tx1 -N32 /dev/urandom | tr -d ' \n'; }
DB_PASSWORD="$(secret)"
APP_DB_PASSWORD="$(secret)"
SETUP_TOKEN="$(secret)"
cat >"$ENV_FILE" <<EOF
POSTGRES_PASSWORD=${DB_PASSWORD}
OPANEL_APP_DB_PASSWORD=${APP_DB_PASSWORD}
DATABASE_URL=postgres://opanel_app:${APP_DB_PASSWORD}@db:5432/opanel
MIGRATION_DATABASE_URL=postgres://opanel:${DB_PASSWORD}@db:5432/opanel
BETTER_AUTH_SECRET=$(secret)
APP_URL=${URL}
SETUP_TOKEN=${SETUP_TOKEN}
EOF

# The image's version label is package.json's version (WS-153).
export OPANEL_VERSION="$(node -p 'require("./package.json").version')"

# A published image is named by tag and digest; Compose pulls such a name and never builds
# it, so a wrong reference fails instead of building the checkout under it (WS-195).
echo "== a published reference that does not exist fails, and builds nothing"
WRONG="localhost:1/symdeck-smoke-missing:0.0.0@sha256:$(printf '0%.0s' $(seq 64))"
if OPANEL_IMAGE="$WRONG" docker compose -p "${PROJECT}-wrong" -f compose.production.yaml   up --no-start migrate >/dev/null 2>&1; then
  docker compose -p "${PROJECT}-wrong" -f compose.production.yaml down >/dev/null 2>&1 || true
  fail "Compose accepted ${WRONG}"
fi
docker compose -p "${PROJECT}-wrong" -f compose.production.yaml down >/dev/null 2>&1 || true
[[ -z "$(docker image ls -q localhost:1/symdeck-smoke-missing)" ]] ||
  fail "Compose built an image under the published name"

# The image under test (WS-195): OPANEL_IMAGE, pulled by tag and digest and never built, as
# the release workflow does; unset, the image is built from this checkout.
if [[ -n "${OPANEL_IMAGE:-}" ]]; then UP=(up -d); else UP=(up -d --build); fi
IMAGE="${OPANEL_IMAGE:-opanel-app:local}"

echo "== build or pull, and start"
compose "${UP[@]}"

echo "== the image carries version ${OPANEL_VERSION}"
label="$(docker image inspect "$IMAGE" --format '{{ index .Config.Labels "org.opencontainers.image.version" }}')"
[[ "$label" == "$OPANEL_VERSION" ]] || fail "the image's org.opencontainers.image.version is '${label}', not '${OPANEL_VERSION}'"

if [[ -n "${OPANEL_IMAGE:-}" ]]; then
  echo "== the install runs the image it pulled, and built nothing"
  for service in migrate app; do
    running="$(docker inspect --format '{{.Image}}' "$(compose ps -aq "$service")")"
    [[ "$running" == "$(docker image inspect --format '{{.Id}}' "$OPANEL_IMAGE")" ]] ||
      fail "${service} does not run ${OPANEL_IMAGE}"
  done
fi

echo "== migrate ran once and succeeded"
for _ in $(seq 1 60); do
  state="$(compose ps -a migrate --format '{{.State}} {{.ExitCode}}')"
  [[ "$state" == exited* ]] && break
  sleep 2
done
[[ "$state" == "exited 0" ]] || fail "migrate did not exit 0 (state: ${state})"

echo "== the app answers healthy"
for _ in $(seq 1 60); do
  code="$(curl -s -o /dev/null -w '%{http_code}' "${URL}/api/v1/health" || true)"
  [[ "$code" == "200" ]] && break
  sleep 2
done
[[ "$code" == "200" ]] || fail "GET /api/v1/health answered ${code}"

app="$(compose ps -q app)"
for _ in $(seq 1 30); do
  health="$(docker inspect --format '{{.State.Health.Status}}' "$app")"
  [[ "$health" == "healthy" ]] && break
  sleep 2
done
[[ "$health" == "healthy" ]] || fail "the container's health check says ${health}"

echo "== the database runs the image pinned in services.yaml (WS-126)"
pinned="$(grep -oE '^ +image: postgres:[^@ ]+@sha256:[0-9a-f]{64}' docker/production/services.yaml |
  sed 's/.*@//' || true)"
[[ -n "$pinned" ]] || fail "docker/production/services.yaml pins no digest for the database"
db_image="$(docker inspect --format '{{.Image}}' "$(compose ps -q db)")"
digests="$(docker image inspect --format '{{join .RepoDigests " "}}' "$db_image")"
[[ " ${digests} " == *"@${pinned} "* ]] || fail "the db container runs ${digests}, not ${pinned}"
compose exec -T db postgres --version

echo "== each service holds only its own secrets (WS-079)"
# Reads variable names only, never a value, so the CI log holds no secret.
env_names() { docker inspect --format '{{range .Config.Env}}{{println .}}{{end}}' "$1" | cut -d= -f1; }
check_env() {
  local service="$1" container="$2"
  shift 2
  local names forbidden
  names="$(env_names "$container")"
  for forbidden in "$@"; do
    if grep -qx "$forbidden" <<<"$names"; then
      fail "the ${service} container holds ${forbidden}"
    fi
  done
}
check_env app "$app" MIGRATION_DATABASE_URL POSTGRES_PASSWORD OPANEL_APP_DB_PASSWORD
check_env db "$(compose ps -q db)" BETTER_AUTH_SECRET SETUP_TOKEN APP_URL DATABASE_URL \
  MIGRATION_DATABASE_URL
check_env migrate "$(compose ps -aq migrate)" BETTER_AUTH_SECRET SETUP_TOKEN DATABASE_URL \
  POSTGRES_PASSWORD OPANEL_APP_DB_PASSWORD

echo "== an http: install sends no Strict-Transport-Security (WS-067)"
for path in /sign-in /api/v1/health; do
  hsts="$(curl -s -D - -o /dev/null "${URL}${path}" | tr -d '
' | grep -i '^strict-transport-security' || true)"
  [[ -z "$hsts" ]] || fail "${path} sent ${hsts}"
done

echo "== the first-run setup needs the setup token"
code="$(curl -s -o /dev/null -w '%{http_code}' -X POST "${URL}/api/v1/setup" \
  -H "Content-Type: application/json" -H "Origin: ${URL}" \
  --data '{"name":"Smoke","email":"smoke@example.com","password":"a smoke test password, long enough"}')"
[[ "$code" == "403" ]] || fail "POST /api/v1/setup without the token answered ${code}"

echo "== the app is published on the loopback interface only"
binding="$(compose port app 3000)"
[[ "$binding" == 127.0.0.1:* ]] || fail "the app is published on ${binding}"

echo "== the app runs as a non-root user"
uid="$(compose exec -T app id -u)"
[[ "$uid" != "0" ]] || fail "the app runs as root"

echo "== no development dependency in the image"
dev="$(compose exec -T app sh -c 'ls node_modules/.bin' | grep -xE 'tsx|vitest|playwright|drizzle-kit|eslint' || true)"
[[ -z "$dev" ]] || fail "development dependencies in the image: ${dev}"

echo "== the app connects as the runtime role (WS-063)"
users="$(compose exec -T db psql -U opanel -d opanel -tAc   "select string_agg(distinct usename, ',') from pg_stat_activity
   where datname = 'opanel' and backend_type = 'client backend' and pid <> pg_backend_pid()")"
[[ "$users" == "opanel_app" ]] || fail "the app's connections use: ${users}"

echo "== the runtime role cannot truncate the audit log"
set +e
output="$(compose exec -T -e PGPASSWORD="$APP_DB_PASSWORD" db   psql -h 127.0.0.1 -U opanel_app -d opanel -c "truncate audit_log" 2>&1)"
status=$?
set -e
[[ $status -ne 0 && "$output" == *"permission denied"* ]] || fail "truncate as opanel_app: ${output}"

echo "== migrate again: nothing to do, exits 0"
compose run --rm -T migrate >/dev/null || fail "a second migrate failed"

echo "== migrate with a wrong password fails and does not print it"
set +e
output="$(compose run --rm -T \
  -e MIGRATION_DATABASE_URL="postgres://opanel:wrong-smoke-password@db:5432/opanel" migrate 2>&1)"
status=$?
set -e
[[ $status -ne 0 ]] || fail "migrate with a wrong password exited 0"
[[ "$output" != *wrong-smoke-password* ]] || fail "migrate printed the password"
[[ "$output" == *"Migrations failed:"* ]] || fail "migrate printed no failure line: ${output}"

echo "== a bad environment stops the app with the validation message"
set +e
output="$(compose run --rm -T --no-deps -e APP_URL=not-a-url app 2>&1)"
status=$?
set -e
[[ $status -ne 0 ]] || fail "the app started with APP_URL=not-a-url"
[[ "$output" == *"Invalid environment configuration"* ]] || fail "no validation message: ${output}"

echo "== recover-admin prints a link for the Admin, and refuses anyone else (WS-065)"
body="{\"name\":\"Smoke Admin\",\"email\":\"smoke.admin@example.com\","
body+="\"password\":\"a smoke admin password, long enough\",\"setupToken\":\"${SETUP_TOKEN}\"}"
code="$(curl -s -o /dev/null -w '%{http_code}' -X POST "${URL}/api/v1/setup" \
  -H "Content-Type: application/json" -H "Origin: ${URL}" --data "$body")"
[[ "$code" == 2* ]] || fail "setup with the token answered ${code}"
output="$(compose run --rm -T --no-deps app node dist/recover-admin.mjs --email smoke.admin@example.com 2>&1)" ||
  fail "recover-admin failed: ${output}"
[[ "$output" == *"${URL}/accept#"* ]] || fail "recover-admin printed no link: ${output}"
set +e
output="$(compose run --rm -T --no-deps app node dist/recover-admin.mjs --email nobody@example.com 2>&1)"
status=$?
set -e
[[ $status -eq 1 && "$output" == *"No human account"* ]] || fail "recover-admin for nobody: ${status} ${output}"

echo "== a failed query leaves no request data in the logs (WS-069)"
COOKIES="$(mktemp)"
code="$(curl -s -c "$COOKIES" -o /dev/null -w '%{http_code}' -X POST "${URL}/api/v1/auth/sign-in" \
  -H "Content-Type: application/json" -H "Origin: ${URL}" \
  --data '{"email":"smoke.admin@example.com","password":"a smoke admin password, long enough"}')"
[[ "$code" == 2* ]] || fail "signing in as the Admin answered ${code}"
# The session cookie's value is the token, a dot, and its signature.
cookie="$(grep 'session_token' "$COOKIES" | awk '{print $NF}')"
token="${cookie%%.*}"
[[ ${#token} -ge 20 ]] || fail "no session token in the cookie jar"
since="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
sleep 1
owner_psql() { compose exec -T db psql -U opanel -d opanel -v ON_ERROR_STOP=1 -qtAc "$1"; }
owner_psql "revoke all on sessions from opanel_app"
curl -s -b "$COOKIES" -o /dev/null "${URL}/projects" || true
curl -s -b "$COOKIES" -o /dev/null "${URL}/api/v1/me" || true
curl -s -b "$COOKIES" -o /dev/null -X POST "${URL}/api/v1/auth/sign-in" \
  -H "Content-Type: application/json" -H "Origin: ${URL}" \
  --data '{"email":"smoke.admin@example.com","password":"a smoke admin password, long enough"}' || true
sleep 1
logs="$(compose logs --no-color --since "$since" app 2>&1)"
owner_psql "grant select, insert, update, delete on sessions to opanel_app"
[[ "$logs" != *"$token"* ]] || fail "the session token is in the app's log"
[[ "$logs" != *"params:"* && "$logs" != *"Failed query"* ]] || fail "a failed query is in the app's log"
[[ "$logs" == *"DrizzleQueryError code=42501"* ]] || fail "no safe line for the failed query: ${logs: -400}"
code="$(curl -s -b "$COOKIES" -o /dev/null -w '%{http_code}' "${URL}/api/v1/me")"
rm -f "$COOKIES"
[[ "$code" == "200" ]] || fail "with its rights back, GET /api/v1/me answered ${code}"

echo "== maintenance runs in the image and says what it deleted (WS-066)"
output="$(compose run --rm -T --no-deps app node dist/maintenance.mjs 2>&1)" || fail "maintenance failed: ${output}"
[[ "$output" == *"Deleted "*" expired sessions, "*" verifications."* ]] ||
  fail "maintenance printed: ${output}"

echo "== a migration the app does not know stops it, with the message (WS-064)"
owner_sql() { compose exec -T db psql -U opanel -d opanel -qtAc "$1"; }
owner_sql "insert into drizzle.__drizzle_migrations (hash, created_at) values ('smoke-future', 9999999999999)"
compose restart app >/dev/null
for _ in $(seq 1 30); do
  logs="$(compose logs --no-color app 2>&1)"
  [[ "$logs" == *"does not know"* ]] && break
  sleep 2
done
[[ "$logs" == *"does not know"* ]] || fail "the app did not refuse an unknown migration"

echo "== once it is gone, the app starts and is healthy again"
owner_sql "delete from drizzle.__drizzle_migrations where hash = 'smoke-future'"
compose restart app >/dev/null
for _ in $(seq 1 60); do
  health="$(docker inspect --format '{{.State.Health.Status}}' "$(compose ps -q app)")"
  [[ "$health" == "healthy" ]] && break
  sleep 2
done
[[ "$health" == "healthy" ]] || fail "the app is ${health} after the unknown migration was removed"

echo "OK: the production image and the example install pass every check."
