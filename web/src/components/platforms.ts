import { siGithub, siInstagram, siReddit, siSteam, siWhatsapp, siYoutube, type SimpleIcon } from "simple-icons";

export type PlatformId = "whatsapp" | "instagram" | "reddit" | "google" | "steam" | "github";

/** Platform brand color, display name and simple-icons glyph (bundled, no fetch). */
export const PLATFORMS: {
  id: PlatformId;
  color: string;
  icon: SimpleIcon;
  name: string;
  labelKey: "platformWhatsApp" | "platformInstagram" | "platformReddit" | "platformGoogle" | "platformSteam" | "platformGithub";
}[] = [
  { id: "whatsapp", color: "#25d366", icon: siWhatsapp, name: "WhatsApp", labelKey: "platformWhatsApp" },
  { id: "instagram", color: "#e1306c", icon: siInstagram, name: "Instagram", labelKey: "platformInstagram" },
  { id: "reddit", color: "#ff5700", icon: siReddit, name: "Reddit", labelKey: "platformReddit" },
  { id: "google", color: "#ff3b30", icon: siYoutube, name: "YouTube", labelKey: "platformGoogle" },
  { id: "steam", color: "#5ab4f0", icon: siSteam, name: "Steam", labelKey: "platformSteam" },
  { id: "github", color: "#a78bfa", icon: siGithub, name: "GitHub", labelKey: "platformGithub" },
];

export function platformById(id: PlatformId) {
  return PLATFORMS.find((p) => p.id === id) ?? PLATFORMS[0];
}

export type PlatformLabelKey = (typeof PLATFORMS)[number]["labelKey"];
