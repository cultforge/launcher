import { useApp } from "@/stores/app";
import { go, useNav } from "@/stores/nav";
import { launch } from "@/stores/session";
import { useUi } from "@/stores/ui";
import { useHotkey } from "./hooks";

export function useGlobalHotkeys() {
  const ui = () => useUi.getState();
  const any = { allowInInput: true };

  useHotkey("mod+k", () => ui().setPalette(!ui().palette), any);
  useHotkey("mod+1", () => go({ to: "home" }), any);
  useHotkey("mod+2", () => go({ to: "play" }), any);
  useHotkey("mod+3", () => go({ to: "store" }), any);
  useHotkey("mod+4", () => go({ to: "guilds" }), any);
  useHotkey("mod+5", () => go({ to: "servers" }), any);
  useHotkey("mod+6", () => go({ to: "friends" }), any);
  useHotkey("mod+7", () => go({ to: "cultstore" }), any);
  useHotkey("mod+8", () => go({ to: "studio" }), any);
  useHotkey("mod+,", () => go({ to: "settings" }), any);
  useHotkey("mod+j", () => ui().togglePanel("activity"), any);
  useHotkey("mod+m", () => ui().togglePanel("messages"), any);
  useHotkey("mod+n", () => ui().openModal("new-build"));
  useHotkey("mod+enter", () => {
    const id = useApp.getState().selectedId;
    if (id) launch(id);
  });
  useHotkey("alt+arrowleft", () => useNav.getState().back());
  useHotkey("?", () => ui().openModal("shortcuts"));
}
