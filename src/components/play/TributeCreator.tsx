"use client";

import { ChevronLeft, ChevronRight, Shuffle } from "lucide-react";
import { useMemo, useState } from "react";
import { submitCreation } from "@/app/play/actions";
import { PixelOverworld, PixelPortrait } from "@/components/game/PixelPortrait";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  APPEARANCE_LABELS,
  APPEARANCE_OPTIONS,
  type Appearance,
  DEFAULT_APPEARANCE,
  type Gender,
} from "@/content/appearance";
import { MAX_SKILL_LEVEL, skillName } from "@/content/skills";
import { reapingOutfit } from "@/game/render/tribute-sprite";
import { randomAppearance } from "@/game/rules/roster";
import { Rng } from "@/game/sim/rng";
import { usePhaseAction } from "./usePhaseAction";

type OptionKey = keyof typeof APPEARANCE_OPTIONS;

const TABS: { id: string; label: string; keys: OptionKey[] }[] = [
  { id: "body", label: "Body", keys: ["bodyType", "build", "height"] },
  { id: "face", label: "Face", keys: ["face", "eyeColor"] },
  { id: "hair", label: "Hair", keys: ["hairStyle", "hairColor"] },
  { id: "skin", label: "Skin", keys: ["skinTone"] },
  { id: "clothes", label: "Clothes", keys: ["outfitColor"] },
];

const COLOR_KEYS = new Set<OptionKey>(["skinTone", "hairColor", "eyeColor", "outfitColor"]);

const VALUE_LABELS: Record<string, string> = {
  a: "Type A",
  b: "Type B",
};

function titleCase(value: string) {
  return VALUE_LABELS[value] ?? value.charAt(0).toUpperCase() + value.slice(1);
}

export function TributeCreator({
  district,
  industry,
  skills,
}: {
  district: number;
  industry: string;
  skills: Record<string, number>;
}) {
  const [appearance, setAppearance] = useState<Appearance>(DEFAULT_APPEARANCE);
  const [tab, setTab] = useState(TABS[0].id);
  const [name, setName] = useState("");
  const [age, setAge] = useState(16);
  const [gender, setGender] = useState<Gender>("female");
  const { run, error, pending, clearError } = usePhaseAction();
  const outfit = useMemo(() => reapingOutfit(appearance), [appearance]);
  const skillEntries = Object.entries(skills).sort((a, b) => b[1] - a[1]);

  function set<K extends OptionKey>(key: K, value: Appearance[K]) {
    setAppearance((prev) => ({ ...prev, [key]: value }));
  }

  function cycle(key: OptionKey, delta: number) {
    const options = APPEARANCE_OPTIONS[key] as readonly string[];
    const i = options.indexOf(appearance[key]);
    set(key, options[(i + delta + options.length) % options.length] as Appearance[typeof key]);
  }

  return (
    <section className="grid flex-1 gap-6 px-4 py-6 lg:grid-cols-[1fr_minmax(320px,380px)]">
      <div className="flex flex-col gap-4">
        <header>
          <p className="font-pixel text-[10px] tracking-[0.3em] text-amber-400 uppercase">Tribute creation</p>
          <h1 className="mt-2 text-2xl font-semibold">Who will the Capitol see on Reaping Day?</h1>
        </header>

        <div className="relative flex min-h-[420px] flex-1 items-end justify-center overflow-hidden rounded-lg border-4 border-stone-800 bg-[linear-gradient(180deg,#1c1a22_0%,#2a2630_60%,#3b3328_60%,#2c261e_100%)]">
          <div className="absolute inset-x-0 top-0 h-full bg-[radial-gradient(ellipse_at_50%_10%,rgba(255,235,180,0.25),transparent_55%)]" />
          <div className="absolute top-3 left-3 rounded-sm bg-black/60 px-3 py-2 text-left">
            <p className="font-pixel text-[10px] text-amber-300">District {district}</p>
            <p className="text-xs text-stone-300">{industry}</p>
          </div>
          <PixelPortrait appearance={appearance} scale={6} className="relative mb-6" label="Live tribute preview" />
          <div className="absolute right-3 bottom-3 flex gap-1 rounded-sm bg-black/50 p-2" title="In-game view">
            {(["down", "left", "right", "up"] as const).map((dir) => (
              <PixelOverworld key={dir} appearance={appearance} outfit={outfit} direction={dir} scale={2} />
            ))}
          </div>
        </div>

        <div className="rounded-lg border border-stone-800 bg-stone-950/60 p-4">
          <p className="font-pixel text-[10px] tracking-widest text-amber-400 uppercase">Starting skills</p>
          <p className="mt-1 text-xs text-muted-foreground">Rolled from District {district}&apos;s skill profile. Training will raise these to level {MAX_SKILL_LEVEL}.</p>
          <ul className="mt-3 grid gap-2 sm:grid-cols-2" data-testid="starting-skills">
            {skillEntries.map(([id, level]) => (
              <li key={id} className="flex items-center justify-between gap-3 text-sm">
                <span>{skillName(id)}</span>
                <span className="flex gap-1" aria-label={`Level ${level} of ${MAX_SKILL_LEVEL}`}>
                  {Array.from({ length: MAX_SKILL_LEVEL }, (_, i) => (
                    <span key={i} className={`h-3 w-3 rounded-[2px] ${i < level ? "bg-amber-400" : "bg-stone-800"}`} />
                  ))}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <form
        className="flex flex-col gap-5 rounded-lg border border-stone-800 bg-stone-950/60 p-4"
        onSubmit={(e) => {
          e.preventDefault();
          run(() => submitCreation({ name, age, gender, appearance }));
        }}
      >
        <div className="flex flex-wrap gap-1" role="tablist">
          {TABS.map((t) => (
            <Button key={t.id} type="button" role="tab" aria-selected={tab === t.id} size="sm" variant={tab === t.id ? "default" : "outline"} onClick={() => setTab(t.id)}>
              {t.label}
            </Button>
          ))}
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="ml-auto"
            onClick={() => setAppearance(randomAppearance(new Rng(Math.floor(Math.random() * 0x7fffffff))))}
          >
            <Shuffle /> Random
          </Button>
        </div>

        <div className="space-y-4">
          {TABS.find((t) => t.id === tab)!.keys.map((key) => (
            <div key={key} className="space-y-2">
              <Label>{APPEARANCE_LABELS[key]}</Label>
              {COLOR_KEYS.has(key) ? (
                <div className="flex flex-wrap gap-2">
                  {(APPEARANCE_OPTIONS[key] as readonly string[]).map((color) => (
                    <button
                      key={color}
                      type="button"
                      aria-label={`${APPEARANCE_LABELS[key]} ${color}`}
                      aria-pressed={appearance[key] === color}
                      onClick={() => set(key, color as Appearance[typeof key])}
                      className={`h-8 w-8 rounded-sm border-2 ${appearance[key] === color ? "border-amber-400 ring-2 ring-amber-400/40" : "border-stone-700"}`}
                      style={{ backgroundColor: color }}
                    />
                  ))}
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <Button type="button" size="icon" variant="outline" aria-label={`Previous ${APPEARANCE_LABELS[key]}`} onClick={() => cycle(key, -1)}>
                    <ChevronLeft />
                  </Button>
                  <span className="font-pixel flex-1 text-center text-[11px]">{titleCase(appearance[key])}</span>
                  <Button type="button" size="icon" variant="outline" aria-label={`Next ${APPEARANCE_LABELS[key]}`} onClick={() => cycle(key, 1)}>
                    <ChevronRight />
                  </Button>
                </div>
              )}
            </div>
          ))}
        </div>

        <div className="mt-auto space-y-4 border-t border-stone-800 pt-4">
          <div className="space-y-2">
            <Label htmlFor="tribute-name">Tribute name</Label>
            <Input id="tribute-name" value={name} onChange={(e) => {
                setName(e.target.value);
                clearError();
              }} maxLength={24} required placeholder="An original name" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="tribute-age">Age: {age}</Label>
              <input id="tribute-age" type="range" min={12} max={18} value={age} onChange={(e) => setAge(Number(e.target.value))} className="w-full accent-amber-400" />
            </div>
            <div className="space-y-2">
              <Label>Reaped as</Label>
              <div className="flex gap-1">
                {(["female", "male"] as const).map((g) => (
                  <Button key={g} type="button" size="sm" className="flex-1" variant={gender === g ? "default" : "outline"} aria-pressed={gender === g} onClick={() => setGender(g)}>
                    {g === "female" ? "Girl" : "Boy"}
                  </Button>
                ))}
              </div>
            </div>
          </div>
          {age <= 14 && <p className="text-xs text-muted-foreground">Younger tributes win more sympathy, but start with less strength.</p>}
          {error && (
            <p role="status" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <Button type="submit" size="lg" className="w-full" disabled={pending}>
            {pending ? "Saving…" : "Write your backstory"}
          </Button>
        </div>
      </form>
    </section>
  );
}
