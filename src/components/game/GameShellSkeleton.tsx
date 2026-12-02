export function GameShellSkeleton({ label = "Loading game" }: { label?: string }) {
  return (
    <div className="flex flex-1 items-center justify-center" aria-busy="true">
      <span className="sr-only">{label}</span>
      <div className="h-40 w-32 animate-pulse rounded-xl bg-line/60" />
    </div>
  );
}
