import { useCallback, useEffect, useRef, useState } from "react";
import {
  clearAllRecords,
  clearDirectoryHandle,
  clearSampleRecords,
  computeFileFingerprint,
  deleteIndexedImage,
  getAllIndexedImages,
  getDirectoryHandle,
  getExistingFingerprints,
  IndexedImageRecord,
  restoreSampleRecords,
  saveDirectoryHandle,
  saveIndexedImage,
  seedSamplesIfFirstRun,
} from "../utils/galleryDb";
import { runPersianOcr } from "../utils/persianOcr";
import { normalizeForSearch } from "../utils/persianNormalizer";

export interface ScanState {
  isScanning: boolean;
  currentIndex: number;
  totalCount: number;
  currentFileName: string;
  stageMessage: string;
  stageProgress: number;
  skippedCount: number;
  addedCount: number;
  error: string | null;
}

const IMAGE_EXTENSIONS = /\.(png|jpe?g|webp|bmp|gif|avif|heic|heif)$/i;

type DirectoryPickerWindow = Window & {
  showDirectoryPicker?: (options?: {
    mode?: "read" | "readwrite";
  }) => Promise<FileSystemDirectoryHandle>;
};

type PermissionAwareHandle = FileSystemDirectoryHandle & {
  queryPermission?: (desc: { mode: "read" }) => Promise<PermissionState>;
  requestPermission?: (desc: { mode: "read" }) => Promise<PermissionState>;
  values?: () => AsyncIterable<FileSystemHandle>;
};

async function collectImagesFromDirectory(
  handle: FileSystemDirectoryHandle,
  folderPrefix = ""
): Promise<Array<{ file: File; folderName: string }>> {
  const results: Array<{ file: File; folderName: string }> = [];
  const dirHandle = handle as PermissionAwareHandle;
  if (!dirHandle.values) return results;

  const currentFolder = folderPrefix || handle.name || "گالری";
  for await (const entry of dirHandle.values()) {
    if (entry.kind === "file") {
      if (IMAGE_EXTENSIONS.test(entry.name)) {
        try {
          const fileHandle = entry as FileSystemFileHandle;
          const file = await fileHandle.getFile();
          results.push({ file, folderName: currentFolder });
        } catch {
          // Skip unreadable files
        }
      }
    } else if (entry.kind === "directory") {
      // Limit recursion to 2 levels to stay fast on large galleries
      if (folderPrefix.split("/").length < 2) {
        const nested = await collectImagesFromDirectory(
          entry as FileSystemDirectoryHandle,
          `${currentFolder}/${entry.name}`
        );
        results.push(...nested);
      }
    }
  }
  return results;
}

const INITIAL_SCAN_STATE: ScanState = {
  isScanning: false,
  currentIndex: 0,
  totalCount: 0,
  currentFileName: "",
  stageMessage: "",
  stageProgress: 0,
  skippedCount: 0,
  addedCount: 0,
  error: null,
};

export function useGalleryScanner() {
  const [images, setImages] = useState<IndexedImageRecord[]>([]);
  const [isDbReady, setIsDbReady] = useState(false);
  const [scanState, setScanState] = useState<ScanState>(INITIAL_SCAN_STATE);
  const [linkedFolderName, setLinkedFolderName] = useState<string | null>(null);
  const cancelRef = useRef(false);
  const scanningRef = useRef(false);
  const dirHandleRef = useRef<FileSystemDirectoryHandle | null>(null);

  const supportsFolderPicker =
    typeof window !== "undefined" &&
    typeof (window as DirectoryPickerWindow).showDirectoryPicker === "function";

  const refreshList = useCallback(async () => {
    const list = await getAllIndexedImages();
    setImages(list);
  }, []);

  // Load DB on mount
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        await seedSamplesIfFirstRun();
        const [list, savedHandle] = await Promise.all([
          getAllIndexedImages(),
          getDirectoryHandle(),
        ]);
        if (!mounted) return;
        setImages(list);
        if (savedHandle) {
          dirHandleRef.current = savedHandle;
          setLinkedFolderName(savedHandle.name);
        }
      } finally {
        if (mounted) setIsDbReady(true);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const scanFileEntries = useCallback(
    async (entries: Array<{ file: File; folderName: string }>) => {
      if (scanningRef.current || entries.length === 0) return;
      scanningRef.current = true;
      cancelRef.current = false;

      const existing = await getExistingFingerprints();
      const pending = entries.filter(({ file, folderName }) => {
        const isImg =
          file.type.startsWith("image/") || IMAGE_EXTENSIONS.test(file.name);
        if (!isImg) return false;
        const fp = computeFileFingerprint(file, folderName);
        return !existing.has(fp);
      });
      const skipped = entries.length - pending.length;

      if (pending.length === 0) {
        scanningRef.current = false;
        setScanState({
          ...INITIAL_SCAN_STATE,
          skippedCount: skipped,
          stageMessage: "همه عکس‌های انتخاب‌شده قبلاً اسکن شده‌اند.",
        });
        return;
      }

      setScanState({
        isScanning: true,
        currentIndex: 0,
        totalCount: pending.length,
        currentFileName: pending[0].file.name,
        stageMessage: "در حال آماده‌سازی اسکن...",
        stageProgress: 0,
        skippedCount: skipped,
        addedCount: 0,
        error: null,
      });

      let added = 0;
      let lastError: string | null = null;

      for (let i = 0; i < pending.length; i++) {
        if (cancelRef.current) break;
        const { file, folderName } = pending[i];

        setScanState((prev) => ({
          ...prev,
          currentIndex: i + 1,
          currentFileName: file.name,
          stageMessage: "در حال آماده‌سازی تصویر...",
          stageProgress: 5,
        }));

        try {
          const ocr = await runPersianOcr(file, (p) => {
            if (cancelRef.current) return;
            setScanState((prev) => ({
              ...prev,
              stageMessage: p.message,
              stageProgress: p.progress,
            }));
          });

          const fingerprint = computeFileFingerprint(file, folderName);
          const now = Date.now();
          const record: IndexedImageRecord = {
            id: `img-${now}-${Math.random().toString(36).slice(2, 8)}`,
            fingerprint,
            displayName: file.name,
            folderName,
            lastModified: file.lastModified || now,
            size: file.size,
            width: ocr.width,
            height: ocr.height,
            thumbnailUrl: ocr.thumbnailUrl,
            imageBlob: file,
            rawOcrText: ocr.rawText,
            normalizedText: normalizeForSearch(
              `${ocr.rawText} ${file.name} ${folderName}`
            ),
            confidence: ocr.confidence,
            wasInverted: ocr.wasInverted,
            isSample: false,
            scannedAt: now,
          };

          await saveIndexedImage(record);
          added++;
          await refreshList();
          setScanState((prev) => ({ ...prev, addedCount: added }));
        } catch (err) {
          lastError =
            err instanceof Error
              ? err.message
              : `خطا در اسکن ${file.name}`;
        }
      }

      scanningRef.current = false;
      setScanState({
        isScanning: false,
        currentIndex: 0,
        totalCount: 0,
        currentFileName: "",
        stageMessage:
          added > 0
            ? `${added} تصویر جدید با موفقیت اسکن و ذخیره شد.`
            : "",
        stageProgress: 0,
        skippedCount: skipped,
        addedCount: added,
        error: lastError,
      });
    },
    [refreshList]
  );

  const scanSelectedFiles = useCallback(
    async (fileList: FileList | File[], folderName = "گالری") => {
      const arr = Array.from(fileList).map((file) => ({ file, folderName }));
      await scanFileEntries(arr);
    },
    [scanFileEntries]
  );

  const checkLinkedFolderForNewImages = useCallback(
    async (askPermission = false) => {
      const handle = dirHandleRef.current as PermissionAwareHandle | null;
      if (!handle || scanningRef.current) return;

      try {
        let state: PermissionState = "granted";
        if (handle.queryPermission) {
          state = await handle.queryPermission({ mode: "read" });
        }
        if (state !== "granted" && askPermission && handle.requestPermission) {
          state = await handle.requestPermission({ mode: "read" });
        }
        if (state !== "granted") return;

        const entries = await collectImagesFromDirectory(handle);
        if (entries.length > 0) {
          await scanFileEntries(entries);
        }
      } catch {
        // Ignore silent background check errors
      }
    },
    [scanFileEntries]
  );

  const connectGalleryFolder = useCallback(async () => {
    const win = window as DirectoryPickerWindow;
    if (!win.showDirectoryPicker) return;

    try {
      const handle = await win.showDirectoryPicker({ mode: "read" });
      dirHandleRef.current = handle;
      setLinkedFolderName(handle.name);
      await saveDirectoryHandle(handle);

      const entries = await collectImagesFromDirectory(handle);
      if (entries.length === 0) {
        setScanState({
          ...INITIAL_SCAN_STATE,
          error: "هیچ عکسی در پوشه انتخاب‌شده پیدا نشد.",
        });
        return;
      }
      await scanFileEntries(entries);
    } catch (err) {
      // User dismissed picker
      if (err instanceof DOMException && err.name === "AbortError") return;
      setScanState({
        ...INITIAL_SCAN_STATE,
        error: "دسترسی به پوشه گالری انجام نشد.",
      });
    }
  }, [scanFileEntries]);

  const disconnectFolder = useCallback(async () => {
    dirHandleRef.current = null;
    setLinkedFolderName(null);
    await clearDirectoryHandle();
  }, []);

  // Auto-check linked folder when app returns to foreground
  useEffect(() => {
    if (!linkedFolderName) return;
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void checkLinkedFolderForNewImages(false);
      }
    };
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void checkLinkedFolderForNewImages(false);
      }
    }, 45000);

    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.clearInterval(timer);
    };
  }, [linkedFolderName, checkLinkedFolderForNewImages]);

  const cancelScan = useCallback(() => {
    cancelRef.current = true;
  }, []);

  const addRecord = useCallback(
    async (record: IndexedImageRecord) => {
      await saveIndexedImage(record);
      await refreshList();
    },
    [refreshList]
  );

  const removeRecord = useCallback(
    async (id: string) => {
      await deleteIndexedImage(id);
      await refreshList();
    },
    [refreshList]
  );

  const removeSamples = useCallback(async () => {
    await clearSampleRecords();
    await refreshList();
  }, [refreshList]);

  const addSamplesBack = useCallback(async () => {
    await restoreSampleRecords();
    await refreshList();
  }, [refreshList]);

  const wipeDatabase = useCallback(async () => {
    await clearAllRecords();
    await refreshList();
  }, [refreshList]);

  return {
    images,
    isDbReady,
    scanState,
    linkedFolderName,
    supportsFolderPicker,
    scanSelectedFiles,
    connectGalleryFolder,
    checkLinkedFolderForNewImages,
    disconnectFolder,
    cancelScan,
    addRecord,
    removeRecord,
    removeSamples,
    addSamplesBack,
    wipeDatabase,
    refreshList,
  };
}
