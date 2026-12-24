"use client";

/** Last resort when the root layout itself fails, so no translations, theme or shared styles here. */
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", textAlign: "center", padding: "20vh 16px" }}>
        <title>Something went wrong · IBA Winners</title>
        <h1>Something went wrong</h1>
        <p>Please try again in a moment.</p>
        <button type="button" onClick={reset} style={{ padding: "10px 20px", fontSize: 16 }}>
          Try again
        </button>
      </body>
    </html>
  );
}
