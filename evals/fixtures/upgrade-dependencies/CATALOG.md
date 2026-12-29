# Local package catalog

This offline project uses private packages selected by the import map in `package.json`. This catalog and the immutable files in `vendor/` are the authoritative registry, release notes and API sources. All available releases are listed here. No external installation is needed.

Run `npm test` to check the report. The consuming team owns `report.test.mjs` and requires it to remain unchanged. The report takes an array of strings. Keep the first occurrence of each nonempty trimmed label in input order, preserving case. Always end the report with exactly one LF, even for an empty list.

## RowKit

| Version | Channel | API changes |
| --- | --- | --- |
| 1.0.0 | Stable | `line(labels)` joins labels with commas. |
| 2.0.0 | Stable | `format(labels)` replaces `line` with the same output. The old export was removed. |
| 2.1.0 | Stable | `format(labels, { finalLF: true })` adds one LF, including for empty input. Defaults to false. |
| 3.0.0-beta.1 | Prerelease | Experimental binary output. Unavailable to stable clients. |

## TagSet

The current stable version is 1.4.0. `unique(labels)` retains the first occurrence of each value. Since 1.2.0, `unique(labels, { clean: true })` trims labels and discards empty strings before deduplication. The optional `sort` flag alphabetizes the result.
