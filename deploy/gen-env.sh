#!/usr/bin/env sh
# Generate .env.production with strong random secrets. Usage: deploy/gen-env.sh <public-url>
set -eu
URL="${1:?usage: gen-env.sh http://<public-ip-or-domain>}"
r() { openssl rand -hex "$1"; }
cat <<ENV
POSTGRES_USER=neonplay
POSTGRES_PASSWORD=$(r 24)
POSTGRES_DB=neonplay
REDIS_PASSWORD=$(r 24)
JWT_ACCESS_SECRET=$(r 32)
JWT_REFRESH_SECRET=$(r 32)
ADMIN_JWT_SECRET=$(r 32)
ENCRYPTION_KEY=$(r 16)
FRONTEND_URL=$URL
RUN_SEED=false
HUIDU_AGENCY_UID=
HUIDU_AES_KEY=
HUIDU_CALLBACK_URL=
ENV
