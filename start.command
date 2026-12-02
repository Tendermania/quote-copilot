#!/bin/bash
cd "$(dirname "$0")"
[ -d node_modules ] || npm install
(sleep 1; open http://localhost:5421 2>/dev/null || xdg-open http://localhost:5421 2>/dev/null) &
node server.js
