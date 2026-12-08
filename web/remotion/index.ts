import { registerRoot } from "remotion";
import { RemotionRoot } from "./Root";

// Ensure consistent English casing rules during headless Remotion renders
document.documentElement.lang = "en";

registerRoot(RemotionRoot);
