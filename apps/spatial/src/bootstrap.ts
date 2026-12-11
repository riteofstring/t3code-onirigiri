import { showBootError } from "@t3tools/web/src/lib/bootError";
import { chunkLoadState, handleChunkLoadErrors } from "@t3tools/web/src/lib/chunkReloadGuard";

handleChunkLoadErrors();

for (const name of ["dispose", "asyncDispose"] as const) {
  if (!(name in Symbol)) {
    Object.defineProperty(Symbol, name, { value: Symbol.for(`Symbol.${name}`) });
  }
}

void import("./main")
  .then(({ startup }) => startup)
  .catch((error: unknown) => {
    if (!chunkLoadState.reloadScheduled) showBootError(error);
  });
