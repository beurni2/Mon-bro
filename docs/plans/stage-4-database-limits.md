# Stage 4: no question to the database waits for ever

`claude/project-thread-gjcafn`, on 27 December 2026, before Stage 6's first slice. No migration, no route, no change to the contract. Its sources: spec §33; T1, T13, T24, T54, T55, T59; `docs/TECH-DESIGN.md` sections 6 and 8; `docs/plans/stage-0-ops.md` section 1.

## 1. What it gives

Everything the API and the worker do goes through a few connections to Postgres. Until now nothing said how long a question, a wait for a lock or an open transaction may keep one. Each process now says so.

| | Connections | One statement | One wait for a lock | An open transaction, silent | A wait for a connection |
|---|---|---|---|---|---|
| The API's requests | 6 | 8 s | 3 s | 10 s | 4 s |
| Its health check | 1, its own | 2 s | 1 s | 2 s | 2 s |
| The worker | 4 | 60 s | 10 s | 60 s | none |
| A script (`ops`, a migration) | 6 | none | none | 60 s | none |

- **No question outlasts whoever asked the API:** Studio and the public pages wait 10 seconds, the app 20. A wait for a lock is milliseconds in ordinary use. A request that waits at each of several questions may still take longer than its caller does; its key is safe to send again (T54).
- **Eleven of the pooler's fifteen connections,** one fewer than before with the health check's own: a script's one or two still fit beside them.
- **The worker needs four.** When this was written it worked one job at a time, and the simulated partner's sender one message at a time. Since Stage 6 it has up to thirteen jobs in hand (`services/api/src/worker-loop.ts`, `jobs.ts`): eight for those who pay (payments followed, the partner's messages, plans' closes), four other questions to the partner, and one of any other kind. They share the four connections and wait for one another; none keeps one while it waits for the partner.
- **A script has no limit on a statement:** a seed or a migration may take minutes. A run that's cut off mid-transaction no longer keeps its locks for more than a minute.

## 2. How

- **Each transaction says its limits first** (`services/api/src/db/connection.ts`): `connect` gives the driver's `begin` one more step, `SET LOCAL` of `statement_timeout`, `lock_timeout` and `idle_in_transaction_session_timeout`, for that transaction alone. They can't be sent with the connection: Supabase's pooler drops every setting a client gives as it connects, the search path apart, and says nothing (`docs/LIMITATIONS.md`). Set by the code, they're the same on `ci`, `dev` and `prod`, whatever a database was given by hand. It costs one round trip in Paris, a millisecond or two.
- **Nothing is asked outside a transaction.** Seventeen reads asked the pool directly, among them the localities, the zones and the categories, where no limit would have reached them. `Deps.sql` is now a pool that only opens transactions (`Pool`), so the compiler refuses the next one. Each of the seventeen now makes three more round trips. What a process asks once as it starts (its clock, the simulated partner's books) stays outside one, within the driver's limit alone.
- **And it tells the server to compile nothing** (`SET LOCAL jit = off`, in the same words; added on 28 December 2026). PostgreSQL 17 first compiles a question that it expects to be long, and expects so from the rows it last counted. The question that reads a shop's shares (`services/api/src/money/shares.ts` `salesMoney`), asked of a new database whose figures it had just counted, took 4,044 ms, 4,014 of them compiling, and then 1.35 ms without: half of a request's eight seconds, each time it was asked, and `ci`'s tests ran out of their time on it. Studio's overview turned it off for its own question; it's now off in every transaction, a script's too, and in the tests' pools. The few questions asked outside one, as a process starts, are too small to be compiled.
- **The driver keeps its own limit behind the server's**, one second longer (`query_timeout`), for a network that goes silent, which would otherwise hold a connection for minutes. A request that waits too long for a connection is let go without being sent (`queue_timeout`).
- **The health check has a connection of its own** (`Deps.healthSql`). Fly stops sending anyone to a Machine whose check fails, and there's one Machine, so busy requests must never make it fail. A database out of reach still does. Checks that come together share one question.
- **What a stopped question answers:** 503 with no body, which the contract allows any operation ("something it needs is out of reach"), instead of 500. The app, Studio and the public pages read both alike. Whatever a stopped command had kept, the same key is safe to send again (T54).
- **The policy before the locks** (T7). A wait that ends can be told from an answer at once, so a command asks its policy before it locks anything, and again under its locks: nobody waits behind a shop, an address or a case they can't see. Five commands of a shop's (its details, an address added or changed, its file and an address sent to be checked) and Studio's steps on a case took their locks first.
- **A model call is charged once, whatever became of its answer** (ADR-061). When the database stops an answer, then the charge of the call behind it, the charge is left for after the reply and tried three times more (`nowOrAfter`, `services/api/src/after-reply.ts`), behind whatever already waits there. A call recorded again is the same row (`recordUsage`, `services/api/src/ai/budget.ts`), so an answer kept, whose word was lost on the way, isn't charged twice.
- **What the worker makes of it** (`services/api/src/db/failures.ts`): a lock not had in time passes on its own, so it never makes a job dead; a statement stopped at its limit is the job's own failure, as any refusal of the database, under its own name (`database_too_slow`).
- **A migration gives way** (`services/api/src/db/migrate.ts`). To change a table, it waits for whoever is reading it, and everyone who comes after waits behind it. It now waits a second and a half for a lock, which leaves Postgres the second it takes to end a cleaning of its own that's in the way (an autovacuum), then lets them through and tries again: six tries over about forty seconds, then it stops, with nothing kept, and says so. A deadlock with others, lost, counts as the same thing. A file that changes several tables keeps those it has while it waits for the next, so it should lock few.

## 3. Tests first

- `tests/src/db/limits.test.ts`, on Postgres, with short limits: a transaction carries its limits, compiles nothing, and leaves none of it behind; a statement, a wait for a lock and a silent transaction are each stopped, and the connection or the lock is free again; a question outside a transaction is stopped by the driver; a transaction that finds no connection in time never runs. Then the API itself: with a table locked and more requests for it than connections, the health check answers at once, each request ends within its limit with 503 and no body, another table's reads go on, and all's well once the lock is gone; a command stopped by a lock is done by the same key sent again; while a shop's rows are held, whoever isn't of it gets at once the answer of a shop that isn't there.
- `tests/src/support/cases.test.ts`: finance is told at once that a case it doesn't read is missing, while another holds it.
- `tests/src/requests/guidance-messages.test.ts`: a call whose answer and charge the database both stopped is charged once, after the reply.
- `tests/src/db/migrations.test.ts`: a migration that finds its table in use gives way, lets a later reader through, and is applied once the first has gone; it gives way in a deadlock too; it stops after its last try with nothing kept.
- `services/api/src/db/failures.test.ts`, `connection.test.ts`, `after-reply.test.ts`, `worker-loop.test.ts` and `app.test.ts`: what each failure is called and answers, what's tried again, and health checks that share a question.
- Once, not kept: the database tests with the API's limits on every pool, and a check that no transaction asks for a second connection while it holds one.

## 4. Not in it

- An alert when a question is stopped: the log has it; what tells someone comes with the alerts' own slice.
- A second Machine for the API. The pooler's pool is raised first: fifteen connections hold one.
- **A pickup code's attempts.** A try that's stopped still counts among the five of its purchase (spec §14): the count is kept before the code is read, on purpose. It would take the same stock line held for three seconds, five times.
- **The worker's own model calls** (the catalog's index, the evaluation): their charge is tried once more, as it was, within the worker's longer limits.
- **Not tried on `dev`:** what Supabase's pooler does with a session the server ended for its silence. Its documentation says that in session mode a client has one server connection to itself, so both should end; the driver opens another.
