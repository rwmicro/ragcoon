#!/bin/sh
set -e

# Seed an empty volume with the pre-initialized database from the image
if [ ! -f /app/data/ragcoon.db ] && [ -f /app/data-default/ragcoon.db ]; then
  mkdir -p /app/data
  cp /app/data-default/ragcoon.db /app/data/ragcoon.db
fi

# Bring an existing volume up to the current schema. A volume created by an
# older image keeps its old tables across upgrades, so without this the app
# fails at query time on missing columns. The migration only adds what is
# missing, so it is safe to run on every boot.
if [ -f /app/dist-scripts/migrate-database.js ]; then
  node /app/dist-scripts/migrate-database.js
fi

exec node server.js
