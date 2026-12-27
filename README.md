# FedGeo-ZK

Rail, bike and road operators of one city train a shared traffic forecast without handing over their records, and one of them may turn hostile. Two cities, Zurich and Yogyakarta, on real streets and rails with synthetic flows.

![A training in which the road operator was poisoned in round 8 and Multi-Krum took over two rounds later. The poisoned updates are turned away at the server.](docs/training.webp)

**Live:** https://fedgeo-zk.vercel.app. Press "Open the live demo", no sign-up needed. Then:
- **Federated lab:** press "Run federated training". Your browser trains the shared model, each operator alone, and one model with all data, and the map shows every update fly to the server and back. Poison the road operator in the middle of it, watch the error climb, then switch to Multi-Krum and watch it recover. Before the first run, the panel shows stored benchmarks.
- **Spillover:** the city as 3D columns. Solid is what was counted in a quarter of an hour, the glass around it what is usual. Choose one of the five incidents of the test week and watch it spread, with the forecast made 15, 30 or 60 minutes before. The button with the houses flies down between the buildings.
- **Results** (in the lab): what has to be sent, what privacy costs, the trainings you saved, and LaTeX tables or a whole document to download.
- **Green proofs:** choose an invented commuter and press "Generate zero-knowledge proof". The auditor on the right learns that at least 5 km were green, and neither where nor how far. Change one bit and watch the proof fail. Höngg to Oerlikon was driven, so there is no proof to be had.

- **Import data:** press the button beside the views, or drop files anywhere. CSV, TSV, XLSX, or a ZIP with many of them, as phone positions (MPD), calls with masts (CDR), or counts. Without data of your own, press one of the three examples.

**Status: complete.** All four phases are in place: the interface with its database and dataset, training live in the browser, zero-knowledge proofs of green trips, and the spillover explorer with saved trainings and exports.

**How far to trust it.** No operator's data is in here, and what you import stays in your browser. The flows, the commuters and the way trouble spreads are made up, so the results compare methods and say nothing about real operators. The proofs follow published protocols, but **nobody has audited this code**, and records are signed with a public demo key. An independent project, not affiliated with ETH Zurich, SBB, PubliBike, KAI, TransJogja or UGM.

## Results

Forecast error 15 to 60 minutes ahead in an unseen week, as root mean square in standard deviations of each place. Means of five trainings with 20 rounds, federated ones at ε = 4, δ = 10⁻⁵.

| | Zurich | Yogyakarta |
|---|---|---|
| The usual week, no model | 1.014 | 1.112 |
| Moving average of each place, no training | 0.763 | 0.850 |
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
- **None of the federated models beats a plain moving average.** It takes the last 15 to 90 minutes of each place and pulls their mean towards the usual level (`src/lib/fed/simple.ts`). It has no weights to share and no noise, but also no protection: whoever computes it sees the counts of that place, which each operator does anyway. Only the model with all data in one place is better in both cities, by 1.7%. This row was missing in the first version of this table.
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
  AT[Attestor<br/>signs the record] --> T
  C --> T[Commuter's wallet<br/>commitments, Merkle tree, proofs]
  T -->|proof without places| V[Auditor<br/>six checks]
  C --> V
  V -->|checked again on the server| D[(PostgreSQL<br/>row-level security)]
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

## Importing data of your own

`src/lib/intake` reads files in a web worker of the page. **Nothing is uploaded, stored or logged.** Device names become running numbers at once, and only sums leave the worker: how many different devices were in a hexagon in an hour, never which. Hexagons with fewer than five devices are hidden. The threshold can be changed, and the panel warns below three.

| Kind | Needs | Example of a header |
|---|---|---|
| Phone positions (MPD) | device, latitude, longitude, time | `maid,latitude,longitude,timestamp` |
| Calls (CDR) | caller, time, mast, and a second file with the masts, or positions in the same file | `caller_id,start_time,duration_s,cell_id` and `cell_id,latitude,longitude` |
| Counts | time, count, and a place or position. An operator, where several share a place | `time,place,operator,count` |

- **Columns** are found by their names, in English and Indonesian, and otherwise by what is in them. Swapped latitude and longitude, decimal commas, semicolons and files without a header are recognised. What is unclear is asked for, and every guess can be changed.
- **Times** in seconds, milliseconds or microseconds since 1970 get the time zone of the city, with summer time in Zurich. Text without a zone is taken as local time.
- **What is left out** is counted and named: repeated records, unreadable times, points more than 60 km from the city, masts without a position.
- **Points that many devices share.** Phones do not agree on a place to the metre. Where at least 50 devices do (fewer in small files), the point stands for a district, a mast or a network address, and it draws a crowd on the map where nobody was. The panel says how many records and devices that concerns and leaves them out unless told otherwise. Calls are exempt, because masts are shared by their nature.
- **A volume that changes.** Suppliers of such data can deliver ten times as many phones from one day to the next. The panel shows the smallest and the largest day. For the training, counts of phones are set against the total of the 24 hours before, never against anything later.
- **Training** on imported data needs 8 whole days and enough records in all nine districts. Below 14 days the panel warns that "usual" rests on one or two weekends. The last quarter of the days is for testing, and the moving average is shown beside every result. A device counts once for each place and quarter of an hour, at the nearest of the 27 places within 1 km (1.5 km for masts). Positions do not say who travelled by what, so where operators share a place, each device goes to one of them, and the three operators are then three holders of data, not three ways to travel. Places without records take no part, or they would count as perfectly forecast.
- **Limits:** two cities only, no `.xls` and no Parquet, and everything has to fit into the memory of the browser. Two million rows (138 MB) took 13 seconds in Node on the machine this was built on. A threshold of five devices is a rule of thumb and no formal guarantee of anonymity.

A test feeds the synthetic counts of the lab through the import and checks that the very dataset of the lab comes out.

## Saved trainings and the LaTeX export

A finished training can be kept with every round: the method, whether the poison was on, who was left out, and the budget spent. The server works out its name, its final errors and the quarantine from the rounds. It does not train again, so a saved run is a note of what a browser reported and never a benchmark.

"Download .tex" writes a two-page document with the method in formulas and up to five tables: errors, your own trainings, traffic, privacy, and the strongest links. "Copy tables" gives the tables alone, for `booktabs`. Names are escaped, and both cities compile with pdfLaTeX without a warning about width.

## Zero-knowledge proofs of green trips

![A proof in which one bit was turned round. The first four checks pass, the range proof for the distance fails, and there is no credit.](docs/proof.webp)

The code is in `src/lib/zk`. A commuter proves this sentence and nothing more: *an attested trip in this city, on this day, covered at least 5 km by low-emission modes inside the public green corridor, and saved at least so many grams of CO₂ against a car.*

A Merkle tree of salted hashes alone would not do. To show that the distances add up, the prover would have to open them. So the tree holds commitments, and the sums are proven on those.

**1. Commit.** A trip becomes one segment for each hexagon and class of modes, in whole metres $d_i$ and grams $w_i$. In the group ristretto255, with a second generator $H$ that comes out of a hash, each segment gets three commitments after [Pedersen (1991)](https://doi.org/10.1007/3-540-46766-1_9). $\tau$ is a hash of city, cell and emission class:

$$T_i = \tau_i G + r_i H, \qquad D_i = d_i G + s_i H, \qquad W_i = w_i G + u_i H$$

**2. Merkle–H3 commitment.** The record is filled up to 32 leaves with empty segments and shuffled. With a fresh 16-byte salt for every leaf, through Web Crypto:

$$\ell_i = \mathrm{SHA256}(\mathtt{00} \,\|\, \mathrm{salt}_i \,\|\, T_i \,\|\, D_i \,\|\, W_i), \qquad n = \mathrm{SHA256}(\mathtt{01} \,\|\, n_{\text{left}} \,\|\, n_{\text{right}})$$

An attestor signs the root, the day and a serial number with Ed25519.

**3. Prove.** The wallet opens exactly 16 leaves $S$, green segments and empty ones, and proves without showing any value:
- Each $T_i$ holds the tag of *some* corridor cell with a low-emission mode. This is a one-out-of-many proof after [Cramer, Damgård and Schoenmakers (1994)](https://doi.org/10.1007/3-540-48658-5_19): for every candidate $\tau_j$ a pair $(c_j, z_j)$ with $a_j = z_j H - c_j (T - \tau_j G)$ and $\sum_j c_j = \mathrm{Hash}(\ldots, a_1, \ldots, a_m)$.
- $\sum_{i \in S} D_i - 5000\,G$ and $\sum_{i \in S} W_i - w_{\min} G$ hold numbers from 0 to $2^{16}-1$. Each is taken apart into commitments to 16 binary digits, and the same one-out-of-many proof shows that every digit is 0 or 1.

All challenges come from one transcript (Fiat–Shamir) that starts with the claim, the city, the corridor, the signed record and all opened leaves. Change any of them and nothing fits any more.

**4. Verify.** Six checks, in the browser and again on the server before an entry goes into the log: form, signature, Merkle paths, corridor, distance, saving.

| | Zurich, 40 cells | Yogyakarta, 26 cells |
|---|---|---|
| Size | 72 kB | 53 kB |
| Generate, in the browser | 0.2 s | 0.2 s |
| Verify, in the browser | 0.3 to 0.5 s | 0.3 s |

Measured on the machine this was built on. A proof has the same size for every trip in a city. Bulletproofs or a SNARK would be far smaller. This construction was chosen because it needs no trusted setup and fits into a few hundred lines that can be read.

**What the auditor does learn:** the city, the day, that 5 km were reached, the step of the CO₂ saving (for example "at least 750 g"), and a serial number that is the same for the same trip.

**Limits**
- **Mathematics does not know where anybody was.** The proof shows that a signed record satisfies the claim. That the record is true is the attestor's word: a rail company that saw the ticket, or a sealed sensor. Here the wallet signs with a demo key that is public in the code, so anyone can make up a trip. A real attestor would also need a blind or private way to sign, because it sees what it signs.
- Not audited, and JavaScript arithmetic does not take constant time. The curve comes from [noble-curves](https://github.com/paulmillr/noble-curves), the protocols on top of it are written here.
- Soundness rests on discrete logarithms and does not survive a large quantum computer. That the commitments hide their values does not depend on it.
- A trip is credited once in each account. A real registry would have to keep the serial numbers in one place for everyone.
- PostgreSQL cannot check the proof itself. An entry in somebody's own log is only as good as checking it again, for which there is a button.

`test/zk.test.ts` tries to cheat: one metre too few, a driven trip, the same segment twice, leaves from another trip, another city, another corridor, a raised claim, a swapped serial, and 60 single characters changed across the proof.

## The dataset

- **Network:** 27 places per city on real streets and rails. Two places of one operator are linked along the shortest way it can use. Places of two operators are linked within 900 m.
- **Flows** (`src/lib/city/flows.ts`): four weeks in steps of 15 minutes, from a fixed seed. A daily shape by what a place is used for, rain, failed trains, crashes and sudden crowds. A disturbance spreads along an operator's network after 15 minutes and crosses to others: when trains fail, bikes nearby are taken 15 minutes later and streets fill after 30. The model can be checked against this, because it is planted.
- **What a model sees:** operators keep weekly averages, but records of a quarter of an hour only for two days. The fourth week is for testing.
- **Green corridor:** H3 cells of resolution 8 along rails, bike corridors and some streets.
- **CO₂ per person and kilometre:** car 164 g (Germany 2024, TREMOD, Umweltbundesamt), Swiss train 7.1 g (mobitool 2.1), bus 40 g (Umweltbundesamt Austria), e-bike 24 g. Assumed: trains in Yogyakarta 45 g, motorcycles 95 g.

## The spillover explorer

![Zürich HB at 18:45, after trains failed at 17:00: the solid column stands far below its glass, and arcs lead to the places whose forecasts it moves.](docs/spillover.webp)

`src/lib/spillover.ts` runs five stored reference models (`reference-weights.json`) over the test week in a web worker, in under a second, and averages them. A test checks that these weights give the errors and effects of the benchmarks. Averaged over the places, the forecast misses the count by about 30% less than the usual week does at 15 minutes ahead, 23% at 30 and 13% at 60, in both cities.

The five incidents are the gravest ones by day next to another operator: three failed trains, one crash and one crowd at the docks. An effect is the change of a forecast, in standard deviations of its place, when a neighbour ran one standard deviation below usual for half an hour.

The central model looks at all neighbours about equally, so its attention says little. That is why the arcs on the map show the effect, with the share of attention beside it in the panel. The signs are right, a failing train raises the forecast for bikes, but the size is smaller than what was planted.

## Database and access

The app reads through Supabase's Data API with the token of whoever is signed in, and row-level security decides what that person gets. The deployment holds no database password and no service key. Everything in `src/lib/config.ts` is public by design, the password of the demo account included. Visitors of the demo share one account, and the policies keep them out of each other's work.

| Table | Who may do what |
|---|---|
| `profiles` | read and rename oneself |
| `regions`, `operator_silos` | read, when signed in |
| `federated_runs` | read the benchmarks, write, rename and delete one's own, 40 at most |
| `zk_mobility_proofs` | add and delete one's own, never change one. One credit for each trip, 40 entries at most |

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
npm run weights      # stores the reference models for the spillover explorer, half a minute
npm run seed:file    # writes public/seed.json after a change of the data
```

## Credits

Streets, rails and stations © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. Base map by [OpenFreeMap](https://openfreemap.org), © [OpenMapTiles](https://www.openmaptiles.org). Relief: [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/). FedAvg after [McMahan et al. (2017)](https://arxiv.org/abs/1602.05629), FedProx after [Li et al. (2020)](https://arxiv.org/abs/1812.06127).

Built by [Andi Bachdar DD](https://andi-bachdar-dd.vercel.app) with an AI coding assistant.
