# FedGeo-ZK

Rail, bike and road operators of one city train a shared traffic forecast without handing over their records, and one of them may turn hostile. Two cities, Zurich and Yogyakarta, on real streets and rails with synthetic flows.

![A training in which the road operator was poisoned in round 8 and Multi-Krum took over two rounds later. The poisoned updates are turned away at the server.](docs/training.webp)

**Live:** https://fedgeo-zk.vercel.app. Press "Open the live demo", no sign-up needed. Then:
- **Federated lab:** press "Run federated training". Your browser trains the shared model, each operator alone, and one model with all data, and the map shows every update fly to the server and back. Poison the road operator in the middle of it, watch the error climb, then switch to Multi-Krum and watch it recover. Before the first run, the panel shows stored benchmarks.
- **Flows:** click any place on the map for its week, its neighbours, the other operators within a walk, and arcs for where the reference model looks.
- **Green trips:** four invented commuters, the public green corridor in H3 hexagons, and who has earned a credit.

**Status: phase 2 of 4.** In place: the interface, the database with its policies, the two-city dataset, the benchmarks, and training live in the browser on a 3D map. Next: the proofs of green trips (3), the spillover explorer, saved runs and exports (4). There is **no zero-knowledge proof in this version yet**.

**How far to trust it.** No operator's data is in here. The flows, the commuters and the way trouble spreads are made up, so the results compare methods and say nothing about real operators. An independent project, not affiliated with ETH Zurich, SBB, PubliBike, KAI, TransJogja or UGM.

## Results

Forecast error 15 to 60 minutes ahead in an unseen week, as root mean square in standard deviations of each place. Means of five trainings with 20 rounds, federated ones at ε = 4, δ = 10⁻⁵.

| | Zurich | Yogyakarta |
|---|---|---|
| The usual week, no model | 1.014 | 1.112 |
| Each operator alone | 0.780 | 0.845 |
| All data in one place | 0.750 | 0.836 |
| FedAvg | 0.769 | 0.855 |
| FedProx | 0.769 | 0.856 |
| Multi-Krum | 0.778 | 0.862 |
| FedAvg, road operator poisoned | 64.7 | 58.7 |
| Multi-Krum, road operator poisoned | 0.786 | 0.876 |
| Coordinate-wise median | 0.772 | 0.857 |
| Coordinate-wise median, road operator poisoned | 2.55 | 1.98 |

- **Learning together pays in Zurich** (1.4% less error, better in 5 of 5 trainings) **and not in Yogyakarta** (1.2% more, better in 1 of 5). With three weeks of records instead of two days, each operator alone did slightly better than the shared model in both cities.
- **The defence pays in both.** One poisoned operator ruins a plain average. Multi-Krum leaves out its three districts in every round. The price without an attacker is about 1%, because three of nine updates are always dropped.
- **The median is no substitute here.** Without an attacker it is as good as FedAvg. With three hostile districts of nine it gives way too, only more slowly, because the operators differ so much that the middle value is easy to shift.
- **Privacy is cheap down to ε = 2 and ruinous below 1.** Zurich, FedAvg: 0.761 without noise, 0.763 at ε = 8, 0.769 at 4, 0.787 at 2, 0.873 at 1, 1.357 at 0.5.
- **Bandwidth is no reason to federate.** 20 rounds of weights are 1.06 MB. Raw records of two days would be 19.9 MB in Zurich and 13.1 MB in Yogyakarta, so 94.7% and 91.9% are saved. But the same two days as plain counts would be 10 kB. The reason is who gets to see the data.

## How it fits together

```mermaid
flowchart LR
  subgraph Operators
    R[Rail<br/>3 districts]
    M[Micromobility<br/>3 districts]
    S[Road sensors<br/>3 districts]
  end
  R & M & S -->|clipped, noisy weight changes| K{Aggregation<br/>FedAvg, FedProx, Multi-Krum}
  K -->|shared weights| R & M & S
  K --> F[Forecast<br/>+15, +30, +60 min]
  A[Privacy accountant<br/>sampled Gaussian, RDP] -->|noise for a given ε| R & M & S
  O[OpenStreetMap network] --> G[Operator graphs] --> R & M & S
  O --> C[Green corridor<br/>H3 resolution 8]
  C --> T[Commuter's wallet] -.->|phase 3: proof without places| D[(PostgreSQL<br/>row-level security)]
  F --> D
```

## The method

**Who learns.** Three operators, each one trust boundary, with nine places each. An operator takes part as three districts, so nine clients. That is not a detail: Multi-Krum needs $2f + 2 < n$, so three operators as three clients could not stand a single attacker. With nine clients, one operator with all its districts ($f = 3$) can turn hostile.

**The network** (`src/lib/fed/model.ts`, 735 weights). For place $i$ with its last six quarter-hours, time of day, weekend and operator kind in $x_i$, and one attention head per horizon $q$:

$$h_i = \tanh(W_1 x_i + b_1), \qquad \alpha^q_{ij} = \mathrm{softmax}_j\ \mathrm{LeakyReLU}(p_q^\top h_i + r_q^\top h_j + c_q\,\mathrm{near}_{ij} + e_q\,\mathrm{cross}_{ij})$$

$$\hat y^q_i = w_q^\top \tanh\Big(W_3 h_i + \sum_j \alpha^q_{ij} V_{ij} h_j + b_3\Big) + g_q^\top x_i^{\text{lags}} + b_q$$

$V_{ij}$ is one matrix within an operator and another between two. The gradient is written by hand and checked against finite differences for every weight.

**Rounds.** Each client takes 12 gradient steps from the shared weights $w$ and sends its change $\Delta_k$. FedProx adds $\frac{\mu}{2}\lVert w_k - w\rVert^2$ to the local loss, with $\mu = 0.1$.

**Privacy** (`src/lib/fed/privacy.ts`). In every step each moment $t$ is drawn with probability $\rho$, its gradient is clipped to $\lVert g_t\rVert_2 \le C$, and noise is added to the sum: $\tilde g = \frac1B\big(\sum_t g_t + \mathcal N(0, \sigma^2 C^2 I)\big)$. $\sigma$ is the least noise for which 240 steps stay within ε, by the Rényi accountant of [Mironov, Talwar and Zhang (2019)](https://arxiv.org/abs/1908.10530). **What is protected is one quarter of an hour in the records of one district.** It is not a guarantee for everything one person did.

**Multi-Krum** (`src/lib/fed/aggregate.ts`), after [Blanchard et al. (2017)](https://arxiv.org/abs/1703.02757). Each update is scored by its squared distances to its $n-f-2$ nearest others, and the $n-f$ best are averaged:

$$s(k) = \sum_{l \in \mathcal N_k} \lVert \Delta_k - \Delta_l \rVert^2$$

**The median** takes the middle value of every single weight, after [Yin et al. (2018)](https://arxiv.org/abs/1803.01498).

The attack in the benchmarks is a crude one: the opposite of what was learned, four times as strong. Subtler attacks that stay close to the honest updates can get past Multi-Krum.

**References.** "Each operator alone" and "all data in one place" have the same number of steps and no noise. Only the second sees the links between operators.

## Training in the browser

`src/lib/fed/live.ts` runs three trainings side by side, one round at a time: the federated one, each operator alone, and all data in one place. It is the code that made the benchmarks, and a test checks that the same seed gives the same numbers. It runs in a web worker and takes about 12 seconds for 20 rounds on two cores. The method and the attack are read anew in every round, so both can change half-way. Rounds and ε are fixed at the start, because the noise depends on them. The counter shows how much of ε the accountant has used up so far.

All nine clients run on one machine here. Nothing is sent over a network, and the noise comes from a seeded generator so that runs can be repeated. A real deployment would need separate machines, an authenticated channel, and a cryptographically secure source of noise.

An operator counts as quarantined when Multi-Krum left out all three of its districts in most of the last five rounds. Where the browser has no WebGL, a flat drawing takes the place of the map.

## The dataset

- **Network:** 27 places per city on real streets and rails. Two places of one operator are linked along the shortest way it can use. Places of two operators are linked within 900 m.
- **Flows** (`src/lib/city/flows.ts`): four weeks in steps of 15 minutes, from a fixed seed. A daily shape by what a place is used for, rain, failed trains, crashes and sudden crowds. A disturbance spreads along an operator's network after 15 minutes and crosses to others: when trains fail, bikes nearby are taken 15 minutes later and streets fill after 30. The model can be checked against this, because it is planted.
- **What a model sees:** operators keep weekly averages, but records of a quarter of an hour only for two days. The fourth week is for testing.
- **Green corridor:** H3 cells of resolution 8 along rails, bike corridors and some streets.
- **CO₂ per person and kilometre:** car 164 g (Germany 2024, TREMOD, Umweltbundesamt), Swiss train 7.1 g (mobitool 2.1), bus 40 g (Umweltbundesamt Austria), e-bike 24 g. Assumed: trains in Yogyakarta 45 g, motorcycles 95 g.

The central model looks at all neighbours about equally, so its attention says little, and the arcs on the map should be read that way. What a neighbour's trouble does to a forecast is stored beside it. The signs are right, a failing train raises the forecast for bikes, but the size is smaller than what was planted.

## Database and access

The app reads through Supabase's Data API with the token of whoever is signed in, and row-level security decides what that person gets. The deployment holds no database password and no service key. Everything in `src/lib/config.ts` is public by design, the password of the demo account included. Visitors of the demo share one account, and the policies keep them out of each other's work.

| Table | Who may do what |
|---|---|
| `profiles` | read and rename oneself |
| `regions`, `operator_silos` | read, when signed in |
| `federated_runs` | read the benchmarks, write and delete one's own |
| `zk_mobility_proofs` | add and delete one's own, never change one |

A check constraint refuses a proof that names a place: a key such as `lat`, or an H3 cell in the clear.

## Run it

```bash
npm install
npm run dev          # opens with the public demo project
```

For your own Supabase project, run `supabase/migrations` in order, then `npm run seed` with `DATABASE_URL` set, or `supabase/seed.sql` in the SQL editor. Copy `.env.example` to `.env.local` and fill in the address and the publishable key.

```bash
npm test             # needs PostgreSQL, see TEST_DATABASE_URL in .github/workflows/ci.yml
npm run typecheck && npm run lint
npm run benchmarks   # trains every model again, about eight minutes
npm run seed:file    # writes public/seed.json after a change of the data
```

## Credits

Streets, rails and stations © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. Base map by [OpenFreeMap](https://openfreemap.org), © [OpenMapTiles](https://www.openmaptiles.org). Relief: [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/). FedAvg after [McMahan et al. (2017)](https://arxiv.org/abs/1602.05629), FedProx after [Li et al. (2020)](https://arxiv.org/abs/1812.06127).

Built by [Andi Bachdar DD](https://andi-bachdar-dd.vercel.app) with an AI coding assistant.
