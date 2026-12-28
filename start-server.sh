#!/usr/bin/env sh
set -eu
cd "$(dirname "$0")/server"
exec node src/index.js
