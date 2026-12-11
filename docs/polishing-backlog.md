# Polishing backlog

True at `24b2530`. This is for the polishing that follows the run, when the owner uses the application and files work items about how pages look and behave. **Nothing on it is decided or built in this run.** Each entry says where its detail lives.

Decisions about data, permissions and what is stored or sent are not here; they are in `docs/owner-decisions.md`. `docs/system-design.md` §15 explains why changing a page is cheap: each page is a thin route module over a use case, the comparison drivers find things by role and visible text, and the `required` wording is compared, so touching it fails at once. It also says which page decisions are not cheap.

## 1. Functionality legacy lacks (open `gap` items)

These are left as legacy has them. Each needs a new page, mail or record, and no test pins the current behaviour.

| Item | What is missing | What the fix would need |
|---|---|---|
| #102 | A booking whose confirmation mail failed cannot be cancelled by the person who booked (findings #144, #151) | A "send the confirmation again" action, or #85 |
| #85 | A member of staff cannot see their own bookings (question #77) | A "my bookings" page, with cancel |
| #91 | The booking page does not say beforehand that a seminar is full; the refusal comes only after sending | The page states "full" before the form, as the list already does |
| #86 | Organisers cannot see bookings or dietary needs, except in the database | A page or an export for organisers, and a role for them |
| #88 | Seminars can be changed only in the database, and nobody booked is told | An administration page, and a mail to those booked |
| #83 | No password reset or change | A reset by mail, a change page, and the floor's limit on attempts |
| #84 | No way to create accounts in the application | An administration page (the server command exists, DR-11) |
| #87 | The waiting list never worked | A table, a page change and a mail (see owner-decisions item 1) |

## 2. Page behaviour I settled myself

Where the two classifiers differed about how a page behaves, the doubt rule sends page behaviour here, not to the owner's table. Each row is in `docs/criteria-classes.tsv` with both classes and the rule that settled it.

| Criterion | What it says | Class given (other) | What the new application does |
|---|---|---|---|
| S-01.01.01/2 | After signing in, the member of staff goes to the list, unless another page asked for sign-in | convention (leave) | The same; the return address must be a path on this site (B-03 fixed) |
| S-01.02.01/1b | After signing out, the member of staff is on the list | convention (required) | The same, after a form post (N-4) |
| S-02.02.02/2b | Once booking has closed, the page offers "Back to the list" | convention (required) | A link to the list wherever the page offers no form (booking closed, or the place booked) |
| S-03.01.01/4 | Every outcome of the cancel page offers "Back to the list" | convention (leave) | A link to the list on every outcome |
| S-04.03.01/2 | A changed setting shows on the next page | convention (leave) | Settings are read on each request (held by a test) |

Two more, settled by the design rather than by a classifier:
- **The look of every page:** one small stylesheet (§7), listed once as an `approved-change` in `docs/differences.md`.
- **Where a refused form's message stands, and which field takes focus:** one route module each (§15).

## 3. Behaviour not carried over that a user is most likely to miss

From `docs/not-carried-over.md`, the lines a member of staff or the administrator will notice first, most likely first:

| Line | Legacy | New |
|---|---|---|
| N-2 | Signed in until the browser closes | Signed out after 30 minutes without a request (question #93) |
| N-4 | "Sign out" is a link; opening it from anywhere signs out | "Sign out" is a button that posts a form from this site |
| N-3 | After a lockout ends, one wrong password locks again | After a lockout, five wrong passwords are needed again |
| N-10 | A booking sent after the session ended is lost, and sign-in lands on the list | After sign-in, the member of staff returns to that seminar's booking page |
| N-12 | The administrator edits the 5 attempts, the 15 minutes and the 17:00 closing in `config.php` | They are constants of the application, changed by a new release |
| N-13 | A command reloads the sample data | No command loads sample data; `db:seed` creates the settings row only |
| N-11 | "Database not available" with status 200, or a blank page | Status 503 and a "not available" page, everywhere |

Each line says what legacy did, with file and line, so it can become a work item if the owner wants the old behaviour back.
