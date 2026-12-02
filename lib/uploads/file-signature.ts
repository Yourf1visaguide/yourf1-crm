import "server-only";

// Detect the real file type from its first bytes ("magic bytes").
// The browser-supplied type and file extension are never trusted.

type Signature = {
  mimeType: string;
  extension: string;
  matches: (bytes: Uint8Array) => boolean;
};

function startsWith(bytes: Uint8Array, prefix: number[], offset = 0): boolean {
  if (bytes.length < offset + prefix.length) return false;
  return prefix.every((value, index) => bytes[offset + index] === value);
}

const ascii = (text: string) => [...text].map((char) => char.charCodeAt(0));

const SIGNATURES: Signature[] = [
  { mimeType: "image/png", extension: "png", matches: (b) => startsWith(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) },
  { mimeType: "image/jpeg", extension: "jpg", matches: (b) => startsWith(b, [0xff, 0xd8, 0xff]) },
  { mimeType: "image/webp", extension: "webp", matches: (b) => startsWith(b, ascii("RIFF")) && startsWith(b, ascii("WEBP"), 8) },
  { mimeType: "application/pdf", extension: "pdf", matches: (b) => startsWith(b, ascii("%PDF-")) },
];

export function detectFileType(bytes: Uint8Array): { mimeType: string; extension: string } | null {
  const signature = SIGNATURES.find((item) => item.matches(bytes));
  return signature ? { mimeType: signature.mimeType, extension: signature.extension } : null;
}
