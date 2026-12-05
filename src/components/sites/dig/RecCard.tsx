"use client";

import { Check, Heart, Pause, Play, ThumbsDown } from "lucide-react";

import type { Rec, Verdict } from "@/types/dig";

import { hostOf, safeHref, SEARCHES, searchOrder, TIER_INFO } from "./shared";
import type { Preview } from "./usePreview";

const VERDICTS: { id: Verdict; label: string; icon: typeof Heart }[] = [
  { id: "love", label: "Love", icon: Heart },
  { id: "nah", label: "Nah", icon: ThumbsDown },
  { id: "known", label: "Knew it", icon: Check },
];

/** What Apple Music said, in a few words, when it isn't a clean match. */
const statusNote = (rec: Rec) => {
  switch (rec.verify.status) {
    case "artist_only":
      return "Apple Music has the artist but not this title";
    case "not_found":
      return rec.confidence === "low" ? "Not on Apple Music, and the exact title is a guess" : "Not on Apple Music";
    case "unchecked":
      return "Couldn't check Apple Music this time";
    default:
      return null;
  }
};

/**
 * One pick: its tier color down the left edge, the cover when Apple Music has it, why it's
 * here, where to hear it, and the three ratings.
 */
export function RecCard({
  rec,
  verdict,
  onRate,
  preview,
  compact = false,
}: {
  rec: Rec;
  verdict: Verdict | null;
  onRate: (rec: Rec, verdict: Verdict | null) => void;
  preview: Preview;
  compact?: boolean;
}) {
  const found = rec.verify.status === "found";
  const title = found && rec.verify.title ? rec.verify.title : rec.title;
  const artist = found && rec.verify.artist ? rec.verify.artist : rec.artist;
  const note = statusNote(rec);
  const playing = preview.playing === rec.id;
  const year = rec.year || rec.verify.year;
  const appleUrl = safeHref(rec.verify.appleUrl);
  const artistUrl = safeHref(rec.verify.artistUrl);
  const link = safeHref(rec.link);
  const previewUrl = safeHref(rec.verify.previewUrl);
  // A deep cut's bridge is often the artist itself; only show a bridge that adds something.
  const bridge = rec.bridge && rec.bridge.toLowerCase() !== rec.artist.toLowerCase() ? rec.bridge : "";

  return (
    <article className="dg-card" data-tier={rec.tier}>
      <div className="dg-card-head">
        {rec.verify.artwork ? (
          // eslint-disable-next-line @next/next/no-img-element -- remote iTunes artwork
          <img className="dg-art" src={rec.verify.artwork} alt="" width={64} height={64} loading="lazy" />
        ) : (
          <div className="dg-art dg-art-blank" aria-hidden="true">
            {artist.slice(0, 1)}
          </div>
        )}
        <div className="dg-card-titles">
          <h3 className="dg-song">{title}</h3>
          <p className="dg-artist">
            {artist}
            {year ? <span className="dg-year">{year}</span> : null}
          </p>
          {compact && <p className="dg-tier-tag">{TIER_INFO[rec.tier].label}</p>}
        </div>
        {previewUrl && (
          <button
            type="button"
            className="dg-play"
            aria-label={playing ? `Pause ${title}` : `Play a preview of ${title}`}
            aria-pressed={playing}
            onClick={() => preview.toggle(rec.id, previewUrl)}
          >
            {playing ? <Pause size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}
          </button>
        )}
      </div>

      {!compact && rec.why && <p className="dg-why">{rec.why}</p>}
      {!compact && (bridge || rec.lane) && (
        <p className="dg-thread">
          {bridge && <span>Via {bridge}</span>}
          {rec.lane && <span className="dg-lane">{rec.lane}</span>}
        </p>
      )}

      <div className="dg-listen">
        {found && appleUrl && (
          <a className="dg-pill dg-pill-strong" href={appleUrl} target="_blank" rel="noreferrer">
            Open in Apple Music
          </a>
        )}
        {rec.verify.status === "artist_only" && artistUrl && (
          <a className="dg-pill" href={artistUrl} target="_blank" rel="noreferrer">
            Artist on Apple Music
          </a>
        )}
        {link && (
          <a className="dg-pill dg-pill-strong" href={link} target="_blank" rel="noreferrer">
            {hostOf(link)}
          </a>
        )}
        {!found &&
          [...(rec.verify.status === "unchecked" ? (["apple_music"] as const) : []), ...searchOrder(rec.home)].map((home) => (
            <a key={home} className="dg-pill" href={SEARCHES[home].url(rec)} target="_blank" rel="noreferrer">
              Search {SEARCHES[home].label}
            </a>
          ))}
      </div>
      {note && <p className="dg-status">{note}</p>}

      <div className="dg-rate" role="group" aria-label={`Rate ${title}`}>
        {VERDICTS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            className="dg-rate-btn"
            aria-pressed={verdict === id}
            onClick={() => onRate(rec, verdict === id ? null : id)}
          >
            <Icon size={15} aria-hidden="true" fill={id === "love" && verdict === id ? "currentColor" : "none"} />
            {label}
          </button>
        ))}
      </div>
    </article>
  );
}
