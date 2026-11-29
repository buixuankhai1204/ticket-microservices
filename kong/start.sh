#!/bin/sh
set -eu

key="${JWT_PUBLIC_KEY_FILE:?JWT_PUBLIC_KEY_FILE must be set}"
config="${KONG_DECLARATIVE_CONFIG:?KONG_DECLARATIVE_CONFIG must be set}"
if [ ! -s "$key" ]; then
  echo "no JWT public key at $key" >&2
  exit 1
fi

awk -v key="$key" '
  /^[[:space:]]*__JWT_PUBLIC_KEY__[[:space:]]*$/ {
    indent = $0
    sub(/__JWT_PUBLIC_KEY__.*$/, "", indent)
    while ((getline line < key) > 0) print indent line
    next
  }
  { print }
' /kong/kong.yml >"$config"

exec /docker-entrypoint.sh kong docker-start
