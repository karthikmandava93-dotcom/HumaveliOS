#!/usr/bin/env bash
set -euo pipefail

# Atomic release deployment script for HumaveliOS on Amazon EC2 (Ubuntu)
# Expects:
#   $1 = path to unpacked release directory containing backend/ and frontend/dist/
#   /etc/humavelios/backend.env configured with production secrets & RDS DATABASE_URL

RELEASE_DIR="${1:-}"
APP_ROOT="/opt/humavelios"
VENV_DIR="${APP_ROOT}/venv"
CURRENT_LINK="${APP_ROOT}/current"
SERVICE_NAME="humavelios-backend"

if [[ -z "${RELEASE_DIR}" || ! -d "${RELEASE_DIR}" ]]; then
  echo "Usage: $0 <release-dir>" >&2
  exit 1
fi

if [[ ! -f /etc/humavelios/backend.env ]]; then
  echo "Missing /etc/humavelios/backend.env" >&2
  exit 1
fi

PREVIOUS_TARGET=""
if [[ -L "${CURRENT_LINK}" ]]; then
  PREVIOUS_TARGET="$(readlink -f "${CURRENT_LINK}")"
fi

echo "==> Installing/updating Python virtual environment"
if [[ ! -x "${VENV_DIR}/bin/python" ]]; then
  python3 -m venv "${VENV_DIR}"
fi
"${VENV_DIR}/bin/pip" install --upgrade pip >/dev/null
"${VENV_DIR}/bin/pip" install --no-cache-dir -r "${RELEASE_DIR}/backend/requirements.txt"

echo "==> Running database initialization against RDS"
set -a
# shellcheck disable=SC1091
source /etc/humavelios/backend.env
set +a
(
  cd "${RELEASE_DIR}/backend"
  "${VENV_DIR}/bin/python" init_db.py
)

echo "==> Switching current release symlink"
sudo ln -sfn "${RELEASE_DIR}" "${CURRENT_LINK}"
sudo chown -R www-data:www-data "${RELEASE_DIR}"

echo "==> Restarting backend and reloading Nginx"
sudo systemctl restart "${SERVICE_NAME}"
sudo nginx -t
sudo systemctl reload nginx

echo "==> Running readiness health check"
HEALTH_OK=0
for i in $(seq 1 15); do
  if curl -fsS "http://127.0.0.1:8000/health/ready" >/dev/null; then
    HEALTH_OK=1
    break
  fi
  sleep 2
done

if [[ "${HEALTH_OK}" -ne 1 ]]; then
  echo "ERROR: Health check failed! Rolling back..." >&2
  if [[ -n "${PREVIOUS_TARGET}" && -d "${PREVIOUS_TARGET}" ]]; then
    sudo ln -sfn "${PREVIOUS_TARGET}" "${CURRENT_LINK}"
    sudo systemctl restart "${SERVICE_NAME}" || true
    sudo systemctl reload nginx || true
  fi
  exit 1
fi

echo "==> Pruning old releases (keeping latest 5)"
ls -1dt "${APP_ROOT}/releases/"* 2>/dev/null | tail -n +6 | xargs -r sudo rm -rf

echo "==> Deployment complete and verified!"
