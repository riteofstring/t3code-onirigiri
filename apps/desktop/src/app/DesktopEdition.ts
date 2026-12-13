import * as Electron from "electron";
import { trial } from "../../../../scripts/lib/onirigiri-trial.ts";

// Read the packaged name before startup changes the Electron menu name.
export const isTrial =
  process.versions.electron !== undefined &&
  Electron.app.isPackaged &&
  Electron.app.name === trial.productName;
export { trial };
