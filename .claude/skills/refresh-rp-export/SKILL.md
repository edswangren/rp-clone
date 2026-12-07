---
name: refresh-rp-export
description: Download a fresh RP Hypertrophy data export through Chrome and rebuild data/raw/sets.csv. Use when the user wants their latest RP training data, a re-export, or to refresh the replay test's data.
---

# Refresh the RP export

Read-only in the RP app: open pages and press Export only. Never type credentials, never edit or delete anything in RP.

**24-hour limit:** RP prepares a new export at most once per 24 h. Check the mtime of `data/raw/rp-training-data.zip`. If it is under 24 h old, tell the user that sets logged since then won't be included, and ask whether to wait.

1. Open `https://training.rpstrength.com/more/profile` in a new Chrome tab (Claude in Chrome). If a sign-in page shows, ask the user to log in and wait for them.
2. Under **Your data → Export your training data**, click **Export**, then **Export** in the dialog. The dialog's button changes to **Done** when it finishes.
3. Find the newest download. Chrome names repeats `rp-training-data (1).zip`, etc.:
   ```sh
   ZIP=$(ls -t ~/Downloads/rp-training-data*.zip | head -1)
   cp data/raw/export/rp-training-data.json "${TMPDIR:-/tmp}/rp-export-prev.json" 2>/dev/null  # keep the old one for comparison
   mkdir -p data/raw/export
   mv "$ZIP" data/raw/rp-training-data.zip
   unzip -o -q data/raw/rp-training-data.zip -d data/raw/export
   npm run flatten
   npm test
   ```
   If no zip appears within ~10 s, ask the user to check Chrome for a blocked or multiple-download prompt. Don't keep clicking Export.
4. Report:
   - each meso's `name`, `microRirs`, week count and status
   - what's new compared with the previous export (sets whose `status` changed)
   - the replay accuracy table that `npm test` prints

   If the replay rates drop below the asserted minimums, RP's behavior may have changed: report it, and don't loosen the test.
5. Close the tab. Then update the data line and the progress line in `STATE.md`.
