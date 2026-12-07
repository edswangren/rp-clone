---
name: refresh-rp-export
description: Download a fresh RP Hypertrophy data export through Chrome and rebuild data/raw/sets.csv. Use when the user wants their latest RP training data, a re-export, or to refresh the replay test's data.
---

# Refresh the RP export

Read-only in the RP app: open pages and press Export only. Never type credentials, never edit or delete anything in RP.

1. Open `https://training.rpstrength.com/more/profile` in a new Chrome tab (Claude in Chrome). If a sign-in page shows, ask the user to log in and wait for them.
2. Under **Your data → Export your training data**, click **Export**, then **Export** in the dialog. RP refreshes the export at most once per 24 h, so a repeat within a day returns the previous file.
3. Wait for `~/Downloads/rp-training-data.zip` (the newest one; check the mtime). Then:
   ```sh
   mkdir -p data/raw/export
   mv ~/Downloads/rp-training-data.zip data/raw/
   unzip -o -q data/raw/rp-training-data.zip -d data/raw/export
   npm run flatten
   npm test
   ```
4. Report the mesocycles found (`name`, `microRirs`, week count, status) and the replay accuracy table that `npm test` prints. If the replay rates drop below the asserted minimums, RP's behavior may have changed: report it, don't loosen the test.
5. Close the tab.

If the download never appears, check the Chrome downloads bar for a blocked or pending prompt, and ask the user rather than retrying repeatedly.
