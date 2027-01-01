"use client";

import type { RefObject } from "react";
import { useT } from "./lang-provider";

/**
 * A file input whose button and "no file" text follow the app's language (the browser draws the
 * native ones in its own). The input itself stays in the label: focusable, with its ref.
 */
export function FilePicker({
  inputRef,
  accept,
  capture,
  label,
  fileName,
  onPick,
  wide,
}: {
  inputRef: RefObject<HTMLInputElement | null>;
  accept: string;
  capture?: "environment";
  label: string;
  fileName: string;
  onPick: (name: string) => void;
  wide?: boolean;
}) {
  const { t } = useT();
  return (
    <label className={`flex min-w-0 cursor-pointer items-center gap-3 rounded-xl text-sm focus-within:ring-2 focus-within:ring-violet-500 ${wide ? "w-full" : ""}`}>
      <span className="btn shrink-0 px-3 py-1.5">{label}</span>
      <span className="muted min-w-0 truncate">{fileName || t("No file chosen")}</span>
      <input ref={inputRef} type="file" accept={accept} capture={capture} className="sr-only" onChange={(e) => onPick(e.target.files?.[0]?.name ?? "")} />
    </label>
  );
}
