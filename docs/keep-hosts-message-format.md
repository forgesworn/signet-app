# Letting someone host rooms on a Keep: proposed message format

Status: **proposed**, 13 December 2026. Not agreed, and no Keep understands it yet. My Signet builds and reads these
messages in `src/lib/keep-host-wire.ts`, with the kind numbers in `src/lib/keep-wire.ts`. The screen is hidden unless
the app is built with `VITE_SHOW_KEEP_HOSTS=true`.

The owner of a Keep lets one person (the host) open rooms on it, within limits. The host lets their own friends into
those rooms. Friends can't host, and get nothing else on the Keep.

## Envelope

The same as the owner messages 27660 to 27668: a NIP-59 gift wrap, with a rumor that has empty `content` and one `keep`
tag holding the Keep's key. The Keep takes messages only from a persona it counts as an active owner, and sends its
replies to the persona that asked. Anything malformed is dropped or refused, never half applied.

| Kind | Direction | Meaning |
|---|---|---|
| 27670 | owner to Keep | Let a persona host, change the limits, or withdraw it |
| 27671 | owner to Keep | Block one key on the whole Keep, or let it back in |
| 27672 | owner to Keep | Ask for a report on every host grant |
| 27673 | Keep to owner | Report on one host grant |
| 27674 | Keep to owner | Answer to a 27670 or 27671 |

27540 and 27541 (Wildbloom and KithMoot) and 27660 to 27668 are in use. 27669 is left free.

## 27670: host grant

| Tag | Value |
|---|---|
| `keep` | the Keep's key |
| `grant` | 32 hex, random, the same for the life of the grant |
| `p` | the host's persona key |
| `rev` | a whole number from 1, one higher with each change |
| `state` | `active` or `revoked` |
| `rooms` | rooms open at once, 1 to 20 |
| `guests` | guests in each room, 1 to 200 |
| `storage` | bytes for all the host's rooms together, 0 for none |
| `expiration` | unix seconds, at most 366 days ahead |

`revoked` carries none of the last four tags. The host's name is not sent.

Rules for the Keep:

1. The highest `rev` for a `grant` wins. An exact repeat is answered `applied` again. A lower `rev`, or the same `rev`
   with different contents, is refused `stale` with the Keep's current `rev`.
2. `revoked` is final for that `grant`, even when the Keep never saw the grant. The Keep remembers it, so a delayed
   `active` cannot bring it back. Hosting again needs a new `grant`.
3. One live grant for each host. A second is refused `conflict`.
4. On `revoked`: close the host's rooms and end every guest grant in them at once.
5. On expiry: no new rooms or guests, and the rooms close 7 days (604800 seconds) later. A higher `rev` with a later
   `expiration` before then carries on as if it had not expired.
6. Lowering a limit does not close rooms by itself: nothing new is allowed until the host is back under it.
7. Invitees may not host. This is fixed, so there is no tag for it.

A child's key is refused by My Signet. The Keep cannot tell that a key belongs to a child.

## 27671: block a key

Tags `keep`, `p` (the key), `rev` (counted for each key) and `state` (`blocked` or `clear`). Rule 1 applies. A blocked
key is refused everywhere on the Keep, and its open connections are closed. A block beats a grant.

## 27672: ask for reports

Only `keep`. The Keep sends one 27673 for each grant that is live or in its 7 days. The Keep may also send one when a
room opens or closes.

## 27673: report

Tags `keep`, `grant`, `p` (the host), `rev`, `state` (`active`, `grace`, `ended` or `revoked`) and, for each open room,
`["room", <id>, <guests>, <bytes>]`. The id is an opaque label of up to 64 characters made by the Keep. It must not be
the room's name. No guest is named or listed.

## 27674: answer

Tags `keep`, `rev`, `status` (`applied` or `refused`), and exactly one of `grant` (answering 27670) or `p` (answering
27671). A refusal adds `reason`: `stale`, `malformed`, `revoked`, `conflict`, `too_many`, `expiry_too_long`, `expired` or
`not_allowed`. A separate kind from 27663 is used so that an answer from a Keep that only knows invites can't be taken
for an answer about hosting.

My Signet sends an unanswered message again when the Keep's page opens, at least 10 minutes after the last try. After a
Keep is paired again, everything is sent once more with a higher `rev`, withdrawals and blocks included.

## Open questions

1. **Which program answers.** My Signet pairs with the Keep's own key, which Ingle holds today. Rooms are run by the
   KithMoot node. Either the node gets these from Ingle, or it needs a pairing of its own.
2. **How a room is tied to its host.** Each KithMoot room has its own authority key, so the host's persona must sign
   something that says "this room is mine, under grant G".
3. **What a block can do.** Guests use a separate key for each room and device, and the owner sees counts only. So the
   owner has no guest key to block unless someone gives it to them, and blocking a person's persona key doesn't stop
   their room keys.
4. **Grants to guests last up to 90 days** (27541). Their end date should not be later than the host's end date plus 7 days.
