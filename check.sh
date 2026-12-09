#!/usr/bin/env bash
set -euo pipefail
python -m json.tool manifest.json >/dev/null
for f in index.html welcome.html styles.css sw.js app.jsx helpers.jsx home.jsx crew.jsx crewdoc.jsx cloud.jsx account.jsx breakdown.jsx screens/og.jpg screens/dark/home.webp screens/light/home.webp; do
  test -s "$f"
done
node calc.test.js
echo "Basic checks passed"
