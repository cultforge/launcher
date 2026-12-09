import { useMemo } from "react";
import { HeadFace } from "@/components/head/McHead";
import { skinUrl } from "@/lib/skin";
import { useProfile } from "@/stores/profile";

/** Your own Minecraft head, flat: for nameplates, avatars and the splash. */
export function MyHeadFace({ size = 40, className }: { size?: number; className?: string }) {
  const skin = useProfile((s) => s.skin);
  const url = useMemo(() => skinUrl(skin), [skin]);
  return <HeadFace skin={url} size={size} className={className} />;
}
