# Professional roles and verification: in the pipeline

My Signet contains working groundwork for professionals to vouch for people: a
school confirming a parent, a GP practice confirming a patient, a solicitor
confirming a client, or any of them checking identity and age in person. It is
not offered in the app yet. This page says what is there, why it is held back
and what it needs.

## Why it is held back

A statement like this is only worth as much as the person making it. Someone has
to be able to check that "a solicitor" really is one, so the chain needs an
anchor people already trust, and enough organisations taking part to be useful.
That is slow to start and is not the current priority.

## How a professional is anchored

The idea is close to NIP-05, where a domain vouches for a Nostr key, with a
public register added:

1. The organisation is looked up in its regulator's register: GIAS for schools,
   CQC for GP practices, the SRA for solicitors' firms.
2. The organisation publishes `/.well-known/signet.json` on the website that the
   register lists, naming the key of the person in charge.
3. That person signs a role anchor and the list of staff.
4. A credential counts only if its signer is on the list and every step checks out.

No register has to adopt anything new, and a claim cannot be made by someone who
does not control the organisation's website.

## Where the code is

| Part | Location |
|---|---|
| Register lookups, website file, staff list, chain checks | `src/lib/professional/` |
| Setting up an organisation | `src/pages/ProOnboarding.tsx`, `src/pages/ProDashboard.tsx` |
| Issuing credentials | `src/pages/ProAttest.tsx`, `src/pages/SelfCertIssue.tsx` |
| In-person verification | `src/pages/GetVerified.tsx`, `src/pages/VerifySomeone.tsx` |
| Answering an age check | `src/pages/ApproveVerification.tsx` |
| A public staff list for other apps to check | `src/pages/Roster.tsx` |
| The switch that hides it | `src/lib/planned-features.ts` |

To see the screens: `VITE_SHOW_PROFESSIONAL=true npm run dev`. Use test
identities: some steps publish to relays.

## Rules for finishing it

- A statement about a person is private. It is sent only to them, encrypted
  (NIP-59), and they choose who sees it. See
  `src/lib/professional/deliver-credential.ts`.
- What has to be public for checks to work (the organisation's anchor and its
  staff keys) must be as little as possible, and clearly labelled as public.

## What is missing

- Receiving a credential on the other person's phone, and showing it to someone.
- The in-person journey from start to finish, including age proofs that websites
  can check (with `signet-protocol` and `signet-verify`).
- An arrangement for SRA lookups, which need an API key or a mirror.
- A way to share a staff list with the apps that check it without publishing names.
- The first organisations.

If this fits something you are building, open an issue.
