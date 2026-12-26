export default function Loading() {
  return (
    <main className="mx-auto max-w-7xl px-4 py-10" aria-busy="true" aria-label="Loading">
      <div className="h-8 w-56 rounded-full bg-line" />
      <div className="mt-4 h-4 max-w-xl rounded-full bg-line" />
      <div className="mt-8 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {['a', 'b', 'c', 'd', 'e', 'f'].map((key) => (
          <div key={key} className="h-44 rounded-card border border-line bg-surface shadow-card" />
        ))}
      </div>
    </main>
  );
}
