import type { ReactNode } from "react";
import { Logo } from "./logo";

export const AuthCard = ({ title, children }: { title: string; children: ReactNode }) => (
  <main className="min-h-dvh bg-[radial-gradient(60rem_40rem_at_50%_-10%,rgb(129_140_248/0.16),transparent)] px-4 py-10 sm:py-20">
    <div className="mx-auto max-w-sm">
      <Logo />
      <h1 className="mt-10 text-3xl">{title}</h1>
      <div className="mt-6 space-y-6">{children}</div>
    </div>
  </main>
);
