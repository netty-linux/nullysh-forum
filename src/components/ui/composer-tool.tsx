import { Icon } from "@astryxdesign/core/Icon";
import {
  FaceSmileIcon,
  GifIcon,
  PhotoIcon,
} from "@heroicons/react/24/outline";
import {
  FaceSmileIcon as FaceSmileSolid,
  GifIcon as GifSolid,
  PhotoIcon as PhotoSolid,
} from "@heroicons/react/24/solid";
import type { ComponentPropsWithRef } from "react";
import styles from "./composer-tool.module.css";

const glyphs = {
  photo: [PhotoIcon, PhotoSolid],
  emoji: [FaceSmileIcon, FaceSmileSolid],
  gif: [GifIcon, GifSolid],
} as const;

type ComposerToolProps = Omit<ComponentPropsWithRef<"button">, "children" | "className" | "type"> & {
  glyph: keyof typeof glyphs;
  selected?: boolean;
};

export function ComposerTool({ glyph, selected = false, ...props }: ComposerToolProps) {
  const artwork = glyphs[glyph][selected ? 1 : 0];

  return (
    <button {...props} type="button" className={styles.tool} data-selected={selected}>
      <Icon icon={artwork} color="inherit" className={styles.glyph} aria-hidden />
    </button>
  );
}
