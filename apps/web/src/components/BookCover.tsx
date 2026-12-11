import { coverImage, coverImageSet } from "../coverImages";
import { useState } from "react";
import { BookOpen, Headphones, Star } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import QuickAdd from "./QuickAdd";
import SampleBanner from "./SampleBanner";
import { api, result, type Auth } from "../api/client";
import type { Work } from "../api/client";
import { useDisplayPreferences } from "../displayPreferences";
import "../reader.css";
import { canStartDownload } from "../permissions";
import { Link } from "react-router-dom";
import { useReadableEbook } from "../hooks/useReadableEbook";
import { useListenableAudio } from "../hooks/useListenableAudio";
import { useDownloadProgress } from "../hooks/useDownloadProgress";
import { useOfflineBooks } from "../offline/offlineStore";
import { CloudDownload } from "lucide-react";

type Props = {
  providerBook?: { provider: string; external_id: string };
  actions?: boolean;
  title: string;
  cover?: string | null;
  work?: Work | null;
  medium?: "any" | "ebook" | "audio";
  rating?: number | null;
  detail?: boolean;
  /** Show a "Sample" ribbon when Google Books offers a sample. */
  sampleAuthor?: string | null;
};
export default function BookCover({
  title,
  providerBook,
  actions = true,
  cover,
  work,
  medium = "any",
  rating,
  detail = false,
  sampleAuthor,
}: Props) {
  const display = useDisplayPreferences();
  const readable = useReadableEbook(
    detail ? work?.id : undefined,
    work?.availability?.ebook,
  );
  const listenable = useListenableAudio(
    detail ? work?.id : undefined,
    work?.availability?.audio,
  );
  const progress = useDownloadProgress(work?.id, title);
  const savedOffline = useOfflineBooks().some(
    (item) => !!work?.id && item.workId === work.id,
  );
  const { data: session } = useQuery<Auth | null>({
    queryKey: ["session"],
    enabled: false,
  });
  const canDownload = canStartDownload(
    session?.user.permissions,
    session?.user.role,
    medium === "ebook" || medium === "audio" ? medium : undefined,
  );
  const canAdd =
    actions &&
    providerBook?.provider !== "audible" &&
    canDownload &&
    !!session &&
    !!(work || providerBook) &&
    !(work?.availability?.ebook && work?.availability?.audio);
  async function resolveWork() {
    let book = providerBook!;
    if (book.provider === "goodreads" || book.provider === "curation") {
      const resolved = result(
        await api.GET(
          book.provider === "goodreads"
            ? "/api/discovery/goodreads/{external_id}"
            : "/api/discovery/curation/{external_id}",
          {
            params: { path: { external_id: book.external_id } },
          },
        ),
      );
      if (resolved.entry.work) return resolved.entry.work.id;
      if (!resolved.match.book)
        throw new Error(
          resolved.match.reason ||
            "Open this book to choose a matching edition.",
        );
      book = resolved.match.book;
    }
    if (
      book.provider !== "hardcover" &&
      book.provider !== "openlibrary" &&
      book.provider !== "custom"
    )
      throw new Error("Open this book to choose a supported catalog edition.");
    return result(
      await api.POST("/api/metadata/books/{provider}/{external_id}/import", {
        params: {
          path: { provider: book.provider, external_id: book.external_id },
        },
      }),
    ).id;
  }
  const [failed, setFailed] = useState<string[]>([]);
  const [nonPortrait, setNonPortrait] = useState<string[]>([]);
  const availability = work?.availability;
  const format = medium === "any" ? "ebook" : medium;
  const primaryVersion =
    format === "audio"
      ? availability?.primary_audio_version_id
      : availability?.primary_ebook_version_id;
  const libraryCover =
    availability?.owned && work
      ? `/api/catalog/works/${work.id}/cover?medium=${format}${primaryVersion ? `&version=${encodeURIComponent(primaryVersion)}` : ""}`
      : null;
  const shape =
    medium === "any"
      ? display.defaultShape
      : format === "audio"
        ? display.audioShape
        : display.ebookShape;
  const selectedEdition =
    format === "audio"
      ? availability?.primary_audio_selected
      : availability?.primary_ebook_selected;
  const candidates = (
    detail || selectedEdition
      ? [libraryCover, work?.cover_url, cover]
      : [work?.cover_url, cover, libraryCover]
  ).filter((url): url is string => !!url && !failed.includes(url));
  const src =
    shape === "portrait"
      ? candidates.find((url) => !nonPortrait.includes(url)) || candidates[0]
      : candidates[0];
  return (
    <div
      className={`book-cover cover-${shape}`}
      tabIndex={canAdd ? 0 : undefined}
      aria-label={canAdd ? `Download options for ${title}` : undefined}
    >
      {src ? (
        <img
          src={coverImage(src, detail ? 1200 : 320)}
          srcSet={detail ? undefined : coverImageSet(src)}
          decoding="async"
          alt={`Cover of ${title}`}
          loading={detail ? "eager" : "lazy"}
          referrerPolicy="no-referrer"
          onError={() => setFailed((old) => [...old, src])}
          onLoad={(event) => {
            const image = event.currentTarget;
            if (
              shape === "portrait" &&
              image.naturalWidth / image.naturalHeight > 0.85
            ) {
              setNonPortrait((old) =>
                old.includes(src) ? old : [...old, src],
              );
            }
          }}
        />
      ) : (
        <div className="type-cover">
          <BookOpen size={28} aria-hidden="true" />
          <span>{title}</span>
          <small>Cover unavailable</small>
        </div>
      )}
      {canAdd && (
        <QuickAdd
          key={
            work?.id || `${providerBook?.provider}:${providerBook?.external_id}`
          }
          workId={work?.id}
          resolveWork={resolveWork}
          coverFormats={{
            ebook: !!availability?.ebook,
            audio: !!availability?.audio,
          }}
        />
      )}
      {sampleAuthor !== undefined && !detail && !availability?.owned && (
        <SampleBanner title={title} author={sampleAuthor || ""} />
      )}
      {savedOffline && (
        <span
          className="cover-offline"
          role="img"
          aria-label="Saved offline"
          title="Saved offline"
        >
          <CloudDownload size={12} aria-hidden="true" />
        </span>
      )}
      {(() => {
        if (!progress) return null;
        const hasWater =
          (progress.ebook ?? 0) > 0 || (progress.audio ?? 0) > 0;
        const isWaiting =
          !hasWater &&
          (progress.pending ||
            progress.ebook === 0 ||
            progress.audio === 0);
        if (isWaiting) {
          return (
            <div className="cover-download-waiting" role="status" aria-live="polite">
              <span>Searching</span>
            </div>
          );
        }
        if (!hasWater) return null;
        return (
          <div className="cover-water" aria-hidden="true">
            {(["ebook", "audio"] as const).map((kind) => {
              const value = progress[kind];
              if (value == null) return null;
              const pct = Math.round(value * 100);
              return (
                <span
                  key={kind}
                  className={`cover-water-col water-${kind}`}
                  title={`${kind === "audio" ? "Audiobook" : "Ebook"} ${pct}%`}
                >
                  <span
                    className="cover-water-level"
                    style={{ height: `${Math.max(8, pct)}%` }}
                  />
                  <span className="cover-water-pct">{pct}%</span>
                </span>
              );
            })}
          </div>
        );
      })()}
      <div className="cover-formats">
        {(["ebook", "audio"] as const).map((kind) => {
          const owned = availability?.[kind];
          const versions =
            availability?.[
              kind === "audio" ? "audio_versions" : "ebook_versions"
            ] || 0;
          const stale =
            kind === "audio"
              ? availability?.audio_stale
              : availability?.ebook_stale;
          const partial =
            !owned && availability?.parts_medium === kind
              ? `${availability.parts_owned} of ${availability.parts_total} parts in library`
              : null;
          const label = `${kind === "audio" ? "Audiobook" : "Ebook"}: ${owned ? (stale ? "in library (last known)" : "in library") : partial || (work ? "not in library" : "library status unknown")}`;
          const Icon = kind === "audio" ? Headphones : BookOpen;
          const href =
            detail && kind === "ebook" && readable.data
              ? `/read/${readable.data.asset_id}`
              : detail && kind === "audio" && listenable.data
                ? `/listen/${listenable.data.asset_id}`
                : null;
          const verb = kind === "audio" ? "Listen to" : "Read";
          const className = `cover-format ${owned ? "is-owned" : partial ? "is-partial" : "is-missing"} ${owned && versions > 1 ? "has-versions" : ""} ${href ? "is-openable" : ""}`;
          const title =
            versions > 1 ? `${label} · ${versions} versions` : label;
          const content = (
            <>
              <Icon size={15} aria-hidden="true" />
              {owned && versions > 1 && (
                <small aria-hidden="true">+{versions - 1}</small>
              )}
              {partial && (
                <small aria-hidden="true">
                  {availability!.parts_owned}/{availability!.parts_total}
                </small>
              )}
            </>
          );
          return href ? (
            <Link
              key={kind}
              to={href}
              className={className}
              aria-label={`${verb} ${work?.title ?? title} in Bookadarr`}
              title={`${verb} in Bookadarr`}
            >
              {content}
            </Link>
          ) : (
            <span
              key={kind}
              className={className}
              role="img"
              aria-label={label}
              title={title}
            >
              {content}
            </span>
          );
        })}
      </div>
      {rating != null && (
        <span className="cover-rating" title="Average rating">
          <Star size={12} aria-hidden="true" />
          {rating.toFixed(1)}
        </span>
      )}
    </div>
  );
}
