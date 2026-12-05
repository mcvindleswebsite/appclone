"use client";

import { useState } from "react";

import type { Rec, Verdict } from "@/types/dig";

import { RecCard } from "./RecCard";
import type { DigView } from "./shared";
import type { Preview } from "./usePreview";

const VIEWS: { id: Verdict; label: string; empty: string }[] = [
  { id: "love", label: "Loved", empty: "Songs you love from a dig land here, ready to add to Apple Music." },
  { id: "known", label: "Knew already", empty: "Songs you already knew. They tell the next dig to go further out." },
  { id: "nah", label: "Passed", empty: "Songs you passed on. The next dig steers away from what they share." },
];

/** Plain "Artist - Title" lines: what playlist importers (SongShift, TuneMyMusic) read. */
const asText = (recs: Rec[]) => recs.map((r) => `${r.verify.artist ?? r.artist} - ${r.verify.title ?? r.title}`).join("\n");

export function SavedTab({ state, onRate, preview }: { state: DigView; onRate: (rec: Rec, verdict: Verdict | null) => void; preview: Preview }) {
  const [view, setView] = useState<Verdict>("love");
  const [copied, setCopied] = useState(false);
  const items = state.feedback.filter((f) => f.verdict === view).reverse();
  const recs = items.map((f) => f.rec);
  const current = VIEWS.find((v) => v.id === view) ?? VIEWS[0];

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(asText(recs));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const download = () => {
    const url = URL.createObjectURL(new Blob([asText(recs)], { type: "text/plain" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: "dig loved songs.txt" });
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <section className="dg-block">
        <div className="dg-seg" role="radiogroup" aria-label="Which songs">
          {VIEWS.map((v) => (
            <button key={v.id} type="button" role="radio" aria-checked={view === v.id} className="dg-seg-btn" onClick={() => setView(v.id)}>
              {v.label} {state.feedback.filter((f) => f.verdict === v.id).length}
            </button>
          ))}
        </div>
        {view === "love" && recs.length > 0 && (
          <div className="dg-listen">
            <button type="button" className="dg-pill dg-pill-strong" onClick={() => void copy()}>
              {copied ? "Copied" : "Copy as a list"}
            </button>
            <button type="button" className="dg-pill" onClick={download}>
              Download .txt
            </button>
          </div>
        )}
        {view === "love" && recs.length > 0 && (
          <p className="dg-dust dg-small">The list is one &quot;Artist - Title&quot; per line, which SongShift or TuneMyMusic can turn into an Apple Music playlist.</p>
        )}
      </section>

      {recs.length === 0 ? (
        <p className="dg-dust dg-block">{current.empty}</p>
      ) : (
        <div className="dg-results">
          {recs.map((rec) => (
            <RecCard key={rec.id} rec={rec} verdict={view} onRate={onRate} preview={preview} compact />
          ))}
        </div>
      )}
    </>
  );
}
