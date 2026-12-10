# Staff Development Seminars (rewrite)

A rewrite of the legacy "Staff Development Seminars" booking pages (`schraj/seminars-legacy`, plain PHP on SQLite) in TypeScript: React in front, Node behind, PostgreSQL.

Members of staff sign in, see the coming seminars, book a place (and receive a confirmation mail with a link to cancel), and cancel a booking.

This repository is being built in stages. Today it holds the requirements:

- `requirements/requirements.json` — epics, features and stories of the legacy application (also published as issues of this repository, labelled `req:*`).
- `docs/quality-requirements.md` — the quality requirements (`QR-…`).
- `docs/criteria-classes.tsv` — the class of every acceptance criterion and quality requirement of the build scope.
- `docs/requirements.html` — all of the above as one page to read in a browser.

How to build, run and test the application will be written here when it exists.
