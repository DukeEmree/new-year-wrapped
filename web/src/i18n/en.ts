/** English UI dictionary. `tr.ts` is typed against this shape, so a missing key is a type error. */
export const en = {
  brand: "Wrapped",
  brandTagline: "Spotify Wrapped for the rest of your apps.",
  languageLabel: "Language",
  loading: "Loading…",
  retry: "Try again",
  close: "Close",
  home: "Home",

  landingHeroTitle: "Your year, wrapped.",
  landingHeroBody:
    "Turn your exports into a 9:16 story you can tap through — the same numbers in three visual themes: Notifications, Wrapped and Passport.",
  privacyTitle: "Private by design",
  privacyBody: "Your data never leaves your device — everything runs in your browser; no uploads, no analytics.",
  privacyDetail:
    "Exports are processed locally, raw files are never saved, and only the finished stats are kept in this browser's storage — deletable any time below.",
  demoCta: "Watch the demo",
  createCta: "Create your own",
  viewMineCta: "Watch my Wrapped",
  platformsTitle: "Works with",
  platformsNote: "Every platform is optional — missing ones are skipped automatically. GitHub stays in the local CLI version.",
  platformWhatsApp: "WhatsApp chats, stickers & GIFs",
  platformInstagram: "Instagram DMs, likes & activity",
  platformReddit: "Reddit posts, comments & votes",
  platformGoogle: "Google / YouTube history & search",
  platformSteam: "Steam purchases",
  guideLink: "How to export your data",
  repoLink: "View the project on GitHub",
  landingGuideCta: "Don't have your data yet? See how to get it",
  howDoIGetThis: "How do I get this?",

  guideTitle: "How to get your data",
  guideSubtitle:
    "Everything happens on the platforms themselves — Wrapped only reads the exports afterwards, right here in your browser. You don't need to unzip anything: drop the files as-is into the wizard.",
  guideRequestFirstTitle: "Request these first — they take time",
  guideRequestFirstBody:
    "Instagram, Google and Reddit prepare your download for you and send it later (minutes to days — Reddit can take up to about 30 days). Start those requests now; WhatsApp and Steam below are instant, so do them whenever.",
  guideBackToWizard: "Back to the wizard",
  guideBackHome: "Back to home",
  guideHaveFilesCta: "I have my files — create my Wrapped",
  guideContents: "Platforms on this page",
  guideWhatYouGet: "What you'll get",
  guideHowLong: "How long it takes",
  guideDropTitle: "What to drop into the site",
  guidePitfallsTitle: "Common pitfalls",
  guideOfficialLink: "Open the official export page",
  guideTechnicalLink: "Full technical guide (CLI)",
  guideShowSteps: "Show steps",
  guideHideSteps: "Hide steps",
  guideRecommended: "RECOMMENDED",
  guideOptional: "OPTIONAL",

  guideWhatsappName: "WhatsApp",
  guideWhatsappUnlocks:
    "Message counts, active hours and streaks, top words and emojis — plus your top sent stickers and GIFs when you attach media.",
  guideWhatsappTime: "Instant — a few taps per chat",
  guideWhatsappTimeDetail: "No request and no waiting: the ZIP is created on your phone straight away.",
  guideWhatsappStep1Title: "Open a chat",
  guideWhatsappStep1Body:
    "Open the chat or group you want included. WhatsApp exports one chat at a time, so you'll repeat this for every chat you want in your Wrapped.",
  guideWhatsappStep2Title: "Open the export menu",
  guideWhatsappStep2Body:
    "Android: tap the three-dot menu → More → Export chat. iPhone (iOS): tap the contact or group name at the top → Export Chat.",
  guideWhatsappStep3Title: "Choose “Attach Media”",
  guideWhatsappStep3Body:
    "Attach Media also counts your sent stickers. “Without Media” makes a smaller ZIP — message counts, hours, streaks, words and emojis still work either way.",
  guideWhatsappStep4Title: "Drop the ZIPs into the wizard",
  guideWhatsappStep4Body:
    "Save each exported chat ZIP and drop them into the wizard's Files step. English and Turkish exports, in 12-hour or 24-hour clocks, are all supported.",
  guideWhatsappDrop:
    "Drop each chat ZIP as-is — don't unzip it. Export every chat you want included (one ZIP per chat), and choose Attach Media if you want your stickers counted.",
  guideWhatsappPitfall1: "Without Media, your sent stickers can't be counted — choose Attach Media for the sticker slides.",
  guideWhatsappPitfall2: "One export covers one chat or group only, so repeat it for each conversation you want included.",
  guideWhatsappPitfall3: "Clearing or deleting a chat before exporting removes that history from the export — export first, tidy up later.",

  guideInstagramName: "Instagram",
  guideInstagramUnlocks:
    "DM counts and timing, your likes, comments and story interactions, follower/following counts — plus search and upload counts if you include them.",
  guideInstagramTime: "Usually minutes to a few hours — can take up to a couple of days",
  guideInstagramTimeDetail:
    "Meta prepares the download for you, then notifies you (and emails you a link). Request it first, while you do the instant exports.",
  guideInstagramStep1Title: "Open Accounts Center",
  guideInstagramStep1Body:
    "In Instagram: Settings and activity → Accounts Center → Your information and permissions → Download your information.",
  guideInstagramStep2Title: "Start a new download",
  guideInstagramStep2Body:
    "Tap “Download or transfer information” → select your Instagram account → “Some of your information”.",
  guideInstagramStep3Title: "Tick what Wrapped reads",
  guideInstagramStep3Body:
    "Messages, Likes, Comments, Story interactions, and Followers and following. Optional extras: Recent searches, and Posts / Stories / Reels for your own upload counts.",
  guideInstagramStep4Title: "Pick the date range and JSON",
  guideInstagramStep4Body:
    "Choose a date range covering your target year (or All time) and Format: JSON. HTML also works, but JSON is faster and cleaner.",
  guideInstagramDrop:
    "Drop the Meta “Download your information” ZIP as-is — no need to unzip it. JSON and HTML exports, in English or Turkish, are both detected automatically.",
  guideInstagramPitfall1: "The download link expires after a few days — download the ZIP soon after Meta tells you it's ready, before it expires.",
  guideInstagramPitfall2: "A date range that misses your target year leaves those slides empty — cover the year you want (or pick All time).",
  guideInstagramPitfall3: "Skipped categories mean skipped slides — Messages and Likes are the core ones Wrapped reads.",

  guideRedditName: "Reddit",
  guideRedditUnlocks:
    "Comment and post counts, top words and emojis from your comments, upvote/downvote patterns, subreddit counts and chat counts.",
  guideRedditTime: "Can take up to about 30 days",
  guideRedditTimeDetail: "This is the slowest request of the lot — send it first, before you even export WhatsApp or Steam.",
  guideRedditStep1Title: "Open the data-request page",
  guideRedditStep1Body:
    "Visit reddit.com/settings/data-request (official link below), signed in to the account you want to wrap.",
  guideRedditStep2Title: "Request your data",
  guideRedditStep2Body:
    "Submit the GDPR / general data request for the full date range, or at least the year you're wrapping.",
  guideRedditStep3Title: "Wait, then download the ZIP",
  guideRedditStep3Body:
    "Reddit prepares a ZIP of CSVs — comments, posts, votes, chats, subscriptions and saved posts — and lets you know when it's ready to download.",
  guideRedditDrop:
    "Drop the GDPR ZIP as-is — the wizard reads the CSVs inside it, so you don't need to unzip or sort anything.",
  guideRedditPitfall1: "It can take up to about 30 days — don't leave this request to the last minute.",
  guideRedditPitfall2: "Request the full date range (or at least your target year) so the year you pick in the wizard is covered.",
  guideRedditPitfall3: "A request only ever covers the account you're signed in as — check you're logged in as the right one.",

  guideGoogleName: "Google / YouTube",
  guideGoogleUnlocks:
    "YouTube watch history and YouTube Music songs and artists, search counts, Play Store app opens — plus photo/video capture counts if you include Photos sidecars.",
  guideGoogleTime: "Hours to days, depending on size",
  guideGoogleTimeDetail:
    "Google builds the archive in the background and emails you when it's ready — request it early, alongside Instagram and Reddit.",
  guideGoogleStep1Title: "Open Takeout and deselect all",
  guideGoogleStep1Body: "Visit takeout.google.com and click “Deselect all”, so you only pack what Wrapped actually reads.",
  guideGoogleStep2Title: "Enable YouTube and YouTube Music",
  guideGoogleStep2Body:
    "Tick “YouTube and YouTube Music” → “All YouTube data included” → keep history and comments, and uncheck videos so the archive stays tiny.",
  guideGoogleStep3Title: "Enable My Activity, in JSON",
  guideGoogleStep3Body:
    "Tick “My Activity” → “Multiple formats” → JSON is recommended (HTML also works). Inside My Activity, keep Search, Google Play Store and YouTube.",
  guideGoogleStep4Title: "Google Photos is optional",
  guideGoogleStep4Body:
    "Photos is only needed for photo stats, and only its .json sidecars are read — the photo and video files themselves are never used. Deselect Photos to skip it, or to keep the ZIP small.",
  guideGoogleStep5Title: "Create the export and download it",
  guideGoogleStep5Body:
    "Continue through the wizard, wait for Google's email, then download the ZIP(s). If Takeout split it into several ZIPs, drop all the parts into the wizard.",
  guideGoogleDrop:
    "Drop the Takeout ZIP(s) as-is — if it split into several ZIPs, drop every part, not just the first one. For Photos, the wizard only reads the .json sidecars inside.",
  guideGooglePitfall1:
    "Including Photos' actual media can make the ZIP gigabytes huge — only the .json sidecars are read, so deselect Photos unless you want Photos stats.",
  guideGooglePitfall2:
    "Forgot “history” under YouTube, or Search / Play Store under My Activity? Those slides will be empty — tick them before creating the export.",
  guideGooglePitfall3: "Large Takeouts arrive as several ZIPs — download and drop all of them, so no part of your year is missing.",

  guideSteamName: "Steam",
  guideSteamUnlocks:
    "Your purchases, gift purchases and refunds for the year — dates, games and DLC, and prices. Never your payment details.",
  guideSteamTime: "Instant — about a minute",
  guideSteamTimeDetail: "No request, no email, no waiting: your purchase history is already on the page — you just copy it.",
  guideSteamStep1Title: "Open your purchase history",
  guideSteamStep1Body: "Open Steam (desktop app or web) → click your username → Account details → View purchase history.",
  guideSteamStep2Title: "Scroll until everything loads",
  guideSteamStep2Body: "Scroll down until all purchases from your target year are loaded — Steam only loads more as you scroll.",
  guideSteamStep3Title: "Copy the whole page",
  guideSteamStep3Body: "Select all (Ctrl+A, or Cmd+A on Mac), then copy (Ctrl+C / Cmd+C).",
  guideSteamStep4Title: "Paste it into the wizard",
  guideSteamStep4Body:
    "Paste the text into the Steam box in the wizard's Files step — or save it as a .txt file and drop that in. English and Turkish histories, and USD/EUR/GBP/TRY prices, are detected automatically.",
  guideSteamDrop:
    "Paste the purchase-history page text into the wizard's Steam box (select all + copy, as above), or drop a .txt file containing that text. There is no ZIP for Steam.",
  guideSteamPitfall1: "If you don't scroll first, you only copy the purchases loaded so far — scroll until the whole year is on the page.",
  guideSteamPitfall2: "Copy the entire page, not just one purchase — the wizard reads the full text you paste.",
  guideSteamPitfall3: "Extra account pages aren't needed — the purchase-history text alone is enough, and payment details are never stored in your Wrapped.",

  deleteMyData: "Delete my data",
  deleteTitle: "Delete my data?",
  deleteBody:
    "This permanently removes your built Wrapped (stats and sticker images) from this browser and resets the builder. This can't be undone.",
  deleteCancel: "Keep my data",
  deleteConfirm: "Yes, delete everything",

  downloadStats: "Download stats.json",
  downloadPng: "Download PNG",
  downloadAllPng: "Download all (ZIP)",
  pngRendering: "Rendering PNG…",
  pngAllProgress: "{done} of {total} PNGs ready…",
  pngError: "Could not render PNG ({slide}). {error}",
  pngFailedSlides: "Some slides could not be rendered: {slides}",
  cancel: "Cancel",
  exportVideoSoon: "Export video — soon",
  exportVideo: "Export video",
  videoDialogTitle: "Export your film",
  videoFilmType: "Film type",
  videoFilmNormal: "Film",
  videoFilmFast: "Fast cut",
  videoDuration: "Duration: {time}",
  videoQuality: "Quality",
  videoDraft: "Draft 540p (fast)",
  videoFull: "Full 1080p",
  videoMusic: "Music",
  videoMusicDefault: "Default track",
  videoMusicCustom: "Your own song",
  videoMusicNone: "No music (silent)",
  videoChooseSong: "Choose a song…",
  videoAnalyzing: "Listening to your song…",
  videoDetected: "Detected {bpm} BPM · first beat at {sec}s",
  videoBpm: "Tempo (BPM)",
  videoFirstBeat: "First beat at (seconds)",
  videoPreview: "Preview 10s with click",
  videoPreviewStop: "Stop preview",
  videoSongError: "Could not read that song. {error}",
  videoPickSongFirst: "Choose a song first so we can find its tempo.",
  videoStart: "Start rendering",
  videoRendering: "Rendering… {pct}%",
  videoEta: "About {eta} left",
  videoKeepOpen: "Keep this tab open while rendering — closing or reloading will lose the video.",
  videoDone: "Done — {filename} ({size})",
  videoDownloadAgain: "Download again",
  videoCancelled: "Rendering cancelled.",
  videoError: "Video export failed. {error}",
  videoUnsupported: "Video export needs desktop Chrome or Edge (WebCodecs is required). PNG export still works everywhere.",
  themeLabel: "Theme",

  demoErrorTitle: "Could not open your Wrapped.",
  playErrorTitle: "Your Wrapped could not be loaded.",
  demoEmpty:
    "No slides have data yet. Run “bun run demo” for a quick preview, or create your own from the home page.",

  wizardTitle: "Create your Wrapped",
  wizardSubtitle: "A few short steps. Your files never leave this browser.",
  stepFiles: "Files",
  stepYear: "Year & timezone",
  stepLanguage: "Slide language",
  stepWho: "Who are you?",
  stepPrivacy: "Privacy",
  stepBuild: "Build",
  back: "Back",
  next: "Continue",

  filesDropTitle: "Drop your export files here",
  filesDropBody: "ZIP or TXT files, several at once. Nothing is uploaded — files are read locally.",
  filesBrowse: "Browse files",
  filesSelected: "Selected files",
  filesNone: "No files yet.",
  filesRuntimeLoading: "Browser builder is loading in the background…",
  filesRuntimeReady: "Browser builder ready.",
  filesRuntimeError: "The builder could not start.",
  steamPasteTitle: "…or paste your Steam purchase history",
  steamPasteBody: "Steam → your username → Account details → Purchase history. Copy the page text and paste it here.",
  steamPastePlaceholder: "Paste Steam purchase history text…",
  steamPasteButton: "Use pasted text",
  mobileNote: "On a phone, large exports (100–550 MB) may run out of memory. A computer is recommended.",
  detectedTitle: "Detected platforms",
  statusReady: "Ready",
  statusPartial: "Partial",
  statusMissing: "Not added",
  statusUnknown: "Not scanned yet",
  unrecognizedTitle: "Not recognized",
  unrecognizedBody: "These files could not be assigned to a platform. Check the export guide for the right files:",
  helpWhatsApp: "Export each chat in WhatsApp (“Attach Media” counts your stickers), then drop the chat ZIPs here.",
  helpInstagram: "In Instagram: Settings → Accounts Center → Download your information (JSON is recommended). Drop the ZIP here.",
  helpReddit: "Request your data at reddit.com/settings/data-request, then drop the GDPR ZIP here.",
  helpGoogle: "Create a Takeout at takeout.google.com (YouTube history, Search, Play Store; Photos sidecars only). Drop the ZIP here.",
  helpSteam: "Paste your Steam purchase history text here — or drop a .txt file containing it.",
  filesNeedOne: "Add at least one recognizable export to continue.",
  scanError: "Could not read those files.",

  yearLabel: "Year",
  yearHint:
    "We default to last year until November — a Wrapped for the current year only makes sense near year's end. After Nov 1 we switch to the current year.",
  timezoneLabel: "Timezone",
  timezoneHint: "Hours, streaks and active days are counted in this timezone — we guessed yours from the browser.",
  timezonePlaceholder: "Search timezones… (e.g. Europe/)",
  timezoneError: "Pick a timezone.",

  langEnBody: "English word lists for top-words slides.",
  langTrBody: "Turkish word lists for top-words slides.",
  langAutoBody: "Automatic: the builder tells English and Turkish apart by stopwords in your messages. Best if you're unsure.",

  whoBody:
    "To tell your messages apart from everyone else's, pick your name exactly as it appears in each export. It stays on your device and is only used to count your side of chats.",
  whoWhatsApp: "WhatsApp name",
  whoInstagram: "Instagram name",
  whoReddit: "Reddit username",
  whoCustomPlaceholder: "…or type it exactly as it appears",
  whoAdd: "Add",
  whoSkip: "Skip — build without my names",
  whoSkipWarning:
    "Without your name, slides that split “you vs. everyone” (reply times, who starts chats, your share) fall back to totals only.",
  whoEmpty: "No names detected for this platform — you can type yours above.",
  whoLoading: "Looking for your names in the exports…",
  whoError: "Could not look up your names.",
  whoSelected: "{n} selected",

  privacyToggle: "Anonymize contact names",
  privacyStepBody:
    "People become initials (A.), groups become Group 1, 2… and subreddits become Community 1, 2… — and names are scrubbed from top words. Your Wrapped is then safe to share.",

  buildBody: "This runs entirely in your browser and can take a minute on large exports. Keep this tab open.",
  buildButton: "Build my Wrapped",
  building: "Building…",
  warningsTitle: "Build finished with warnings",
  watchMine: "Watch my Wrapped",
  buildAgain: "Build again",
  buildError: "The build failed.",
  buildStaleNotice: "Your answers changed while that build was running, so it wasn't kept as your result. Build again to use your current answers.",
  stageRuntime: "Loading the builder",
  stageFiles: "Reading your files",
  stageWhatsapp: "WhatsApp",
  stageInstagram: "Instagram",
  stageReddit: "Reddit",
  stageGoogle: "Google & YouTube",
  stageSteam: "Steam",
  stageOverall: "Overall totals",
  stageDone: "Done",
  progressLabel: "Build progress",
};

export type Dictionary = typeof en;
