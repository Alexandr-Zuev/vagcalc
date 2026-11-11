/// <reference types="vite/client" />

/* File System Access API (диалог «Сохранить как»). В lib.dom TypeScript
   этого API пока нет, поэтому описываем только то, что используем. */
interface SaveFilePickerOptions {
  suggestedName?: string;
  types?: { description?: string; accept: Record<string, string[]> }[];
}

interface Window {
  showSaveFilePicker?: (options?: SaveFilePickerOptions) => Promise<FileSystemFileHandle>;
}
