import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { ProjectFavicon } from "@t3tools/web/src/components/ProjectFavicon";
import {
  WorkspaceBreadcrumb,
  WorkspaceBreadcrumbItem,
  WorkspaceBreadcrumbSeparator,
  WorkspaceBreadcrumbText,
} from "@t3tools/web/src/components/WorkspaceBreadcrumb";
import { useProject, useThreadShell } from "@t3tools/web/src/state/entities";

import { PaneLoading } from "./ThreadCard";

export function ChatPaneStandIn({
  environmentId,
  threadId,
}: {
  environmentId: EnvironmentId;
  threadId: ThreadId;
}) {
  const thread = useThreadShell({ environmentId, threadId });
  const project = useProject(thread ? { environmentId, projectId: thread.projectId } : null);
  return (
    <div inert className="flex h-full w-full flex-col bg-background" data-spatial-chat-stand-in>
      <header className="flex h-[var(--workspace-topbar-height)] min-h-[var(--workspace-topbar-height)] shrink-0 items-center pr-(--workspace-gutter-end) pl-(--workspace-gutter-start)">
        <WorkspaceBreadcrumb
          ariaLabel="Thread breadcrumb"
          className="flex-1 overflow-clip pr-49 [overflow-clip-margin:2px] sm:pr-44"
        >
          {project ? (
            <>
              <WorkspaceBreadcrumbItem className="shrink">
                <span className="inline-flex min-w-0 max-w-full items-center gap-1.5 text-muted-foreground">
                  <ProjectFavicon project={project} className="size-3.5" />
                  <WorkspaceBreadcrumbText>{project.title}</WorkspaceBreadcrumbText>
                </span>
              </WorkspaceBreadcrumbItem>
              <WorkspaceBreadcrumbSeparator>
                <WorkspaceBreadcrumbText>/</WorkspaceBreadcrumbText>
              </WorkspaceBreadcrumbSeparator>
            </>
          ) : null}
          <WorkspaceBreadcrumbItem current className="min-w-10 flex-1">
            <h2 className="min-w-0">
              <WorkspaceBreadcrumbText>{thread?.title ?? "New thread"}</WorkspaceBreadcrumbText>
            </h2>
          </WorkspaceBreadcrumbItem>
        </WorkspaceBreadcrumb>
      </header>
      <div className="relative min-h-0 flex-1">
        <PaneLoading />
      </div>
    </div>
  );
}
