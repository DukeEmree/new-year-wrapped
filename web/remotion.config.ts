import { Config } from "@remotion/cli/config";
import { enableTailwind } from "@remotion/tailwind-v4";
import path from "node:path";

Config.setEntryPoint("remotion/index.ts");
Config.setVideoImageFormat("jpeg");
Config.setCodec("h264");
Config.setPixelFormat("yuv420p");
// Mirror Vite's "@/" path alias
Config.overrideWebpackConfig((config) => {
  const withTailwind = enableTailwind(config);
  return {
    ...withTailwind,
    resolve: {
      ...withTailwind.resolve,
      alias: { ...(withTailwind.resolve?.alias as Record<string, string>), "@": path.join(process.cwd(), "src") },
    },
  };
});

// Backgrounds use WebGL2; use "angle-egl" on GPU or override with WRAPPED_GL=swangle on CPU-only machines.
Config.setChromiumOpenGlRenderer("angle-egl");
Config.setConcurrency(8);
