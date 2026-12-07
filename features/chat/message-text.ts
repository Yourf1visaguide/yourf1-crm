/**
 * Splits a chat message into plain text, links, client-profile links and @mentions.
 * Pure (unit-tested). The UI renders every part as React text, never as HTML, so a message can
 * never inject markup or scripts. Only http(s) links and relative "/clients/…" links are made
 * clickable; anything else (javascript:, data:…) stays plain text.
 */

export type MessagePart =
  | { type: "text"; value: string }
  | { type: "link"; href: string; label: string; clientId: string | null; external: boolean }
  | { type: "mention"; handle: string };

const TOKEN = /(https?:\/\/[^\s<>"]+|(?<![\w/])\/clients\/[A-Za-z0-9_-]+(?:\?[^\s<>"]*)?|(?<![\w@])@[A-Za-z0-9._-]{2,40})/g;
const CLIENT_PATH = /^\/clients\/([A-Za-z0-9_-]{5,64})\/?$/;

/** "https://x.com/a)." → link "https://x.com/a" + text ")." */
function trimTrailing(url: string): [string, string] {
  const match = url.match(/[.,!?;:)\]}'"]+$/);
  return match ? [url.slice(0, -match[0].length), match[0]] : [url, ""];
}

/**
 * @param appOrigin this app's origin (e.g. "https://crm.yourf1.in"): full links to our own
 *   client profiles become client cards too.
 */
export function parseMessage(body: string, appOrigin: string | null = null): MessagePart[] {
  const parts: MessagePart[] = [];
  const pushText = (value: string) => {
    if (!value) return;
    const last = parts.at(-1);
    if (last?.type === "text") last.value += value;
    else parts.push({ type: "text", value });
  };

  let index = 0;
  for (const match of body.matchAll(TOKEN)) {
    const start = match.index ?? 0;
    pushText(body.slice(index, start));
    index = start + match[0].length;
    const token = match[0];

    if (token.startsWith("@")) {
      const [handle, trailing] = trimTrailing(token.slice(1));
      if (handle.length >= 2) parts.push({ type: "mention", handle: handle.toLowerCase() });
      else pushText(`@${handle}`);
      pushText(trailing);
      continue;
    }

    const [href, trailing] = trimTrailing(token);
    let clientId: string | null = null;
    let external = true;
    try {
      const url = new URL(href, appOrigin ?? "http://relative.invalid");
      const own = href.startsWith("/") || (appOrigin !== null && url.origin === appOrigin);
      if (own) {
        external = false;
        clientId = url.pathname.match(CLIENT_PATH)?.[1] ?? null;
      }
    } catch {
      pushText(token);
      continue;
    }
    parts.push({ type: "link", href, label: href, clientId, external });
    pushText(trailing);
  }
  pushText(body.slice(index));
  return parts;
}

/** Client ids linked in a message (max 2 cards per message). */
export function linkedClientIds(parts: MessagePart[], max = 2): string[] {
  const ids = parts.flatMap((part) => (part.type === "link" && part.clientId ? [part.clientId] : []));
  return [...new Set(ids)].slice(0, max);
}
