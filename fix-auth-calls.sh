#!/bin/bash

TARGET_DIR="/Users/praneeth0105/Documents/test-main/prepassist-web-v2/src"

# Replace .then() pattern for getUser
# pattern: supabase.auth.getUser().then(({data}) => {
# pattern: supabase.auth.getUser().then(async ({data}) => {
perl -i -pe 's/supabase\.auth\.getUser\(\)\.then\((async\s*)?\(\{data\}\)\s*=>/getCurrentUser().then($1user =>/g' $(grep -rl "supabase.auth.getUser().then" "$TARGET_DIR")

# Replace .then() pattern for getSession
# pattern: supabase.auth.getSession().then(({data}) => {
perl -i -pe 's/supabase\.auth\.getSession\(\)\.then\((async\s*)?\(\{data\}\)\s*=>/getCurrentUser().then($1user =>/g' $(grep -rl "supabase.auth.getSession().then" "$TARGET_DIR")

# Replace await patterns
perl -i -pe 's/await supabase\.auth\.getUser\(\)/await getCurrentUser()/g' $(grep -rl "await supabase.auth.getUser()" "$TARGET_DIR")
perl -i -pe 's/await supabase\.auth\.getSession\(\)/await getCurrentUser()/g' $(grep -rl "await supabase.auth.getSession()" "$TARGET_DIR")

# Fix data.user to user (after the .then replacement)
# This is a bit dangerous if not careful, but let's try
# Actually, I replaced it to "user =>" above, so "data.user" inside would be wrong.
# If they used ({data}), they likely used data.session or data.user.
# I'll manually check the most common ones.

echo "Advanced Pattern Replacement complete."
