import { registerRoot } from "remotion";
import { RemotionRoot } from "./Root";

// Remotion'ın render sayfası lang="en"; CSS `uppercase` Türkçe kurallarla çalışsın diye ("ÖZETİ", "İNSANI")
document.documentElement.lang = "tr";

registerRoot(RemotionRoot);
