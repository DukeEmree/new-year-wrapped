# Data Export Guide

Every platform below is **optional**. Include whichever ones you use — slides for missing platforms are skipped automatically.

All exports stay **100% local** in `data/` (gitignored). Nothing is uploaded anywhere.

---

## Directory Layout Overview

```text
data/
  whatsapp/
    chats/                     # exported chat .zip files
    WhatsApp Stickers/         # optional (Android media folder)
    WhatsApp Voice Notes/      # optional (Android media folder)
    WhatsApp Animated Gifs/    # optional (Android media folder)
  instagram/
    export/                    # extracted Meta export (JSON or HTML)
  reddit/
    export/                    # extracted Reddit GDPR CSV folder
  google/
    export/Takeout/            # primary Google Takeout (JSON or HTML)
    export-2/Takeout/          # optional secondary YouTube account(s)
    photos/                    # optional Google Photos .json sidecars only
  steam/
    purchases.txt              # pasted Steam Purchase History text
  github/
    repositories_000001.json   # extracted GitHub "Export account data" archive
    repositories/              # bare .git repos from the archive
```

Run `bun run check` (or `bun run check:json`) at any time to verify what the pipeline detects.

---

## Dropping files into the website

On the [browser site](https://dukeemree.github.io/new-year-wrapped/) you can drop the exports below **as-is** (the wizard reads ZIP central directories in your browser — nothing is uploaded; see the per-platform sections for how to request each export):

- **WhatsApp:** drop the exported “Export chat” `.zip` files (choose *Attach Media* so stickers count) — no need to unzip them.
- **Instagram:** drop the Meta “Download your information” ZIP as-is (JSON format recommended).
- **Reddit:** drop the GDPR data-request ZIP as-is.
- **Google:** drop the Takeout ZIP(s) as-is (YouTube history, Search, Play Store; for Photos only the `.json` sidecars are read — the photo/video files themselves are never needed).
- **Steam:** paste your purchase-history page text into the wizard’s textarea, or drop a `.txt` file containing it.
- **GitHub:** drop the “Export account data” `.tar.gz` as-is — the wizard streams it locally (no need to unzip; it can be several GB). A `.zip` repack of the same folder also works. Only one GitHub export is used at a time.

---

## 1. WhatsApp

![WhatsApp export steps](assets/export-whatsapp.png)

Supports **Android and iOS**, **English and Turkish**, and both **12-hour (AM/PM) and 24-hour** timestamps.

### Export chats
1. Open a chat in WhatsApp.
2. **Android:** tap the three-dot menu -> **More** -> **Export chat**.
   **iOS:** tap the contact/group name -> **Export Chat**.
3. Choose **Attach Media** if you want your top sent stickers counted (or **Without Media** for smaller files — message counts, hours, streaks, words, and emojis still work).
4. Place the exported `.zip` files into `data/whatsapp/chats/`.

### Optional Android media folders (for voice notes & collection counts)
Copy these folders from `Android/media/com.whatsapp/WhatsApp/Media/` into `data/whatsapp/`:
- `WhatsApp Stickers/`
- `WhatsApp Voice Notes/`
- `WhatsApp Animated Gifs/`

### Privacy boundary
- **Read:** timestamps, sender names, message counts, emojis, word frequencies, attachment types, sticker hashes, voice durations.
- **Never stored in `stats.json`:** message text, real contact names (initials only when `anonymize_contacts: true`), group names (`Group 1`, `Group 2`, ...), or contact names inside `top_words`.

---

## 2. Instagram

![Instagram export steps](assets/export-instagram.png)

Supports **both JSON and HTML** exports in **English or Turkish** (auto-detected). **JSON is recommended** because it is faster and cleaner.

### How to export
1. Open **Instagram** -> **Settings and activity** -> **Accounts Center** -> **Your information and permissions** -> **Download your information**.
2. Click **Download or transfer information** -> select your Instagram account -> **Some of your information**.
3. Select:
   - **Messages**
   - **Likes**
   - **Comments**
   - **Story interactions**
   - **Followers and following**
   - **Recent searches** (optional)
   - **Posts / Stories / Reels** (optional, for your own upload counts)
4. Choose **Date range** covering your target year (or All time) and **Format: JSON** (HTML also works).
5. Download and extract the ZIP into `data/instagram/export/` so that `data/instagram/export/your_instagram_activity/` exists.

### Privacy boundary
- **Read:** DM timestamps, sender display names, shared reel/post links, like/comment/story counts, follower/following counts, media upload dates.
- **Never stored in `stats.json`:** DM text, comment text, search queries, real usernames (initials when anonymized).

---

## 3. Reddit

![Reddit export steps](assets/export-reddit.png)

### How to export
1. Visit `https://www.reddit.com/settings/data-request`.
2. Request your data (GDPR / general data request) for **Full date range** or your target year.
3. Download the ZIP and extract its CSV files (`comments.csv`, `posts.csv`, `comment_votes.csv`, `post_votes.csv`, `chat_history.csv`, `subscribed_subreddits.csv`, `saved_posts.csv`) into `data/reddit/export/`.

### Privacy boundary
- **Read:** timestamps, comment word counts, emojis, top words, vote directions, subreddit counts, chat counts.
- **Never read or stored:** `ip` columns, comment/post/chat text, permalinks, or subreddit names (replaced with `Community 1`, `Community 2`, ... when `anonymize_contacts: true`).

---

## 4. Google Takeout (YouTube, Search, Play Store, Photos)

![YouTube and Google Takeout export steps](assets/export-google.png)

Supports **both JSON and HTML** Takeout exports in **English or Turkish** (auto-detected).

### How to export
1. Visit `https://takeout.google.com`.
2. Click **Deselect all**, then enable:
   - **YouTube and YouTube Music** (click "All YouTube data included" -> keep **history** and **comments**; uncheck videos so the archive stays tiny).
   - **My Activity** (click "Multiple formats" -> **JSON** is recommended, HTML also works; keep **Search**, **Google Play Store**, and **YouTube**).
   - **Google Photos** (optional — see metadata-only extraction below).
3. Extract the Takeout ZIP into `data/google/export/` so that `data/google/export/Takeout/` exists.
4. **Multiple YouTube accounts:** if you use more than one Google account for YouTube, extract additional Takeouts into `data/google/export-2/Takeout/`, `data/google/export-3/Takeout/`, etc. Watch history is merged and deduplicated automatically.

### Google Photos (metadata sidecars only — no image files needed)
You do **not** need to unpack gigabytes of photos. Extract only the `.json` sidecar files from your Photos Takeout ZIP into `data/google/photos/`:

```bash
unzip "takeout-photos-*.zip" "*.json" -d data/google/photos/
```

### Privacy boundary
- **Read:** watch timestamps, YouTube Music artists & songs, non-music channel names, search counts, Play Store app-open events, photo/video capture counts and source apps.
- **Never stored in `stats.json`:** search query text, comment text, non-music video titles, photo filenames, captions, GPS coordinates (`geoData`), or actual photo/video files.

---

## 5. Steam

![Steam export steps](assets/export-steam.png)

Supports **English and Turkish** purchase history text and auto-detects **USD, EUR, GBP, and TRY**.

### How to export
1. Open Steam (desktop app or web) -> click your username -> **Account details** -> **View purchase history**.
2. Scroll down until all purchases from your target year are loaded.
3. Select the page text (`Ctrl+A` / `Cmd+A`), copy (`Ctrl+C` / `Cmd+C`), and paste it into `data/steam/purchases.txt`.

### Privacy boundary
- **Read:** dates, game/DLC titles, transaction type (Purchase, Gift Purchase, Refund), discounts, and prices.
- **Never stored in `stats.json`:** payment methods, card digits, or gift recipient usernames.

---

## 6. GitHub

![GitHub export steps](assets/export-github.png)

### How to export
1. Open **GitHub Settings** -> **Account** -> **Export account data** -> **Start export**.
2. When GitHub emails you the download link (it can take a while), download the `.tar.gz` archive: drop it as-is into the [browser wizard](https://dukeemree.github.io/new-year-wrapped/), or extract it into `data/github/` for the local CLI so that `data/github/repositories_000001.json` and `data/github/repositories/` exist.
3. Optionally list your commit emails under `me.github` in `config.yaml` — or pick them in the wizard's “Who are you?” step (if omitted, the pipeline picks the most frequent author email in the target year).

### Privacy boundary
- **Read:** commit timestamps, author emails (locally, to filter your commits), and changed file extensions (for language counts).
- **Never stored in `stats.json`:** commit messages, file paths or contents, emails, other contributors, or private repository names (`top_repo.name` is `null` when private).

---

## 7. Optional Background Music (for the Film)

Copyrighted audio is not bundled in this repository. Without music, the film renders silently and cleanly.

To sync the film to your own track:
1. Find your song's BPM and the timestamp (in seconds) of its first downbeat.
2. Convert and trim it to uncompressed WAV (avoids MP3 priming delay):
   ```bash
   bun run prep-music -- --input /path/to/song.mp3 --start 12.36 --bpm 120
   ```
   Add `--fast-skip 12` to also generate `web/public/music/film-fast.wav` for the fast-cut profile.
3. Set `export const BPM = 120;` in `web/src/film/config.ts` to match your song's BPM.
