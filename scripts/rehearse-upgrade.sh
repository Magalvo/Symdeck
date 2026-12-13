#!/usr/bin/env bash
# Rehearses the upgrade, and going back, of docs/operations.md on the example install
# (WS-146): from an earlier revision of this repository to HEAD and back, with the guide's
# own commands. Runs in CI (.github/workflows/image.yml, .github/workflows/release.yml) and
# locally with Docker, Git and Node.js, from a clone with its full history and its tags:
#   bash scripts/rehearse-upgrade.sh
#
# The old revision is OPANEL_UPGRADE_FROM (a tag or a commit), else the newest release, else
# the commit below (WS-195). The new version's image is pulled when OPANEL_IMAGE names it (a
# reference by tag and digest, as a release's notes give it; the release workflow's own
# registry), and built from HEAD otherwise; the failures rehearsed on the way build theirs.
#
# The commands are the Bash blocks of the guide that follow a `<!-- rehearsed: name -->` line;
# OPANEL_REHEARSAL_GUIDE names another guide to read them from. They carry no project name,
# and the example's own is `opanel`, as a developer's: the script runs them under its own
# COMPOSE_PROJECT_NAME, in a clone of its own, and refuses to run one unless Compose resolves
# to that project and that project's volume. Port 3995. At the end, whatever happens, it
# removes all it created and gives `opanel-app:local` back to the image that had it.
set -euo pipefail
# A command that fails while its output is redirected runs the EXIT trap redirected too.
exec 3>&1 4>&2
cd "$(dirname "$0")/.."
REPOSITORY="$PWD"

# The commit an install is upgraded from while there is no release: the end of WT-09
# (2026-11-27), four migrations behind the first upgrade rehearsed. A release replaces it.
FALLBACK_COMMIT=4da0784
NEWEST_RELEASE="$(git tag --list 'v[0-9]*' | grep -v -- '-rc\.' | sort -V | tail -1 || true)"
OLD_COMMIT="${OPANEL_UPGRADE_FROM:-${NEWEST_RELEASE:-$FALLBACK_COMMIT}}"
NEW_COMMIT="$(git rev-parse HEAD)"
# The image to pull for the new version; the guide's commands read OPANEL_IMAGE from the
# env file only, as an install's do.
PULL_IMAGE="${OPANEL_IMAGE:-}"
unset OPANEL_IMAGE
GUIDE="$(realpath "${OPANEL_REHEARSAL_GUIDE:-docs/operations.md}")"

PROJECT=opanel-upgrade-rehearsal
VOLUME="${PROJECT}_db-data"
PORT=3995
URL="http://localhost:${PORT}"
KEPT=opanel-app:upgrade-rehearsal-kept
NEW_IMAGE=opanel-app:upgrade-rehearsal-new
export COMPOSE_PROJECT_NAME="$PROJECT" OPANEL_PORT="$PORT"
unset OPANEL_ENV_FILE COMPOSE_FILE COMPOSE_PROFILES COMPOSE_ENV_FILES

refuse() {
  echo "REFUSED: $*" >&2
  exit 1
}

for tool in node git docker curl; do
  command -v "$tool" >/dev/null || refuse "this script needs ${tool} on the PATH"
done
git cat-file -e "${OLD_COMMIT}^{commit}" 2>/dev/null ||
  refuse "this clone does not have ${OLD_COMMIT}: it needs the full history and the tags"
if [[ -n "$PULL_IMAGE" && ! "$PULL_IMAGE" =~ @sha256:[0-9a-f]{64}$ ]]; then
  refuse "OPANEL_IMAGE must name the image by tag and digest: ${PULL_IMAGE}"
fi

image_id() { docker image inspect --format '{{.Id}}' "$1" 2>/dev/null; }
leftovers() {
  docker ps -aq --filter "label=com.docker.compose.project=${PROJECT}"
  docker volume ls -q --filter "label=com.docker.compose.project=${PROJECT}"
  docker network ls -q --filter "label=com.docker.compose.project=${PROJECT}"
  docker volume ls -q --filter "name=^${VOLUME}$"
}
docker info >/dev/null 2>&1 || refuse "Docker does not answer"
[[ -z "$(leftovers)" ]] ||
  refuse "the Compose project ${PROJECT} exists: another run, or the remains of a killed one"
if image_id "$KEPT" >/dev/null; then
  refuse "a killed run left ${KEPT}, the host's opanel-app:local: give it back with" \
    "'docker tag ${KEPT} opanel-app:local', then 'docker image rm ${KEPT}'"
fi

WORK="$(mktemp -d)"
CLONE="${WORK}/opanel"
COOKIES="${WORK}/cookies"
OLD=""                    # the old revision's short name
OLD_REF=opanel-app:local  # the old image, as the guide names it: the old install built it
NEW_REF=""                # the new image, as the guide names it
TAGS=("$NEW_IMAGE")
IMAGES_BEFORE="$(docker image ls -aq --no-trunc | sort -u)"
LOCAL_BEFORE="$(image_id opanel-app:local || true)"
OWNED="" # set once this run may have created something in Docker

compose() { (cd "$CLONE" && docker compose -p "$PROJECT" -f compose.production.yaml "$@"); }

cleanup() {
  local status=$? left id tag
  set +e
  trap - EXIT
  exec 1>&3 2>&4
  if [[ -n "$OWNED" ]]; then
    if [[ $status -ne 0 ]]; then
      echo "== the install's last log lines" >&2
      compose logs --no-color --tail 30 >&2
    fi
    echo "== clean up"
    compose down -v --remove-orphans >/dev/null 2>&1
    docker ps -aq --filter "label=com.docker.compose.project=${PROJECT}" |
      while read -r id; do docker rm -f "$id" >/dev/null; done
    if [[ -n "$LOCAL_BEFORE" ]]; then
      docker tag "$KEPT" opanel-app:local && docker image rm "$KEPT" >/dev/null
    else
      docker image rm opanel-app:local >/dev/null 2>&1
    fi
    for tag in "${TAGS[@]}"; do docker image rm "$tag" >/dev/null 2>&1; done
    # Images this run built and that no tag holds any more.
    sort -u "${WORK}/built" 2>/dev/null | while read -r id; do
      grep -qx "$id" <<<"$IMAGES_BEFORE" || docker image rm "$id" >/dev/null 2>&1
    done
    left="$(leftovers)$(sort -u "${WORK}/built" 2>/dev/null | while read -r id; do
      grep -qx "$id" <<<"$IMAGES_BEFORE" || image_id "$id"
    done)"
    if [[ -n "$left" || "$(image_id opanel-app:local)" != "$LOCAL_BEFORE" ]]; then
      echo "FAIL: cleaning up left something behind: ${left:-opanel-app:local changed}" >&2
      status=1
    else
      echo "clean: no container, volume, network or image is left; opanel-app:local is" \
        "${LOCAL_BEFORE:-unset}, as before"
    fi
  fi
  cd "$REPOSITORY" && rm -rf "$WORK"
  [[ -e "$WORK" ]] && echo "FAIL: ${WORK} is left behind" >&2 && status=1
  [[ $status -eq 0 ]] && echo "OK: the guide's upgrade and its way back lose no accepted write."
  exit "$status"
}
trap cleanup EXIT

fail() {
  echo "FAIL: $*" >&4
  exit 1
}

# One named block of the guide, unindented; the same reading as `guideBlocks` of
# scripts/doc-checks.ts.
block_text() {
  node -e '
    const [guide, name] = process.argv.slice(1);
    const text = require("fs").readFileSync(guide, "utf8").replaceAll("\r\n", "\n");
    const block = /^[ \t]*<!-- rehearsed: ([\w-]+) -->\n(?:[ \t]*\n)?([ \t]*)```bash\n([\s\S]*?)^\2```$/gm;
    const found = [...text.matchAll(block)].filter((match) => match[1] === name);
    if (found.length !== 1) {
      console.error(`FAIL: the guide has ${found.length} blocks named "${name}", not one`);
      process.exit(1);
    }
    process.stdout.write(found[0][3].replaceAll(new RegExp("^" + found[0][2], "gm"), ""));
  ' "$GUIDE" "$1"
}

# Stops unless the guide's commands, run in the clone, act on this rehearsal's own project.
assert_project() {
  local resolved
  resolved="$(cd "$CLONE" && docker compose -f compose.production.yaml config --format json |
    node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const j=JSON.parse(s);
      console.log(j.name+" "+j.volumes["db-data"].name)})')"
  [[ "$resolved" == "${PROJECT} ${VOLUME}" ]] ||
    fail "REFUSED: Compose resolves to '${resolved}', not '${PROJECT} ${VOLUME}'"
}

# Runs one block of the guide as an operator would, in the clone, with the placeholders
# filled in: VERSION, OLD, OLD_REF, NEW_REF, BACKUP and the Admin's email. A crontab line
# loses its schedule and its `cd`: cron runs it in the checkout. SHIM is Bash put before it,
# AFTER what follows it on the same line. Leaves the output in ${WORK}/out and answers the
# block's exit code.
VERSION="" BACKUP="" SHIM="" AFTER=""
guide_block() {
  local text status=0
  text="$(block_text "$1")" || fail "no block to run"
  text="${text//<version>/$VERSION}"
  text="${text//<old revision>/$OLD}"
  text="${text//<old image>/$OLD_REF}"
  text="${text//<new image>/$NEW_REF}"
  text="${text//<backup>/$BACKUP}"
  text="${text//<admin email>/upgrade.admin@example.com}"
  if [[ "$1" == *-cron ]]; then
    text="$(sed -E 's|^([^ ]+ ){5}cd [^ ]+ && ||' <<<"$text")"
    [[ "$text" == docker\ * ]] || fail "the crontab line '$1' is not a schedule, a cd and a command"
  fi
  text="${text//127.0.0.1:3000/127.0.0.1:$PORT}"
  [[ "$text" =~ \<[a-z\ ]+\> ]] && fail "the block '$1' has an unknown placeholder"
  assert_project
  echo "   -- guide: $1"
  # A Git Bash that rewrites /dev/null in arguments is told not to.
  (cd "$CLONE" && MSYS_NO_PATHCONV=1 "$BASH" -e -c "${SHIM}
${text}${AFTER}") >"${WORK}/out" 2>&1 || status=$?
  grep -vE '^ *(Container|Network|Volume|Image) |^#[0-9]|^ *$' "${WORK}/out" | tail -8 | sed 's/^/      /' || true
  if [[ "$1" == *build* ]]; then image_id "$NEW_REF" >>"${WORK}/built" || true; fi
  return "$status"
}
run() { guide_block "$1" || fail "the guide's block '$1' failed"; }

secret() { od -An -tx1 -N32 /dev/urandom | tr -d ' \n'; }
# One field of a JSON document on stdin, by a JavaScript path such as `.items[0].id`.
field() { node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{
  const v=eval("JSON.parse(s)"+process.argv[1]);process.stdout.write(String(v))})' "$1"; }
reduce() { node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{
  const keep=process.argv[1].split(","),pick=o=>Object.fromEntries(keep.map(k=>[k,o[k]]));
  const j=JSON.parse(s);console.log(JSON.stringify(j.items?j.items.map(pick):pick(j),null,1))})' "$1"; }
api() { curl -sS -b "$COOKIES" -c "$COOKIES" -H "Origin: ${URL}" "$@"; }
send() {
  local method=$1 path=$2 data=$3
  shift 3
  api -X "$method" "${URL}/api/v1${path}" -H "Content-Type: application/json" --data "$data" "$@"
}

wait_healthy() {
  local id health=""
  for _ in $(seq 1 60); do
    id="$(compose ps -q app)"
    health="$(docker inspect --format '{{.State.Health.Status}}' "${id:-none}" 2>/dev/null || true)"
    [[ "$health" == "healthy" ]] && break
    sleep 1
  done
  [[ "$health" == "healthy" ]] || fail "the app's container is ${health:-missing}"
}
app_image() { docker inspect --format '{{.Image}}' "$(compose ps -aq app)"; }
app_state() { docker inspect --format '{{.State.Status}}' "$(compose ps -aq app)"; }

sql_in() { compose exec -T db psql -U opanel -d "$1" -v ON_ERROR_STOP=1 -qtAc "$2"; }
sql() { sql_in opanel "$1"; }
databases() { sql_in postgres "select string_agg(datname, ' ' order by datname) from pg_database where datname like 'opanel%'"; }
migrations() { sql "select count(*) from drizzle.__drizzle_migrations"; }
# The rows of every application table there was on the old revision.
row_counts() {
  sql "select table_name || ' ' ||
      (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %I.%I',
        table_schema, table_name), false, true, '')))[1]::text
    from information_schema.tables
    where table_schema = 'public' and table_type = 'BASE TABLE'
      and table_name = any (string_to_array('${OLD_TABLES}', ','))
    order by 1"
}
# Every right anyone has on a table, a sequence, a schema, or by default, and who owns it.
rights() {
  sql "select relname || ' ' || relowner::regrole || ' ' || coalesce(relacl::text, '-')
         from pg_class where relnamespace in ('public'::regnamespace, 'drizzle'::regnamespace)
       union all select nspname || ' ' || coalesce(nspacl::text, '-')
         from pg_namespace where nspname in ('public', 'drizzle')
       union all select 'default ' || defaclobjtype::text || ' ' || defaclacl::text from pg_default_acl
       order by 1"
}
api_view() {
  api "${URL}/api/v1/projects/UPG" | reduce id,key,name,version
  api "${URL}/api/v1/projects/UPG/tasks" | reduce id,key,title,columnId,version,parent,epicId
  api "${URL}/api/v1/projects/UPG/backlog" | reduce id,key,title,columnId,version
  api "${URL}/api/v1/projects/UPG/epics" | reduce id,title
  api "${URL}/api/v1/tasks/${TASK}/comments" | reduce id,body,author
}
title() { api "${URL}/api/v1/tasks/${TASK}" | field .title; }
edit() {
  local version code
  version="$(api "${URL}/api/v1/tasks/${TASK}" | field .version)"
  code="$(send PATCH "/tasks/${TASK}" "{\"title\":\"$1\",\"version\":${version}}" \
    -o "${WORK}/edit.json" -w '%{http_code}')"
  [[ "$code" == 200 ]] || fail "the edit '$1' answered ${code}"
}
sign_in() {
  local code
  rm -f "$COOKIES"
  code="$(send POST /auth/sign-in \
    '{"email":"upgrade.admin@example.com","password":"an upgrade admin password, long enough"}' \
    -o "${WORK}/sign-in.json" -w '%{http_code}')"
  [[ "$code" == 2* ]] || fail "signing in answered ${code}"
}

# The operator's crontab: the guide's line, "Maintenance". Paused and resumed where the guide
# says so; due after every step, it runs unless it is paused.
PAUSED=""
maintenance_due() {
  [[ -n "$PAUSED" ]] && return 0
  # The output of the block before it stays in ${WORK}/out, for whoever reads it next.
  cp "${WORK}/out" "${WORK}/before-maintenance" 2>/dev/null || : >"${WORK}/before-maintenance"
  guide_block maintenance-cron || fail "maintenance failed: $(tail -3 "${WORK}/out")"
  grep -q "Deleted " "${WORK}/out" || fail "maintenance deleted nothing"
  mv "${WORK}/before-maintenance" "${WORK}/out"
}
# The crontab line run although the guide paused it: the operator forgot (WS-244). The
# guide's line starts the app alone, so it must not migrate.
forgotten_maintenance() {
  local paused="$PAUSED"
  PAUSED=""
  maintenance_due
  PAUSED="$paused"
  [[ "$(migrations)" == "$OLD_MIGRATIONS" ]] ||
    fail "$1: a maintenance run left $(migrations) migrations, not ${OLD_MIGRATIONS}: it migrated"
}
# Steps that must leave the old schema, whatever the crontab did.
old_schema() {
  maintenance_due
  [[ "$(migrations)" == "$OLD_MIGRATIONS" ]] ||
    fail "$1: the database has $(migrations) migrations, not ${OLD_MIGRATIONS}: something migrated it"
}
pause() {
  PAUSED=1
  run upgrade-runs
  if grep -q -- '-app-run-.* running' "${WORK}/out"; then fail "a run of the app is in progress"; fi
}
resume() { PAUSED=""; }
backups() { (cd "$CLONE" && find . -maxdepth 1 -name 'opanel-*.dump' | sort); }
back_up() {
  run back-up
  BACKUP="$(sed -n 's/^Backup: //p' "${WORK}/out")"
  [[ -s "${CLONE}/${BACKUP:-none}" ]] || fail "no backup file named '${BACKUP}'"
}
# The new image's name, as the guide's build gives it, for the revision $1.
name_built_image() {
  VERSION="$1"
  NEW_REF="opanel-app:$(git -C "$CLONE" rev-parse --short "$1")"
  TAGS+=("$NEW_REF")
}
# The upgrade up to the app being stopped, for the revision $1 built; $2 is edited in at the
# last moment before the stop.
build_and_stop() {
  name_built_image "$1"
  pause
  run upgrade-build
  old_schema "after the build"
  edit "$2"
  run upgrade-stop
  old_schema "after the stop"
}
on_old_version() {
  wait_healthy
  [[ "$(app_image)" == "$OLD_IMAGE_ID" ]] || fail "$1: the app does not run the old image"
  [[ "$(image_id opanel-app:local)" == "$OLD_IMAGE_ID" ]] ||
    fail "$1: opanel-app:local is not the old image"
  named="$(sed -n 's/^OPANEL_IMAGE=//p' "${CLONE}/.env.production")"
  [[ -z "$named" || "$named" == "$OLD_REF" ]] || fail "$1: the env file names ${named}"
  [[ "$(git -C "$CLONE" rev-parse --short HEAD)" == "$OLD" ]] ||
    fail "$1: the checkout is not the old revision"
}

echo "== prepare: a clone at ${OLD_COMMIT}, to be upgraded to ${NEW_COMMIT:0:7}"
git clone -q -c advice.detachedHead=false "$REPOSITORY" "$CLONE"
git -C "$CLONE" checkout -q --detach "$OLD_COMMIT"
OLD="$(git -C "$CLONE" rev-parse --short HEAD)"
git -C "$CLONE" cat-file -e "${NEW_COMMIT}^{commit}" || fail "the clone does not have ${NEW_COMMIT}"
for tag in "${TAGS[@]}" "opanel-app:$(git -C "$CLONE" rev-parse --short "$NEW_COMMIT")"; do
  if image_id "$tag" >/dev/null; then refuse "this host already has an image ${tag}"; fi
done
DB_PASSWORD="$(secret)"
APP_DB_PASSWORD="$(secret)"
SETUP_TOKEN="$(secret)"
cat >"${CLONE}/.env.production" <<EOF
POSTGRES_PASSWORD=${DB_PASSWORD}
OPANEL_APP_DB_PASSWORD=${APP_DB_PASSWORD}
DATABASE_URL=postgres://opanel_app:${APP_DB_PASSWORD}@db:5432/opanel
MIGRATION_DATABASE_URL=postgres://opanel:${DB_PASSWORD}@db:5432/opanel
BETTER_AUTH_SECRET=$(secret)
APP_URL=${URL}
SETUP_TOKEN=${SETUP_TOKEN}
EOF
assert_project
if [[ -n "$LOCAL_BEFORE" ]]; then docker tag opanel-app:local "$KEPT"; fi
OWNED=1

echo "== install the old revision and seed it through the API"
compose up -d --build >"${WORK}/out" 2>&1 || fail "the install failed: $(tail -5 "${WORK}/out")"
wait_healthy
OLD_IMAGE_ID="$(image_id opanel-app:local)"
echo "$OLD_IMAGE_ID" >>"${WORK}/built"
docker compose ls --format json | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>
  process.exit(JSON.parse(s).some(p=>p.Name===process.argv[1])?0:1))' "$PROJECT" ||
  fail "docker compose ls does not show ${PROJECT}"
mounted="$(docker inspect --format '{{range .Mounts}}{{if .Name}}{{.Name}}{{end}}{{end}}' "$(compose ps -q db)")"
[[ "$mounted" == "$VOLUME" ]] || fail "the database's volume is ${mounted}"
body="{\"name\":\"Upgrade Admin\",\"email\":\"upgrade.admin@example.com\","
body+="\"password\":\"an upgrade admin password, long enough\",\"setupToken\":\"${SETUP_TOKEN}\"}"
code="$(send POST /setup "$body" -o "${WORK}/setup.json" -w '%{http_code}')"
[[ "$code" == 2* ]] || fail "setup answered ${code}"
send POST /projects '{"key":"UPG","name":"Upgraded"}' | field .key | grep -qx UPG || fail "no project"
epic="$(send POST /projects/UPG/epics '{"title":"An epic"}' | field .id)"
TASK="$(send POST /projects/UPG/tasks "{\"title\":\"The parent\",\"epicId\":\"${epic}\"}" | field .id)"
send POST /projects/UPG/tasks "{\"title\":\"The sub-task\",\"parentId\":\"${TASK}\"}" |
  field .parent.id | grep -qx "$TASK" || fail "no sub-task"
send POST /projects/UPG/tasks '{"title":"In the backlog","columnId":null}' |
  field .columnId | grep -qx null || fail "no backlog task"
send POST "/tasks/${TASK}/comments" '{"body":"A comment, **in Markdown**."}' |
  field .id | grep -qE '^[0-9a-f-]{36}$' || fail "no comment"
OLD_MIGRATIONS="$(migrations)"
OLD_TABLES="$(sql "select string_agg(table_name, ',') from information_schema.tables where table_schema = 'public'")"
OLD_RIGHTS="$(rights)"

echo "== a run of the app in progress is seen before anything is built"
running="$(compose run --rm -d --no-deps app node -e 'setTimeout(() => {}, 120000)' 2>/dev/null | tail -1)"
run upgrade-runs
grep -q -- '-app-run-.* running' "${WORK}/out" || fail "the guide's command does not show a run in progress"
docker rm -f "$running" >/dev/null
for _ in $(seq 1 10); do
  [[ -z "$(docker ps -aq --filter "label=com.docker.compose.project=${PROJECT}" --filter label=com.docker.compose.oneoff=True)" ]] && break
  sleep 1
done

echo "== a scheduled backup is made while the app runs"
back_up
earlier="$BACKUP"
cp "${CLONE}/${earlier}" "${WORK}/earlier"
[[ "$(stat -c %a "${CLONE}/${earlier}")" == 600 || "$OSTYPE" == msys ]] ||
  fail "others can read the backup"

echo "== two backups in the same second: the second is refused, the first untouched"
same="${earlier#opanel-}"
SHIM="date() { echo '${same%.dump}'; }"
if guide_block back-up; then fail "a backup took the name of another"; fi
if grep -q '^Backup:' "${WORK}/out"; then fail "a refused backup was announced"; fi
cmp -s "${CLONE}/${earlier}" "${WORK}/earlier" || fail "the earlier backup changed"
echo "another backup is being written" >"${CLONE}/opanel-20000101T000000Z.dump.part"
cp "${CLONE}/opanel-20000101T000000Z.dump.part" "${WORK}/part"
SHIM="date() { echo 20000101T000000Z; }"
if guide_block back-up; then fail "a backup overwrote one being written"; fi
cmp -s "${CLONE}/opanel-20000101T000000Z.dump.part" "${WORK}/part" ||
  fail "a backup overwrote one being written"
rm "${CLONE}/opanel-20000101T000000Z.dump.part" "${CLONE}/${earlier}.part" 2>/dev/null || true
SHIM=""

echo "== a dump that fails, or is read as bad, stops '( ... ) && next' too"
before="$(backups)"
for broken in 'command docker "$@" | head -c 5000; return 1' \
  'command docker "$@" | head -c 5000; return 0'; do
  SHIM='set +e
docker() { case " $* " in *" pg_dump "*) '"$broken"' ;; *) command docker "$@" ;; esac; }'
  AFTER=" && touch '${CLONE}/next-ran'"
  if guide_block back-up; then fail "a bad backup succeeded inside '( ... ) && next'"; fi
  [[ ! -e "${CLONE}/next-ran" ]] || fail "what followed a bad backup ran"
  [[ "$(backups)" == "$before" ]] || fail "a bad backup got its name"
  rm -f "$CLONE"/opanel-*.dump.part
done
SHIM="" AFTER=""

echo "== a build that fails: nothing that runs changes, and the upgrade is abandoned"
NEW_REF=""
git -C "$CLONE" checkout -q --detach "$NEW_COMMIT"
printf 'FROM scratch\nCOPY no-such-file /\n' >"${CLONE}/Dockerfile"
git -C "$CLONE" -c user.name=rehearsal -c user.email=rehearsal@example.com \
  commit -qam "a build that fails"
unbuildable="$(git -C "$CLONE" rev-parse HEAD)"
git -C "$CLONE" checkout -q --detach "$OLD"
name_built_image "$unbuildable"
pause
if guide_block upgrade-build; then fail "the build did not fail"; fi
[[ "$(app_state)" == running ]] || fail "a failed build stopped the app"
run upgrade-abandon
on_old_version "after a failed build"
resume
old_schema "after a failed build"

echo "== a truncated backup is refused, and the upgrade stops (the new image is built here)"
build_and_stop "$NEW_COMMIT" "Edited before the truncated backup"
docker tag "$NEW_REF" "$NEW_IMAGE"
before="$(backups)"
for cut in 'head -c -1' 'head -c 20000'; do
  SHIM='docker() { case " $* " in *" pg_dump "*)
    command docker "$@" >|'"'${WORK}/full'; ${cut} '${WORK}/full'"' ;; *) command docker "$@" ;; esac; }'
  if guide_block back-up; then fail "a backup truncated with '${cut}' was accepted"; fi
  [[ "$(backups)" == "$before" ]] || fail "a truncated backup got its name"
  sleep 1
done
SHIM=""
cmp -s "${CLONE}/${earlier}" "${WORK}/earlier" || fail "the earlier backup changed"
[[ "$(app_state)" == exited ]] || fail "the app is $(app_state) after a refused backup"
run upgrade-abandon
on_old_version "after a refused backup"
resume
old_schema "after a refused backup"
[[ "$(title)" == "Edited before the truncated backup" ]] || fail "the edit is lost: $(title)"
rm -f "$CLONE"/opanel-*.dump.part

echo "== a migrate that fails leaves the old schema; the old image starts with no restore"
git -C "$CLONE" checkout -q --detach "$NEW_COMMIT"
printf 'FROM %s\nCOPY src/server/db/migrations ./src/server/db/migrations\n' "$NEW_IMAGE" \
  >"${CLONE}/Dockerfile"
(cd "$CLONE" && node -e '
  const fs = require("fs"), dir = "src/server/db/migrations/", path = dir + "meta/_journal.json";
  const journal = JSON.parse(fs.readFileSync(path, "utf8")), last = journal.entries.at(-1);
  journal.entries.push({ ...last, idx: last.idx + 1, when: last.when + 1, tag: "9999_rehearsal" });
  fs.writeFileSync(path, JSON.stringify(journal));
  const step = "\n--> statement-breakpoint\n";
  fs.writeFileSync(dir + "9999_rehearsal.sql", ["update tasks set title = $$broken$$;",
    "create table rehearsal_broken (a integer);", "select 1 / 0;"].join(step));')
git -C "$CLONE" add -A src Dockerfile
git -C "$CLONE" -c user.name=rehearsal -c user.email=rehearsal@example.com \
  commit -qm "a migration that writes and then fails"
broken="$(git -C "$CLONE" rev-parse HEAD)"
git -C "$CLONE" checkout -q --detach "$OLD"
build_and_stop "$broken" "Edited before the failed migrate"
back_up
old_schema "after the backup"
run upgrade-name
if guide_block upgrade-migrate; then fail "the throwaway migration did not fail"; fi
grep -q "Migrations failed: .*code=22012" "${WORK}/out" ||
  fail "migrate failed for another reason: $(tail -3 "${WORK}/out")"
old_schema "after the failed migrate"
[[ "$(sql "select to_regclass('rehearsal_broken') is null and to_regclass('sprints') is null")" == t ]] ||
  fail "a failed migrate left a table behind"
[[ "$(sql "select count(*) from tasks where title = 'broken'")" == 0 ]] || fail "it left a write behind"
run old-version
on_old_version "after the failed migrate"
[[ "$(databases)" == opanel ]] || fail "a restore was needed: $(databases)"
resume
old_schema "after going back from the failed migrate"
[[ "$(title)" == "Edited before the failed migrate" ]] || fail "the edit is lost: $(title)"

echo "== a new version that migrated and never started goes back by the restore (WS-244)"
git -C "$CLONE" checkout -q --detach "$NEW_COMMIT"
printf 'FROM %s\nCMD ["node", "-e", "process.exit(1)"]\n' "$NEW_IMAGE" >"${CLONE}/Dockerfile"
git -C "$CLONE" -c user.name=rehearsal -c user.email=rehearsal@example.com \
  commit -qam "a version whose app never starts"
never_starts="$(git -C "$CLONE" rev-parse HEAD)"
git -C "$CLONE" checkout -q --detach "$OLD"
build_and_stop "$never_starts" "Edited before the version that never starts"
back_up
old_schema "after the backup"
run upgrade-name
forgotten_maintenance "after the image is named, before migrate"
run upgrade-migrate
[[ "$(migrations)" -gt "$OLD_MIGRATIONS" ]] || fail "the new version's migrate applied nothing"
run upgrade-start
# Its app exits at once and its restart policy starts it again: wait until Docker shows it.
for _ in $(seq 1 30); do
  state="$(app_state)"
  [[ "$state" == restarting || "$state" == exited ]] && break
  sleep 1
done
[[ "$state" == restarting || "$state" == exited ]] || fail "the version that never starts is ${state}"
if guide_block upgrade-check; then fail "the version that never starts answered its check"; fi
pause
run back-stop
run back-restore
run back-swap
forgotten_maintenance "after the swap, while the env file names the new image"
run old-version
on_old_version "after going back from a version that never started"
[[ "$(databases)" == "opanel opanel_replaced" ]] || fail "the databases are $(databases)"
resume
old_schema "after going back from a version that never started"
[[ "$(title)" == "Edited before the version that never starts" ]] || fail "the edit is lost: $(title)"
run back-drop
[[ "$(databases)" == opanel ]] || fail "the kept database is still there: $(databases)"

VERSION="$NEW_COMMIT"
if [[ -n "$PULL_IMAGE" ]]; then
  echo "== upgrade, pulling ${PULL_IMAGE}"
  NEW_REF="$PULL_IMAGE"
  TAGS+=("$NEW_REF")
  pause
  run upgrade-pull
  old_schema "after the pull"
else
  echo "== upgrade, building"
  name_built_image "$NEW_COMMIT"
  pause
  run upgrade-build
  old_schema "after the build"
fi
edit "Edited just before the stop"
api_view >"${WORK}/api.before"
grep -q "Edited just before the stop" "${WORK}/api.before" || fail "the edit is not in the API"
grep -q "in Markdown" "${WORK}/api.before" || fail "the seeded comment is not in the API"
grep -q "In the backlog" "${WORK}/api.before" || fail "the backlog task is not in the API"
started=$SECONDS
run upgrade-stop
old_schema "after the stop"
row_counts >"${WORK}/counts.before"
back_up
upgrade_backup="$BACKUP"
old_schema "after the backup"
run upgrade-name
run upgrade-migrate
run upgrade-start
wait_healthy
upgrade_outage=$((SECONDS - started))
run upgrade-check
[[ "$(app_image)" == "$(image_id "$NEW_REF")" && "$(app_image)" != "$OLD_IMAGE_ID" ]] ||
  fail "the app does not run the new image ${NEW_REF}"
NEW_MIGRATIONS="$(migrations)"
[[ "$NEW_MIGRATIONS" -gt "$OLD_MIGRATIONS" ]] || fail "no migration was applied"
row_counts >"${WORK}/counts.after"
diff "${WORK}/counts.before" "${WORK}/counts.after" || fail "the upgrade changed the rows"
api_view >"${WORK}/api.after"
diff "${WORK}/api.before" "${WORK}/api.after" || fail "the upgrade changed the data"
sign_in
resume
maintenance_due
edit "Edited after the upgrade"

echo "== a restore that fails leaves the upgraded install as it was"
head -c 20000 "${CLONE}/${upgrade_backup}" >"${CLONE}/cut-short.dump"
pause
run back-stop
BACKUP=cut-short.dump
if guide_block back-restore; then fail "a truncated backup was restored"; fi
[[ "$(migrations)" == "$NEW_MIGRATIONS" ]] || fail "a failed restore changed the schema"
run back-abandon
wait_healthy
[[ "$(title)" == "Edited after the upgrade" ]] || fail "a failed restore changed the data: $(title)"
run back-clear
[[ "$(databases)" == opanel ]] || fail "the half restored database is still there: $(databases)"

echo "== a swap is refused whole while a session is open on the database"
run back-stop
BACKUP="$upgrade_backup"
restore_started=$SECONDS
run back-restore
restore_time=$((SECONDS - restore_started))
compose exec -d -T db psql -U opanel -d opanel -c "select pg_sleep(600)" >/dev/null
sleep 1
if guide_block back-swap; then fail "the swap ignored an open session"; fi
[[ "$(databases)" == "opanel opanel_restored" ]] || fail "a refused swap renamed: $(databases)"
sql_in postgres "select pg_terminate_backend(pid) from pg_stat_activity where datname = 'opanel'" >/dev/null
run back-abandon
wait_healthy
[[ "$(title)" == "Edited after the upgrade" ]] || fail "a refused swap changed the data: $(title)"
run back-clear

echo "== go back"
started=$SECONDS
run back-stop
run back-restore
run back-swap
run old-version
on_old_version "after going back"
back_outage=$((SECONDS - started))
[[ "$(databases)" == "opanel opanel_replaced" ]] || fail "the databases are $(databases)"
[[ "$(migrations)" == "$OLD_MIGRATIONS" ]] || fail "going back left $(migrations) migrations"
row_counts >"${WORK}/counts.back"
diff "${WORK}/counts.before" "${WORK}/counts.back" || fail "going back changed the rows"
sign_in
api_view >"${WORK}/api.back"
diff "${WORK}/api.before" "${WORK}/api.back" || fail "going back changed the data"
resume
old_schema "after going back"
[[ "$(sql "select count(*) from tasks where title = 'Edited after the upgrade'")" == 0 ]] ||
  fail "the edit made after the upgrade is in the restored database"
[[ "$(sql_in opanel_replaced "select count(*) from tasks where title = 'Edited after the upgrade'")" == 1 ]] ||
  fail "the edit made after the upgrade is not in the kept database"

echo "== the runtime role has the rights it had"
diff <(echo "$OLD_RIGHTS") <(rights) || fail "going back changed the rights"
users="$(sql "select string_agg(distinct usename, ',') from pg_stat_activity
   where datname = 'opanel' and backend_type = 'client backend' and pid <> pg_backend_pid()")"
[[ "$users" == "opanel_app" ]] || fail "the app's connections use: ${users}"
for statement in "truncate audit_log" "delete from task_events"; do
  output="$(compose exec -T -e PGPASSWORD="$APP_DB_PASSWORD" db \
    psql -h 127.0.0.1 -U opanel_app -d opanel -c "$statement" 2>&1)" &&
    fail "'${statement}' as opanel_app succeeded"
  [[ "$output" == *"permission denied"* ]] || fail "'${statement}' as opanel_app: ${output}"
done
code="$(send POST /projects/UPG/tasks '{"title":"After going back"}' -o "${WORK}/task.json" -w '%{http_code}')"
[[ "$code" == "201" ]] || fail "creating a task after going back answered ${code}"
run back-drop
[[ "$(databases)" == opanel ]] || fail "the kept database is still there: $(databases)"

# Fetching the new image changes nothing that runs (WS-195); naming it does not either,
# since the guide's commands start the app without `migrate` (WS-244). Until WS-244, a run
# here migrated the database under the old app.
echo "== a maintenance run after the new image is fetched migrates nothing"
git -C "$CLONE" checkout -q --detach "$NEW_COMMIT"
forgotten_maintenance "after the image is fetched"
echo "== after the image is named, the guide's maintenance and recovery commands migrate nothing"
run upgrade-name
forgotten_maintenance "the crontab line, after the image is named"
run maintenance-run
grep -q "Deleted " "${WORK}/out" || fail "the guide's maintenance command deleted nothing"
# The new version's code on the old schema may refuse (the guide says not to run it until
# step 8): it must issue a link or say none was issued, and migrate nothing either way.
if guide_block recover-admin; then
  grep -q "${URL}/accept#" "${WORK}/out" || fail "recover-admin printed no link"
else
  grep -q "The link was not issued" "${WORK}/out" ||
    fail "recover-admin failed for another reason: $(tail -3 "${WORK}/out")"
fi
[[ "$(migrations)" == "$OLD_MIGRATIONS" && "$(app_image)" == "$OLD_IMAGE_ID" ]] ||
  fail "a command after the image was named migrated: $(migrations) migrations"
wait_healthy

echo "== times, on a small database"
echo "the upgrade stopped the app for ${upgrade_outage} s"
echo "going back stopped it for ${back_outage} s, of which the restore takes about ${restore_time} s"
