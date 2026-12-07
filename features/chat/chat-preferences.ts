"use client";

import * as React from "react";

/**
 * Per-device chat alert settings (this browser only): sound and desktop pop-ups.
 * Stored in localStorage; read with useSyncExternalStore (no effects, no flicker).
 */
type Preference = "sound" | "desktop";

const KEY: Record<Preference, string> = { sound: "chat:sound", desktop: "chat:desktop" };
const DEFAULTS: Record<Preference, boolean> = { sound: true, desktop: false };
const changed = new Set<() => void>();

function read(preference: Preference): boolean {
  try {
    const value = window.localStorage.getItem(KEY[preference]);
    return value === null ? DEFAULTS[preference] : value === "1";
  } catch {
    return DEFAULTS[preference];
  }
}

export function setChatPreference(preference: Preference, value: boolean) {
  try {
    window.localStorage.setItem(KEY[preference], value ? "1" : "0");
  } catch {
    // Private mode etc.: keep the default.
  }
  changed.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  changed.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    changed.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

export function useChatPreference(preference: Preference): boolean {
  return React.useSyncExternalStore(
    subscribe,
    () => read(preference),
    () => DEFAULTS[preference],
  );
}

export function getChatPreference(preference: Preference) {
  return typeof window === "undefined" ? DEFAULTS[preference] : read(preference);
}

/** A short two-note "ping" made in the browser (no sound file to download). */
export function playChatSound() {
  try {
    const AudioContextClass = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return;
    const context = new AudioContextClass();
    const now = context.currentTime;
    [880, 1320].forEach((frequency, index) => {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = "sine";
      oscillator.frequency.value = frequency;
      const start = now + index * 0.12;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.15, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.18);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start(start);
      oscillator.stop(start + 0.2);
    });
    setTimeout(() => void context.close(), 600);
  } catch {
    // Browsers block sound until the person has clicked on the page once: ignore.
  }
}

export function desktopAlertsSupported() {
  return typeof window !== "undefined" && "Notification" in window;
}
