import Link from "next/link";

export default function NotFound() {
  return (
    <div className="card p-6">
      <h1 className="text-xl font-bold">Page not found</h1>
      <p className="mt-2 text-sm text-ink-soft">That page doesn&apos;t exist.</p>
      <Link href="/" className="btn-primary mt-4">
        Go to dashboard
      </Link>
    </div>
  );
}
