import Link from "next/link";

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-4xl flex-col items-center justify-center px-6 py-16">
      <p className="text-sm font-semibold uppercase tracking-widest text-primary">
        Procurement, automated — approvals, human
      </p>
      <h1 className="mt-4 text-center text-5xl font-bold tracking-tight">OpsFlow</h1>
      <p className="mt-4 max-w-2xl text-center text-lg text-muted-foreground">
        Autonomous procurement and vendor operations for Meta Muse. Agents read
        inventory and compare quotes freely — every purchase order, payment,
        and vendor dispatch requires explicit human approval.
      </p>

      <div className="mt-10 grid w-full gap-4 sm:grid-cols-3">
        <section className="rounded-lg border p-5">
          <h2 className="font-semibold">Read operations</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Low-stock inventory, vendor quotes and landed-cost comparison —
            available to scoped connector keys.
          </p>
        </section>
        <section className="rounded-lg border p-5">
          <h2 className="font-semibold">Safe writes</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Agents draft purchase orders only. Drafts trigger an approval
            notification — nothing is ordered yet.
          </p>
        </section>
        <section className="rounded-lg border p-5">
          <h2 className="font-semibold">Sensitive writes</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Execution requires a cryptographically signed, single-use approval
            token issued to a human approver.
          </p>
        </section>
      </div>

      <div className="mt-10 flex flex-wrap items-center justify-center gap-4">
        <Link
          href="/api/v1/connector/health"
          className="rounded-md bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground"
        >
          Check connector health
        </Link>
        <Link href="/sign-in" className="rounded-md border px-5 py-2.5 text-sm font-medium">
          Sign in
        </Link>
      </div>
      <p className="mt-8 text-xs text-muted-foreground">
        Phase 1: database schema, authentication, scoped API keys and the
        connector security foundation.
      </p>
    </main>
  );
}
