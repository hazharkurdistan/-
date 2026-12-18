import { openDB, DBSchema, IDBPDatabase } from "idb";
import { SAMPLE_RECEIPTS } from "../data/sampleReceipts";
import { normalizeForSearch } from "./persianNormalizer";

export interface IndexedImageRecord {
  id: string;
  fingerprint: string;
  displayName: string;
  folderName: string;
  lastModified: number;
  size: number;
  width: number;
  height: number;
  thumbnailUrl: string;
  imageBlob?: Blob;
  rawOcrText: string;
  normalizedText: string;
  confidence: number;
  wasInverted: boolean;
  isSample: boolean;
  scannedAt: number;
}

interface ReceiptLensDB extends DBSchema {
  images: {
    key: string;
    value: IndexedImageRecord;
    indexes: {
      "by-fingerprint": string;
      "by-scannedAt": number;
    };
  };
  meta: {
    key: string;
    value: unknown;
  };
}

const DB_NAME = "receiptlens-offline-db";
const DB_VERSION = 1;
const SEEDED_KEY = "samples-seeded-v1";
const DIR_HANDLE_KEY = "gallery-directory-handle";

let dbPromise: Promise<IDBPDatabase<ReceiptLensDB>> | null = null;

function getDb(): Promise<IDBPDatabase<ReceiptLensDB>> {
  if (!dbPromise) {
    dbPromise = openDB<ReceiptLensDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains("images")) {
          const store = db.createObjectStore("images", { keyPath: "id" });
          store.createIndex("by-fingerprint", "fingerprint", { unique: true });
          store.createIndex("by-scannedAt", "scannedAt");
        }
        if (!db.objectStoreNames.contains("meta")) {
          db.createObjectStore("meta");
        }
      },
    });
  }
  return dbPromise;
}

export function computeFileFingerprint(file: File, folderName = "گالری"): string {
  return `${folderName}::${file.name}::${file.size}::${file.lastModified}`;
}

export async function seedSamplesIfFirstRun(): Promise<void> {
  const db = await getDb();
  const alreadySeeded = await db.get("meta", SEEDED_KEY);
  if (alreadySeeded) return;

  const existingCount = await db.count("images");
  if (existingCount === 0) {
    const tx = db.transaction("images", "readwrite");
    const now = Date.now();
    for (let i = 0; i < SAMPLE_RECEIPTS.length; i++) {
      const sample = SAMPLE_RECEIPTS[i];
      const record: IndexedImageRecord = {
        id: `sample-${sample.id}`,
        fingerprint: `sample::${sample.displayName}`,
        displayName: sample.displayName,
        folderName: sample.bucketName,
        lastModified: now - i * 86400000,
        size: 0,
        width: sample.width,
        height: sample.height,
        thumbnailUrl: sample.imageUrl,
        rawOcrText: sample.rawOcrText,
        normalizedText: normalizeForSearch(
          `${sample.rawOcrText} ${sample.displayName} ${sample.bucketName}`
        ),
        confidence: 96,
        wasInverted: sample.darkMode,
        isSample: true,
        scannedAt: now - i * 1000,
      };
      await tx.store.put(record);
    }
    await tx.done;
  }

  await db.put("meta", true, SEEDED_KEY);
}

export async function restoreSampleRecords(): Promise<void> {
  const db = await getDb();
  const tx = db.transaction("images", "readwrite");
  const now = Date.now();
  for (let i = 0; i < SAMPLE_RECEIPTS.length; i++) {
    const sample = SAMPLE_RECEIPTS[i];
    await tx.store.put({
      id: `sample-${sample.id}`,
      fingerprint: `sample::${sample.displayName}`,
      displayName: sample.displayName,
      folderName: sample.bucketName,
      lastModified: now - i * 86400000,
      size: 0,
      width: sample.width,
      height: sample.height,
      thumbnailUrl: sample.imageUrl,
      rawOcrText: sample.rawOcrText,
      normalizedText: normalizeForSearch(
        `${sample.rawOcrText} ${sample.displayName} ${sample.bucketName}`
      ),
      confidence: 96,
      wasInverted: sample.darkMode,
      isSample: true,
      scannedAt: now - i * 1000,
    });
  }
  await tx.done;
}

export async function getAllIndexedImages(): Promise<IndexedImageRecord[]> {
  const db = await getDb();
  const list = await db.getAll("images");
  return list.sort((a, b) => b.scannedAt - a.scannedAt);
}

export async function getExistingFingerprints(): Promise<Set<string>> {
  const db = await getDb();
  const keys = await db.getAllKeysFromIndex("images", "by-fingerprint");
  return new Set(keys.map(String));
}

export async function saveIndexedImage(record: IndexedImageRecord): Promise<void> {
  const db = await getDb();
  await db.put("images", record);
}

export async function deleteIndexedImage(id: string): Promise<void> {
  const db = await getDb();
  await db.delete("images", id);
}

export async function clearSampleRecords(): Promise<void> {
  const db = await getDb();
  const all = await db.getAll("images");
  const tx = db.transaction("images", "readwrite");
  for (const item of all) {
    if (item.isSample) {
      await tx.store.delete(item.id);
    }
  }
  await tx.done;
}

export async function clearAllRecords(): Promise<void> {
  const db = await getDb();
  await db.clear("images");
}

export async function saveDirectoryHandle(
  handle: FileSystemDirectoryHandle
): Promise<void> {
  const db = await getDb();
  await db.put("meta", handle, DIR_HANDLE_KEY);
}

export async function getDirectoryHandle(): Promise<FileSystemDirectoryHandle | null> {
  try {
    const db = await getDb();
    const value = await db.get("meta", DIR_HANDLE_KEY);
    return (value as FileSystemDirectoryHandle) ?? null;
  } catch {
    return null;
  }
}

export async function clearDirectoryHandle(): Promise<void> {
  const db = await getDb();
  await db.delete("meta", DIR_HANDLE_KEY);
}

type SerializableImageRecord = Omit<IndexedImageRecord, "imageBlob">;

export async function exportDatabaseJson(): Promise<void> {
  const list = await getAllIndexedImages();
  const serializable: SerializableImageRecord[] = list.map((item) => {
    const copy = { ...item };
    delete copy.imageBlob;
    return copy;
  });
  const payload = JSON.stringify(
    {
      version: 1,
      exportedAt: new Date().toISOString(),
      records: serializable,
    },
    null,
    2
  );
  const blob = new Blob([payload], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `receiptlens-backup-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export async function importDatabaseJson(file: File): Promise<number> {
  const text = await file.text();
  const parsed = JSON.parse(text) as { records?: SerializableImageRecord[] };
  if (!Array.isArray(parsed.records)) {
    throw new Error("فرمت فایل پشتیبان معتبر نیست.");
  }

  const db = await getDb();
  const tx = db.transaction("images", "readwrite");
  let imported = 0;
  for (const item of parsed.records) {
    if (!item || typeof item.id !== "string" || typeof item.fingerprint !== "string") {
      continue;
    }
    await tx.store.put({
      ...item,
      normalizedText:
        item.normalizedText ||
        normalizeForSearch(`${item.rawOcrText || ""} ${item.displayName || ""} ${item.folderName || ""}`),
    });
    imported++;
  }
  await tx.done;
  return imported;
}
