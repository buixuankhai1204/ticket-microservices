export function EventAbout({ description }: { description: string }) {
  if (!description) {
    return null;
  }
  return (
    <section aria-labelledby="about-heading" className="flex flex-col gap-2">
      <h2 id="about-heading" className="text-title font-semibold">
        About this event
      </h2>
      <p className="max-w-3xl break-words whitespace-pre-line">{description}</p>
    </section>
  );
}
