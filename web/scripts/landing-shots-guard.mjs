import path from "node:path";

/**
 * Privacy guard for landing-shots.mjs: the script must never read or write
 * the owner's real data (web/public/stats.json, web/public/media/,
 * web/public/music/, repo data/, out/, config.yaml). Every input copy and
 * every output path is checked against this list before use.
 */
export function forbiddenPaths(webDir) {
  const repoDir = path.resolve(webDir, "..");
  return {
    files: [
      path.resolve(webDir, "public", "stats.json"),
      path.resolve(repoDir, "config.yaml"),
      path.resolve(repoDir, "config.yml"),
    ],
    dirs: [
      path.resolve(webDir, "public", "media"),
      path.resolve(webDir, "public", "music"),
      path.resolve(repoDir, "data"),
      path.resolve(repoDir, "out"),
    ],
  };
}

export function assertLandingPathSafe(candidate, webDir) {
  const resolved = path.resolve(candidate);
  const { files, dirs } = forbiddenPaths(webDir);
  if (files.includes(resolved)) {
    throw new Error(`Refusing real-data path: ${candidate}`);
  }
  for (const dir of dirs) {
    if (resolved === dir || resolved.startsWith(dir + path.sep)) {
      throw new Error(`Refusing real-data path: ${candidate}`);
    }
  }
  return resolved;
}
