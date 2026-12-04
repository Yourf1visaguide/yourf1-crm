import { WorkspaceLoadingLine } from "@/components/resuable-components/loader";

// Shown instantly while any page in the app loads (sidebar and header stay), so a click on a link
// never looks frozen. Sits in a card over the page's cover band, like the pages themselves.
export default function MainLoading() {
  return (
    <div className="flex min-h-[50vh] items-center justify-center rounded-2xl border border-border/80 bg-card shadow-sm" role="status" aria-live="polite">
      <WorkspaceLoadingLine />
    </div>
  );
}
