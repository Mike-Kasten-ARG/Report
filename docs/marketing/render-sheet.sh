#!/usr/bin/env bash
# Render the US Letter marketing sheet to PDF and PNG from the HTML source.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
HTML="$ROOT/MCubed-BI-Sales-Sheet.html"
PDF="$ROOT/MCubed-BI-Sales-Sheet.pdf"
PNG="$ROOT/MCubed-BI-Sales-Sheet.png"
CHROME="${CHROME:-/usr/bin/google-chrome-stable}"

if [[ ! -x "$CHROME" ]]; then
  CHROME="$(command -v google-chrome || command -v google-chrome-stable || command -v chromium)"
fi

FILE_URL="file://$HTML"

"$CHROME" \
  --headless=new \
  --disable-gpu \
  --no-pdf-header-footer \
  --hide-scrollbars \
  --virtual-time-budget=4000 \
  --print-to-pdf="$PDF" \
  --print-to-pdf-no-header \
  "$FILE_URL"

"$CHROME" \
  --headless=new \
  --disable-gpu \
  --hide-scrollbars \
  --virtual-time-budget=4000 \
  --force-device-scale-factor=2 \
  --window-size=816,1056 \
  --screenshot="$PNG" \
  "$FILE_URL"

echo "Wrote $PDF"
echo "Wrote $PNG"
