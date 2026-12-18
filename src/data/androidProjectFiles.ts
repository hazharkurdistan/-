import JSZip from "jszip";

export interface AndroidProjectFile {
  path: string;
  name: string;
  group: string;
  content: string;
}

const rawModules = import.meta.glob("/android-app/**/*", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

function classifyGroup(relativePath: string): string {
  if (relativePath.includes("/ocr/")) return "1. Persian OCR Pipeline";
  if (relativePath.includes("/data/")) return "2. Room FTS4 & MediaStore";
  if (relativePath.includes("/worker/")) return "3. Background Auto-Scan";
  if (
    relativePath.includes("/ui/") ||
    relativePath.includes("/permissions/") ||
    relativePath.endsWith("MainActivity.kt") ||
    relativePath.endsWith("GallerySearchApp.kt") ||
    relativePath.includes("/di/")
  ) {
    return "4. Jetpack Compose UI & DI";
  }
  if (relativePath.includes("/src/test/")) return "5. Unit & Robolectric Tests";
  return "0. Gradle, Manifest & Assets";
}

export const ANDROID_PROJECT_FILES: AndroidProjectFile[] = Object.entries(rawModules)
  .map(([fullPath, content]) => {
    const relativePath = fullPath.replace(/^\/android-app\//, "");
    const parts = relativePath.split("/");
    return {
      path: relativePath,
      name: parts[parts.length - 1],
      group: classifyGroup(relativePath),
      content,
    };
  })
  .sort((a, b) => a.group.localeCompare(b.group) || a.path.localeCompare(b.path));

export async function downloadAndroidProjectZip(): Promise<void> {
  const zip = new JSZip();
  const root = zip.folder("ReceiptLens-Android");
  if (!root) return;

  for (const file of ANDROID_PROJECT_FILES) {
    root.file(file.path, file.content);
  }

  const blob = await zip.generateAsync({ type: "blob" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "ReceiptLens-Android.zip";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
