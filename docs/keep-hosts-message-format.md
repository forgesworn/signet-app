# Keep sharing: letting someone host rooms on a Keep

The owner of a Keep lets one person (the host) open rooms on it, within limits. The host lets their own friends into
those rooms. Friends can't host, and get nothing else on the Keep.

My Signet talks only to the Keep's own room node, over HTTPS, and every request carries the owner's signature. Nothing
goes through a relay. The node's side of this interface is described in KithMoot's node documentation; this note is My
Signet's side. The code is `src/lib/keep-direct.ts` (pairing, sending, reading), `src/lib/keep-host-wire.ts` (the
messages) and `src/lib/keep-hosts.ts` (what is stored). The screen is hidden unless the app is built with
`VITE_SHOW_KEEP_HOSTS=true`.

## Pairing

The node has one owner. Running `pair` on the Keep itself prints a link that works once, for six minutes:

    https://kithmoot.app/j/#kithmoot-node=<base64url JSON>

The JSON is `{ "v": 1, "node": "https://<host>", "code": <43 characters>, "expiresAt": <unix seconds> }`. My Signet
reads only the part from `#`, and takes a `node` that is a plain https host name with no port or path.

Pasted under Add a Keep, My Signet:

1. asks the owner to confirm with their PIN or biometrics;
2. reads `GET <node>/node/v1/info` and checks that `origin` is the same address, that `serviceKey` is 64 hex and that
   `hosts` is `true`;
3. sends a signed `POST <node>/node/v1/claim` with the body `{"code": "<code>"}`.

The node records the signer as its owner and never changes it. A different key gets 409 `node-already-paired`; a spent
or old code gets 403 `pairing-expired`. The same persona may pair again with a fresh code, for example on a new phone.
The code is never stored. The Keep is then saved under the node's `serviceKey`, with its address.

When a link gives a saved Keep a new address, the app keeps the old one if it still answers with the same key.
Otherwise it shows both addresses and defaults to keeping the old one. Approval applies only to those two
addresses and the saved key. Before sending a claim the app sends an anonymous JSON `POST /node/v1/move-proof`
with just `{"nonce":"…"}` (32 fresh random bytes in lower-case hex). It checks the reply's `v: 1` and lower-case
hex BIP340 `sig` with the saved service key over the SHA-256 digest of the UTF-8 encoding of
`JSON.stringify(["kithmoot-node-move-v1", origin, nonce])` for the proposed HTTPS origin. A failed check,
including an older node without the endpoint, leaves the saved Keep alone. First pairing and reconnecting
at the saved address use the usual claim. A successful move retains the Keep's hosts.

For a phone check, pair two phones as the owner and use **Keep sharing** to lower the limits on one.
On the other, reopen Keep sharing and change just the end date. Check both phones show the lower limits.
Stop the grant on the first phone and check that the second can grant hosting again after refreshing.
Under **Add a Keep**, try a link for the moved Keep. Check both addresses, keep the original by default,
then repeat and choose the new one. Check that a node without the proof leaves the old entry in place
and that an updated node moves the same entry with its name and hosts intact.

A claim can reach the node while its answer is lost on the way back. The phone then shows that it couldn't reach the
Keep, and the same link gets `pairing-expired` on the next try. So on `pairing-expired` My Signet asks the node's report
once (below). A 200 answer whose `keep` is the `serviceKey` read from the info means the node already counts this
persona as its owner, and the Keep is saved just as after a claim. Any other answer shows the usual message. This
relies on the report being given to the owner alone: if the node ever lets anyone else read a report, the check must
change.

## The proof on every request

Every `POST` carries `Authorization: Nostr <base64>`, the base64 of a signed kind 27235 event with empty content and
exactly four tags: `u` (the full address of the request), `method` (`POST`), `payload` (sha256 of the exact body, hex)
and `nonce` (32 random bytes, base64url). Its `created_at` must be within a minute of the node's clock, and a nonce is
accepted once. The owner's persona signs it.

Answers are JSON and are not signed: they are trusted because they came over TLS from the address in the pairing link.
A request the node can't act on answers with a status other than 200 and `{"error": <code>}`. A node whose owner has
never used Keep sharing answers 404 on these paths to everyone else.

## Messages

Each is a signed event with empty content, sent as the body of `POST <node>/node/v1/hosts/events`. The `keep` tag is the
node's `serviceKey`, so a message for one Keep can't be replayed to another.

| Kind | Meaning |
|---|---|
| 27670 | Let a persona host, change the limits, or withdraw it |
| 27671 | Block one key on the whole Keep (the node takes it; My Signet does not send it yet) |
| 27675 | Close one room |

### 27670: host grant

| Tag | Value |
|---|---|
| `keep` | the node's service key |
| `grant` | 32 hex, random, the same for the life of the grant |
| `p` | the host's persona key |
| `rev` | a whole number from 1, one higher with each change |
| `state` | `active` or `revoked` |
| `rooms` | rooms open at once, 1 to 20 |
| `guests` | guests in each room, 1 to 200 |
| `storage` | see below |
| `expiration` | unix seconds, at most 366 days ahead |

`revoked` carries none of the last four tags. The host's name is not sent.

`storage`: bytes of files allowed across the host's rooms. 0 means no files. The node records the value and does not
enforce it yet; My Signet always sends 0 for now.

The answer is `{"v":1,"status":"applied"|"refused","grant":…,"rev":…}`, with a `reason` on a refusal.

What My Signet relies on:

1. The highest `rev` for a `grant` wins. An exact repeat is answered `applied` again. A lower `rev`, or the same `rev`
   with different contents, is refused `stale` with the node's current `rev`. My Signet numbers a withdrawal or first
   grant one above that, once, and sends it again straight away. For an edit it reads back the current limits and
   tells the owner to check them before editing again. It doesn't follow a node more than 1,000,000 ahead of it, and never numbers a message above
   2^53 − 2 (the most a saved Keep can hold and a message can carry): a change that would need more is refused on the
   phone, saying why, and nothing is sent. When the node's number is too far ahead to follow, the row says plainly that
   nothing more about it can be sent from this phone, and offers no Try again. Any other Try again after `stale` is
   numbered above the node's number.
2. `revoked` is final for that `grant`, and closes the host's rooms at once. Hosting again needs a new `grant`.
3. One live grant for each host. So a new grant for someone isn't sent while the stop of their old one is unconfirmed
   (the node would refuse it as `conflict`); it goes once the stop is confirmed, in the same pass.
4. After `expiration` nothing new is allowed, and the rooms close 7 days later unless the grant is extended first.
5. Lowering a limit closes nothing by itself.

My Signet refuses a child's key and the owner's own personas before anything is sent. The node can't tell that a key
belongs to a child.

### 27675: close one room

Tags `keep`, `grant` (the host's grant) and `room` (the id from a report). No `rev`: closing is one-way. Everyone is
shut out, the room can't be opened again, and the host may open another. A repeat is answered `applied`; an id the node
never gave out under that grant is refused `unknown_room`. The answer carries `grant` and `room`, and no `rev`.

Closing a room or withdrawing a grant ends access. A room on a Keep never keeps its messages on people's phones: after
it closes, people see them only until they leave that screen.

### Refusal reasons

`stale`, `malformed`, `revoked`, `conflict`, `too_many`, `expiry_too_long`, `expired`, `not_allowed`, `unknown_room`.

## Reading how things stand

`POST <node>/node/v1/hosts/report` with the body `{}` answers

    {"v":1,"keep":<service key>,"grants":[{"grant":…,"host":…,"rev":…,"state":…,"open":[{"id":…,"guests":…}]}]}

`state` is `active`, `grace` (run out, rooms still open), `ended` or `revoked`. A grant not withdrawn also carries its
`rooms`, `guests`, `storage` and `expiration`; My Signet reads `expiration`. Each open room has an opaque `id` made
by the node as 32 lowercase hex, which is not the room's name, and a count of guests. An entry with any other room id
is not read, and no other id is sent in a 27675. Nobody is named, and one person with two devices
counts twice. My Signet reads the report after each change and whenever the Keep's page opens, and shows rooms as
"Room 1", "Room 2" in the order it first saw them.

A grant the report lists as `active` or `grace` that this phone doesn't hold (made on another phone, or before a
reinstall or Forget this Keep) is taken in and shown, so that it can be seen and stopped. My Signet doesn't take
its limits from the report, so the screen says they aren't known here; setting new limits makes it an ordinary grant, and a
withdrawal is numbered above the `rev` the report gave. Forget this Keep asks first while anyone can still host,
and a withdrawal the Keep hasn't confirmed counts: forgetting the Keep would mean it is never sent.

A grant withdrawn on this phone that the report shows `active` or `grace` (the phone or the Keep was restored from an
older copy) means the two disagree. The withdrawal is sent again at once, numbered above both the phone's and the
report's `rev`, and the screen says the Keep still had them hosting. Sending it once too often is harmless: the node
answers that it is already withdrawn.

A final withdrawal ends the grant on every phone. A newer complete report updates the confirmed grant's limits,
end date and revision together so an edit to one field preserves the others. A pending withdrawal still takes priority.
If an older node omits the limits, a later end date still keeps Stop and the warning on Forget available.
If the Keep confirmed the phone's last change and a later report shows an older `rev` (the Keep was
restored from a copy made before the change), the Keep holds older limits or an older end date than the owner set: the
phone's are sent again at once, numbered above both, and the screen says so.

A change the node didn't answer is tried again when the Keep's page opens, or when the owner chooses "Check the Keep
now"; otherwise at most every 10 minutes. Each message and the report stand alone: one the node refuses or answers
badly doesn't hold back the rest. Only a node that can't be reached stops the rest of that try.

## What the owner sees, and what the Keep holds

My Signet shows who the owner lets host, their limits, and how many rooms and guests they have. It never shows who the
guests are or what is said.

The Keep itself necessarily holds more: each admitted device's key for its room and when that runs out; each host's
key, limits and rooms; encrypted events with their sizes, times and sending device key; and the network address of each
device that connects, with the time. It never holds what is said, the person behind a device, names or contacts. A
device key is made for one room, so it does not link a guest across rooms.

## Left off the first screen

- **Space for files.** The node can't enforce a limit yet, so the owner is not offered one (see `storage` above).
- **Blocked keys.** The node takes 27671, but it checks the device key a guest uses for one room, which no screen
  shows, so an owner can't practically block one guest. Closing the room or stopping the host is the working control.

## Known gaps

- **App only.** The room node answers a browser only from the origins it lists, and lists none by default, so the web
  build can't reach it. Keep sharing is offered in the app only: on the web, Add a Keep refuses a node's link before
  asking for the PIN or sending anything, and a Keep's page says letting someone host needs the app. The sending code
  holds to it too: from the web nothing is sent to a node, even for a Keep paired there by an older build.

- **One box, two entries.** A Keep paired the older way (for invites and games, over relays) and the same box paired
  with its room node are separate entries in My Signet, under different keys.
- **One owner key.** The persona that paired the room node, from whichever app, is the only one that can manage Keep
  sharing. My Signet stops a different persona before anything is sent.
- **Pairing is by pasting the link.** Add a Keep has no scanner.
- **Own personas.** A host can't be one of the account's own personas, including one whose key is held by a remote
  signer, and the account's real-identity key, whether or not it has been activated. A persona added on another
  device is refused once the personas sync has brought it here, with or without its key and even when hidden; until
  then this phone can't tell it apart from anyone else.
