# stats.json Schema (schema_version 1)

`cd pipeline && uv run python build_stats.py` writes `web/public/stats.json`. All media paths are relative to `web/public/`.

Raw message bodies, search queries, comments, locations, payment methods, and private repository names are **never** written to `stats.json`.

```text
schema_version  int (1)
generated_at    ISO 8601 timestamp in configured timezone
year            int

whatsapp        object or null (null when data/whatsapp/chats has no zips and no media folders exist)
  me_configured       bool   if false: me/others are null, top_stickers and response_seconds are null
  totals              ChatStats + top_stickers: [{path, count}] (your sent stickers, perceptual-hash clustered, top 5)
  top_contacts        [{name, total, me, others}]  direct chats sorted descending by total
  top_groups          [{name, total, me, others}]  group chats sorted descending by total
  chats               [{name, type: "direct" or "group", stats: ChatStats}]
  gifs                {sent, received, gif_of_the_year: {path, count} or null} or null (if ffprobe unavailable)
  sticker_collection  {unique_total, unique_in_year, samples: [path]} or null
  voice_notes         {count, total_seconds, average_seconds, longest_seconds,
                       busiest_week: {year, week, count} or null} or null

instagram       object or null (null when data/instagram/export is missing)
  me_configured  bool   if false: DM me/others, response_seconds, and top_reel_contact are null
  dms
    totals            ChatStats (without media/deleted/edited)
    shares            {reel: {total, me, others}, post: {...}}  shared instagram.com/reel/ and /p/ links
    top_reel_contact  {name, count} or null  direct chat contact you sent the most reels to
    top_contacts, top_groups, chats   same structure as WhatsApp (without media/deleted/edited)
  activity
    liked_posts, liked_comments, comments, story_likes, stories_viewed, searches   int
    stories_viewed_months  [12]
    top_liked_accounts     [{name, count}]  cleared by drop_unused()
    top_viewed_stories     [{name, count}]  cleared by drop_unused()
  own_media       {posts, stories, reels: {total, months: [12]}}
  connections     {followers, following, mutual, not_following_back}  snapshot at export time

reddit          object or null (null when data/reddit/export is missing)
  me_configured     bool   if false: chat.messages.me/others and chat.top_chats are null
  first_activity    ISO 8601 or null  earliest comment/post across all time
  comments, posts   {total, months: [12]}
  hours             [24]  comments + posts
  night_activity    int   00:00-04:59 comments + posts
  active_days       int
  longest_streak    {days, start, end}
  top_subreddits    [{name, count}]  top 5; when anonymized: "Community 1", "Community 2", ...
  comment_words     {average, longest}
  top_emojis        [{emoji, count}]  top 10
  top_words         [{word, count}]   top 20
  votes             {scope: "all_time", up, down, up_ratio, top_subreddits: [{name, count}]}
  chat              {messages: {total, me, others}, conversations, top_chats: [{name, total, me, others}] or null}
  subscribed_subreddits, saved_posts   int

youtube         object or null (null when no YouTube watch history is found in data/google/export*/Takeout)
  first_activity    ISO 8601  first watch entry in target year
  watches           {total, music, video, months: [12]}  music: header/product == "YouTube Music"
  unique_videos     int
  hours             [24]
  night_activity    int   00:00-04:59
  active_days       int
  longest_streak    {days, start, end}
  music             {artists, songs, top_artists: [{name, count}], top_songs: [{title, artist, count}]}
  channels          int   distinct non-music channels watched
  top_channels      [{name, count}]  top 5
  searches          int   YouTube search count (no query text)
  comments          int   YouTube comment count (no comment text)
  votes             {liked, disliked, poll_votes} or null

google          object or null (null when search, apps, and photos are all missing)
  search   {total, months: [12], hours: [24], night_activity, active_days, busiest_day: {date, count}} or null
  apps     {events, apps, top_apps: [{name, count}], months: [12], hours: [24]} or null
  photos   {total, photos, videos, months: [12], hours: [24], active_days, busiest_day: {date, count},
            sources: [{name, count}], favorites} or null

steam           object or null (null when data/steam/*.txt is missing)
  currency          string (optional, default "USD"; auto-detected: USD, EUR, GBP, TRY)
  orders, items, gifted, refunds   int
  spent, list_value, saved         float
  average_discount                 int (value-weighted %)
  deepest_discount  {percent, item, date} or null
  biggest_cart      {date, items: [string], paid}
  months            [12] (float)
  first_purchase    ISO date

github          object or null (null when data/github/repositories_000001.json is missing)
  commits, repos_active, repos_created, repos_created_private, active_days   int
  longest_streak    {days, start, end}
  busiest_day       {date, commits}
  months            [12]
  hours             [24]
  night_share       int (00:00-04:59 percentage)
  languages         [{name, commits}]  top 5 (excludes node_modules, dist, build, .min files)
  top_repo          {name: string or null, commits, private: bool}  name is null when private
  first_commit      ISO date

overall
  totals       {messages, interactions}
               messages     = whatsapp + instagram DMs + reddit (comments + posts + chat)
               interactions = instagram activity (liked_posts + liked_comments + comments + story_likes)
  platforms    [{name: "whatsapp" or "instagram" or "reddit", messages}]  descending
  hours        [24]  combined whatsapp + instagram DMs + reddit + youtube
  top_people   [{name, total, platforms: {whatsapp, instagram}, interactions}]  top 10 direct-chat contacts
```

## ChatStats

```text
messages          {total, me, others}
hours             [24]  0..23
weekdays          [7]   0 = Monday
months            [12]  0 = January
night_messages    int   00:00-04:59
active_days       int
longest_streak    {days, start, end}
initiations       {total, me, others, me_percent}  first message after >6h silence
response_seconds  {me: {count, mean, median}, others: {...}} or null
top_emojis        [{emoji, count}]  top 10
top_words         [{word, count}]   top 20 (stopwords, URLs, mentions, <3 char words excluded)
media             {sticker, gif, photo, video, voice, audio, document, unknown: {total, me, others}}
deleted, edited   int
```

## Privacy and Localization Notes

- All platform parsers support both **English and Turkish** exports. Instagram and Google Takeout auto-detect **JSON or HTML** exports.
- WhatsApp supports both **Android** (12h/24h, DD.MM.YYYY, DD/MM/YYYY, M/D/YY) and **iOS** (`[date, time]`) formats.
- When `anonymize_contacts: true`:
  - People become initials (`A.`).
  - Groups become `Group 1`, `Group 2`, ...
  - Reddit subreddits become `Community 1`, `Community 2`, ... (consistent labels across activity and votes).
  - Contact names from all platforms plus `config.yaml` (`me` and `people`) are scrubbed from every `top_words` list before slicing to top 20.
- Cross-platform `people` matching in `config.yaml` affects only `overall.top_people`; individual platform sections stay independent.
