#!/bin/bash
# Finder starts .command files with a working directory outside the checkout.
cd "$(dirname "$0")" || exit 1
exec /bin/bash rdk/play.sh
