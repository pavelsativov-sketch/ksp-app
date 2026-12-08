export default function SchoolLoading() {
  return (
    <div className="mx-auto max-w-6xl animate-pulse space-y-6 px-4 py-8 md:px-6" role="status" aria-live="polite">
      <div className="h-32 rounded-2xl bg-muted/60" />
      <div className="grid gap-4 md:grid-cols-3">
        <div className="h-28 rounded-2xl bg-muted/50" />
        <div className="h-28 rounded-2xl bg-muted/50" />
        <div className="h-28 rounded-2xl bg-muted/50" />
      </div>
      <div className="h-64 rounded-2xl bg-muted/40" />
    </div>
  );
}
