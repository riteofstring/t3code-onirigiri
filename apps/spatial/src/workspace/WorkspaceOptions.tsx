import { useId, useState, type ReactNode } from "react";

import {
  AlertDialog,
  AlertDialogPopup,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogHeader,
  AlertDialogFooter,
  AlertDialogClose,
} from "@t3tools/web/src/components/ui/alert-dialog";
import { Button } from "@t3tools/web/src/components/ui/button";
import { WorkspaceTooltipButton } from "./WorkspaceTooltips";
import { panePicturesEnabled, setPanePicturesEnabled } from "./useWorkspacePreferences";
import type { WorkspaceSettings } from "./WorkspaceSettingsDialog";

function Option({
  label,
  detail,
  hint,
  active,
  onChange,
  children,
}: {
  label: string;
  detail: string;
  hint: string;
  active: boolean;
  onChange: (value: boolean) => void;
  children: ReactNode;
}) {
  const description = useId();
  return (
    <WorkspaceTooltipButton
      className="spatial-option"
      size="default"
      tooltip={detail}
      aria-label={label}
      aria-describedby={description}
      aria-pressed={active}
      onClick={() => onChange(!active)}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {children}
      </svg>
      <span>
        {label}
        <small aria-hidden="true">{hint}</small>
      </span>
      <span hidden id={description}>
        {detail}
      </span>
    </WorkspaceTooltipButton>
  );
}

export function WorkspaceOptions({
  preferences,
  onPreferencesChange: update,
  onShortcuts,
  showHints,
}: Pick<WorkspaceSettings, "preferences" | "onPreferencesChange"> & {
  onShortcuts: () => void;
  showHints: boolean;
}) {
  const [pictures] = useState(panePicturesEnabled);
  const [confirmReload, setConfirmReload] = useState(false);
  return (
    <div
      role="group"
      aria-label="Workspace options"
      data-hints={showHints}
      className="spatial-options"
    >
      <Option
        label="Navigation bar"
        hint="Bottom controls"
        detail="Show navigation controls along the bottom."
        active={preferences.navigationBar}
        onChange={(navigationBar) => update({ navigationBar })}
      >
        <rect x="2" y="2" width="12" height="12" rx="1.5" />
        <path d="M2 10.5h12M6 12.3h4" />
      </Option>
      <Option
        label="Click to focus"
        hint="Inside a pane"
        detail="Focus a pane when you click inside it."
        active={preferences.focusOnClick}
        onChange={(focusOnClick) => update({ focusOnClick })}
      >
        <path d="M6 1.5H3a1.5 1.5 0 0 0-1.5 1.5v3M14.5 6V3A1.5 1.5 0 0 0 13 1.5h-3M1.5 10v3A1.5 1.5 0 0 0 3 14.5h3" />
        <path d="m7.5 7.5 7 2.5-3.3 1.2-1.2 3.3z" />
      </Option>
      <Option
        label="Maximize one"
        hint="Selected pane only"
        detail="When maximizing, resize only the selected pane. Turn off to maximize all panes."
        active={preferences.maximizeOnePane}
        onChange={(maximizeOnePane) => update({ maximizeOnePane })}
      >
        <rect x="1.5" y="2" width="13" height="12" rx="1.5" />
        <path d="m5.5 10.5 5-5M7 5.5h3.5V9" />
      </Option>
      <Option
        label="Tool tabs"
        hint="Files, diffs, PRs"
        detail="Open files, diffs and pull requests as tabs beside their chat."
        active={preferences.toolTabs}
        onChange={(toolTabs) => update({ toolTabs })}
      >
        <rect x="1.5" y="2" width="13" height="12" rx="1.5" />
        <path d="M1.5 6.5H6V2m4.25 0v4.5h4.25" />
      </Option>
      <Option
        label="Terminal below"
        hint="Under its chat"
        detail="Open terminals below their chat."
        active={preferences.terminalBelow}
        onChange={(terminalBelow) => update({ terminalBelow })}
      >
        <rect x="1.5" y="2" width="13" height="12" rx="1.5" />
        <path d="M1.5 7h13M4 9l1.5 1.5L4 12m4 0h3" />
      </Option>
      <Option
        label="8 recent chats"
        hint="Keep loaded"
        detail="Keep the eight most recent chats loaded. Turn off to load nearby chats."
        active={preferences.keepRecentChats}
        onChange={(keepRecentChats) => update({ keepRecentChats })}
      >
        <circle cx="8" cy="8" r="6.25" />
        <path d="M8 4.5V8l2.5 1.5" />
      </Option>
      <Option
        label="Pane snapshots"
        hint="Smooth panning"
        detail="Use snapshots for smoother motion. Changing this reloads the app."
        active={pictures}
        onChange={() => setConfirmReload(true)}
      >
        <rect x="1.5" y="2.5" width="13" height="11" rx="1.5" />
        <path d="m1.5 11 4-4 3 3 2-2 4 4" />
        <circle cx="11" cy="5.5" r="1" />
      </Option>
      <WorkspaceTooltipButton
        size="default"
        className="spatial-option"
        aria-label="Keyboard shortcuts"
        aria-haspopup="dialog"
        tooltip="Keyboard shortcuts"
        onClick={onShortcuts}
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
        >
          <rect x="1.5" y="3.5" width="13" height="9" rx="1.5" />
          <path d="M4.5 6.5h.01M7 6.5h.01M9.5 6.5h.01M12 6.5h.01M5 9.5h6" />
        </svg>
        Shortcuts
        <svg
          aria-hidden="true"
          className="spatial-open-dialog"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="m6 3 5 5-5 5" />
        </svg>
      </WorkspaceTooltipButton>
      <AlertDialog open={confirmReload} onOpenChange={setConfirmReload}>
        <AlertDialogPopup>
          <AlertDialogHeader>
            <AlertDialogTitle>Turn {pictures ? "off" : "on"} pane snapshots?</AlertDialogTitle>
            <AlertDialogDescription>
              Snapshots help panes move smoothly. Changing this setting reloads the app.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogClose render={<Button variant="outline" />}>Cancel</AlertDialogClose>
            <Button onClick={() => setPanePicturesEnabled(!pictures)}>Reload to apply</Button>
          </AlertDialogFooter>
        </AlertDialogPopup>
      </AlertDialog>
    </div>
  );
}
