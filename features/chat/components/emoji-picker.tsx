"use client";

import { Smile } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

// A small built-in set (no extra library). Phones also have their own emoji keyboard.
const EMOJIS = [
  "👍", "🙏", "👌", "✅", "❌", "👏", "🙌", "💪",
  "😀", "😄", "😂", "🙂", "😉", "😊", "😍", "🤔",
  "😅", "😐", "😕", "😢", "😮", "😴", "🤝", "👋",
  "🎉", "🔥", "⭐", "💯", "📌", "📎", "📄", "📞",
  "⏰", "📅", "✈️", "🎓", "💰", "🏦", "⚠️", "❗",
];

export function EmojiPicker({ onPick, disabled }: { onPick: (emoji: string) => void; disabled?: boolean }) {
  return (
    <Popover>
      <PopoverTrigger render={<Button type="button" variant="ghost" size="icon" aria-label="Add emoji" disabled={disabled} />}>
        <Smile className="size-5" />
      </PopoverTrigger>
      <PopoverContent align="start" side="top" className="w-72 p-2">
        <div className="grid grid-cols-8 gap-1">
          {EMOJIS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              onClick={() => onPick(emoji)}
              className="flex size-8 items-center justify-center rounded-md text-lg transition-colors hover:bg-muted"
              aria-label={`Insert ${emoji}`}
            >
              {emoji}
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
