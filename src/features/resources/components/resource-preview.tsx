import { ExternalLink } from "lucide-react";
import { youtubeId } from "@/lib/attachments";

type File = { id: string; originalName: string; mimeType: string; size: number };

/**
 * Inline preview. Files stream through /api/files (permission-checked).
 * Office documents can't be rendered in the browser without a third-party
 * viewer, so they are offered as downloads instead.
 */
export function ResourcePreview({ file, url, title, allowDownload }: { file: File | null; url: string | null; title: string; allowDownload: boolean }) {
  if (file) {
    const src = `/api/files/${file.id}`;
    if (file.mimeType.startsWith("image/")) {
      // eslint-disable-next-line @next/next/no-img-element
      return <img src={src} alt={title} className="max-h-[70vh] w-full rounded-xl border bg-surface object-contain" />;
    }
    if (file.mimeType === "application/pdf") {
      return (
        <object data={`${src}#toolbar=${allowDownload ? 1 : 0}`} type="application/pdf" className="h-[70vh] w-full rounded-xl border" aria-label={title}>
          <p className="p-4 text-sm text-muted-foreground">Your browser can&apos;t display PDFs inline.{allowDownload ? " Use the download button above." : ""}</p>
        </object>
      );
    }
    if (file.mimeType.startsWith("video/")) {
      return (
        <video src={src} controls controlsList={allowDownload ? undefined : "nodownload"} className="w-full rounded-xl border bg-black">
          <track kind="captions" />
        </video>
      );
    }
    if (file.mimeType.startsWith("audio/")) {
      return <audio src={src} controls controlsList={allowDownload ? undefined : "nodownload"} className="w-full" />;
    }
    return (
      <div className="rounded-xl border border-dashed bg-surface px-6 py-10 text-center text-sm text-muted-foreground">
        <p className="font-medium text-foreground">{file.originalName}</p>
        <p className="mt-1">This file type can&apos;t be previewed in the browser.{allowDownload ? " Download it to open it." : " Downloads are turned off for this resource."}</p>
      </div>
    );
  }
  if (url) {
    const yt = youtubeId(url);
    if (yt) {
      return (
        <div className="aspect-video w-full overflow-hidden rounded-xl border bg-muted">
          <iframe src={`https://www.youtube-nocookie.com/embed/${yt}`} title={title} className="size-full" allow="accelerometer; encrypted-media; picture-in-picture" allowFullScreen />
        </div>
      );
    }
    const vimeo = url.match(/vimeo\.com\/(\d+)/)?.[1];
    if (vimeo) {
      return (
        <div className="aspect-video w-full overflow-hidden rounded-xl border bg-muted">
          <iframe src={`https://player.vimeo.com/video/${vimeo}`} title={title} className="size-full" allow="fullscreen; picture-in-picture" allowFullScreen />
        </div>
      );
    }
    let host = url;
    try {
      host = new URL(url).hostname.replace(/^www\./, "");
    } catch {
      /* keep raw */
    }
    return (
      <a href={url} target="_blank" rel="noreferrer noopener" className="flex items-center gap-3 rounded-xl border bg-card p-4 hover:bg-accent">
        <ExternalLink className="size-5 text-muted-foreground" aria-hidden />
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium">{title}</span>
          <span className="block truncate text-xs text-muted-foreground">{host}</span>
        </span>
      </a>
    );
  }
  return null;
}
