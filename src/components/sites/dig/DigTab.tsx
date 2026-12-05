"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { TIERS, type Batch, type Depth, type Quality, type Rec, type Verdict } from "@/types/dig";

import { RecCard } from "./RecCard";
import { DEPTHS, digFetch, type DigView, money, monthSpend, SEARCHES, TIER_INFO } from "./shared";
import type { Preview } from "./usePreview";

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/** The depth dial: four stops, and a bar showing the mix of tiers each one asks for. */
function DepthDial({ depth, onDepth }: { depth: Depth; onDepth: (d: Depth) => void }) {
  const { mix } = DEPTHS[depth];
  return (
    <section className="dg-block" aria-labelledby="dg-depth">
      <h2 className="dg-h2" id="dg-depth">
        How deep
      </h2>
      <div className="dg-stops" role="radiogroup" aria-labelledby="dg-depth">
        {DEPTHS.map((d) => (
          <button
            key={d.depth}
            type="button"
            role="radio"
            aria-checked={depth === d.depth}
            className="dg-stop"
            onClick={() => onDepth(d.depth)}
          >
            {d.label}
          </button>
        ))}
      </div>
      <div className="dg-mix" aria-hidden="true">
        {TIERS.map((tier, i) => (
          <span key={tier} className="dg-mix-seg" data-tier={tier} data-zero={mix[i] === 0 || undefined} style={{ flexGrow: mix[i] }}>
            {mix[i] > 0 ? mix[i] : ""}
          </span>
        ))}
      </div>
      <ul className="dg-legend">
        {TIERS.map((tier, i) => (
          <li key={tier} data-tier={tier} data-empty={mix[i] === 0 || undefined}>
            <span className="dg-dot" aria-hidden="true" />
            <span>
              {mix[i]} {TIER_INFO[tier].label.toLowerCase()}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function DigTab({
  state,
  depth,
  onDepth,
  onBatch,
  onRate,
  onError,
  onSetUp,
  preview,
  hasTaste,
}: {
  state: DigView;
  depth: Depth;
  onDepth: (d: Depth) => void;
  onBatch: (next: DigView & { batch: Batch }) => void;
  onRate: (rec: Rec, verdict: Verdict | null) => void;
  onError: (e: unknown) => void;
  onSetUp: () => void;
  preview: Preview;
  hasTaste: boolean;
}) {
  const [lane, setLane] = useState("");
  const [vibe, setVibe] = useState("");
  const [fresh, setFresh] = useState(false);
  const [quality, setQuality] = useState<Quality>("best");
  const [busySince, setBusySince] = useState<number | null>(null);
  const [now, setNow] = useState(0);
  const results = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (busySince === null) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [busySince]);

  const verdicts = useMemo(() => new Map(state.feedback.map((f) => [f.rec.id, f.verdict])), [state.feedback]);
  const batch = state.lastBatch;
  const lanes = state.taste?.lanes ?? [];
  const example = lanes[0]?.anchors[0];

  const dig = async () => {
    if (busySince !== null) return;
    const started = Date.now();
    setBusySince(started);
    setNow(started);
    try {
      const next = await digFetch<DigView & { batch: Batch }>("/api/dig/recs", {
        method: "POST",
        json: { depth, lane, vibe, fresh, quality },
      });
      onBatch(next);
      requestAnimationFrame(() => results.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
    } catch (e) {
      onError(e);
    } finally {
      setBusySince(null);
    }
  };

  if (!hasTaste) {
    return (
      <section className="dg-empty">
        <h2 className="dg-hero">Feed it your library first.</h2>
        <p className="dg-dust">
          Upload the .txt files of your Apple Music playlists. It reads your taste once, then every dig works from that.
        </p>
        <button type="button" className="dg-cta" onClick={onSetUp}>
          Upload your taste file
        </button>
      </section>
    );
  }

  const elapsed = busySince === null ? 0 : Math.max(0, Math.round((now - busySince) / 1000));
  const digLabel = busySince !== null ? `Digging… ${clock(elapsed)}` : batch ? "Dig 12 more" : "Dig 12 songs";

  return (
    <>
      <section className="dg-block">
        <p className="dg-hero">{state.taste?.headline}</p>
        {state.library && <p className="dg-dust">Read from {state.library.lines.toLocaleString()} lines of your library.</p>}
      </section>

      <DepthDial depth={depth} onDepth={onDepth} />

      {lanes.length > 0 && (
        <section className="dg-block" aria-labelledby="dg-lane">
          <h2 className="dg-h2" id="dg-lane">
            Which lane
          </h2>
          <div className="dg-chips">
            {[{ name: "" }, ...lanes].map((l) => (
              <button key={l.name || "all"} type="button" className="dg-chip" aria-pressed={lane === l.name} onClick={() => setLane(l.name)}>
                {l.name || "All of them"}
              </button>
            ))}
          </div>
        </section>
      )}

      <section className="dg-block">
        <label className="dg-field">
          <span className="dg-h2">Anything specific</span>
          <input
            className="dg-input"
            value={vibe}
            maxLength={300}
            onChange={(e) => setVibe(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && void dig()}
            placeholder={example ? `A mood, a place, or "like ${example} but slower"` : "A mood, a place, a sound"}
          />
        </label>
        <div className="dg-options">
          <label className="dg-switch">
            <input type="checkbox" checked={fresh} onChange={(e) => setFresh(e.target.checked)} />
            <span className="dg-switch-track" aria-hidden="true" />
            <span>
              Search the web for new drops
              <span className="dg-dust dg-small dg-block-line">Slower, and costs a bit more</span>
            </span>
          </label>
          <div className="dg-seg" role="radiogroup" aria-label="Model">
            {(
              [
                ["best", "Best"],
                ["quick", "Cheaper"],
              ] as const
            ).map(([id, label]) => (
              <button key={id} type="button" role="radio" aria-checked={quality === id} className="dg-seg-btn" onClick={() => setQuality(id)}>
                {label}
              </button>
            ))}
          </div>
        </div>
        <button type="button" className="dg-cta" onClick={() => void dig()} disabled={busySince !== null}>
          {digLabel}
        </button>
        {busySince !== null && (
          <p className="dg-dust dg-small" aria-live="polite">
            Usually under a minute{fresh ? ", up to three with web search" : ""}. Picks are checked against Apple Music before they show up.
          </p>
        )}
      </section>

      {batch && (
        <div ref={results} className="dg-results">
          {batch.note && <p className="dg-note">{batch.note}</p>}
          {TIERS.map((tier) => {
            const recs = batch.recs.filter((r) => r.tier === tier);
            if (!recs.length) return null;
            return (
              <section key={tier} className="dg-group" data-tier={tier} aria-labelledby={`dg-g-${tier}`}>
                <header className="dg-group-head">
                  <h2 className="dg-group-title" id={`dg-g-${tier}`}>
                    {TIER_INFO[tier].label}
                  </h2>
                  <p className="dg-dust dg-small">{TIER_INFO[tier].blurb}</p>
                </header>
                {recs.map((rec) => (
                  <RecCard key={rec.id} rec={rec} verdict={verdicts.get(rec.id) ?? null} onRate={onRate} preview={preview} />
                ))}
              </section>
            );
          })}

          {batch.rabbitHoles.length > 0 && (
            <section className="dg-group" aria-labelledby="dg-holes">
              <header className="dg-group-head">
                <h2 className="dg-group-title" id="dg-holes">
                  Rabbit holes
                </h2>
                <p className="dg-dust dg-small">Scenes and labels to go explore on your own</p>
              </header>
              {batch.rabbitHoles.map((hole) => (
                <article key={hole.name} className="dg-hole">
                  <h3 className="dg-song">{hole.name}</h3>
                  <p className="dg-why">{hole.what}</p>
                  {hole.startWith && (
                    <p className="dg-thread">
                      <span>Start with {hole.startWith}</span>
                    </p>
                  )}
                  <div className="dg-listen">
                    {(["youtube", "soundcloud"] as const).map((home) => (
                      <a
                        key={home}
                        className="dg-pill"
                        href={SEARCHES[home].url({ artist: hole.name, title: hole.startWith })}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Search {SEARCHES[home].label}
                      </a>
                    ))}
                  </div>
                </article>
              ))}
            </section>
          )}

          <footer className="dg-foot">
            <button type="button" className="dg-cta" onClick={() => void dig()} disabled={busySince !== null}>
              {busySince !== null ? digLabel : "Dig 12 more"}
            </button>
            <p className="dg-dust dg-small">
              This dig cost {money(batch.cost)}
              {batch.searches ? ` with ${batch.searches} web searches` : ""}. This month: {money(monthSpend(state.spend).total)}. Nothing you&apos;ve been shown comes back.
            </p>
          </footer>
        </div>
      )}
    </>
  );
}
