#!/bin/bash

# PrepAssist Clean Restart Script
# This script kills zombie processes, cleans Next.js cache, and restarts the dev server.

echo "🚀 Initializing Clean Environment Sequence..."

# 1. Kill any existing node processes on common Next.js ports
echo "🛑 Terminating existing server instances..."
lsof -ti :3000 | xargs kill -9 2>/dev/null
lsof -ti :3001 | xargs kill -9 2>/dev/null
lsof -ti :3006 | xargs kill -9 2>/dev/null

# 2. Purge corrupted cache arrays
echo "🧹 Purging .next cache and build artifacts..."
rm -rf .next
rm -rf node_modules/.cache

# 3. Clean environment check
if [ -f "next.config.mjs" ]; then
    echo "✅ Configuration validation: next.config.mjs detected."
else
    echo "❌ Error: next.config.mjs missing."
    exit 1
fi

echo "✨ System Clean. You can now run 'npm run dev' safely."
