import "@t3tools/web/src/i18n/initializeI18n";
import React from "react";
import ReactDOM from "react-dom/client";
import { startAppServices } from "@t3tools/web/src/appInit";
import { AppRoot } from "@t3tools/web/src/AppRoot";
import { ChatSurfaceContext } from "@t3tools/web/src/components/chatSurface";
import { SidebarPresentationContext } from "@t3tools/web/src/components/sidebar/sidebarPresentation";
import { whenLocaleReady } from "@t3tools/web/src/i18n/runtime";
import { trackKeyboardLayout } from "@t3tools/web/src/keyboardLayout";
import { chunkLoadState } from "@t3tools/web/src/lib/chunkReloadGuard";

import "./index.css";

import { renderSpatialChatSurface } from "./workspace/SpatialChatSurface";
import { SpatialSurfaceProvider } from "./workspace/SpatialSurfaceProvider";

const stopTrackingKeyboardLayout = trackKeyboardLayout();
import.meta.hot?.dispose(stopTrackingKeyboardLayout);

const router = startAppServices();

export const startup = router.load().then(whenLocaleReady).then(() => {
  if (chunkLoadState.reloadScheduled) return;
  ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
    <React.StrictMode>
      <ChatSurfaceContext value={renderSpatialChatSurface}>
        <SidebarPresentationContext value="all-conversations">
          <SpatialSurfaceProvider router={router}>
            <AppRoot router={router} />
          </SpatialSurfaceProvider>
        </SidebarPresentationContext>
      </ChatSurfaceContext>
    </React.StrictMode>,
  );
});
