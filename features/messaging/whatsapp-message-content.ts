import { z } from "zod";

/**
 * What can be sent on WhatsApp, validated against Meta's limits, and how it becomes the Cloud
 * API payload. Pure (no database, no network) so it is unit-tested and reusable by the inbox,
 * reminders and broadcasts. Sending itself: features/messaging/send-whatsapp-message.ts.
 */

// Meta: template variables may not contain new lines, tabs or more than 4 consecutive spaces.
const templateParam = z
  .string()
  .trim()
  .min(1)
  .max(1024)
  .refine((value) => !/[\n\t]| {5,}/.test(value), "Template values cannot contain new lines, tabs or long runs of spaces.");

const fileId = z.string().trim().min(1).max(50);

export const whatsappContentSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("text"),
    text: z.string().trim().min(1).max(4096),
    previewUrl: z.boolean().optional(),
  }),
  z.object({
    type: z.literal("media"),
    kind: z.enum(["image", "document", "video", "audio"]),
    // A StoredFile id (our upload system); the bytes are uploaded to Meta when sending.
    fileId,
    caption: z.string().trim().max(1024).optional(),
    fileName: z.string().trim().max(240).optional(),
  }),
  z.object({
    type: z.literal("buttons"),
    body: z.string().trim().min(1).max(1024),
    footer: z.string().trim().max(60).optional(),
    buttons: z
      .array(z.object({ id: z.string().trim().min(1).max(256), title: z.string().trim().min(1).max(20) }))
      .min(1)
      .max(3)
      .refine((buttons) => new Set(buttons.map((button) => button.id)).size === buttons.length, "Button ids must be unique."),
  }),
  z.object({
    type: z.literal("template"),
    // Approved template name + language, e.g. "payment_reminder" / "en" or "en_US".
    name: z.string().regex(/^[a-z0-9_]{1,512}$/, "Template names use lowercase letters, digits and _."),
    language: z.string().regex(/^[a-z]{2,3}(_[A-Z]{2})?$/, "Language code like en or en_US."),
    header: z
      .discriminatedUnion("type", [
        z.object({ type: z.literal("text"), text: templateParam }),
        z.object({ type: z.enum(["image", "document", "video"]), fileId, fileName: z.string().trim().max(240).optional() }),
      ])
      .optional(),
    bodyParams: z.array(templateParam).max(30).optional(),
    buttons: z
      .array(z.object({ index: z.number().int().min(0).max(9), subType: z.enum(["url", "quick_reply"]), param: templateParam }))
      .max(10)
      .optional(),
  }),
]);

export type WhatsAppContent = z.infer<typeof whatsappContentSchema>;

/** Free-form = anything but a template; only allowed within 24 h of the customer's last message. */
export function isFreeForm(content: WhatsAppContent): boolean {
  return content.type !== "template";
}

/** StoredFile ids this content needs uploaded to Meta (media message or template media header). */
export function contentFileIds(content: WhatsAppContent): string[] {
  if (content.type === "media") return [content.fileId];
  if (content.type === "template" && content.header && content.header.type !== "text") return [content.header.fileId];
  return [];
}

/** Meta's accepted file types and size limits per media kind. */
export const MEDIA_RULES: Record<"image" | "document" | "video" | "audio", { mimeTypes: string[]; maxBytes: number }> = {
  image: { mimeTypes: ["image/jpeg", "image/png"], maxBytes: 5 * 1024 * 1024 },
  video: { mimeTypes: ["video/mp4", "video/3gpp"], maxBytes: 16 * 1024 * 1024 },
  audio: { mimeTypes: ["audio/aac", "audio/amr", "audio/mpeg", "audio/mp4", "audio/ogg"], maxBytes: 16 * 1024 * 1024 },
  document: {
    mimeTypes: [
      "application/pdf",
      "text/plain",
      "application/msword",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "application/vnd.ms-excel",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "application/vnd.ms-powerpoint",
      "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    ],
    maxBytes: 100 * 1024 * 1024,
  },
};

/**
 * Cloud API payload WITHOUT the recipient and messaging_product (added by the sender).
 * `mediaIds` maps StoredFile id -> Meta media id (already uploaded).
 */
export function buildWhatsAppPayload(
  content: WhatsAppContent,
  mediaIds: Record<string, string>,
  replyToWamid: string | null,
): Record<string, unknown> {
  const context = replyToWamid ? { context: { message_id: replyToWamid } } : {};

  switch (content.type) {
    case "text":
      return { ...context, type: "text", text: { body: content.text, preview_url: content.previewUrl ?? false } };

    case "media": {
      const media: Record<string, string> = { id: requireMediaId(mediaIds, content.fileId) };
      // Audio has no caption; only documents have a file name.
      if (content.caption && content.kind !== "audio") media.caption = content.caption;
      if (content.kind === "document" && content.fileName) media.filename = content.fileName;
      return { ...context, type: content.kind, [content.kind]: media };
    }

    case "buttons":
      return {
        ...context,
        type: "interactive",
        interactive: {
          type: "button",
          body: { text: content.body },
          ...(content.footer ? { footer: { text: content.footer } } : {}),
          action: { buttons: content.buttons.map((button) => ({ type: "reply", reply: { id: button.id, title: button.title } })) },
        },
      };

    case "template": {
      const components: Record<string, unknown>[] = [];
      if (content.header) {
        components.push({
          type: "header",
          parameters: [
            content.header.type === "text"
              ? { type: "text", text: content.header.text }
              : {
                  type: content.header.type,
                  [content.header.type]: {
                    id: requireMediaId(mediaIds, content.header.fileId),
                    ...(content.header.type === "document" && content.header.fileName ? { filename: content.header.fileName } : {}),
                  },
                },
          ],
        });
      }
      if (content.bodyParams?.length) {
        components.push({ type: "body", parameters: content.bodyParams.map((text) => ({ type: "text", text })) });
      }
      for (const button of content.buttons ?? []) {
        components.push({
          type: "button",
          sub_type: button.subType,
          index: String(button.index),
          parameters: [button.subType === "url" ? { type: "text", text: button.param } : { type: "payload", payload: button.param }],
        });
      }
      return {
        type: "template",
        template: { name: content.name, language: { code: content.language }, ...(components.length ? { components } : {}) },
      };
    }
  }
}

/** Short text for the conversation list preview. */
export function contentPreview(content: WhatsAppContent): string {
  switch (content.type) {
    case "text":
      return content.text;
    case "media":
      return content.caption || `[${content.kind}]`;
    case "buttons":
      return content.body;
    case "template":
      return `[Template: ${content.name}]`;
  }
}

function requireMediaId(mediaIds: Record<string, string>, fileId: string): string {
  const id = mediaIds[fileId];
  if (!id) throw new Error(`Media for file ${fileId} was not uploaded.`);
  return id;
}
