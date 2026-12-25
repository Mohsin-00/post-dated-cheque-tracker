"use client";

/** What went wrong stays in the server's log. The number leads there. */
export function Failed({ error, retry }: { error: unknown; retry: () => void }) {
  const digest = error instanceof Error && "digest" in error ? String(error.digest) : null;
  return (
    <>
      <p className="lead">Nothing you saved before this is lost. Trying again is often enough.</p>
      <div className="row">
        <button type="button" className="button primary" onClick={retry}>Try again</button>
        {digest && <span className="soft small">If it keeps happening, report this number: {digest}</span>}
      </div>
    </>
  );
}
