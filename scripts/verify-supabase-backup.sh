#!/usr/bin/env bash
set -euo pipefail

usage() {
  echo "Usage: $0 BACKUP_DIRECTORY" >&2
  exit 2
}

[[ $# -eq 1 ]] || usage
input_dir="$1"
[[ -d "$input_dir" ]] || { echo "Backup directory does not exist." >&2; exit 1; }
backup_dir="$(cd "$input_dir" && pwd -P)"
script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
repo_root="$(git -C "$script_dir/.." rev-parse --show-toplevel 2>/dev/null || true)"

if [[ -n "$repo_root" && "$backup_dir/" == "$(cd "$repo_root" && pwd -P)/"* ]]; then
  echo "Refusing to validate a backup stored inside the Git working tree." >&2
  exit 1
fi

for name in roles.sql schema.sql data.sql SHA256SUMS; do
  path="$backup_dir/$name"
  [[ -f "$path" && ! -L "$path" && -s "$path" ]] || {
    echo "Required non-empty regular file missing or unsafe: $name" >&2
    exit 1
  }
done

expected_count=3
actual_count="$(awk 'NF { count++ } END { print count+0 }' "$backup_dir/SHA256SUMS")"
[[ "$actual_count" -eq "$expected_count" ]] || {
  echo "SHA256SUMS must contain exactly three entries." >&2
  exit 1
}

for name in roles.sql schema.sql data.sql; do
  count="$(awk -v name="$name" '$2 == name || $2 == ("*" name) { count++ } END { print count+0 }' "$backup_dir/SHA256SUMS")"
  [[ "$count" -eq 1 ]] || {
    echo "SHA256SUMS must contain exactly one entry for $name." >&2
    exit 1
  }
done

if ! (cd "$backup_dir" && sha256sum --check --strict --status SHA256SUMS); then
  echo "Backup checksum verification failed." >&2
  exit 1
fi

echo "Backup artifact integrity verified (3 SQL files; checksums match)."
