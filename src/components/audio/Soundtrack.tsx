"use client";

import { Volume1, Volume2, VolumeX } from "lucide-react";
import { useEffect, useSyncExternalStore } from "react";
import { music } from "@/audio/engine";
import { DEFAULT_AUDIO } from "@/audio/settings";
import type { TrackId } from "@/audio/tracks";

/**
 * Plays `track` while the calling component is on screen, crossfading from whatever played before.
 * Higher `priority` wins over screens further up the tree (the arena over the run page's phase track).
 * For example, a train cutscene calls `useSoundtrack("train")`.
 */
export function useSoundtrack(track: TrackId | null, priority = 0) {
  useEffect(() => (track ? music().request(track, priority) : undefined), [track, priority]);
}

export function Soundtrack({ track, priority = 0 }: { track: TrackId | null; priority?: number }) {
  useSoundtrack(track, priority);
  return null;
}

const subscribe = (fn: () => void) => music().subscribe(fn);
const getSettings = () => music().getSettings();
const getServerSettings = () => DEFAULT_AUDIO;

/** Mute toggle and volume slider, saved in this browser. */
export function SoundControls() {
  const settings = useSyncExternalStore(subscribe, getSettings, getServerSettings);
  const Icon = settings.muted || settings.volume === 0 ? VolumeX : settings.volume < 0.5 ? Volume1 : Volume2;
  return (
    <div className="flex items-center gap-2" data-testid="music-controls" title="Music starts after your first click or key press">
      <button
        type="button"
        className="rounded-sm p-1 text-stone-300 hover:bg-stone-800 hover:text-amber-300"
        aria-label={settings.muted ? "Unmute music" : "Mute music"}
        aria-pressed={settings.muted}
        data-testid="music-mute"
        onClick={() => music().setMuted(!settings.muted)}
      >
        <Icon className="size-4" />
      </button>
      <input
        type="range"
        min={0}
        max={100}
        step={1}
        value={Math.round(settings.volume * 100)}
        aria-label="Music volume"
        data-testid="music-volume"
        className="h-1 w-20 cursor-pointer accent-amber-400"
        onChange={(e) => music().setVolume(Number(e.target.value) / 100)}
      />
    </div>
  );
}
