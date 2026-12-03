"use client";

import { useCallback, useRef, useState } from "react";
import { capitolFeedHighlight } from "@/app/play/actions";
import { feedMomentFor, feedMomentKey, MAX_FEED_MOMENTS } from "@/game/rules/feed-moments";

type Post = { id: number; name: string; text: string };

/**
 * Fire-and-forget Capitol Feed for the arena. `onArenaEvent` returns immediately; posts appear
 * whenever the server answers, and a failed call adds nothing.
 */
export function useCapitolFeed(tributeName: string) {
  const [posts, setPosts] = useState<Post[]>([]);
  const lastAlive = useRef<number | null>(null);
  const sent = useRef(new Set<string>());
  const nextId = useRef(0);

  const onArenaEvent = useCallback(
    (event: string, payload?: unknown) => {
      const moment = feedMomentFor(event, payload, { tributeName, lastAlive: lastAlive.current });
      if (event === "hud") lastAlive.current = (payload as { alive: number }).alive;
      if (!moment) return;
      const key = feedMomentKey(moment);
      if (sent.current.has(key) || sent.current.size >= MAX_FEED_MOMENTS) return;
      sent.current.add(key);
      void capitolFeedHighlight(moment)
        .then((res) => {
          if (res.ok) setPosts((p) => [...res.comments.map((c) => ({ id: ++nextId.current, ...c })), ...p].slice(0, 8));
        })
        .catch(() => {});
    },
    [tributeName],
  );

  return { posts, onArenaEvent };
}

export function CapitolFeedPanel({ posts }: { posts: Post[] }) {
  return (
    <aside className="rounded-md border border-stone-800 bg-stone-950/60 p-3" data-testid="games-capitol-feed">
      <p className="font-pixel text-[9px] tracking-widest text-amber-400 uppercase">Capitol Feed</p>
      {posts.length === 0 ? (
        <p className="mt-1 text-xs text-muted-foreground">The Capitol is watching.</p>
      ) : (
        <ul className="mt-1 space-y-1">
          {posts.map((p) => (
            <li key={p.id} className="animate-in fade-in text-sm">
              <span className="font-semibold text-fuchsia-300">@{p.name}</span> {p.text}
            </li>
          ))}
        </ul>
      )}
    </aside>
  );
}
