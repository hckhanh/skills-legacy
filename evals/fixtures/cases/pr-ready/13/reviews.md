# Box office review

The supplied snapshots are the two builds we used. F8 delivers the next response from the offline printer simulator.

## Walkthrough

On both builds I opened the regular A12 and B14 proofs. After the printer responded, each proof showed the correct seat. Escape returned me to the opener. I passed cancellation while the printer is still preparing each proof to the implementation reviewer.

## Implementation

I checked the regular proof handlers in desk.js. I handed the cancellation comparison back to the coordinator along with the rest of the patch review. I asked the walkthrough reviewer to pick up the failed print entry in Evening. It uses a separate lookup.
