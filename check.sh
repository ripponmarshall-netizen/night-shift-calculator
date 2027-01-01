#!/usr/bin/env bash
set -euo pipefail
python -m json.tool manifest.json >/dev/null
for f in index.html welcome.html styles.css sw.js vendor/react.production.min.js vendor/react-dom.production.min.js vendor/figtree.woff2 app.jsx helpers.jsx upcoming.jsx home.jsx onboarding.jsx crew.jsx crewdoc.jsx cloud.jsx account.jsx reminders.jsx breakdown.jsx screens/og.jpg screens/dark/home.webp screens/light/home.webp; do
  test -s "$f"
done
node calc.test.js
node neon/reminders/test.mjs
# Fails if index.html's loader changes shape so scripts/compile.js can't read it.
node scripts/compile.js --check
echo "Basic checks passed"
