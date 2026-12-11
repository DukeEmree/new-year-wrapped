/**
 * Persistence for a finished browser build, in IndexedDB (raw API — no dep).
 * Stores the BuildResult (stats + media blobs + warnings) and the BuildConfig
 * the user chose. `me` names are user data stored on the user's own device;
 * they are never logged. Media blobs are stored as bytes+type so the round
 * trip is identical in browsers and in fake-indexeddb tests.
 */
import type { BuildConfig, BuildResult, BuildWarning } from "../engine/types";
import { normalizeBuildWarnings } from "../engine/warnings";

export type StoredBuild = {
  result: BuildResult;
  config: BuildConfig;
  savedAt: number;
};

export const DB_NAME = "wrapped";
export const DB_VERSION = 1;
export const STORE = "builds";
export const KEY = "current";

type StoredMedia = { path: string; type: string; bytes: ArrayBuffer };
type StoredRecord = {
  key: string;
  savedAt: number;
  config: BuildConfig;
  /** BuildWarning[]; legacy records hold plain strings (normalized on load). */
  warnings: BuildWarning[] | string[];
  stats: BuildResult["stats"];
  media: StoredMedia[];
};

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = globalThis.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: "key" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB open failed"));
  });
}

function tx<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T> | undefined): Promise<T | undefined> {
  return openDb().then(
    (db) =>
      new Promise<T | undefined>((resolve, reject) => {
        const transaction = db.transaction(STORE, mode);
        const req = run(transaction.objectStore(STORE));
        let value: T | undefined;
        if (req) {
          req.onsuccess = () => {
            value = req.result;
          };
          req.onerror = () => reject(req.error ?? new Error("IndexedDB request failed"));
        }
        transaction.oncomplete = () => {
          db.close();
          resolve(value);
        };
        transaction.onerror = () => {
          db.close();
          reject(transaction.error ?? new Error("IndexedDB transaction failed"));
        };
        transaction.onabort = () => {
          db.close();
          reject(new Error("IndexedDB transaction aborted"));
        };
      }),
  );
}

// Writes (save put / clear delete) are serialized through this chain, and
// clearBuild bumps `generation` so a save that was still converting media
// when the user deleted everything cannot write the record back. Saves are
// additionally sequenced (`saveSeq`): a newer save that has already written
// must not be overwritten by an older overlapping save that finishes its
// media conversion later (last-writer-wins by start order, not finish order).
let generation = 0;
let saveSeq = 0;
let writtenSaveSeq = 0;
let writeChain: Promise<void> = Promise.resolve();

function enqueueWrite(task: () => Promise<void>): Promise<void> {
  const run = writeChain.then(task);
  writeChain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

export async function saveBuild(build: StoredBuild): Promise<void> {
  const gen = generation;
  const mySave = ++saveSeq;
  const media: StoredMedia[] = [];
  for (const [path, blob] of Object.entries(build.result.media)) {
    media.push({ path, type: blob.type, bytes: await blob.arrayBuffer() });
  }
  const record: StoredRecord = {
    key: KEY,
    savedAt: build.savedAt,
    config: build.config,
    warnings: normalizeBuildWarnings(build.result.warnings),
    stats: build.result.stats,
    media,
  };
  // Write through the queue so a clearBuild issued while this save was
  // converting media either runs strictly after this put (and deletes it)
  // or bumps the generation first (and this put is skipped) — deleted
  // data can never be resurrected by an in-flight save.
  await enqueueWrite(async () => {
    if (gen !== generation) return;
    if (mySave < writtenSaveSeq) return;
    await tx("readwrite", (store) => store.put(record) as IDBRequest<unknown>);
    writtenSaveSeq = Math.max(writtenSaveSeq, mySave);
  });
}

export async function loadBuild(): Promise<StoredBuild | null> {
  const record = await tx<StoredRecord>("readonly", (store) => store.get(KEY) as IDBRequest<StoredRecord>);
  if (!record) return null;
  const media: Record<string, Blob> = {};
  for (const m of record.media) media[m.path] = new Blob([m.bytes], { type: m.type });
  return {
    savedAt: record.savedAt,
    config: record.config,
    result: { stats: record.stats, warnings: normalizeBuildWarnings(record.warnings), media },
  };
}

export async function hasBuild(): Promise<boolean> {
  const record = await tx<StoredRecord>("readonly", (store) => store.get(KEY) as IDBRequest<StoredRecord>);
  return record != null;
}

export async function clearBuild(): Promise<void> {
  // Bump synchronously: any save that started before this delete is
  // invalidated before its queued write runs.
  generation++;
  await enqueueWrite(async () => {
    await tx("readwrite", (store) => {
      store.delete(KEY);
      return undefined;
    });
  });
}
