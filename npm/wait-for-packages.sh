#!/usr/bin/env bash
# npm scans new versions before making them installable. Do not publish the
# launcher until all of its exact optional dependencies can be downloaded.
set -euo pipefail
for attempt in {1..90}; do
  pending=0
  for package_dir in "$@"; do
    manifest="$(realpath "$package_dir/package.json")"
    name="$(node -p 'require(process.argv[1]).name' "$manifest")"
    version="$(node -p 'require(process.argv[1]).version' "$manifest")"
    status="$(curl --silent --show-error --output /dev/null --write-out '%{http_code}' \
      "https://registry.npmjs.org/$name/$version")"
    case "$status" in
      200) ;;
      404) echo "Waiting for $name@$version to become available."; pending=1 ;;
      *) echo "Could not check $name@$version on npm (HTTP $status)." >&2; exit 1 ;;
    esac
  done
  if [ "$pending" -eq 0 ]; then exit 0; fi
  if [ "$attempt" -lt 90 ]; then sleep 20; fi
done
echo "Timed out waiting for npm to make the platform packages available." >&2
exit 1
