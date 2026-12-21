export function ScreenMarker() {
  return (
    <div className="flex flex-col items-center gap-1">
      <div
        aria-hidden="true"
        className="h-2 w-3/4 rounded-b-[50%] bg-chrome shadow-raised"
      />
      <p className="text-caption font-medium tracking-widest text-ink-muted uppercase">
        Screen
      </p>
    </div>
  );
}
