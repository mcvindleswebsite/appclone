"use client";

import { useCallback, useEffect, useState } from "react";

import type { Batch, Depth, Rec, Verdict } from "@/types/dig";

import { DigTab } from "./DigTab";
import { LockScreen } from "./LockScreen";
import { SavedTab } from "./SavedTab";
import { digFetch, type DigView } from "./shared";
import { TasteTab } from "./TasteTab";
import { usePreview } from "./usePreview";

type Tab = "dig" | "saved" | "taste";

/**
 * /dig: music recommendations from Vincent's Apple Music taste file. Behind the shared
 * mcvindle.com login, since every dig spends API credits. The page tints deeper as the depth
 * dial goes further out.
 */
export function DigApp() {
  const [auth, setAuth] = useState<"checking" | "locked" | "in">("checking");
  const [state, setState] = useState<DigView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("dig");
  const [depth, setDepth] = useState<Depth>(1);
  const preview = usePreview();

  const load = useCallback(async () => {
    try {
      setState(await digFetch<DigView>("/api/dig"));
      setAuth("in");
    } catch (e) {
      if ((e as { status?: number }).status === 401) setAuth("locked");
      else {
        setAuth("in");
        setError(e instanceof Error ? e.message : "Couldn't load /dig");
      }
    }
  }, []);

  useEffect(() => {
    const first = setTimeout(() => void load(), 0);
    return () => clearTimeout(first);
  }, [load]);

  /** Any call that comes back logged out drops to the lock screen. */
  const guard = useCallback((e: unknown) => {
    if ((e as { status?: number }).status === 401) setAuth("locked");
  }, []);

  const rate = useCallback(
    async (rec: Rec, verdict: Verdict | null) => {
      // Optimistic: the buttons answer at once; the server's copy replaces it.
      setState((s) =>
        s && {
          ...s,
          feedback: [...s.feedback.filter((f) => f.rec.id !== rec.id), ...(verdict ? [{ rec, verdict, at: Date.now() }] : [])],
        }
      );
      try {
        setState(await digFetch<DigView>("/api/dig/feedback", { method: "POST", json: { rec, verdict } }));
      } catch (e) {
        guard(e);
        setError(e instanceof Error ? e.message : "Couldn't save that rating");
      }
    },
    [guard]
  );

  const onBatch = useCallback((next: DigView & { batch: Batch }) => {
    setState(next);
  }, []);

  if (auth === "checking") return <main className="dg" data-depth={depth} aria-busy="true" />;
  if (auth === "locked") return <LockScreen onUnlock={() => void load()} />;

  const hasTaste = !!state?.taste;
  const loved = state?.feedback.filter((f) => f.verdict === "love").length ?? 0;

  return (
    <main className="dg" data-depth={depth}>
      <header className="dg-top">
        <h1 className="dg-mark">dig</h1>
        <nav className="dg-tabs" aria-label="Sections">
          {(
            [
              ["dig", "Dig"],
              ["saved", loved ? `Saved ${loved}` : "Saved"],
              ["taste", "Your taste"],
            ] as const
          ).map(([id, label]) => (
            <button key={id} type="button" className="dg-tab" aria-current={tab === id ? "page" : undefined} onClick={() => setTab(id)}>
              {label}
            </button>
          ))}
        </nav>
      </header>

      {error && (
        <p className="dg-error" role="alert">
          {error}
          <button type="button" className="dg-link" onClick={() => setError(null)}>
            Dismiss
          </button>
        </p>
      )}

      {state && tab === "dig" && (
        <DigTab
          state={state}
          depth={depth}
          onDepth={setDepth}
          onBatch={onBatch}
          onRate={rate}
          onError={(e) => {
            guard(e);
            setError(e instanceof Error ? e.message : "The dig failed");
          }}
          onSetUp={() => setTab("taste")}
          preview={preview}
          hasTaste={hasTaste}
        />
      )}
      {state && tab === "saved" && <SavedTab state={state} onRate={rate} preview={preview} />}
      {state && tab === "taste" && (
        <TasteTab
          state={state}
          onState={setState}
          onError={(e) => {
            guard(e);
            setError(e instanceof Error ? e.message : "That didn't work");
          }}
          onDone={() => setTab("dig")}
        />
      )}
    </main>
  );
}
