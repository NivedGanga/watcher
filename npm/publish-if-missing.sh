#!/usr/bin/env bash
# A previous release attempt may have published only some platform packages.
set -euo pipefail

package_dir="$(realpath "$1")"
package_name="$(node -p 'require(process.argv[1]).name' "$(realpath "$package_dir/package.json")")"
package_version="$(node -p 'require(process.argv[1]).version' "$(realpath "$package_dir/package.json")")"
status="$(curl --silent --show-error --output /dev/null --write-out '%{http_code}' \
  "https://registry.npmjs.org/$package_name/$package_version")"

case "$status" in
  200) echo "$package_name@$package_version is already published; skipping." ;;
  404) npm publish "$package_dir" --access public --provenance ;;
  *) echo "Could not check $package_name@$package_version on npm (HTTP $status)." >&2; exit 1 ;;
esac
