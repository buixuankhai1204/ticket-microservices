#!/bin/sh
set -eu

if [ $# -ne 2 ]; then
  echo "usage: $0 <private key directory> <public key directory>" >&2
  exit 2
fi
private="$1/jwt-private.pem"
public="$2/jwt-public.pem"
mkdir -p "$1" "$2"

if [ ! -s "$private" ]; then
  (umask 077 && openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out "$private.tmp")
  mv "$private.tmp" "$private"
  echo "generated $private"
fi
openssl pkey -in "$private" -pubout -out "$public.tmp"
chmod 0444 "$public.tmp"
mv -f "$public.tmp" "$public"

if [ -n "${JWT_PRIVATE_KEY_OWNER:-}" ]; then
  chown "$JWT_PRIVATE_KEY_OWNER" "$private"
  chmod 0400 "$private"
fi
