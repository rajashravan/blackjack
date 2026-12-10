#!/bin/sh
# Replace any installed copy of the app (Desktop or Applications) with the fresh build in release/.
set -e
BUILD="$(cd "$(dirname "$0")/.." && pwd)/release/mac-arm64/Twenty-One.app"
[ -d "$BUILD" ] || { echo "No build at $BUILD; run npm run dist first" >&2; exit 1; }
osascript -e 'quit app "Twenty-One"' >/dev/null 2>&1 || true
sleep 1
updated=""
for target in "$HOME/Desktop/Twenty-One.app" "/Applications/Twenty-One.app"; do
  if [ -d "$target" ]; then
    rm -rf "$target"
    ditto "$BUILD" "$target"
    updated="$target"
    echo "Updated $target"
  fi
done
[ -n "$updated" ] && open "$updated" || echo "No installed copy found on the Desktop or in Applications"
