import { useId, useState, type ReactNode } from "react";

import { WorkspaceTooltipButton } from "./WorkspaceTooltips";
import {
  AUTO_CENTER_WIDTH,
  panePicturesEnabled,
  setPanePicturesEnabled,
} from "./useWorkspacePreferences";
import type { WorkspaceSettings } from "./WorkspaceSettingsDialog";

function Option({
  label,
  detail,
  active,
  onChange,
  children,
}: {
  label: string;
  detail: string;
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
      <span>{label}</span>
      <span hidden id={description}>
        {detail}
      </span>
    </WorkspaceTooltipButton>
  );
}

export function WorkspaceOptions({
  preferences,
  onPreferencesChange: update,
  alignment,
}: Pick<WorkspaceSettings, "preferences" | "onPreferencesChange" | "alignment">) {
  const [pictures] = useState(panePicturesEnabled);
  return (
    <div role="group" aria-label="Workspace options" className="spatial-options">
      <Option
        label="Navigation bar"
        detail="Show navigation controls along the bottom."
        active={preferences.navigationBar}
        onChange={(navigationBar) => update({ navigationBar })}
      >
        <rect x="2" y="2" width="12" height="12" rx="1.5" />
        <path d="M2 10.5h12M6 12.3h4" />
      </Option>
      <Option
        label="Click to focus"
        detail="Focus a pane when you click inside it."
        active={preferences.focusOnClick}
        onChange={(focusOnClick) => update({ focusOnClick })}
      >
        <path d="M6 1.5H3a1.5 1.5 0 0 0-1.5 1.5v3M14.5 6V3A1.5 1.5 0 0 0 13 1.5h-3M1.5 10v3A1.5 1.5 0 0 0 3 14.5h3" />
        <path d="m7.5 7.5 7 2.5-3.3 1.2-1.2 3.3z" />
      </Option>
      <Option
        label="Auto center"
        detail={`Center the focused pane when the workspace is at least ${AUTO_CENTER_WIDTH} px wide. Align it left otherwise. Turn off to choose a fixed position.`}
        active={alignment.automatic}
        onChange={(enabled) => alignment.changeMode(enabled ? "auto" : alignment.focusAnchor)}
      >
        <rect x="5" y="2" width="6" height="12" rx="1.25" />
        <path d="M2.5 4H1v8h1.5M13.5 4H15v8h-1.5" />
      </Option>
      <Option
        label="Maximize one"
        detail="Maximize only the selected pane. Leave other panes at their current size."
        active={preferences.maximizeOnePane}
        onChange={(maximizeOnePane) => update({ maximizeOnePane })}
      >
        <rect x="1.5" y="2" width="13" height="12" rx="1.5" />
        <path d="m5.5 10.5 5-5M7 5.5h3.5V9" />
      </Option>
      <Option
        label="Tool tabs"
        detail="Open files, diffs and pull requests as tabs beside their chat."
        active={preferences.toolTabs}
        onChange={(toolTabs) => update({ toolTabs })}
      >
        <path d="M1.5 13.5v-9h3l1-2h4l1 2h4v9zM1.5 7h13" />
      </Option>
      <Option
        label="Terminal below"
        detail="Open terminals below their chat."
        active={preferences.terminalBelow}
        onChange={(terminalBelow) => update({ terminalBelow })}
      >
        <rect x="1.5" y="2" width="13" height="12" rx="1.5" />
        <path d="M1.5 7h13M4 9l1.5 1.5L4 12m4 0h3" />
      </Option>
      <Option
        label="Recent chats"
        detail="Keep the eight most recent chats loaded. Turn off to load nearby chats."
        active={preferences.keepRecentChats}
        onChange={(keepRecentChats) => update({ keepRecentChats })}
      >
        <circle cx="8" cy="8" r="6.25" />
        <path d="M8 4.5V8l2.5 1.5" />
      </Option>
      <Option
        label="Pane pictures"
        detail="Use snapshots for smoother motion. Changing this reloads the app."
        active={pictures}
        onChange={setPanePicturesEnabled}
      >
        <rect x="1.5" y="2.5" width="13" height="11" rx="1.5" />
        <path d="m1.5 11 4-4 3 3 2-2 4 4" />
        <circle cx="11" cy="5.5" r="1" />
      </Option>
    </div>
  );
}
