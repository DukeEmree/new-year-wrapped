import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { BlobReader, ZipReader } from "@zip.js/zip.js";
import { expect, test } from "@playwright/test";
import { DB_NAME, DB_VERSION, STORE as BUILD_STORE } from "../src/store/index";
import { isBoxInsideViewport } from "../src/components/playerToolbarSheet";
import {
  attachGuards,
  audioFilesInDistMusic,
  completeWizardToPlay,
  expectedFastFilmDurationSec,
  expectedTeaserFastFilmDurationSec,
  expectPngDimensions,
  FIXTURE_YEAR,
  fixtures,
  parseMediaFile,
  readTextFile,
  synthClickWav,
  validateStatsJson,
} from "./helpers";

/**
 * Full browser-builder flow on the production build (vite preview, CSP on):
 * landing → create → upload lane-A fixtures → all platforms Ready →
 * year/language/who/privacy → build → play (all 6 platforms) → navigate →
 * stats.json (schema-valid, anonymized) → PNG (1080x1920, sticker slide) →
 * Download-all ZIP → reload restores from IndexedDB → Delete my data.
 */

test.describe("browser builder (en)", () => {
  test("full flow: upload fixtures, build, play, download, persist, delete", async ({ page }) => {
    test.setTimeout(900_000);
    const guards = attachGuards(page);
    const fx = fixtures();

    await page.goto("/");
    await page.getByRole("link", { name: "Create your own" }).first().click();
    await expect(page.getByRole("heading", { name: "Create your Wrapped" })).toBeVisible();

    // Upload every fixture file (both WhatsApp chat ZIPs + IG/Reddit/Google + Steam txt + GitHub tar.gz).
    await page
      .locator('input[type="file"]')
      .setInputFiles([...fx.whatsappZips, fx.instagramZip, fx.redditZip, fx.googleZip, fx.steamTxt, fx.githubTar]);
    await expect(page.getByText("Browser builder ready.")).toBeVisible({ timeout: 120_000 });
    await expect(page.getByText("Ready", { exact: true })).toHaveCount(6, { timeout: 180_000 });

    await completeWizardToPlay(page, { linkSamePerson: true });
    await expect(page).toHaveURL(/#\/play/);
    await expect(page.getByText(`${FIXTURE_YEAR}`, { exact: false }).first()).toBeVisible();

    // Navigate a few slides (start overlay -> playing).
    await page.getByRole("button", { name: "Start" }).click();
    const slideStatus = page.locator('[aria-label^="Slide "]');
    await expect(slideStatus).toHaveAttribute("aria-label", /^Slide 1 of \d+\./);
    const totalText = await slideStatus.getAttribute("aria-label");
    const total = Number(/Slide 1 of (\d+)\./.exec(totalText ?? "")?.[1] ?? 0);
    // Fixture build yields 22 notification slides incl. wa-media + steam-purchases
    // + gh-code (the GitHub section adds one slide; steam keeps index 19).
    expect(total).toBe(22);

    // Move to the WhatsApp media (sticker) slide: index 7 of 22 in fixture order.
    for (let i = 0; i < 6; i++) await page.keyboard.press("ArrowRight");
    await expect(slideStatus).toHaveAttribute("aria-label", "Slide 7 of 22. Tap right for next, left for back, hold to pause.");
    await page.waitForTimeout(500);

    // Download PNG of the current (sticker) slide.
    const pngDownloadPromise = page.waitForEvent("download", { timeout: 180_000 });
    await page.getByRole("button", { name: "Download PNG" }).click();
    const pngDownload = await pngDownloadPromise;
    expect(pngDownload.suggestedFilename()).toBe("wrapped-notifications-07-wa-media.png");
    const pngPath = await pngDownload.path();
    expect(pngPath).toBeTruthy();
    const pngBuf = readFileSync(pngPath as string);
    expectPngDimensions(pngBuf);
    expect(pngBuf.length).toBeGreaterThan(10_000);

    // Download stats.json: schema-valid, all 6 web platforms, no fixture contact names (anonymized).
    const statsDownloadPromise = page.waitForEvent("download", { timeout: 60_000 });
    await page.getByRole("button", { name: "Download stats.json" }).click();
    const statsDownload = await statsDownloadPromise;
    expect(statsDownload.suggestedFilename()).toBe("stats.json");
    const statsPath = await statsDownload.path();
    expect(statsPath).toBeTruthy();
    const statsText = readFileSync(statsPath as string, "utf8");
    const stats = await validateStatsJson(statsText);
    for (const section of ["whatsapp", "instagram", "reddit", "steam"]) {
      expect(stats[section], section).not.toBeNull();
    }
    expect(stats.youtube !== null || stats.google !== null).toBe(true);
    // GitHub section built from the streamed tar.gz with the picked email chip:
    // 3 public + 1 private "me" commits; the private repo name and both
    // candidate emails must never reach stats.json.
    const github = stats.github as { commits: number; top_repo: { name: string | null; private: boolean } } | null;
    expect(github).not.toBeNull();
    expect(github?.commits).toBe(4);
    expect(github?.top_repo).toEqual({ name: "sample-public", commits: 3, private: false });
    for (const name of [
      "Sam Sample",
      "Jamie Example",
      "Alex Example",
      "Taylor Sample",
      "Sample Team",
      "SampleCats",
      "SampleBooks",
      "alex_example",
      "sample-private",
      "alex.example@example.com",
      "sam.sample@example.com",
    ]) {
      expect(statsText, `anonymized stats must not contain ${name}`).not.toContain(name);
    }
    // The linked same-person pair merges into one anonymized overall row:
    // Sam Sample's 7 WhatsApp + 3 Instagram messages counted together.
    const topPeople = (stats.overall as { top_people: { name: string; total: number; platforms: Record<string, number> }[] })
      .top_people;
    expect(topPeople).toContainEqual(
      expect.objectContaining({ name: "S.", total: 10, platforms: { whatsapp: 7, instagram: 3 } }),
    );

    // Download all slides as ZIP (exercises every slide incl. blob-sticker media).
    const zipDownloadPromise = page.waitForEvent("download", { timeout: 600_000 });
    await page.getByRole("button", { name: "Download all (ZIP)" }).click();
    const zipDownload = await zipDownloadPromise;
    expect(zipDownload.suggestedFilename()).toBe("wrapped-notifications.zip");
    const zipPath = await zipDownload.path();
    expect(zipPath).toBeTruthy();
    const zipBuf = readFileSync(zipPath as string);
    const reader = new ZipReader(new BlobReader(new Blob([zipBuf], { type: "application/zip" })));
    const entries = (await reader.getEntries()).filter((e) => !e.directory).map((e) => e.filename);
    await reader.close();
    expect(entries).toHaveLength(22);
    expect(entries).toContain("wrapped-notifications-07-wa-media.png");
    expect(entries).toContain("wrapped-notifications-19-steam-purchases.png");
    expect(entries).toContain("wrapped-notifications-20-gh-code.png");

    // Reload: #/play restores the build from IndexedDB.
    await page.reload();
    await expect(page.getByRole("button", { name: "Start" })).toBeVisible({ timeout: 60_000 });

    // Delete my data -> landing, IndexedDB empty, #/play redirects to #/create.
    await page.getByRole("button", { name: "Delete my data" }).click();
    await page.getByRole("button", { name: "Yes, delete everything" }).click();
    await expect(page.getByRole("heading", { name: "Your year, wrapped." })).toBeVisible({ timeout: 60_000 });
    const idbCount = await page.evaluate(
      async ({ dbName, dbVersion, storeName }) => {
        const db = await new Promise<IDBDatabase>((resolve, reject) => {
          const req = indexedDB.open(dbName, dbVersion);
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error);
        });
        // Missing store means we opened a fresh empty db (wrong name/version) — fail loudly (-1), never pass as 0.
        if (!db.objectStoreNames.contains(storeName)) {
          db.close();
          return -1;
        }
        const tx = db.transaction(storeName, "readonly");
        const keys = await new Promise<unknown[]>((resolve, reject) => {
          const r = tx.objectStore(storeName).getAllKeys();
          r.onsuccess = () => resolve(r.result as unknown[]);
          r.onerror = () => reject(r.error);
        });
        db.close();
        return keys.length;
      },
      { dbName: DB_NAME, dbVersion: DB_VERSION, storeName: BUILD_STORE },
    );
    expect(idbCount).toBe(0);

    await page.goto("/#/play");
    await expect(page.getByRole("heading", { name: "Create your Wrapped" })).toBeVisible({ timeout: 60_000 });
    expect(page.url()).toContain("#/create");

    await guards.assertClean();
  });

  test("steam paste variant: paste purchase history via textarea", async ({ page }) => {
    test.setTimeout(600_000);
    const guards = attachGuards(page);
    const fx = fixtures();

    await page.goto("/#/create");
    // Upload everything EXCEPT steam, then paste the Steam text.
    await page.locator('input[type="file"]').setInputFiles([...fx.whatsappZips, fx.instagramZip, fx.redditZip, fx.googleZip]);
    await expect(page.getByText("Browser builder ready.")).toBeVisible({ timeout: 120_000 });
    await expect(page.getByText("Ready", { exact: true })).toHaveCount(4, { timeout: 180_000 });

    // A paste with no Steam purchase in it is refused with a visible hint
    // and adds nothing.
    await page.getByPlaceholder(/Paste Steam purchase history/).fill("shopping list\nmilk\neggs $3");
    await page.getByRole("button", { name: "Use pasted text" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "doesn’t look like Steam purchase history" })).toBeVisible();
    await expect(page.getByText("Ready", { exact: true })).toHaveCount(4);

    await page.getByPlaceholder(/Paste Steam purchase history/).fill(readTextFile(fx.steamTxt));
    await expect(page.getByRole("alert").filter({ hasText: "doesn’t look like Steam purchase history" })).toHaveCount(0);
    await page.getByRole("button", { name: "Use pasted text" }).click();
    await expect(page.getByText("Ready", { exact: true })).toHaveCount(5, { timeout: 180_000 });

    await completeWizardToPlay(page);
    await expect(page).toHaveURL(/#\/play/);

    const statsDownloadPromise = page.waitForEvent("download", { timeout: 60_000 });
    await page.getByRole("button", { name: "Download stats.json" }).click();
    const statsDownload = await statsDownloadPromise;
    const statsPath = await statsDownload.path();
    expect(statsPath).toBeTruthy();
    const stats = await validateStatsJson(readFileSync(statsPath as string, "utf8"));
    expect(stats.steam).not.toBeNull();
    expect(stats.whatsapp).not.toBeNull();

    await guards.assertClean();
  });

  test("#/demo loads, plays, and downloads a PNG", async ({ page }) => {
    test.setTimeout(300_000);
    const guards = attachGuards(page);
    await page.goto("/#/demo");
    await page.getByRole("button", { name: "Start" }).waitFor({ timeout: 60_000 });
    await page.getByRole("button", { name: "Start" }).click();
    const slideStatus = page.locator('[aria-label^="Slide "]');
    await expect(slideStatus).toHaveAttribute("aria-label", /^Slide 1 of \d+\./);
    await page.keyboard.press("ArrowRight");
    await expect(slideStatus).toHaveAttribute("aria-label", /^Slide 2 of \d+\./);
    await page.waitForTimeout(500);

    const pngDownloadPromise = page.waitForEvent("download", { timeout: 180_000 });
    await page.getByRole("button", { name: "Download PNG" }).click();
    const pngDownload = await pngDownloadPromise;
    expect(pngDownload.suggestedFilename()).toBe("wrapped-notifications-02-platforms.png");
    const pngPath = await pngDownload.path();
    expect(pngPath).toBeTruthy();
    expectPngDimensions(readFileSync(pngPath as string));

    await guards.assertClean();
  });

  test("switching theme while playing keeps the slide advancing", async ({ page }) => {
    const guards = attachGuards(page);
    await page.goto("/#/demo");
    await page.getByRole("button", { name: "Start" }).waitFor({ timeout: 60_000 });
    await page.getByRole("button", { name: "Start" }).click();
    const slideStatus = page.locator('[aria-label^="Slide "]');
    await expect(slideStatus).toHaveAttribute("aria-label", /^Slide 1 of \d+\./);
    // Let the start overlay's exit animation leave the DOM so only the
    // toolbar theme radio remains (still ~1s into the 7s opening slide).
    await page.waitForTimeout(700);
    // Toolbar theme switches mid-playback: the replacement Player (new key)
    // must be played by the effect, not left paused at frame 0. Opening is
    // 7s in every world and Wrapped/Passport have equal filtered lengths
    // and durations, so notifications -> Wrapped -> Passport ends on the
    // equal case where only the world/key changes.
    await page.getByRole("radio", { name: "Wrapped" }).click();
    await page.getByRole("radio", { name: "Passport" }).click();
    await expect(slideStatus).toHaveAttribute("aria-label", /^Slide 2 of \d+\./, { timeout: 30_000 });
    await guards.assertClean();
  });

  test("fresh wizard session does not inherit files from a previous wizard session", async ({ page }) => {
    test.setTimeout(600_000);
    const guards = attachGuards(page);
    const fx = fixtures();

    await page.goto("/#/create");
    await page.locator('input[type="file"]').setInputFiles([fx.steamTxt]);
    await expect(page.getByText("Browser builder ready.")).toBeVisible({ timeout: 120_000 });
    await expect(page.getByText("Ready", { exact: true })).toHaveCount(1, { timeout: 180_000 });

    // Leave the wizard (it unmounts) and come back: the new wizard instance
    // starts with an empty file list, and the engine singleton must have
    // been reset so the previous session's Steam data cannot leak in.
    await page.goto("/#/");
    await page.getByRole("link", { name: "Create your own" }).first().click();
    await expect(page.getByText("No files yet.")).toBeVisible({ timeout: 60_000 });
    await expect(page.locator("li", { hasText: "steam-purchases.txt" })).toHaveCount(0);

    await page.locator('input[type="file"]').setInputFiles([fx.whatsappZips[0]]);
    await expect(page.getByText("Browser builder ready.")).toBeVisible({ timeout: 120_000 });
    // Only WhatsApp is Ready; Steam from the previous session is gone.
    await expect(page.getByText("Ready", { exact: true })).toHaveCount(1, { timeout: 180_000 });
    await expect(page.getByText("Not added", { exact: true })).toHaveCount(5, { timeout: 180_000 });

    await guards.assertClean();
  });

  test("removing an uploaded file rescans without it", async ({ page }) => {
    test.setTimeout(600_000);
    const guards = attachGuards(page);
    const fx = fixtures();

    await page.goto("/#/create");
    await page.locator('input[type="file"]').setInputFiles([fx.steamTxt, fx.whatsappZips[0]]);
    await expect(page.getByText("Browser builder ready.")).toBeVisible({ timeout: 120_000 });
    await expect(page.getByText("Ready", { exact: true })).toHaveCount(2, { timeout: 180_000 });

    await page.getByRole("button", { name: /Remove steam-purchases\.txt/ }).click();
    await expect(page.locator("li", { hasText: "steam-purchases.txt" })).toHaveCount(0);
    // The worker state was rebuilt from the remaining files only.
    await expect(page.getByText("Ready", { exact: true })).toHaveCount(1, { timeout: 180_000 });
    await expect(page.getByText("Not added", { exact: true })).toHaveCount(5, { timeout: 180_000 });

    await guards.assertClean();
  });
});

test.describe("export guide (en)", () => {
  test("landing CTA opens the guide with all 6 sections and the request-first callout", async ({ page }) => {
    const guards = attachGuards(page);
    await page.goto("/");
    await page.getByRole("link", { name: /Don't have your data yet/ }).click();
    await expect(page).toHaveURL(/#\/guide$/);
    await expect(page.getByRole("heading", { name: "How to get your data" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Request these first — they take time" })).toBeVisible();
    for (const name of ["WhatsApp", "Instagram", "Reddit", "Google / YouTube", "Steam", "GitHub"]) {
      await expect(page.getByRole("heading", { name, exact: true }), name).toBeVisible();
    }
    // Untouched deep link: unknown platform slug falls back to the guide top.
    await page.goto("/#/guide/myspace");
    await expect(page.getByRole("heading", { name: "How to get your data" })).toBeVisible();
    await guards.assertClean();
  });

  test("wizard Files step: Instagram guide link, then Back preserves uploaded files", async ({ page }) => {
    test.setTimeout(300_000);
    const guards = attachGuards(page);
    const fx = fixtures();

    await page.goto("/#/create");
    await page.locator('input[type="file"]').setInputFiles([fx.steamTxt]);
    const fileRow = page.locator("li", { hasText: "steam-purchases.txt" });
    await expect(fileRow.first()).toBeVisible({ timeout: 60_000 });

    await page.getByRole("link", { name: "How do I get this? — Instagram" }).click();
    await expect(page).toHaveURL(/#\/guide\/instagram$/);
    await expect(page.getByRole("heading", { name: "Instagram", exact: true })).toBeVisible();
    await expect(page.locator("#guide-instagram").getByText(/Tick what Wrapped reads/)).toBeVisible();

    await page.getByRole("link", { name: "Back to the wizard" }).first().click();
    await expect(page).toHaveURL(/#\/create$/);
    await expect(page.getByRole("heading", { name: "Create your Wrapped" })).toBeVisible();
    // The wizard stayed mounted-hidden on the detour: the file is still listed.
    await expect(fileRow.first()).toBeVisible();

    await guards.assertClean();
  });
});

test.describe("export guide (tr)", () => {
  test.use({ locale: "tr-TR" });

  test("Turkish locale shows the Turkish guide heading", async ({ page }) => {
    const guards = attachGuards(page);
    await page.goto("/");
    await page.getByRole("link", { name: /Verilerin henüz yok/ }).click();
    await expect(page).toHaveURL(/#\/guide$/);
    await expect(page.getByRole("heading", { name: "Verilerini nasıl alırsın?" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Bunları önce iste — zaman alıyor" })).toBeVisible();
    await guards.assertClean();
  });
});

test.describe("video export (demo)", () => {
  async function openVideoDialog(page: import("@playwright/test").Page) {
    await page.goto("/#/demo");
    await page.getByRole("button", { name: "Start" }).waitFor({ timeout: 60_000 });
    await page.getByRole("button", { name: "Start" }).click();
    await page.getByRole("button", { name: "Export video", exact: true }).click();
    await expect(page.getByText("Export your film")).toBeVisible({ timeout: 60_000 });
    await page.getByRole("radio", { name: /Fast cut/ }).click();
    // Wait until codec probing finishes and Start is enabled (draft + the
    // selected music mode are already the defaults unless changed before).
    await expect(page.getByRole("button", { name: "Start rendering" })).toBeEnabled({ timeout: 180_000 });
  }

  test("draft fast film with the default track: MP4/WebM duration, 540x960, audio track", async ({ page }) => {
    test.setTimeout(1_500_000);
    const guards = attachGuards(page);
    await openVideoDialog(page);

    const expectedSec = await expectedFastFilmDurationSec("notifications");
    const started = Date.now();
    const downloadPromise = page.waitForEvent("download", { timeout: 1_200_000 });
    await page.getByRole("button", { name: "Start rendering" }).click();
    const download = await downloadPromise;
    const renderSec = (Date.now() - started) / 1000;
    console.log(`[video-e2e] draft fast + default track rendered in ${renderSec.toFixed(1)}s`);
    test.info().annotations.push({ type: "renderSeconds", description: renderSec.toFixed(1) });

    expect(download.suggestedFilename()).toMatch(/^wrapped-notifications-film-fast-draft\.(mp4|webm)$/);
    const downloadPath = await download.path();
    expect(downloadPath).toBeTruthy();
    const buf = readFileSync(downloadPath as string);
    expect(buf.length).toBeGreaterThan(100_000);
    const media = parseMediaFile(buf);
    console.log(`[video-e2e] container=${media.container} duration=${media.durationSec?.toFixed(2)}s expected=${expectedSec.toFixed(2)}s ${media.width}x${media.height} audio=${media.hasAudio}`);
    expect(media.hasVideo).toBe(true);
    expect(media.hasAudio).toBe(true);
    expect(media.width).toBe(540);
    expect(media.height).toBe(960);
    expect(media.durationSec).not.toBeNull();
    expect(Math.abs((media.durationSec as number) - expectedSec)).toBeLessThanOrEqual(0.2);

    await guards.assertClean();
  });

  test("draft fast film with no music has no audio track", async ({ page }) => {
    test.setTimeout(1_500_000);
    const guards = attachGuards(page);
    await page.goto("/#/demo");
    await page.getByRole("button", { name: "Start" }).waitFor({ timeout: 60_000 });
    await page.getByRole("button", { name: "Start" }).click();
    await page.getByRole("button", { name: "Export video", exact: true }).click();
    await expect(page.getByText("Export your film")).toBeVisible({ timeout: 60_000 });
    await page.getByRole("radio", { name: /Fast cut/ }).click();
    await page.getByRole("radio", { name: /No music/ }).click();
    await expect(page.getByRole("button", { name: "Start rendering" })).toBeEnabled({ timeout: 180_000 });

    const expectedSec = await expectedFastFilmDurationSec("notifications");
    const started = Date.now();
    const downloadPromise = page.waitForEvent("download", { timeout: 1_200_000 });
    await page.getByRole("button", { name: "Start rendering" }).click();
    const download = await downloadPromise;
    console.log(`[video-e2e] draft fast + no music rendered in ${((Date.now() - started) / 1000).toFixed(1)}s`);
    expect(download.suggestedFilename()).toMatch(/^wrapped-notifications-film-fast-draft\.(mp4|webm)$/);
    const downloadPath = await download.path();
    expect(downloadPath).toBeTruthy();
    const media = parseMediaFile(readFileSync(downloadPath as string));
    console.log(`[video-e2e] container=${media.container} duration=${media.durationSec?.toFixed(2)}s expected=${expectedSec.toFixed(2)}s ${media.width}x${media.height} audio=${media.hasAudio}`);
    expect(media.hasVideo).toBe(true);
    expect(media.hasAudio).toBe(false);
    expect(media.width).toBe(540);
    expect(media.height).toBe(960);
    expect(media.durationSec).not.toBeNull();
    expect(Math.abs((media.durationSec as number) - expectedSec)).toBeLessThanOrEqual(0.2);

    await guards.assertClean();
  });

  test("draft fast teaser film with no music: teaser duration, sfx audio track, plays", async ({ page }) => {
    test.setTimeout(1_500_000);
    const guards = attachGuards(page);
    await page.goto("/#/demo");
    await page.getByRole("button", { name: "Start" }).waitFor({ timeout: 60_000 });
    await page.getByRole("button", { name: "Start" }).click();
    await page.getByRole("button", { name: "Export video", exact: true }).click();
    await expect(page.getByText("Export your film")).toBeVisible({ timeout: 60_000 });
    await page.getByRole("radio", { name: /Fast cut/ }).click();
    await page.getByRole("radio", { name: /No music/ }).click();
    await page.getByLabel(/Start with teaser intro/).check();
    await expect(page.getByRole("button", { name: "Start rendering" })).toBeEnabled({ timeout: 180_000 });

    const expectedSec = await expectedTeaserFastFilmDurationSec("notifications");
    const started = Date.now();
    const downloadPromise = page.waitForEvent("download", { timeout: 1_200_000 });
    await page.getByRole("button", { name: "Start rendering" }).click();
    const download = await downloadPromise;
    console.log(`[video-e2e] draft fast teaser + no music rendered in ${((Date.now() - started) / 1000).toFixed(1)}s`);
    expect(download.suggestedFilename()).toMatch(/^wrapped-notifications-film-teaser-fast-draft\.(mp4|webm)$/);
    const downloadPath = await download.path();
    expect(downloadPath).toBeTruthy();
    const buf = readFileSync(downloadPath as string);
    expect(buf.length).toBeGreaterThan(100_000);
    const media = parseMediaFile(buf);
    console.log(`[video-e2e] teaser container=${media.container} duration=${media.durationSec?.toFixed(2)}s expected=${expectedSec.toFixed(2)}s ${media.width}x${media.height} audio=${media.hasAudio}`);
    expect(media.hasVideo).toBe(true);
    // No film music, but the teaser chime/click sfx need an audio track.
    expect(media.hasAudio).toBe(true);
    expect(media.width).toBe(540);
    expect(media.height).toBe(960);
    expect(media.durationSec).not.toBeNull();
    expect(Math.abs((media.durationSec as number) - expectedSec)).toBeLessThanOrEqual(0.2);

    // The file plays: load it into a <video> and confirm metadata + playback start.
    const url = `data:${media.container === "mp4" ? "video/mp4" : "video/webm"};base64,${buf.toString("base64")}`;
    const played = await page.evaluate(async (src) => {
      const video = document.createElement("video");
      video.src = src;
      await new Promise<void>((resolve, reject) => {
        video.onloadedmetadata = () => resolve();
        video.onerror = () => reject(new Error("video load failed"));
      });
      const duration = video.duration;
      await video.play().catch(() => undefined);
      return { duration, videoWidth: video.videoWidth, paused: video.paused };
    }, url);
    expect(played.videoWidth).toBe(540);
    expect(Math.abs(played.duration - expectedSec)).toBeLessThanOrEqual(0.5);

    await guards.assertClean();
  });

  test("own song: a generated 128 BPM click track is detected as 128 (±1) with first beat ≈0.37s", async ({ page }) => {
    test.setTimeout(600_000);
    const guards = attachGuards(page);
    const wavPath = path.join(tmpdir(), `wrapped-click-128-${Date.now()}.wav`);
    synthClickWav(wavPath, 128, 0.37, 16);

    await page.goto("/#/demo");
    await page.getByRole("button", { name: "Start" }).waitFor({ timeout: 60_000 });
    await page.getByRole("button", { name: "Start" }).click();
    await page.getByRole("button", { name: "Export video", exact: true }).click();
    await expect(page.getByText("Export your film")).toBeVisible({ timeout: 60_000 });
    await page.getByRole("radio", { name: /Your own song/ }).click();
    await page.locator("#video-song-input").setInputFiles(wavPath);

    await expect
      .poll(
        async () => {
          const v = Number.parseFloat(await page.locator("#video-bpm").inputValue().catch(() => ""));
          return Number.isFinite(v) && Math.abs(v - 128) <= 1;
        },
        { timeout: 180_000 },
      )
      .toBe(true);
    await expect
      .poll(
        async () => {
          const v = Number.parseFloat(await page.locator("#video-first-beat").inputValue().catch(() => ""));
          return Number.isFinite(v) && Math.abs(v - 0.37) <= 0.03;
        },
        { timeout: 60_000 },
      )
      .toBe(true);

    await guards.assertClean();
  });

  test("production build ships no personal music from public/music/", async () => {
    expect(audioFilesInDistMusic()).toEqual([]);
  });
});

test.describe("mobile player toolbar (demo)", () => {
  test.use({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });

  test("compact trigger opens a bottom sheet with every action inside the viewport", async ({ page }) => {
    test.setTimeout(300_000);
    const guards = attachGuards(page);
    await page.goto("/#/demo");
    await page.getByRole("button", { name: "Start" }).waitFor({ timeout: 60_000 });
    await page.getByRole("button", { name: "Start" }).click();
    const slideStatus = page.locator('[aria-label^="Slide "]');
    await expect(slideStatus).toHaveAttribute("aria-label", /^Slide 1 of \d+\./);

    // The page itself must not overflow horizontally on a phone.
    const dims = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      viewport: { width: window.innerWidth, height: window.innerHeight },
    }));
    expect(dims.scrollWidth).toBeLessThanOrEqual(dims.innerWidth);

    // Below sm there is a single compact trigger, fully inside the viewport.
    const trigger = page.getByRole("button", { name: "Share / Export" });
    await expect(trigger).toBeVisible({ timeout: 30_000 });
    const triggerBox = await trigger.boundingBox();
    expect(triggerBox).not.toBeNull();
    expect(isBoxInsideViewport(triggerBox as NonNullable<typeof triggerBox>, dims.viewport)).toBe(true);
    await trigger.tap();

    // The sheet lists EVERY toolbar action, each fully inside the viewport.
    const sheet = page.getByRole("dialog");
    await expect(sheet).toBeVisible({ timeout: 30_000 });
    for (const name of ["Download PNG", "Download MP4", "Download all (ZIP)", "Export video", "Download stats.json"]) {
      const row = sheet.getByRole("button", { name });
      await expect(row, name).toBeVisible();
      const box = await row.boundingBox();
      expect(box, name).not.toBeNull();
      expect(isBoxInsideViewport(box as NonNullable<typeof box>, dims.viewport), name).toBe(true);
    }
    const home = sheet.getByRole("link", { name: "Home" });
    await expect(home).toBeVisible();
    const homeBox = await home.boundingBox();
    expect(homeBox).not.toBeNull();
    expect(isBoxInsideViewport(homeBox as NonNullable<typeof homeBox>, dims.viewport)).toBe(true);
    for (const name of ["Notifications", "Wrapped", "Passport"]) {
      const radio = sheet.getByRole("radio", { name });
      await expect(radio, name).toBeVisible();
      const box = await radio.boundingBox();
      expect(box, name).not.toBeNull();
      expect(isBoxInsideViewport(box as NonNullable<typeof box>, dims.viewport), name).toBe(true);
    }

    // Switching theme from the sheet works (and closes the sheet).
    await sheet.getByRole("radio", { name: "Wrapped" }).click();
    await expect(sheet).toBeHidden();
    expect(page.url()).toContain("theme=wrapped");
    await trigger.tap();
    await expect(sheet.getByRole("radio", { name: "Wrapped" })).toHaveAttribute("aria-checked", "true");

    // Download stats.json from the sheet triggers a real download and closes it.
    const downloadPromise = page.waitForEvent("download", { timeout: 60_000 });
    await sheet.getByRole("button", { name: "Download stats.json" }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe("stats.json");
    await expect(sheet).toBeHidden();

    await guards.assertClean();
  });
});

test.describe("landing hero (en)", () => {
  test("hero heading, generated demo stills load, CTAs navigate, no CSP violations or console errors", async ({ page }) => {
    const guards = attachGuards(page);
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Your year, wrapped." })).toBeVisible();
    await expect(page.getByRole("link", { name: "Create your own" }).first()).toBeVisible();

    // Hero stills are the generated synthetic-demo WebPs under landing/.
    const heroImgs = page.locator('img[src*="landing/"]');
    await expect(heroImgs.first()).toBeVisible();
    // Poll until at least the 3 hero stills have actually decoded; a broken
    // image never reaches naturalWidth > 0, so this still fails for it.
    await expect
      .poll(() =>
        heroImgs.evaluateAll((els) => els.filter((e) => (e as HTMLImageElement).complete && (e as HTMLImageElement).naturalWidth > 0).length),
      )
      .toBeGreaterThanOrEqual(3);

    const cspViolations = await page.evaluate(() => (window as unknown as { __e2eCsp?: string[] }).__e2eCsp ?? []);
    expect(cspViolations).toEqual([]);

    await page.getByRole("link", { name: "Create your own" }).first().click();
    await expect(page).toHaveURL(/#\/create$/);
    await expect(page.getByRole("heading", { name: "Create your Wrapped" })).toBeVisible();

    await page.goto("/");
    await page.getByRole("link", { name: "Watch the demo" }).first().click();
    await expect(page).toHaveURL(/#\/demo/);
    await expect(page.getByRole("button", { name: "Start" })).toBeVisible({ timeout: 60_000 });

    await guards.assertClean();
  });
});

test.describe("landing (tr)", () => {
  test.use({ locale: "tr-TR" });

  test("Turkish locale shows Turkish copy", async ({ page }) => {
    const guards = attachGuards(page);
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Senin yılın, paketlendi." })).toBeVisible();
    // Document language must follow the detected locale on first load too.
    await expect(page.locator("html")).toHaveAttribute("lang", "tr");
    await expect(page.getByRole("link", { name: "Kendi Wrapped'ını oluştur" }).first()).toBeVisible();
    await expect(page.getByRole("link", { name: "Demoyu izle" }).first()).toBeVisible();
    await guards.assertClean();
  });
});
