#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
usage="usage: $0 [--dry-run] <topic>.dlq <partition> <offset> [count]"

dry_run=0
if [[ "${1:-}" == "--dry-run" ]]; then
  dry_run=1
  shift
fi
if [[ $# -lt 3 || $# -gt 4 || "$1" != *.dlq || ! "$2" =~ ^[0-9]+$ || ! "$3" =~ ^[0-9]+$ || ! "${4:-1}" =~ ^[1-9][0-9]*$ ]]; then
  echo "$usage" >&2
  exit 2
fi
dlq="$1"
partition="$2"
offset="$3"
count="${4:-1}"
topic="${dlq%.dlq}"
header_separator='~~header~~'
field_separator='<<<field>>>'

kafka() {
  docker compose -f "$root/docker-compose.yml" exec -T kafka "$@"
}

records="$(kafka kafka-console-consumer.sh --bootstrap-server localhost:9092 \
  --topic "$dlq" --partition "$partition" --offset "$offset" \
  --max-messages "$count" --timeout-ms 10000 \
  --property print.headers=true --property print.key=true \
  --property "headers.separator=$header_separator" \
  --property "key.separator=$field_separator")"

if [[ -z "$records" ]]; then
  echo "no record in $dlq at partition $partition offset $offset" >&2
  exit 1
fi

prepared="$(awk -v fs="$field_separator" -v hs="$header_separator" '
  {
    if (split($0, field, fs) != 3) {
      print "record " NR " does not fit on one line; nothing was published" > "/dev/stderr"
      exit 1
    }
    total = split(field[1], header, hs)
    kept = ""
    typed = 0
    for (i = 1; i <= total; i++) {
      if (header[i] ~ /^x-dlq-/) continue
      if (header[i] ~ /^event_type:./) typed = 1
      kept = kept (kept == "" ? "" : hs) header[i]
    }
    if (!typed) {
      print "record " NR " has no event_type header, so a replay would be dead-lettered again; nothing was published" > "/dev/stderr"
      exit 1
    }
    print kept fs field[2] fs field[3]
  }' <<<"$records")"

if [[ "$dry_run" == 1 ]]; then
  echo "would publish to $topic:"
  printf '%s\n' "$prepared"
  exit 0
fi

printf '%s\n' "$prepared" | kafka kafka-console-producer.sh --bootstrap-server localhost:9092 \
  --topic "$topic" \
  --property parse.headers=true --property parse.key=true \
  --property "headers.delimiter=$field_separator" \
  --property "headers.separator=$header_separator" \
  --property "key.separator=$field_separator"

echo "published $(printf '%s\n' "$prepared" | wc -l | tr -d ' ') record(s) from $dlq to $topic"
