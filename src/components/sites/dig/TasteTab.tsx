"use client";

import { useEffect, useRef, useState } from "react";

import { compactAppleExport, decodeText } from "@/lib/dig/appleExport";

import { digFetch, type DigView, money, monthSpend } from "./shared";

/** Raw text sent per upload; the server keeps up to 600K characters once repeats are gone. */
const MAX_UPLOAD_CHARS = 3_000_000;

const WEIGHT_LABEL = { core: "Core of your library", regular: "Regular rotation", side: "Side pocket" } as const;

type Busy = null | { what: string; since: number };

export function TasteTab({
  state,
  onState,
  onError,
  onDone,
}: {
  state: DigView;
  onState: (s: DigView) => void;
  onError: (e: unknown) => void;
  onDone: () => void;
}) {
  const [busy, setBusy] = useState<Busy>(null);
  const [now, setNow] = useState(0);
  const [paste, setPaste] = useState("");
  const [pasting, setPasting] = useState(false);
  const [append, setAppend] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [notes, setNotes] = useState(state.notes);
  const [confirmClear, setConfirmClear] = useState(false);
  const files = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!busy) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [busy]);

  const run = async (what: string, call: () => Promise<DigView & { error?: string }>) => {
    if (busy) return;
    const since = Date.now();
    setBusy({ what, since });
    setNow(since);
    try {
      const next = await call();
      onState(next);
      if (next.error) onError(new Error(next.error));
      return next;
    } catch (e) {
      onError(e);
    } finally {
      setBusy(null);
    }
  };

  const upload = async (text: string, name: string, add: boolean) => {
    if (!text.trim()) return onError(new Error("That file is empty"));
    if (text.length > MAX_UPLOAD_CHARS) return onError(new Error("That's over 3 million characters — upload fewer playlists at a time"));
    const next = await run("Reading your taste", () =>
      digFetch<DigView & { error?: string }>("/api/dig/library", { method: "POST", json: { text, name, append: add } })
    );
    if (next) {
      setPaste("");
      setPasting(false);
    }
  };

  const readFiles = async (list: FileList | File[], add: boolean) => {
    const chosen = [...list].filter((f) => f.type === "text/plain" || /\.(txt|md|csv)$/i.test(f.name));
    if (!chosen.length) return onError(new Error("Choose .txt files"));
    const texts = await Promise.all(
      chosen.map(async (f) => {
        const raw = decodeText(new Uint8Array(await f.arrayBuffer()));
        const text = compactAppleExport(raw) ?? raw;
        return chosen.length > 1 ? `=== ${f.name} ===\n${text}` : text;
      })
    );
    await upload(texts.join("\n\n"), chosen.map((f) => f.name).join(", "), add);
  };

  const pick = (add: boolean) => {
    setAppend(add);
    files.current?.click();
  };

  const saveNotes = () =>
    run("Saving notes", () => digFetch<DigView>("/api/dig", { method: "PATCH", json: { notes } }));

  const reread = async () => {
    if (notes !== state.notes) await digFetch<DigView>("/api/dig", { method: "PATCH", json: { notes } }).catch(onError);
    await run("Reading your taste", () => digFetch<DigView>("/api/dig/taste", { method: "POST" }));
  };

  const clear = async () => {
    if (!confirmClear) return setConfirmClear(true);
    setConfirmClear(false);
    await run("Clearing", () => digFetch<DigView>("/api/dig/library", { method: "DELETE" }));
  };

  const { taste, library } = state;
  const seconds = busy ? Math.max(0, Math.round((now - busy.since) / 1000)) : 0;

  return (
    <>
      <input
        ref={files}
        type="file"
        accept=".txt,.md,.csv,text/plain"
        multiple
        hidden
        onChange={(e) => {
          if (e.target.files?.length) void readFiles(e.target.files, append);
          e.target.value = "";
        }}
      />

      {busy && (
        <section className="dg-block dg-busy" aria-live="polite">
          <p className="dg-hero">{busy.what}…</p>
          <p className="dg-dust">
            {seconds}s
            {busy.what === "Reading your taste" ? ". A big library takes a minute or two; it only happens when the file changes." : ""}
          </p>
        </section>
      )}

      {!library ? (
        <section
          className="dg-block dg-drop"
          data-dragging={dragging || undefined}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            void readFiles(e.dataTransfer.files, false);
          }}
        >
          <h2 className="dg-hero">Your taste file</h2>
          <p className="dg-dust">
            The .txt files of your Apple Music playlists, as many as you have. Any format works: song and artist lines, playlist names, notes, or
            the file Apple Music&apos;s Export Playlist makes (play counts included). Drop them here or choose them.
          </p>
          <button type="button" className="dg-cta" disabled={!!busy} onClick={() => pick(false)}>
            Choose .txt files
          </button>
          <button type="button" className="dg-link" onClick={() => setPasting((p) => !p)}>
            {pasting ? "Hide the paste box" : "Or paste the text"}
          </button>
        </section>
      ) : (
        <section className="dg-block" aria-labelledby="dg-lib">
          <h2 className="dg-h2" id="dg-lib">
            Library
          </h2>
          <p>
            {library.lines.toLocaleString()} lines from {library.sources.join(", ")}.
          </p>
          <div className="dg-listen">
            <button type="button" className="dg-pill dg-pill-strong" disabled={!!busy} onClick={() => pick(true)}>
              Add playlists
            </button>
            <button type="button" className="dg-pill" disabled={!!busy} onClick={() => pick(false)}>
              Replace everything
            </button>
            <button type="button" className="dg-pill" disabled={!!busy} onClick={() => setPasting((p) => !p)}>
              Paste more
            </button>
            <button type="button" className="dg-pill dg-pill-danger" disabled={!!busy} onClick={() => void clear()}>
              {confirmClear ? "Tap again to clear" : "Clear library"}
            </button>
          </div>
        </section>
      )}

      {pasting && (
        <section className="dg-block">
          <label className="dg-field">
            <span className="dg-h2">Paste</span>
            <textarea className="dg-input dg-textarea" rows={8} value={paste} onChange={(e) => setPaste(e.target.value)} />
          </label>
          <button type="button" className="dg-cta" disabled={!!busy || !paste.trim()} onClick={() => void upload(paste, "Pasted", !!library)}>
            {library ? "Add it and re-read" : "Read my taste"}
          </button>
        </section>
      )}

      {taste && (
        <>
          <section className="dg-block">
            <p className="dg-hero">{taste.headline}</p>
            <p>{taste.summary}</p>
            {taste.eras && <p className="dg-dust">{taste.eras}</p>}
            <button type="button" className="dg-cta" onClick={onDone}>
              Start digging
            </button>
          </section>

          <section className="dg-block" aria-labelledby="dg-lanes">
            <h2 className="dg-h2" id="dg-lanes">
              Your lanes
            </h2>
            {taste.lanes.map((lane) => (
              <article key={lane.name} className="dg-lane-card" data-weight={lane.weight}>
                <h3 className="dg-song">{lane.name}</h3>
                <p className="dg-dust dg-small">{WEIGHT_LABEL[lane.weight]}</p>
                <p>{lane.description}</p>
                <p className="dg-dust">{lane.sound}</p>
                {lane.anchors.length > 0 && <p className="dg-thread">{lane.anchors.join(", ")}</p>}
              </article>
            ))}
          </section>

          {taste.blindSpots.length > 0 && (
            <section className="dg-block" aria-labelledby="dg-blind">
              <h2 className="dg-h2" id="dg-blind">
                Blind spots worth digging into
              </h2>
              {taste.blindSpots.map((b) => (
                <article key={b.name} className="dg-lane-card">
                  <h3 className="dg-song">{b.name}</h3>
                  <p>{b.why}</p>
                </article>
              ))}
            </section>
          )}

          {taste.avoid.length > 0 && (
            <section className="dg-block" aria-labelledby="dg-avoid">
              <h2 className="dg-h2" id="dg-avoid">
                What your library steers clear of
              </h2>
              <p>{taste.avoid.join(", ")}</p>
            </section>
          )}
        </>
      )}

      {library && (
        <section className="dg-block" aria-labelledby="dg-notes">
          <h2 className="dg-h2" id="dg-notes">
            Your notes
          </h2>
          <p className="dg-dust dg-small">
            Anything the file doesn&apos;t show: what you&apos;re into lately, what you can&apos;t stand, a scene you want more of. Every dig reads
            these.
          </p>
          <textarea
            className="dg-input dg-textarea"
            rows={4}
            maxLength={2000}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="e.g. into jerk lately, no country, more stuff from outside the US"
          />
          <div className="dg-listen">
            <button type="button" className="dg-pill dg-pill-strong" disabled={!!busy || notes === state.notes} onClick={() => void saveNotes()}>
              Save notes
            </button>
            <button type="button" className="dg-pill" disabled={!!busy} onClick={() => void reread()}>
              Re-read my taste
            </button>
          </div>
        </section>
      )}

      <section className="dg-block">
        <p className="dg-dust dg-small">
          This month on /dig: {money(monthSpend(state.spend).total)} across {monthSpend(state.spend).calls} AI calls.
          {taste ? ` Knows ${taste.knownArtists.length} artists from your library.` : ""} {state.historyCount} songs shown so far.
        </p>
      </section>
    </>
  );
}
