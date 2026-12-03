import type { Metadata } from "next";
import { Suspense } from "react";
import { AccountForm } from "@/components/players/AccountForm";
import { SiteHeader } from "@/components/SiteHeader";

export const metadata: Metadata = {
  title: "Account",
  robots: { index: false },
};

/** Optional account: email + password, to keep progress across devices. */
export default function AccountPage({ searchParams }: PageProps<"/account">) {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-md flex-1 px-5 pb-12 pt-8">
        <h1 className="font-display text-4xl font-semibold">Your account</h1>
        <p className="mt-2 text-muted">
          Optional. Keep your stats, XP and achievements on any device.
        </p>
        <Suspense fallback={<div className="mt-8 h-80 animate-pulse rounded-2xl bg-line/40" />}>
          <FormWithMode searchParams={searchParams} />
        </Suspense>
      </main>
    </>
  );
}

async function FormWithMode({ searchParams }: Pick<PageProps<"/account">, "searchParams">) {
  const { mode } = await searchParams;
  return <AccountForm initialMode={mode === "sign-up" ? "sign-up" : "sign-in"} />;
}
