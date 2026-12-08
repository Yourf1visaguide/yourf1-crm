import { formatBytes, getUploadPurpose, type UploadPurpose, type UploadedFile } from "@/lib/uploads/upload-purposes";

export class UploadAbortedError extends Error {
  constructor() {
    super("Upload cancelled.");
    this.name = "UploadAbortedError";
  }
}

// XMLHttpRequest instead of fetch: fetch cannot report upload progress.
export function uploadFile(
  purpose: UploadPurpose,
  file: File,
  onProgress: (percent: number) => void,
): { promise: Promise<UploadedFile>; abort: () => void } {
  const xhr = new XMLHttpRequest();

  const promise = new Promise<UploadedFile>((resolve, reject) => {
    const { maxSizeBytes } = getUploadPurpose(purpose);
    if (file.size > maxSizeBytes) {
      reject(new Error("Choose a file of " + formatBytes(maxSizeBytes) + " or smaller."));
      return;
    }
    xhr.open("POST", `/api/uploads?purpose=${encodeURIComponent(purpose)}`);
    xhr.responseType = "json";

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    };

    xhr.onload = () => {
      const body = xhr.response as
        | { success: true; data: UploadedFile }
        | { success: false; error?: { message?: string } }
        | null;

      if (xhr.status >= 200 && xhr.status < 300 && body?.success) {
        resolve(body.data);
        return;
      }

      const message = body && !body.success ? body.error?.message : undefined;
      if (xhr.status === 413) return reject(new Error("Upload too large. The limit for this file is " + formatBytes(maxSizeBytes) + "."));
      reject(new Error(message ?? `Upload failed (${xhr.status}).`));
    };

    xhr.onerror = () => reject(new Error("Network error. Check your connection and try again."));
    xhr.onabort = () => reject(new UploadAbortedError());

    const form = new FormData();
    form.append("file", file);
    xhr.send(form);
  });

  return { promise, abort: () => xhr.abort() };
}
