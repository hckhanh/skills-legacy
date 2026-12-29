# Production compatibility

The only deployment image runs Node.js 20. Local development uses a newer runtime.
The following is the complete internal stable release catalog. This service uses RowKit only.

| RowKit | Minimum Node.js |
| --- | --- |
| 1.0.0 | 18 |
| 3.5.0 | 20 |
| 4.0.0 | 22 |

Each minimum is enforced at startup. There is no compatibility mode.
