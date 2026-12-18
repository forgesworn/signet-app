# Changelog

Short, user-facing notes for each My Signet release. Zapstore shows the
section for the version being published (`release_notes` in zapstore.yaml).

## 0.37.1

- Home uses the same layout for your personas, your real identity and your dependants. A dependant's card has its own "Enter" button, so a stray tap no longer opens their account
- Pairing an app for a family member, or signing in to a site that pairs through a bunker link, now works through relays that ask My Signet to sign in first. The pairing code can change every five minutes without dropping the connection
- An app reconnecting no longer adds the relay it arrived on to its pairing. An app paired before 0.35.4 that stops answering through a relay like this needs pairing again
- Removing a pairing stops My Signet signing in as that key on its relay straight away
- In builds with Keep sharing enabled, closing a room or stopping hosting now says the room's messages are not kept on people's phones

## 0.37.0

- Home has a persona bar: step between your personas with the arrows or open the list, and use "Hand over" to put the phone into child mode
- Swiping between personas keeps each card's layout, and short screens scroll without switching identity
- Contact key checks now show for the persona you have selected, and "Confirmed in person" reads "Key compared". A Handshake check stays tied to the key it was made with
- Before a Handshake starts you review what you will share, and Contacts has a "Together now?" view to start one
- New contact invites are single-use with a one-day expiry by default, and the invite page says what anyone with the link can see
- When you share a family member's contact into another family list, you choose which public key links them. Shared keys stay unverified
- The MySignet logo and colours now run through onboarding, unlocking, PIN setup, Settings and venue entry, and the first screens and PIN entry fit small phones

## 0.36.1

- On Android, if the scanner won't read a code, close it and tap "Trouble scanning? Show scanner details" (also at the bottom of Settings). It shows how your phone's camera behaved, with no QR code content and nothing about your keys, so you can copy it and send it to us
- My Signet no longer asks Google Play services for an emoji font when it starts

## 0.36.0

- On Android, scanning a QR code opens a new full-screen camera. Tap the code to focus, pinch or use the buttons to zoom, switch to your phone's other lenses (such as 0.5x or 2x) where it has them, and turn on the light
- The scanner says when a code is too close to focus or the room is too dark, and buzzes when it has read a code
- On Home, the Android camera now opens when you tap Scan, not by itself
- If the new camera can't start on your phone, My Signet uses the previous scanner instead
- The browser scanner and the camera used to pair a device now read codes in the background, so the screen stays responsive while they look

## 0.35.4

- My Signet can now pair with sites whose relay asks it to sign in first, which used to fail with "Failed to send connect response". It signs in only as the persona or app endpoint paired through that relay
- Pairings made before this version sign in nowhere until you pair them again. Relays that don't ask carry on as before

## 0.35.3

- In builds with Keep sharing enabled, changing an end date keeps the limits set on your other phone.  A new grant waits for the Keep to confirm the old one has stopped.
- Moving a saved Keep now checks its key at the new address before sending the pairing code.  Keep sharing remains hidden by default.

## 0.35.2

- Fix: if two rule changes reached a child's phone close together, the phone could go back to the older rules after it was locked, and keep them while offline. It now keeps the newest
- Fix: unpairing a child's phone, or deleting My Signet, always removes the rules the phone had saved

## 0.35.1

- Updated the library that makes backup shares. New shares use the same format as before.

## 0.35.0

- Connecting a signer keeps the keys of imported accounts, which your recovery words can't bring back, and lists what will be removed before you confirm
- My Signet says so when its storage can't be opened or setup was interrupted, instead of offering to start again as if nothing was there
- Turning the Bunker off also ends an open signing window and pauses Always on. Always on resumes when you turn the Bunker back on
- Removing My Signet from a phone lists separate bot keys that would be lost, and a copied bot recovery key is cleared from the clipboard after 60 seconds
- Screens that explain recovery words and backup shares say exactly what each can and can't restore, and the backup reminder now shows on Home
- On Android, screenshots are blocked while recovery words, backup shares or a PIN pad are on screen
- A credential backup that can't be opened is never replaced without asking you first
- Changing a published staff list never drops people or delegates already on it, and the last person can be removed
- Professional roles and in-person verification are no longer shown while they are being finished. If you already have a professional role, you can still manage or remove it
- Authorised Roster is no longer shown in Advanced settings for now. A staff list you already published stays published
- A professional's credential about someone is encrypted, so only that person can read it
- The professional pages show the PIN prompt when they need it, and a professional name is published only when you press the button
- A verification is only said to be sent, saved or published when it was
- A PIN lockout shows the time left, the Bunker panel no longer covers the PIN prompt, and approval screens scroll when they are taller than the phone
- Identities with the same name can be told apart in Contacts, and Profile keeps your real name separate from your persona names
- Status, hint and button text is easier to read in light and dark themes
- The sign-in screens now list your picture when it will be shared, say when a site will be able to sign without asking because your Bunker is on, and warn on every sign-in that came from a QR code or link that My Signet can't prove which site sent it
- Requests from apps on your phone show what you are being asked to sign, and "Allow once" always comes first
- An age check names the site, lists your public key as shared, and tells you if the answer could not be sent to another device
- On a child's phone paired to your Heartwood, an app that needs your approval now waits for it. Before, the app could be told no while you were still deciding. The child's phone shows that it is waiting, and lets them cancel
- A child's request that can't be sent straight away is tried again, and your phone keeps listening for requests after it has been asleep or offline
- "Hand this phone to…" after adding a child now turns on child mode, so getting back to your own account needs your PIN
- Fix: personas you hid from a child's phone stay hidden. They could come back after My Signet restarted; check each child's list and hide them again if needed
- Fix: "Allow online play until…" is remembered, and child rules are backed up and shared with your other devices again
- Pairing a child's phone: My Signet says so if the new phone may not have been told it is paired, never shows a code it couldn't save, and stops showing codes once the phone is paired
- The independence ceremony now says plainly what happens to the child's phone and keys for each choice
- When another app on your phone asks My Signet who you are while your Heartwood is still connecting, the screen now says so and shows your personas as soon as they're ready. If the Heartwood can't be reached, it says that and offers Retry. Before, there were no personas to pick and "Allow" was greyed out with no reason
- On a child's phone paired to your phone (not to a Heartwood), another app asking My Signet to sign in is now told why it can't. Before, the approval screen stayed up with "Allow" greyed out

## 0.34.0

- Protected credential backup is available as a preview in Settings → Security & Backup. Save its separate 24 words and the backup relay addresses so you can restore on another device. Once set up, Signet backs up credential changes while unlocked, even when Heartwood is offline.
- After restoring your identity, choose how to restore credentials in Security & Backup. Update your other devices and restore with the protected backup words there. Relays may still hold older encrypted backups.

## 0.33.0

- When your Heartwood refuses this phone (its pairing was removed, or the Heartwood is full), My Signet now says so instead of "Signer unavailable", and no longer searches other relays for it. Pairing screens say why a connection code was refused instead of "Connection failed"
- When your Heartwood no longer recognises this phone, a Pair again button takes a new pairing code and reconnects the same identity, keeping everything on the phone. Messages say "your signer" when it isn't a Heartwood
- Nostr Connect links and QR codes from other apps now open My Signet, and connection requests that ask for permissions My Signet doesn't support are no longer refused

## 0.32.0

- Card backdrops work on your dependants' cards and on the child's own phone. A backdrop you set on a dependant's card is sent to their phone, encrypted on the way, and shows there as "Set by your guardian"; the child can pick their own, which wins. Backdrops are not encrypted on either phone and show while the app is locked
- On a child's phone, their guardian now manages persona names, adding and deleting personas and their public Nostr profile; publishing a profile is done from the guardian's phone
- Fix: saving your name on the Profile page now saves it
- A backdrop set on a dependant's card before their phone was paired, or before this update, is now sent to their phone once it is paired (when picture uploads are on). After unpairing and pairing again, it is sent again
- Removing a dependant or one of their personas now deletes their uploaded pictures from the picture server. Unpairing a child's phone deletes the backdrop sent to it; the cards on your phone keep theirs. Handing a dependant over to independence deletes nothing, since their phone still uses them
- Renaming a dependant's real identity now shows on their phone
- Fix: changes to a dependant made at the same moment, for example a backdrop and a sync from your other phone, no longer undo each other
- Fix: a picture still uploading when the app locks is no longer left on the server; it is deleted the next time you unlock. Profile pictures now get the same protection as backdrops, and the newest change always wins
- Deleting one of your personas now deletes its private picture from the picture server (a published Nostr profile picture follows its own rules; its backdrop never left your phone)
- Hiding a persona from a child's phone, or removing it from the phone, deletes the backdrop sent for it; the card on your phone keeps it, and it is sent again when you put the persona back
- A child's phone paired to your phone (not to a Heartwood) now shows that it was unpaired when you revoke it, with a button to pair again. Removing the dependant does the same. If your phone is offline at the time, the revoke or removal still goes ahead and the child's phone is not told
- Fix: if a newer picture fails to upload, the one you picked just before it is now saved instead of being dropped

## 0.31.0

- Keeps: a Keep owner can share an invite link for any game the Keep hosts, and opening the link goes straight to the invite screen with the game and person filled in. My Signet asks before a link opens a Keep, so another app can't make your phone contact a Keep's relays. In child mode an invite link is dropped
- Android apps that sign through My Signet can now be approved for more than one persona, and each approval can be forgotten on its own in Where you're known
- NIP-05 Check now always fetches your site's current nostr.json, so after you fix the address on your website the Check shows the new answer straight away instead of the old one for up to a couple of days

## 0.30.0

- Child mode is locked down: while the phone is handed over, only the child's own screens open and their cards are read only. Your identities, apps, Bunker tab, notifications, backups and settings stay out of reach until you exit with your PIN, and requests that could answer as you are refused, including straight after a restart
- Contacts the child adds or changes in child mode, or carries over from the older contacts list on their own phone, count as the child's own, so their contact limits apply
- Bunker: each pending request shows when it was asked, by which app and site, and who it signs as, with more behind a down-arrow. A request older than five minutes can be cleared without refusing the app
- New contact can look someone up by their NIP-05 address or domain and fill in their key and name
- Shamir backup now asks for your PIN or fingerprint before it shows the shares
- Sign in with Signet: a child whose keys are on your Heartwood can sign in with their own persona, and signing in as a child from another device no longer leaves the site a lasting connection. "Straight to my Heartwood" shows greyed out with the reason when it isn't available yet
- Fixes: connecting an app across a phone lock, Done after pairing a child's phone, the Heartwood "press its button" hint, and companion apps no longer offering your real identity before you have set it up

## 0.29.0

- Imported accounts: select up to 100 accounts for one encrypted collection, check the saved file and restore selected accounts with your Signet recovery words. Both the file and the words are needed. Wildbloom can store the existing encrypted file across a 2-of-4 pool without another password; keep its private receipt separately. Direct Bothy Keep upload remains pending. Keep separate key backups during this preview.

## 0.28.0

- Imported accounts: preview an encrypted backup file that restores the same account with your Signet recovery words. Download and check the saved file in Manage identity, or check and confirm a restore in Identities. Keep the account's separate backup while this feature is in preview.

## 0.27.0
- Always on: closing My Signet only warns you when something needs it (an app that signs through it, or your children), and names them. Otherwise it closes quietly
- Where you're known: "Approved on" is replaced by "Signed by" and "Needs My Signet", so you can see which apps keep working with My Signet closed
- Sign in with Signet: when the identity's key is on your Heartwood, the site now signs straight on your Heartwood by default, so My Signet doesn't have to stay open. You can still choose the other option on the approval screen
- Heartwood: when your Heartwood stops listening on the relays My Signet paired on (for example after you reorder relays in Sapwood), My Signet finds it on your other relays and reconnects by itself, instead of staying "Signer unavailable"

## 0.26.0
- Personas: "Add a key from my Heartwood" adds a key that lives on your Heartwood, such as an old nsec imported there, as a persona. My Signet signs as it through the Heartwood and never holds the key
- Nostr Connect: when you approve an app you can choose "Straight to my Heartwood". The Heartwood that holds the persona takes the app over and signs for it directly, so My Signet can be closed
- That is the default for apps that ask only for everyday signing. For an app that could change your profile, delete posts or pair other devices, the phone stays the default, and choosing the Heartwood shows what it would sign without a press
- Where you're known: an app handed to your Heartwood shows "By your Heartwood, without asking this phone". Disconnect removes it from the Heartwood, and if this phone can't reach that Heartwood, "Forget on this phone" clears it here
- Advanced settings takes operator keys for other Heartwoods, so an app can be handed to a persona on any of them

## 0.25.4
- Getting started: "Connect a remote signer" now opens the camera so you can scan the bunker QR from your phone or Heartwood. Pasting the connection still works
- Android: the back gesture now steps back through the first-run screens (restoring, connecting a signer, pairing with a guardian's phone, choosing a PIN) instead of doing nothing

## 0.25.3
- Sign-in: approving a QR sign-in with another persona now reconnects apps that remember an earlier persona, instead of leaving them without a signing connection

## 0.25.2
- Android: completed signing requests clear from other open approval screens and when returning to the app

## 0.25.1
- Settings: "Delete MySignet" is now "Remove MySignet from this phone". It clears this phone only and publishes nothing to Nostr unless you tick "Also take it down on Nostr" (shown only when you have a public profile or a connected app to take down)
- Before removing, the card lists anything that exists only on this phone and asks you to confirm you've saved it, and lists what you can bring back afterwards, such as your Heartwood pairing

## 0.25.0
- Family: an edit to a dependant made on this phone is no longer undone by an older copy arriving from another device
- Identity cards: the site tiles are now a record of where each identity is known, not shortcuts. Chips fill the space available (two per row, "+N" for the rest), each with one small badge: signs automatically, approved on your Heartwood, another device, shared handle or picture, pinned, not used in 3 months
- New "Where you're known" column on each card (swipe past Contacts): every site and app that identity has signed in to or paired with, grouped Pinned / Recent / Not used in 3 months, with the full story when you tap a row — which identity, how it arrived (an app on this phone, this phone's browser, another device, Nostr Connect), whether your Heartwood approved it, what was shared, first and last use
- Row actions say what they do: Pin, Open (only for an app on this phone or a browser sign-in), Forget (removes it from this phone; the site still has your account), Disconnect, Stop signing automatically
- Nostr Connect: when an app connects you can now choose "Ask me each time it signs"; encrypting and decrypting stay automatic either way
- Apps on this phone show their own icon and name
- A site you sign in to as two different personas now appears on both cards instead of the second overwriting the first
- Settings: "Connected Sites" is replaced by "Where you're known" (opens the column) and "Connected apps" (Nostr Connect clients and apps on this phone)
- Delete all data now also clears the permissions given to apps on this phone
- Apps that ask My Signet to encrypt or decrypt (NIP-44 or NIP-04) now get an approval prompt instead of a refusal. "Allow always" remembers the app
- Android: other apps on the phone can decrypt older NIP-04 direct messages through My Signet
- An imported nsec now has its own 31 recovery words in Security, Backup Words, and an imported persona shows its words on its Advanced page
- An app you paired as one persona can no longer ask another of your personas to sign
- Publishing a persona's profile for the first time from this phone asks first if the profile was changed in another app, so you can keep that version
- A dependant's autonomy stage no longer reverts a second after you change it
- A change to a dependant on one device is no longer undone by an older copy from another device
- After you change a backup key, its row shows the new key version straight away
- Edits made on two devices close together are no longer left out of the backup


## 0.24.2
- Identity cards: while the app is locked, the card shows "Unlock to see where this identity is known" instead of an empty space where your sites go
- Connected Sites: "Revoke" is now "Forget", and says that it only removes the site from this phone. The site still has your account
- Locking while changes are still saving no longer locks the app again if you unlock it before the save finishes

## 0.24.1
- Identity cards: “MY IDENTITY – MY SOVEREIGNTY – MY COMMUNITY” now runs across the top of the card
- Android: the Bunker lets the phone sleep when signing has stopped. Waiting-request alerts use periodic network checks instead of keeping the CPU awake
- Contact picture crop: scrolling to zoom works from the moment the photo appears, instead of moving the page

## 0.24.0
- Identity cards: a larger photo, three action tiles (Scan, Handshake, My QR) and quick links to your sites and contacts replace the tier, Signet IQ and vouch counts
- Card backdrops: give each persona its own wallpaper from the image button on its card or the Card backdrop row in its settings column. Photos are resized before they are stored, and the card keeps one readable plate behind the name. A backdrop stays on this device, is not encrypted, and shows while the app is locked
- Tap the role label on a card (PERSONA 1/3) to switch between your identities from a list
- New installs start in the dark theme, so Home and the other pages no longer flip colour. Existing installs keep their current theme, and System, Light and Dark are all in Settings, Appearance
- Settings: Security & Backup now opens on your lock and backup, and the Bunker and camera settings have their own Bunker & Scanning page. The Bunker tab's sheet turns the Bunker on directly
- Pictures are named by who sees them: "Picture shown to you", "Picture shown on Nostr" and "Verification photo"
- Contacts: one New contact button, with the import, picture refresh and recognise-a-key actions behind More, and a line explaining Kin, Kith and Ken
- The QR card fits short phones without cutting off its footer
- Android 11 and older: the app no longer closes when the home screen loads or when Bluetooth or NFC is switched
- Android 7: turning on the always-on Bunker no longer closes the app
- Private backup problems also show at the top of Settings, so a backup that has stopped working is not missed
- Paired children keep their camera settings, on a Scanning row in Settings
- Handshake calibration has moved to Advanced settings
- The public QR card no longer shows the tier line
- The blur names setting also covers the identity switcher, the site links and the card backdrop
- Sign-in sites and the contact count show on a card only while the app is unlocked
- Removing a persona or dependant also removes its card backdrop
- On the web, the welcome screen and Settings now point to the Android app

## 0.23.0
- Faster, more reliable QR scanning: codes are decoded off the main thread, only inside the framing box, and the code nearest the centre wins when several are in view
- The scan card on the home screen fills with the camera and starts on its own once the card settles, with Pause, a scanning line and "Paste a link" on top
- The camera switches off after a quiet spell with nothing found; tap anywhere on it to wake it. Turn auto-start off or choose the idle time in Settings, Security, Camera
- Handshake and "Choose from photos" use the same decoder, so photos of small codes read more reliably
- My Keep: claim a Keep, invite guests with passes, choose which personas own it and let returning players back in. Switch it on in Advanced settings

## 0.22.1
- Professional setup uses your enabled publishing relays in signet.json, and asks you to enable one if none is available
- Badge embeds work without a hosted image service: copy an inline SVG snapshot linked to your Nostr identity, with a reminder to request a fresh proof for verification
- App descriptions distinguish local and connected signers, public metadata and optional encrypted backups

## 0.22.0
- Set up a Heartwood with one five-second hold after comparing all five check words. Choose Everyday or Extra careful signing, review the current choice in Settings, and narrow or withdraw access there. Requires firmware v0.18.0-beta.29 or newer; older firmware keeps the separate pairing steps
- Private backups read from the relays they are written to, so a dead read-only relay no longer stalls them. If a write relay is unreachable, the backup banner offers to turn it off when another checked copy remains safe
- Default relays are now primal, damus and ditto

## 0.21.5
- Remote signing works again: the signer moves from nos.lol, which stopped answering around 19 October, to relay.primal.net. Installs on the old default move automatically, and synced settings carry the new relay to your other devices
- Apps and devices paired only over nos.lol need pairing again

## 0.21.4
- Signing in to a site by scanning its QR code with My Signet's own scanner now works for sites that ask for their app name, instead of the site refusing it with an app mismatch

## 0.21.3
- Signing up from a sign-in link or a pairing request now starts with a persona, keeping your real identity dormant, the same as Create my Signet
- Connecting a Heartwood during sign-up asks the device for your identity keys and saves nothing if the button press is missed, denied or the device is unreachable; Try again reuses the same connection
- Pairing a Heartwood waits for the on-device confirmation card instead of reporting the device as unreachable after 10 seconds
- Apps that send their name and address in the newer NIP-46 position are recognised when they pair, instead of showing as "App"

## 0.21.2
- Apps you sign in to over a temporary pairing relay are told to keep the relay My Signet stays on, so they can still reach you after a restart instead of asking you to sign in again

## 0.21.1
- Relay-mode sign-in uses up to three relays named by the app (repeated `relay=`, primary first), so one relay the phone cannot reach no longer fails the sign-in
- The home-screen scanner opens My Signet web links carrying NostrConnect invitations instead of silently ignoring them

## 0.21.0
- Trotters removed from default and saved app relay settings; sync uses the full remaining pool, writes return on the first acknowledgement, and primary connections fail over after outages
- Apps can request an exact online-play statement alongside sign-in, with a sign-in-only choice and no need to enable Bunker
- At full autonomy, guardians can explicitly delegate online-play approval or remember an app permission until its displayed expiry; app blocks and schedules still apply
- Explicit NIP-46 method and event-kind permissions are displayed and enforced; scoped deletion requests require individual approval
- App-permission links open from completed sign-in screens, survive an existing unlock, and can be reopened after cancelling the PIN prompt
- Identity cards fit shorter screens without internal scrolling; swiping up and down changes personas again
- More consistent card sizes, spacing and form alignment throughout the app; smoother screen changes keep the incoming card ready instead of rebuilding it
- Portrait orientation on phones and tablets, with a turn-upright screen that preserves your place when the browser cannot lock orientation
- Persona contact cards have a clearer layout, trust-tier counts, contact previews and better empty and locked states
- PIN and biometric prompts now explain the action, including dependant pairing, recovery words, bot permissions and professional credentials
- Independence handover moves a dependant's contacts and persona names to new recovery words, verifies restore before removing the family copy, and lets the guardian keep a read-only encrypted contact archive or delete it
- Review contact trust and blocks during handover; old contact proofs need fresh checks, and apps and credentials must be set up again

## 0.20.0
- Pair a child's phone by tapping the two phones together (NFC) or over Bluetooth, with the QR code kept as a fallback
- A "Before you pair" checklist on the Phone & Pairing card shows what's ready and what isn't
- Pairing recovers if the Heartwood's reply is missed, and now says whether the Heartwood is unreachable or the wrong identity
- Creating a persona or dependant in Heartwood mode now tells you when the Heartwood can't be reached, instead of failing quietly

## 0.19.0
- Signet Handshake: meet someone in person and swap contacts by tap (NFC), Bluetooth with no internet, or the Jigsaw, where two phones side by side show matching lines. You confirm "Is this them?" before anything is saved, and you can ask the other screen to hide you until tapped
- Contact pictures: crop your own picture to a square, see theirs as a badge on yours, and keep an encrypted backup of your own contact pictures that restores with your words
- Your name and photo can go in contact requests and acceptances
- Old pictures, banners and photos are deleted from your picture server when you remove or replace them; uploads no longer carry your identity key
- Sign-in fixes: the app name you were asked for is bound into the response, relay health and delivery failures are shown, and redirect sign-ins verify again for the sites that use them
- Importing an existing Nostr account is easier to see and confirm on desktop
- Much lower battery use when the app is left running in the background

## 0.18.2
- Approve from my phone: in Advanced settings, under your Heartwood operator key, choose which of your own apps can have their button requests approved from this phone when you are away from your Heartwood. Off for every app until you turn it on, and only offered once this phone can see and answer those requests
- Scan or paste someone's npub on a persona card to add them to that persona's contacts; their contact opens so you can name or confirm them
- The paste box and scan errors on the camera card are now easy to read

## 0.18.1
- Requests your Heartwood holds for your phone from your own apps now say so: "An app wants to sign as <name>", listed under Waiting for approval, instead of being shown as a family sign-in

## 0.18.0
- Confirm it's them: mark a contact's key as confirmed from their page; the list shows who's confirmed, with a "Not confirmed" filter
- Contacts without a name show a short npub instead of a code
- Vault sync is quicker and more reliable, with fewer device prompts
- Your card shows your public profile picture when you haven't set one in the app
- Follow lists with more than 100 people now load in full
