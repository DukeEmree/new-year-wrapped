import { engine } from "../engine/index";
import { clearMedia } from "../slides/media";
import { clearBuild } from "../store/index";

/** Delete everything this browser holds for the user: persisted build, blob URLs, engine files. */
export async function deleteMyData(): Promise<void> {
  await clearBuild();
  clearMedia();
  await engine.reset();
}
