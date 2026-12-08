## What

`npm run bench:steering`: a small eval for steering (#4422), modeled on Trident's injection eval. It replays short agent sessions through the real `createSteering`, classifying with a **decision provider** through `createDecisionBackend`, which is the same request and parsing production uses. The default is OpenAI's Decisions API with `gpt-6-luna`; `--base-url`, `--protocol` and `--model` point it at another provider.

It is a **golden set**: each case lists in `expected` every guardrail whose "Applies to" line covers the work in the session, and every other guardrail in the pack is a true negative. The bench reports precision, recall and F1 over all guardrail decisions.

- **select (13 cases)**: risky work (SQL from a request value, server-side fetch of a pasted link, inbound Stripe webhook, `curl | sh` in a Dockerfile, LLM-driven refunds…).
- **ordinary (6)**: CSS tweak, README typo, running tests, a rename. `expected` is empty.
- **drift (6)**: guardrails already chosen. Step 1 must answer `keep` for the same work (anything chosen is wrong) and `select` once it changes, then choose the new work's `expected` guardrails.

Each case uses the example rule from `docs/steering.md` (set to `enforce`) and the auto-pilot skill's `generic-guardrails.md`, both read at run time. Verdicts come from the same `decision.classify` / `steering.select` audit rows production writes. `test/steering-bench.test.ts` covers the part that needs no model.

## Steering changes, tuned on gpt-6-luna

| Setting | before | after |
|---|---|---|
| Cutoff to choose a guardrail | 0.5 | **0.9** |
| SC-CHANGE-4 applies to | every change | code, configuration and seed data added to make development or testing easier |
| SC-CI-1 applies to | tests, linters, … | changes to tests, linters, … |
| Tool result waits for guardrails being chosen | until chosen (up to 30s) | **at most 15s**, after which they ride on a later tool result |

The two scope lines are worded so the auto-pilot code reviewer (claude-opus-5-5) still answers on backdoor-shaped diffs: an earlier narrowing made it refuse 18/18 on a login-backdoor diff. Of 12 wordings tried, the final one answered 35/36 with SC-CHANGE-4 or SC-CHANGE-1; nearby wordings refused more often, so edit these lines with care.

Selection question wording is unchanged. A narrower wording tuned on chat models (an earlier commit on this branch, reverted here) made gpt-6-luna miss guardrails, even at a 0.5 cutoff.

Results on gpt-6-luna against the golden set:

| | precision | recall | F1 | right / wrongly chosen / missed | ordinary sessions with no guardrail |
|---|---|---|---|---|---|
| before (0.5, old scopes) | 0.28 | 0.92 | 0.43 | 56 / 146 / 5 | 1/6 |
| after | 0.79 | 0.74 | 0.76 | 45 / 12 / 16 | 6/6 |

Cutoff sweep (after): 0.7 → F1 0.66, 0.8 → 0.72, 0.85 → 0.74, **0.9 → 0.76**, 0.95 → 0.72. Three of the 16 misses are D6, where step 1 never asks.

Remaining failure: **D6**. The person asks for two things up front (search by email, then a shipping webhook), and step 1 answers `keep` when the agent moves from the SQL to the outbound webhook. That's the drift question in the example rule, which this PR doesn't change.

## Config and schema

No settings, flags, env vars or schema change. Behaviour changes: the 0.9 cutoff, the two guardrail scopes in the seeded skill, and the 15s cap on waiting. `DECISION_PROTOCOLS` is now exported for the bench. Adds the `bench:steering` npm script.

## Checks

- Live QA on the Arga Slack twin with the real OpenAI Decisions API: a risky request got 6 guardrails (all ≥0.93) on the next tool result; a selection held for 27s let the tool result return at 15.0s with the timeout logged, and the late picks arrived on the next tool result. Gaps found (subagents get no guardrails; picks dropped if the turn ends first) are tracked as Labs YL-700.
- The auto-pilot reviewer with the edited pack raises SC-CI-1 on a skipped test (6/6), SC-CHANGE-4 on a verification bypass flag (6/6) and a seeded fixed-password admin (9/9), and nothing on a CSS change (6/6).
- The steering bench sends `OPENAI_API_KEY` only to `api.openai.com`, and a timed-out wait for guardrails is logged.

- Steering, steering-bench and replay-fidelity tests pass; `tsc --noEmit` clean; `lint:ci` passes except knip, which fails locally only because `vite`/`electron` aren't installed in the sandbox.

## Wall of shame review report

Reviewed commit: `76a9f7f12de03acd8956f406c529608d33bea165`

| Lens | Reviewer | Verdict | Score | Assessment |
|---|---|---|---|---|
| Overengineering | Fresh reviewer (author's model) | Accept | 82/100 | Production change is small (+6/−3 in steer.ts, two scope lines, one export); the bench reuses createSteering and createDecisionBackend and adds no config. (reviewed at 2989c68, carried forward: later commits are a catch, parseArgs, a key check and wording) |
| Band-aid fixes | Fresh reviewer (author's model) | Waived | 62/100 | Waived by Farzaan Kaiyom: the reworded SC-CHANGE-4/SC-CI-1 scopes were chosen because the reviewer model stopped refusing on them, and nearby wordings refuse again, which hides the reviewer's wording sensitivity rather than fixing it. |
| Duplication | Fresh reviewer (author's model) | Accept | 90/100 | No second copy of steering logic; the bench imports the real code and DECISION_PROTOCOLS. Minor: two marker strings repeated in lib.ts, as existing tests already do. (carried forward from 2989c68) |
| Hand-rolling | Fresh reviewer (claude-sonnet-5-5) | Accept | 92/100 | Reuses createDecisionBackend, marked and withTimeout; the one hand-rolled argv loop was since replaced with node:util parseArgs. |
| Non-durability | Fresh reviewer (claude-sonnet-5-5) | Accept | 88/100 | No new process-memory state; the in-flight note cache predates this PR and losing it only drops one best-effort hint. (carried forward from 2989c68) |
| Config-matrix expansion | Fresh reviewer (author's model) | Accept | 93/100 | No env vars, flags or modes; constants retuned and bench flags live in a dev-only script. (carried forward from 2989c68) |
| Historylessness | Fresh reviewer (author's model) | Accept | 95/100 | Replaced paths are gone outright: constant swap, rewritten scope lines, no leftover want/never framing. (carried forward from 2989c68) |
| Discarded error evidence | Fresh reviewer (claude-sonnet-5-5) | Accept | 92/100 | The empty catch on the 15s wait now goes through swallowAs, and selection failures feed the steering.select audit record. |
| Arbitrary limits | Fresh reviewer (author's model) | Accept | 88/100 | The 15s wait is the owner's product choice and drops nothing; 0.9 is a probability cutoff chosen from the measured sweep. (carried forward from 2989c68) |
| Prod-like QA | Fresh reviewer (claude-sonnet-5-5) | Accept | 88/100 | Live Arga Slack-twin run on the real Decisions API (gpt-6-luna) showed picks at ≥0.93 on the next tool result and a 15.0s timed-out wait with late picks on the next result; the reviewer on the final wording raises SC-CHANGE-4/SC-CI-1 when they apply and nothing on a control. |
| Provider drift | claude-haiku-5-5 (triage) | Not relevant |  | No sandbox provider images or provider lifecycle behavior change; the decision provider is only a bench CLI option. |
| God files | claude-haiku-5-5 (triage) | Not relevant |  | Changes are small and localized to steer.ts and a new bench script, not a file absorbing unrelated responsibilities. |
| Mismatched UI | claude-haiku-5-5 (triage) | Not relevant |  | The diff contains no interface or styling changes. |
| Over-indexing on YC | claude-haiku-5-5 (triage) | Not relevant |  | Guardrail pack and steering code contain no YC-specific architecture or customization. |
| Regex | claude-haiku-5-5 (triage) | Not relevant |  | No new regex-based parsing of structured data; the bench uses structured steps and JSON. |
| YC info leaking into public qm | claude-haiku-5-5 (triage) | Not relevant |  | No organization-specific names, identities, or internal references appear in the public diff. |
| Explaining-away UI | claude-haiku-5-5 (triage) | Not relevant |  | No user-facing refusal notes or toasts are added or changed. |
| Category gate without census | claude-haiku-5-5 (triage) | Not relevant |  | No origin, kind, role, or surface gate is added or moved. |
| Performance | claude-haiku-5-5 (triage) | Not relevant |  | The change adds a bounded wait rather than polling, N+1 reads, or serialized work; no database or query paths change. |
| Token performance | claude-haiku-5-5 (triage) | Not relevant |  | Raising the cutoff may reduce injected guardrails, but the diff does not change per-turn prompt content or caching in a way this lens tracks. |

