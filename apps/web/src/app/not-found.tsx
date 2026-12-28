import Link from "next/link";

export default function NotFound() {
  return (
    <div className="page">
      <div className="container container-narrow">
        <div className="card empty">
          <div className="em" aria-hidden>🍽️</div>
          <h1 style={{ fontSize: 30 }}>এই পেজটি পাওয়া যায়নি</h1>
          <p>Page not found — the link may be broken or the page may have moved.</p>
          <Link href="/" className="btn btn-primary">হোমে ফিরুন / Back to home</Link>
        </div>
      </div>
    </div>
  );
}
