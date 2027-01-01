#!/usr/bin/env bash
set -euo pipefail

# Isolated real-stack launcher for Playwright browser tests.
#
# Backing services (Postgres, Redis, Vault, Mailpit) run in Docker with pinned
# image tags via e2e/real/compose.e2e.yml. svc, sse-gateway, the worker (Node
# or Rust), the web app, and the loopback vendor stub run as local processes
# tracked strictly by PID. Nothing is ever killed by name or by port.
#
# Required environment variables (no repo paths are guessed):
#   KF_SVC_DIR          Path to a clean kineticflux-svc checkout (no .env file)
#   KF_GATEWAY_DIR      Path to a clean kineticflux-sse-gateway checkout (no .env file)
#   WORKER_ENGINE       "node" (default) or "rust"
#   KF_WORKER_DIR       Required when WORKER_ENGINE=node (clean kineticflux-runner checkout, no .env file)
#   KF_RUST_WORKER_BIN  Required when WORKER_ENGINE=rust (path to executable kf-worker binary)
#   KF_E2E_VENDOR_HOST  Address of this machine that the vendor stub listens on.
#                       The worker only calls public addresses, as in production, so
#                       it can't be a loopback or private one. Add a public address
#                       to the loopback interface; its traffic stays on this machine:
#                         Linux:  sudo ip addr add 11.11.11.11/32 dev lo
#                         macOS:  sudo ifconfig lo0 alias 11.11.11.11/32

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
WEB_DIR="$(cd "${SCRIPT_DIR}/../.." && pwd)"
COMPOSE_FILE="${SCRIPT_DIR}/compose.e2e.yml"
COMPOSE_PROJECT="kf-ext-e2e"

WORKER_ENGINE="${WORKER_ENGINE:-node}"
KF_SVC_DIR="${KF_SVC_DIR:-}"
KF_GATEWAY_DIR="${KF_GATEWAY_DIR:-}"
KF_WORKER_DIR="${KF_WORKER_DIR:-}"
KF_RUST_WORKER_BIN="${KF_RUST_WORKER_BIN:-}"
KF_E2E_VENDOR_HOST="${KF_E2E_VENDOR_HOST:-}"

PG_PORT=15432
REDIS_PORT=16379
VAULT_PORT=18200
MAILPIT_UI_PORT=18025
MAILPIT_SMTP_PORT=11025
VENDOR_PORT=19090
SVC_PORT=13000
GATEWAY_PORT=13003
WEB_PORT=15173
DB_NAME="kineticflux_e2e_test"
ALL_PORTS=("$PG_PORT" "$REDIS_PORT" "$VAULT_PORT" "$MAILPIT_UI_PORT" "$MAILPIT_SMTP_PORT" "$SVC_PORT" "$GATEWAY_PORT" "$WEB_PORT")

PIDS=()
TMP_RUNTIME_DIR=""
TMP_FALLBACK_DIR=""
LOG_DIR="${WEB_DIR}/e2e-real-logs"
COMPOSE_STARTED=0

fail() {
  echo "error: $*" >&2
  exit 1
}

refuse_env_files() {
  local dir="$1"
  local label="$2"
  local name
  for name in .env .env.local .env.development .env.development.local .env.test .env.test.local .env.production; do
    if [[ -e "${dir}/${name}" ]]; then
      fail "${label} (${dir}) contains ${name}; use a clean copy without .env files so real settings cannot leak into the test stack."
    fi
  done
}

cleanup() {
  local exit_code=$?
  set +e

  if [[ "${#PIDS[@]}" -gt 0 ]]; then
    local pid
    for pid in "${PIDS[@]}"; do
      if kill -0 "$pid" 2>/dev/null; then
        kill -TERM "$pid" 2>/dev/null || true
      fi
    done
    local waited=0
    while [[ "$waited" -lt 10 ]]; do
      local alive=0
      for pid in "${PIDS[@]}"; do
        if kill -0 "$pid" 2>/dev/null; then
          alive=1
        fi
      done
      if [[ "$alive" -eq 0 ]]; then
        break
      fi
      sleep 0.5
      waited=$((waited + 1))
    done
    for pid in "${PIDS[@]}"; do
      if kill -0 "$pid" 2>/dev/null; then
        kill -KILL "$pid" 2>/dev/null || true
      fi
    done
  fi

  if [[ "$COMPOSE_STARTED" -eq 1 ]]; then
    docker compose -p "$COMPOSE_PROJECT" -f "$COMPOSE_FILE" down -v --remove-orphans >/dev/null 2>&1 || true
  fi

  if [[ "$exit_code" -ne 0 && ( "${CI:-}" == "true" || "${KF_E2E_KEEP_LOGS:-0}" == "1" ) && -n "$TMP_RUNTIME_DIR" && -d "$TMP_RUNTIME_DIR/logs" ]]; then
    mkdir -p "$LOG_DIR"
    cp -R "$TMP_RUNTIME_DIR/logs/." "$LOG_DIR/" 2>/dev/null || true
  fi

  if [[ -n "$TMP_FALLBACK_DIR" && -d "$TMP_FALLBACK_DIR" ]]; then
    rm -rf "$TMP_FALLBACK_DIR"
  fi
  if [[ -n "$TMP_RUNTIME_DIR" && -d "$TMP_RUNTIME_DIR" ]]; then
    rm -rf "$TMP_RUNTIME_DIR"
  fi
}

# Install cleanup trap before starting any container or child process so partial
# startup failures are always torn down cleanly.
trap cleanup EXIT
# Without an exit here, the script would go on after the signal.
trap 'exit 130' INT
trap 'exit 143' TERM

[[ -n "$KF_SVC_DIR" && -d "$KF_SVC_DIR" ]] || fail "KF_SVC_DIR must point to an existing kineticflux-svc directory."
[[ -n "$KF_GATEWAY_DIR" && -d "$KF_GATEWAY_DIR" ]] || fail "KF_GATEWAY_DIR must point to an existing kineticflux-sse-gateway directory."

[[ -n "$KF_E2E_VENDOR_HOST" ]] || fail "KF_E2E_VENDOR_HOST must be a public address of this machine; see the top of this script."

case "$WORKER_ENGINE" in
  node)
    [[ -n "$KF_WORKER_DIR" && -d "$KF_WORKER_DIR" ]] || fail "KF_WORKER_DIR must point to an existing kineticflux-runner directory when WORKER_ENGINE=node."
    [[ -f "${KF_WORKER_DIR}/dist/cli.js" ]] || fail "Missing ${KF_WORKER_DIR}/dist/cli.js; build the runner first."
    ;;
  rust)
    [[ -n "$KF_RUST_WORKER_BIN" && -x "$KF_RUST_WORKER_BIN" ]] || fail "KF_RUST_WORKER_BIN must point to an executable kf-worker binary when WORKER_ENGINE=rust."
    ;;
  *)
    fail "WORKER_ENGINE must be 'node' or 'rust' (got '${WORKER_ENGINE}')."
    ;;
esac

refuse_env_files "$WEB_DIR" "web"
refuse_env_files "$KF_SVC_DIR" "svc"
refuse_env_files "$KF_GATEWAY_DIR" "sse-gateway"
if [[ "$WORKER_ENGINE" == "node" ]]; then
  refuse_env_files "$KF_WORKER_DIR" "runner"
fi

# Fail fast if any dedicated loopback port is already bound.
node -e "
const net = require('node:net');
const [vendorHost, vendorPort, ...ports] = process.argv.slice(1);
const targets = [[vendorHost, vendorPort], ...ports.map((port) => ['127.0.0.1', port])];
Promise.all(targets.map(([host, port]) => new Promise((resolve, reject) => {
  const srv = net.createServer();
  srv.once('error', (err) => reject(new Error('Cannot listen on ' + host + ':' + port + ': ' + err.code)));
  srv.listen(Number(port), host, () => srv.close(() => resolve()));
}))).catch((err) => { console.error(err.message); process.exit(1); });
" "$KF_E2E_VENDOR_HOST" "$VENDOR_PORT" "${ALL_PORTS[@]}"

TMP_RUNTIME_DIR="$(mktemp -d "${TMPDIR:-/tmp}/kf-ext-e2e-run.XXXXXX")"
TMP_FALLBACK_DIR="$(mktemp -d "${TMPDIR:-/tmp}/kf-ext-e2e-fb.XXXXXX")"
mkdir -p "${TMP_RUNTIME_DIR}/logs" "${TMP_FALLBACK_DIR}/terminal" "${TMP_FALLBACK_DIR}/artifact"

rand_hex() {
  openssl rand -hex 32
}

export KF_E2E_PG_PASSWORD
KF_E2E_PG_PASSWORD="$(rand_hex)"
export KF_E2E_VAULT_TOKEN
KF_E2E_VAULT_TOKEN="$(rand_hex)"
JWT_ACCESS_SECRET="$(rand_hex)"
JWT_REFRESH_SECRET="$(rand_hex)"
SVC_INTERNAL_TOKEN="$(rand_hex)"
SSE_GATEWAY_INTERNAL_TOKEN="$(rand_hex)"
TOKEN_SVC_ADMIN_KEY="$(rand_hex)"
OAUTH_STATE_SECRET="$(rand_hex)"
PRO_SERVICE_WEBHOOK_KEY="$(rand_hex)"
AGENT_TOKEN_LOOKUP_SECRET="$(rand_hex)"
WORKER_DB_PASSWORD="$(rand_hex)"
export KF_E2E_PASSWORD
KF_E2E_PASSWORD="E2e!$(openssl rand -hex 12)aA1"
SUPER_ADMIN_EMAIL="superadmin@e2e.invalid"
SUPER_ADMIN_PASSWORD_HASH="$(cd "$KF_SVC_DIR" && node -e "import('bcrypt').then((m) => console.log(m.default.hashSync(process.argv[1], 10)))" "$KF_E2E_PASSWORD")"

wait_for_http() {
  local url="$1"
  local label="$2"
  local deadline=$((SECONDS + 60))
  while [[ "$SECONDS" -lt "$deadline" ]]; do
    if node -e "fetch(process.argv[1]).then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))" "$url"; then
      return 0
    fi
    sleep 0.5
  done
  fail "Timed out waiting for ${label} at ${url}"
}

COMPOSE_STARTED=1
docker compose -p "$COMPOSE_PROJECT" -f "$COMPOSE_FILE" up -d --wait

# Enable Transit engine in dev-mode Vault so per-org encryption keys work.
node -e "
fetch('http://127.0.0.1:${VAULT_PORT}/v1/sys/mounts/transit', {
  method: 'POST',
  headers: { 'X-Vault-Token': process.env.KF_E2E_VAULT_TOKEN, 'Content-Type': 'application/json' },
  body: JSON.stringify({ type: 'transit' }),
}).then(async (r) => {
  if (!r.ok && r.status !== 400) throw new Error('Vault transit mount failed: ' + r.status + ' ' + await r.text());
}).catch((err) => { console.error(err.message); process.exit(1); });
"

# Create the NOLOGIN roles required by svc runner migrations.
docker exec -e PGPASSWORD="$KF_E2E_PG_PASSWORD" kf-ext-e2e-pg \
  psql -U postgres -d "$DB_NAME" -v ON_ERROR_STOP=1 -c \
  "DO \$\$ BEGIN CREATE ROLE kf_runner NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END \$\$;
   DO \$\$ BEGIN CREATE ROLE kf_reaper NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END \$\$;"

# Migrate the fresh isolated database from zero.
(
  cd "$KF_SVC_DIR"
  NODE_ENV=test \
  DB_HOST=127.0.0.1 DB_PORT="$PG_PORT" DB_USER=postgres DB_PASSWORD="$KF_E2E_PG_PASSWORD" DB_NAME="$DB_NAME" \
  DB_READ_HOST=127.0.0.1 DB_READ_PORT="$PG_PORT" DB_READ_USER=postgres DB_READ_PASSWORD="$KF_E2E_PG_PASSWORD" DB_READ_NAME="$DB_NAME" \
  npm run migration:run
) >"${TMP_RUNTIME_DIR}/logs/migrate.log" 2>&1

# Create a dedicated least-privilege login for the worker holding kf_runner only.
docker exec -e PGPASSWORD="$KF_E2E_PG_PASSWORD" kf-ext-e2e-pg \
  psql -U postgres -d "$DB_NAME" -v ON_ERROR_STOP=1 -c \
  "DO \$\$ BEGIN CREATE ROLE kf_e2e_worker LOGIN PASSWORD '${WORKER_DB_PASSWORD}' IN ROLE kf_runner; EXCEPTION WHEN duplicate_object THEN ALTER ROLE kf_e2e_worker PASSWORD '${WORKER_DB_PASSWORD}'; END \$\$;"

# 1. Start loopback vendor stub (+ minimal token-svc responder).
VENDOR_HOST="$KF_E2E_VENDOR_HOST" VENDOR_PORT="$VENDOR_PORT" node "${SCRIPT_DIR}/vendor-stub.mjs" \
  >"${TMP_RUNTIME_DIR}/logs/vendor.log" 2>&1 &
PIDS+=("$!")
wait_for_http "http://${KF_E2E_VENDOR_HOST}:${VENDOR_PORT}/health" "vendor stub"

# 2. Start svc on port 13000.
(
  cd "$KF_SVC_DIR"
  exec env \
    NODE_ENV=test \
    PORT="$SVC_PORT" \
    DB_HOST=127.0.0.1 DB_PORT="$PG_PORT" DB_USER=postgres DB_PASSWORD="$KF_E2E_PG_PASSWORD" DB_NAME="$DB_NAME" \
    DB_READ_HOST=127.0.0.1 DB_READ_PORT="$PG_PORT" DB_READ_USER=postgres DB_READ_PASSWORD="$KF_E2E_PG_PASSWORD" DB_READ_NAME="$DB_NAME" \
    REDIS_URL="redis://127.0.0.1:${REDIS_PORT}" \
    STREAM_REDIS_URL="redis://127.0.0.1:${REDIS_PORT}" \
    HEALTH_REDIS_URL="redis://127.0.0.1:${REDIS_PORT}" \
    VAULT_ADDR="http://127.0.0.1:${VAULT_PORT}" \
    VAULT_AUTH_METHOD=token \
    VAULT_TOKEN="$KF_E2E_VAULT_TOKEN" \
    TOKEN_SVC_BASE_URL="http://${KF_E2E_VENDOR_HOST}:${VENDOR_PORT}/token-svc" \
    TOKEN_SVC_ADMIN_KEY="$TOKEN_SVC_ADMIN_KEY" \
    JWT_ACCESS_SECRET="$JWT_ACCESS_SECRET" \
    JWT_REFRESH_SECRET="$JWT_REFRESH_SECRET" \
    SVC_INTERNAL_TOKEN="$SVC_INTERNAL_TOKEN" \
    SSE_GATEWAY_INTERNAL_TOKEN="$SSE_GATEWAY_INTERNAL_TOKEN" \
    OAUTH_STATE_SECRET="$OAUTH_STATE_SECRET" \
    PRO_SERVICE_WEBHOOK_KEY="$PRO_SERVICE_WEBHOOK_KEY" \
    AGENT_TOKEN_LOOKUP_SECRET="$AGENT_TOKEN_LOOKUP_SECRET" \
    ALLOW_MULTIPLE_ORGANIZATIONS=true \
    MAILER_PROVIDER=smtp \
    SMTP_HOST=127.0.0.1 \
    SMTP_PORT="$MAILPIT_SMTP_PORT" \
    SMTP_TLS=none \
    MAIL_FROM_ADDRESS=noreply@e2e.invalid \
    CORS_ALLOWED_ORIGINS="http://127.0.0.1:${WEB_PORT}" \
    WEB_ORIGIN="http://127.0.0.1:${WEB_PORT}" \
    WEB_BASE_URL="http://127.0.0.1:${WEB_PORT}" \
    SVC_PUBLIC_URL="http://127.0.0.1:${SVC_PORT}" \
    SCHEDULE_POLL_INTERVAL_SECONDS=2 \
    SUPER_ADMIN_EMAIL="$SUPER_ADMIN_EMAIL" \
    SUPER_ADMIN_PASSWORD_HASH="$SUPER_ADMIN_PASSWORD_HASH" \
    ENABLE_SWAGGER=false \
    OTEL_ENABLED=false \
    node --import ./dist/instrument.js dist/main.js
) >"${TMP_RUNTIME_DIR}/logs/svc.log" 2>&1 &
PIDS+=("$!")
wait_for_http "http://127.0.0.1:${SVC_PORT}/health/ready" "svc"

# 3. Start sse-gateway on port 13003.
(
  cd "$KF_GATEWAY_DIR"
  # Outside development the gateway only accepts a public https address for svc.
  exec env \
    NODE_ENV=development \
    SSE_GATEWAY_PORT="$GATEWAY_PORT" \
    JWT_ACCESS_SECRET="$JWT_ACCESS_SECRET" \
    SVC_INTERNAL_URL="http://127.0.0.1:${SVC_PORT}" \
    SVC_INTERNAL_TOKEN="$SSE_GATEWAY_INTERNAL_TOKEN" \
    STREAM_REDIS_URL="redis://127.0.0.1:${REDIS_PORT}" \
    CORS_ALLOWED_ORIGINS="http://127.0.0.1:${WEB_PORT}" \
    node dist/main.js
) >"${TMP_RUNTIME_DIR}/logs/sse-gateway.log" 2>&1 &
PIDS+=("$!")
wait_for_http "http://127.0.0.1:${GATEWAY_PORT}/ready" "sse-gateway"

# 4. Start the selected worker engine with the least-privilege kf_runner login.
WORKER_DB_URL="postgres://kf_e2e_worker:${WORKER_DB_PASSWORD}@127.0.0.1:${PG_PORT}/${DB_NAME}"
if [[ "$WORKER_ENGINE" == "node" ]]; then
  (
    cd "$KF_WORKER_DIR"
    exec env \
      NODE_ENV=test \
      DATABASE_URL="$WORKER_DB_URL" \
      REDIS_URL="redis://127.0.0.1:${REDIS_PORT}" \
      STREAM_REDIS_URL="redis://127.0.0.1:${REDIS_PORT}" \
      SVC_INTERNAL_URL="http://127.0.0.1:${SVC_PORT}" \
      SVC_INTERNAL_TOKEN="$SVC_INTERNAL_TOKEN" \
      WORKER_HEARTBEAT_INTERVAL_S=2 \
      WORKER_POLL_INTERVAL_MS=250 \
      TERMINAL_FALLBACK_DIR="${TMP_FALLBACK_DIR}/terminal" \
      ARTIFACT_FALLBACK_DIR="${TMP_FALLBACK_DIR}/artifact" \
      node dist/cli.js worker --concurrency 2
  ) >"${TMP_RUNTIME_DIR}/logs/worker.log" 2>&1 &
  PIDS+=("$!")
else
  env \
    NODE_ENV=test \
    DATABASE_URL="$WORKER_DB_URL" \
    REDIS_URL="redis://127.0.0.1:${REDIS_PORT}" \
    STREAM_REDIS_URL="redis://127.0.0.1:${REDIS_PORT}" \
    SVC_INTERNAL_URL="http://127.0.0.1:${SVC_PORT}" \
    SVC_INTERNAL_TOKEN="$SVC_INTERNAL_TOKEN" \
    WORKER_HEARTBEAT_INTERVAL_S=2 \
    WORKER_POLL_INTERVAL_MS=250 \
    TERMINAL_FALLBACK_DIR="${TMP_FALLBACK_DIR}/terminal" \
    ARTIFACT_FALLBACK_DIR="${TMP_FALLBACK_DIR}/artifact" \
    "$KF_RUST_WORKER_BIN" \
    >"${TMP_RUNTIME_DIR}/logs/worker.log" 2>&1 &
  PIDS+=("$!")
fi

# 5. Seed organizations and accounts strictly through svc HTTP APIs + Mailpit.
export KF_E2E_STATE_FILE="${TMP_RUNTIME_DIR}/state.json"
export KF_E2E_SVC_URL="http://127.0.0.1:${SVC_PORT}"
export KF_E2E_GATEWAY_URL="http://127.0.0.1:${GATEWAY_PORT}"
export KF_E2E_MAILPIT_URL="http://127.0.0.1:${MAILPIT_UI_PORT}"
export KF_E2E_VENDOR_URL="http://${KF_E2E_VENDOR_HOST}:${VENDOR_PORT}"
export KF_E2E_WEB_URL="http://127.0.0.1:${WEB_PORT}"
export KF_E2E_SUPER_ADMIN_EMAIL="$SUPER_ADMIN_EMAIL"
KF_E2E_PG_DB="$DB_NAME" NODE_ENV=test KF_ALLOW_SEED=1 node "${SCRIPT_DIR}/seed.mjs"

# 6. Build and serve the web app against the isolated loopback stack.
# The preview server needs the addresses as well: its Content-Security-Policy names them.
export VITE_USE_MOCKS=false
export VITE_API_BASE_URL="http://127.0.0.1:${SVC_PORT}"
export VITE_SSE_GATEWAY_URL="http://127.0.0.1:${GATEWAY_PORT}"
(
  cd "$WEB_DIR"
  npx vite build --mode development --outDir "${TMP_RUNTIME_DIR}/web-dist"
) >"${TMP_RUNTIME_DIR}/logs/web-build.log" 2>&1

(
  cd "$WEB_DIR"
  exec npx vite preview --mode development --host 127.0.0.1 --port "$WEB_PORT" --strictPort --outDir "${TMP_RUNTIME_DIR}/web-dist"
) >"${TMP_RUNTIME_DIR}/logs/web-preview.log" 2>&1 &
PIDS+=("$!")
wait_for_http "http://127.0.0.1:${WEB_PORT}" "web app"

# 7. Run the real-stack Playwright journeys.
cd "$WEB_DIR"
npx playwright test --config=playwright.real.config.ts "$@"
