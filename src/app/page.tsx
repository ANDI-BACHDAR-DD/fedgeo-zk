import type { ReactNode } from "react";
import { AuthorLinks } from "@/components/author-links";
import { DemoButton } from "@/components/auth-forms";
import { HeroNetwork } from "@/components/landing/hero-network";
import { Logo } from "@/components/logo";
import { AUTHOR } from "@/lib/author";
import { BENCHMARKS, mean } from "@/lib/benchmark";
import { SIMPLE_RMSE } from "@/lib/benchmark/simple";
import { REGIONS, type RegionCode } from "@/lib/city/types";
import { REGION_NAMES } from "@/lib/names";
import { formatNumber } from "@/lib/utils";

const A = ({ href, children }: { href: string; children: ReactNode }) => <a className="underline decoration-white/30 underline-offset-4 hover:text-ink" href={href}>{children}</a>;

const STEPS = [
  ["Each operator keeps its records", "Rail, bikes and road sensors are three trust boundaries. Each trains the same small graph network on its own places and sends only what changed in the weights."],
  ["What is sent is blurred", "Every training moment is clipped and noise is added before anything leaves. The privacy budget comes from an accountant for sampled Gaussian noise, not from a slider with a number on it."],
  ["A liar is left out", "Multi-Krum keeps the updates that agree with each other. With f hostile clients it needs more than 2f + 2 in all, so each operator takes part as three districts. Three operators as three clients could not stand a single attacker."],
  ["Trouble can be followed", "When trains fail, bikes nearby are taken and streets fill. The city stands as columns that rise and fall through a week no model has seen, next to what was forecast 15, 30 and 60 minutes before."],
  ["Your own data can take their place", "Phone positions, calls with their masts, or counts from a spreadsheet, opened in the browser and never uploaded. They stand on the map as hexagons, and with two weeks or more the operators can train on them."],
  ["A trip counts without its route", "A commuter proves at least five green kilometres in the corridor, and the auditor learns neither the hexagons nor the distance. Commitments hide the numbers, and a zero-knowledge proof shows that they add up. What it cannot show is that the trip took place: for that, someone has to sign the record."],
] as const;

function Bars({ code }: { code: RegionCode }) {
  const b = BENCHMARKS[code];
  const rows = [
    ["The usual week, no model", b.usualRmse, "bg-white/25"], ["A moving average, no training", SIMPLE_RMSE[code], "bg-[#f0abfc]"], ["Each operator alone", mean(b.localFinal), "bg-muted"], ["Together, records stay home", mean(b.clean.final.FED_AVG), "bg-global"],
    ["All data in one place", mean(b.oracleFinal), "bg-ink"], ["Together, one poisoned, with Multi-Krum", mean(b.attacked.final.MULTI_KRUM), "bg-alert"],
  ] as const;
  return (
    <div>
      <h3 className="text-xl">{REGION_NAMES[code]}</h3>
      <dl className="mt-5 space-y-4">
        {rows.map(([name, value, tone]) => (
          <div key={name}>
            <div className="flex items-baseline justify-between gap-4"><dt>{name}</dt><dd className="num text-lg">{value.toFixed(3)}</dd></div>
            <div className="mt-1.5 h-1.5 rounded-full bg-white/6" aria-hidden><div className={`h-full rounded-full ${tone}`} style={{ width: `${(100 * value) / 1.12}%` }} /></div>
          </div>
        ))}
      </dl>
    </div>
  );
}

export default function Home() {
  const [zrh, jog] = [BENCHMARKS.ZRH, BENCHMARKS.JOG];
  const gain = (b: typeof zrh) => 100 * (1 - mean(b.clean.final.FED_AVG) / mean(b.localFinal));
  const wins = zrh.localFinal.filter((x, i) => zrh.clean.final.FED_AVG[i]! < x).length;
  const { bandwidth: w } = zrh;
  const mb = (bytes: number) => formatNumber(bytes / 1e6, 1);
  return (
    <main>
      <section className="relative min-h-dvh overflow-hidden">
        <div className="absolute inset-0 max-lg:bottom-[44%] lg:left-[32%]"><HeroNetwork /></div>
        <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_top,var(--color-obsidian)_40%,transparent_66%)] lg:bg-[linear-gradient(to_right,var(--color-obsidian)_28%,rgb(5_7_12/0.7)_42%,transparent_62%)]" />
        <div className="relative mx-auto flex min-h-dvh max-w-[88rem] flex-col px-5 py-6 sm:px-8">
          <Logo />
          <div className="mt-auto max-w-xl pb-8 lg:my-auto lg:pb-16">
            <h1 className="text-[2.6rem] sm:text-6xl">One forecast for the city, and nobody hands over their records</h1>
            <p className="mt-5 max-w-md text-lg text-muted">Rail, bike and road operators of Zurich and Yogyakarta train a shared traffic model. Only blurred weights leave the house, and one operator may turn hostile.</p>
            <DemoButton size="lg" className="mt-8" />
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-5 py-24 sm:px-8 sm:py-32">
        <h2 className="max-w-2xl text-3xl sm:text-5xl">What learning together is worth</h2>
        <p className="mt-5 max-w-2xl text-lg text-muted">
          In Zurich the shared model beats each operator alone by {gain(zrh).toFixed(1)}%, in {wins} of {zrh.seeds} trainings. In Yogyakarta it does not pay: the error is {(-gain(jog)).toFixed(1)}% higher. In neither city does it beat a plain moving average of each place’s own last quarter-hours, which needs no training at all. The model with all data in one place does, by {(100 * (1 - mean(zrh.oracleFinal) / SIMPLE_RMSE.ZRH)).toFixed(1)} and {(100 * (1 - mean(jog.oracleFinal) / SIMPLE_RMSE.JOG)).toFixed(1)}%. What does pay in both cities is the defence. With one operator poisoned, a plain average ends {formatNumber(mean(zrh.attacked.final.FED_AVG) / zrh.usualRmse)} times worse than no model at all, while Multi-Krum stays close to what everyone reaches alone.
        </p>
        <div className="mt-14 grid gap-x-16 gap-y-14 md:grid-cols-2">{REGIONS.map((code) => <Bars key={code} code={code} />)}</div>
        <p className="mt-10 max-w-2xl text-sm text-muted">Forecast error 15 to 60 minutes ahead in a week the models never saw, in standard deviations of each place. Shorter is better. Means of {zrh.seeds} trainings with {zrh.rounds} rounds each, at a privacy budget of ε = {zrh.epsilon}. All flows are synthetic.</p>
        <div className="mt-20 grid gap-x-16 gap-y-5 border-t pt-10 md:grid-cols-[1fr_1.4fr]">
          <h2 className="text-2xl">Less to send than raw records, more than plain counts</h2>
          <p className="max-w-xl text-muted">Two days of raw records in Zurich are {mb(w.rawBytes)} MB. {zrh.rounds} rounds of weights, both ways, are {mb(w.federatedBytes)} MB, {(100 * (1 - w.federatedBytes / w.rawBytes)).toFixed(0)}% less. The same two days as plain counts per quarter of an hour would be only {formatNumber(w.aggregateBytes / 1000)} kB. So the reason to learn this way is who gets to see the data, not the traffic it saves.</p>
        </div>
      </section>

      <section className="border-t bg-white/[0.015]">
        <dl className="mx-auto max-w-5xl px-5 py-20 sm:px-8 sm:py-24">
          {STEPS.map(([title, text]) => <div key={title} className="grid gap-x-10 gap-y-2 border-t py-7 first:border-t-0 md:grid-cols-[18rem_1fr]"><dt className="text-xl font-semibold tracking-tight">{title}</dt><dd className="max-w-2xl text-muted">{text}</dd></div>)}
        </dl>
      </section>

      <footer className="border-t">
        <div className="mx-auto grid max-w-5xl items-start gap-x-14 gap-y-12 px-5 py-20 sm:px-8 md:grid-cols-2">
          <div>
            <h2 className="text-2xl">What this is not</h2>
            <p className="mt-4 max-w-md text-muted">No operator’s data is in here. Places, streets and rails are real, the flows and commuters are made up, with a known way in which trouble spreads. An independent project, not affiliated with ETH Zurich, SBB, PubliBike, KAI, TransJogja or UGM.</p>
            <p className="mt-4 max-w-md text-muted">The proofs follow published protocols, but nobody has audited this code, and the key that signs the records is a public demo key.</p>
            <p className="mt-4 max-w-md text-sm text-muted">Sources: <A href="https://arxiv.org/abs/1602.05629">McMahan et al. on FedAvg</A>, <A href="https://arxiv.org/abs/1812.06127">Li et al. on FedProx</A>, <A href="https://arxiv.org/abs/1703.02757">Blanchard et al. on Krum</A>, <A href="https://arxiv.org/abs/1908.10530">Mironov et al. on the privacy accountant</A>, <A href="https://doi.org/10.1007/3-540-48658-5_19">Cramer, Damgård and Schoenmakers on proofs of partial knowledge</A>. Network © <A href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</A>.</p>
          </div>
          <div>
            <p className="px-3 text-muted">Designed and built by</p>
            <p className="px-3 text-3xl font-semibold tracking-tight">{AUTHOR.name}</p>
            <AuthorLinks className="mt-4 divide-y divide-white/8" />
          </div>
        </div>
      </footer>
    </main>
  );
}
