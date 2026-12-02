import type { Metadata } from "next";
import { SettingsForm } from "@/components/settings/SettingsForm";
import { SiteHeader } from "@/components/SiteHeader";

export const metadata: Metadata = { title: "Settings" };

export default function SettingsPage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-xl flex-1 px-5 pb-12 pt-8">
        <h1 className="font-display text-4xl font-semibold">Settings</h1>
        <p className="mt-2 text-muted">
          Saved on this device and applied straight away. Classic, Timed and Survival use these.
        </p>
        <SettingsForm />
      </main>
    </>
  );
}
