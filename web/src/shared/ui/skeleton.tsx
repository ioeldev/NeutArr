export function Skeleton() {
  return (
    <div role="status" className="panel motion-safe:animate-pulse">
      <span className="sr-only">Loading</span>
      <div className="h-4 w-1/3 rounded bg-soft" />
      <div className="mt-4 h-10 rounded bg-soft" />
    </div>
  );
}
