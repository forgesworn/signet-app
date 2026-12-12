/**
 * User-facing copy for the child-direct Heartwood pairing (spec §4, §9.4).
 * British English. Every string the guardian or child sees for this feature
 * lives here, not inline in pages or hooks.
 */

import { AUTONOMY_STAGE_INFO } from './autonomy-labels';
import { withArticle } from './nip46-server';

/** The label on the new phone's welcome button; the guardian's QR text names the same one. */
export const PAIR_WITH_GUARDIAN_LABEL = "Pair with my guardian's phone";

export const CHILD_DEVICE_COPY = {
  title: (name: string) => `Pair ${name}'s phone`,
  checking: 'Checking your Heartwood…',
  blocked: {
    'no-operator-key': {
      heading: 'Your operator key is needed',
      body: 'To pair a phone straight to your Heartwood, this phone needs your Heartwood operator key. Import it from Sapwood first.',
      action: 'Import operator key',
    },
    'device-unsupported': {
      heading: 'Your Heartwood needs an update',
      body: 'Your Heartwood firmware cannot pair a phone this way yet. Update it in Sapwood, then come back here.',
    },
    'slots-full': {
      heading: 'Your Heartwood is full',
      body: 'Every client slot on your Heartwood is in use. Remove one in Sapwood, then try again. In use:',
    },
    'no-persona': {
      heading: 'No persona to pair',
      body: (name: string) => `${name} has no active persona for this phone to sign as. Add or switch to a persona first.`,
    },
    offline: {
      heading: 'Cannot reach your Heartwood',
      body: 'Your Heartwood did not answer. Check it is switched on and online, then try again.',
    },
  },
  offerIntro: (name: string) =>
    `Open My Signet on ${name}'s phone, choose “${PAIR_WITH_GUARDIAN_LABEL}”, and scan this code.`,
  offerExpires: (mmss: string) => `This code expires in ${mmss}`,
  offerNoSecret: 'The code holds no key. It works once, for ten minutes.',
  confirmHeading: 'Check the words match',
  confirmBody: (name: string) =>
    `${name}'s phone is showing four words. Only carry on if they are exactly the same as these.`,
  confirmMatch: 'They match',
  confirmNoMatch: "They don't match",
  minting: 'Setting up the Heartwood slot…',
  pairedHeading: 'Paired',
  pairedBody: (name: string) =>
    `${name}'s phone now signs through your Heartwood. Stay by the Heartwood: it asks for one press for each identity below, so they all work away from home.`,
  pairedOldSlotWarning: 'The previous phone could not be removed from your Heartwood. Remove it in Sapwood.',
  pairedNotConfirmedWarning: "The new phone may not have been told it is paired. If it doesn't finish, pair it again.",
  abortedMismatch: 'Pairing stopped. The words did not match, so nothing was set up. The code has been cancelled — start again with a new one.',
  abortedTwoRequests: 'Pairing stopped. Two different phones answered this code, so nothing was set up. The code has been cancelled — start again with a new one.',
  expired: 'This code has expired. Nothing was set up.',
  newCode: 'New code',
  cancel: 'Cancel',
  done: 'Done',
  back: 'Back',
  unpair: 'Unpair this phone',
  unpairConfirm: (name: string) =>
    `Unpairing removes ${name}'s phone from your Heartwood at once. It will stop signing until you pair it again.`,
  unpairNow: 'Unpair now',
  unpairing: 'Unpairing…',
  unpaired: (name: string) => `${name}'s phone is no longer paired.`,
  pairedAlready: (name: string) => `${name}'s phone is paired to your Heartwood.`,
  pairAgain: 'Pair a different phone',
  /** Tap-first pairing on the guardian's phone (design 2026-10-12, section 6). */
  tap: {
    holdHeading: (name: string) => `Hold ${name}'s phone against this one`,
    holdBody: 'Keep both screens on and touch the phones back to back.',
    qrInstead: 'Show a QR code instead',
    linking: 'Phone found. Connecting…',
    linked: (name: string) => `Connected. Waiting for ${name}'s phone…`,
    lost: (name: string) => `The connection to ${name}'s phone dropped. Show a QR code instead, or start again.`,
    nfcOff: 'NFC is off on this phone, so it cannot pair by tap.',
    openNfc: 'Open NFC settings',
    checkAgain: 'Check again',
    secondPhone: (name: string) => `Another phone touched this one. Only ${name}'s phone can pair — start again if that was the wrong phone.`,
    wrongScreen: (name: string) => `That phone is on the Handshake screen. On ${name}'s phone choose “${PAIR_WITH_GUARDIAN_LABEL}”.`,
    confirmHeading: (name: string) => `Pair ${name}'s phone — the phone you just tapped?`,
    confirmBody: 'Only carry on if you touched the phones together yourself.',
    confirmPair: 'Pair',
    /** Why a QR code is shown when the tap could not be used. */
    qrBecause: {
      unsupported: 'This phone cannot pair by tap, so here is a QR code instead.',
      denied: 'Bluetooth is not allowed for My Signet, so here is a QR code instead.',
      off: 'Bluetooth is off, so here is a QR code instead.',
      failed: 'Pairing by tap is not working right now, so here is a QR code instead.',
    } as Record<string, string>,
  },
  errors: {
    mint: 'Your Heartwood could not set up the slot. Nothing was paired — try again.',
    mintUnconfirmed: 'Your Heartwood may have set up a slot we could not check. Open Sapwood and remove any "signet:child-device" slot you do not recognise.',
    verify: 'The Heartwood slot did not match what was asked for, so it was removed. Try again.',
    save: 'The slot was set up but could not be saved on this phone, so it was removed. Try again.',
    badRelay: 'A relay address is not valid. Check your relay settings.',
    unpair: 'Could not reach your Heartwood to unpair. Try again.',
    noDependant: 'Dependant not found.',
    stale: 'That pairing request is too old to use, so nothing was set up. Start again with a new code.',
    clientReused: 'That phone offered a connection your Heartwood already knows, so nothing was set up. Start again — the phone will use a new one.',
    generic: 'Something went wrong. Try again.',
  },
} as const;

/** A child's phone paired to the guardian's phone, asked by another app on it to sign: it has no key and no signer. */
export const CANNOT_SIGN_COPY = {
  heading: "This phone can't sign in to other apps",
  body: (app: string) => `${app} asked My Signet to sign in. This phone is paired to your guardian's phone and holds no key of its own. It needs to be paired to your family's Heartwood first.`,
  close: 'Close',
} as const;

/** Child-phone side of the child-direct pairing (spec §4 steps 2, 5, 6). */
export const CHILD_SIDE_COPY = {
  pasteHint: 'It starts with bunker:// or signet-child:.',
  confirmHeading: "You're about to pair as",
  confirmGuardian: (guardian: string) => `Your guardian: ${guardian}`,
  confirmBody: "This phone will sign through your family's Heartwood. Your guardian decides what it can do.",
  confirmGo: "That's me",
  pairing: 'Contacting your guardian…',
  checkHeading: 'Check these words match your guardian\'s phone',
  checkBody: 'Your guardian will see four words. Tell them yours. They only carry on if every word is the same.',
  waiting: 'Waiting for your guardian…',
  cancel: 'Cancel',
  /** A28: a failed run never retries the same code. */
  scanNew: 'Scan a new code',
  /** Tap-first pairing on the new phone (design 2026-10-12, section 6). */
  tap: {
    checking: 'Checking this phone…',
    hold: "Hold your phone against your guardian's",
    holdBody: "Your guardian opens Pair a device on their phone. Keep both screens on and touch the phones back to back.",
    permissionReason: 'Android will ask to allow “Nearby devices”, so the two phones can talk directly.',
    scanInstead: 'Scan a code instead',
    waitingConfirm: 'Waiting for your guardian to confirm on their phone',
    wrongScreen: 'That phone is on the Handshake screen. Ask your guardian to open Pair a device.',
    secondPhone: 'Another phone touched this one. Start again if that was the wrong phone.',
    /** Why tapping is not offered; the scan and paste buttons stay. */
    unavailable: {
      unsupported: 'This phone cannot pair by tap, so scan or paste a code instead.',
      denied: 'Nearby devices is not allowed for My Signet, so scan or paste a code instead.',
      off: 'NFC or Bluetooth is off on this phone, so scan or paste a code instead.',
      failed: 'Pairing by tap is not working right now, so scan or paste a code instead.',
    } as Record<string, string>,
  },
  errors: {
    timeout: "Your guardian's phone did not answer in time. Nothing was set up — ask them for a new code.",
    publish: 'Could not reach the relay. Check your internet connection and try again.',
    signer: 'Your Heartwood did not connect as the right identity, so nothing was set up. Ask your guardian for a new code.',
    deviceUnreachable: "Your Heartwood didn't answer this phone. Check it's on and online, then ask your guardian for a new code.",
    refused: {
      'check-mismatch': 'Your guardian said the words did not match, so nothing was set up. Ask them for a new code.',
      'two-requests': 'Another phone also answered this code, so nothing was set up. Ask your guardian for a new code.',
      'mint-failed': 'Your Heartwood could not set up a slot for this phone. Ask your guardian to try again.',
      'verify-failed': 'Your Heartwood slot did not check out, so it was removed. Ask your guardian to try again.',
      'save-failed': "Your guardian's phone could not save the pairing. Ask them to try again.",
      stale: 'Your guardian answered too late for this request, so nothing was set up. Ask them for a new code.',
      'client-reused': 'Your guardian\'s phone saw a connection it had used before, so nothing was set up. Try again — this phone will use a new one.',
      other: 'Your guardian stopped the pairing. Ask them for a new code.',
    } as Record<string, string>,
    wrongAccount: 'This code is for a different account. Ask your guardian to generate a new code for you specifically.',
    invalid: "That doesn't look like a valid pairing code. Check you have the whole thing.",
    expired: 'This code has expired. Ask your guardian for a new one.',
    generic: 'Pairing did not finish. Nothing was set up — try again.',
  },
  /** §9.4: the guardian unpaired this phone (notice or the Heartwood refusing it). */
  unpaired: 'Your guardian has unpaired this phone',
  unpairedBody: "This phone can't sign in until it's paired again.",
  pairAgain: 'Pair again',
  /** The card on a phone paired straight to the Heartwood while its connection is not up. */
  connectingHeartwood: 'Connecting to your family Heartwood…',
  /** A45: the local app-connection keys will not decrypt; nothing was replaced. */
  transportKeysUnreadable: 'Your app connections could not be read on this phone, so apps cannot connect right now. Lock and unlock to try again.',
  /** A41: `?action=add-dependant` on a child's phone. */
  addDependantRefused: "This phone belongs to a child's account, so it cannot add someone to a family. Ask your guardian to do it on their phone.",
  /** A42: guardian-managed acts refused on a child's phone. */
  guardianManages: 'Your guardian looks after this for you, on their phone.',
  /** A child's phone never publishes, retracts or edits a persona's public Nostr profile. */
  publicProfileGuardianOnly: 'Only your guardian can publish a public profile, from their phone.',
  /** A child's phone never renames a persona, or adds one. */
  namesGuardianManaged: "Your guardian manages your personas' names.",
  /** A40: nostrconnect:// on a direct child. */
  connectNotServed: 'This identity cannot connect apps on this phone right now. Check your Heartwood is connected, then try again.',
} as const;

/** Guardian side of a child's fresh request (spec §7). */
export const CHILD_ASK_COPY = {
  eyebrow: 'Asking you',
  heading: (child: string, what: string) => `${child} wants to sign ${withArticle(what)}`,
  headingCrypto: (child: string) => `${child} wants to read or send a private message`,
  as: (persona: string) => `As ${persona}`,
  on: (target: string) => `On ${target}`,
  /** A36: the child-supplied name, shown only under the re-derived target. */
  labelNote: (label: string) => `Their phone calls it “${label}”`,
  hidden: (n: number) => `Part of this request is hidden (${n} characters)`,
  hiddenTags: 'Some of this request’s details are hidden',
  allowOnce: 'Allow once',
  /** A36: names the scope, the re-derived target and the persona — "Always allow sign-in to school.org for Sky". */
  allowAlways: (scopePhrase: string, target: string, persona: string) => `Always allow ${scopePhrase} ${target} for ${persona}`,
  /** Why "Always allow" is missing: the child is on "Asks every time", where every request is asked for. */
  alwaysHiddenAsksEveryTime: (child: string) => `${child} is on “${AUTONOMY_STAGE_INFO['full-control'].label}”. To offer “Always allow”, choose “${AUTONOMY_STAGE_INFO['request-approve'].label}” in ${child}’s Autonomy Level.`,
  scopePhrase: {
    'sign-in': 'sign-in to',
    'venue-entry': 'venue entry at',
    'post-public': 'public posts on',
    'dm-private': 'private messages with',
    'upload-photo': 'photo uploads to',
    'react-zap-reply': 'reactions and replies on',
    'pair-device': 'device pairing with',
    'mutate-identity': 'profile changes on',
    'app-permission': 'app permissions from',
  } as Record<string, string>,
  kindPhrase: (kind: number) => `kind ${kind} requests on`,
  /**
   * An app's request to let a child play online (spec §5). Every sentence is
   * My Signet's; the app's name and reason only fill the gaps, and the reason
   * is always shown as the app's own words. The card never says more about
   * who is asking than the app's claimed origin.
   */
  appPermission: {
    heading: (app: string, child: string) => `${app} asks: let ${child} play online with other players`,
    /** M7: the label over the app's own reason, which is shown in its own frame. */
    appSaysLabel: 'The app says:',
    allowsTitle: 'What this allows',
    /**
     * M8: `persona` is the identity the statement binds — who the other
     * players will know. When it carries the child's own name (or none),
     * the child's name is used throughout, as before.
     */
    allows: {
      'online-play': (app: string, child: string, persona: string, until: string) => {
        const who = persona && persona.toLowerCase() !== child.toLowerCase() ? persona : child;
        return `Until ${until}, ${app} on ${child}’s phone can prove to the other players in a game that it is ${who}, so they will know ${who} plays ${app}. It cannot post, message anyone or act as ${who} anywhere else. My Signet cannot control what the app does with this proof; ${app} says it shows it only to players in a game with ${who}.`;
      },
    } as Record<string, (app: string, child: string, persona: string, until: string) => string>,
    from: (host: string) => `From ${host}`,
    details: 'Details',
    appId: 'App id',
    installKey: 'Install key',
    validUntil: 'Valid until',
    allow: 'Allow',
  },
  /**
   * Part B: a direct-paired child's own Sign in with Signet, in relay mode
   * (a marked sign-in ask). One plain card for the sign-in; the answer's
   * encrypt and seal ride on it. The site's name is the site's own claim and
   * fills only its slot; "From" is the origin re-derived from the signed event.
   */
  signIn: {
    heading: (child: string, site: string) => `${child} wants to sign in to ${site}`,
    from: (host: string) => `From ${host}`,
    sharesHandle: (child: string, shares: boolean) => `Shares ${child}’s handle: ${shares ? 'yes' : 'no'}`,
  },
  appMySignet: 'My Signet',
  appHex: (short: string) => `app ${short}`,
  anywhere: 'anywhere',
  /** A34: the answer is chosen but has not reached the child's phone. */
  unsentNote: (choice: string) => `You chose “${choice}”, but it has not reached their phone yet.`,
  sendAgain: (choice: string) => `Send again: ${choice}`,
  choiceName: { once: 'Allow once', always: 'Always allow', deny: 'Deny' } as Record<string, string>,
  /** A37 */
  later: 'Later',
  moreWaiting: (n: number) => (n === 1 ? '1 more waiting' : `${n} more waiting`),
  deny: 'Deny',
  alwaysDeny: 'Always deny this',
  sending: 'Sending…',
  sent: {
    once: 'Allowed once',
    always: 'Allowed from now on',
    deny: 'Denied',
  },
  reasons: {
    'device-unreachable': 'Your Heartwood could not be reached, so the request was denied. Check it is on and online.',
    'ceiling-full': 'Your Heartwood cannot hold another kind of request for this phone, so it was denied. Remove an older rule first.',
    paused: 'This phone is paused, so the request was denied.',
    expired: 'This request had already run out of time.',
    'publish-failed': 'Your answer has not reached their phone yet. Send it again.',
    'save-failed': 'Could not save your answer on this phone, so nothing was sent. Try again.',
    'always-unavailable': 'At this stage every request is asked for, so “Always” is not offered.',
    'always-app-permission': 'App permissions are asked for every time.',
    'already-decided': 'This request has already been answered.',
    'not-found': 'This request is no longer waiting.',
    locked: 'Unlock to answer.',
  } as Record<string, string>,
  notificationTitle: (child: string) => `${child} needs an approval`,
} as const;

/** The child's phone while its gate waits on the guardian (spec §7, §8). */
export const CHILD_WAITING_COPY = {
  title: 'Asking your guardian…',
  appHeading: (app: string) => `${app} needs your guardian to say yes`,
  stayHere: 'Keep My Signet open until they answer. If you leave, you may need to ask again.',
  body: 'Your guardian gets this request on their phone. This page waits for their answer.',
  longTitle: 'Still waiting for your guardian…',
  longBody: 'They may not have seen it yet. The request stays open for 10 minutes.',
} as const;

/** Guardian's merged activity timeline for a child's own phone (spec §9.2, §9.3). */
export const CHILD_ACTIVITY_COPY = {
  outcome: {
    signed: 'Signed',
    approved: 'Allowed by you',
    denied: 'Denied',
    asked: 'Asked you',
    blocked: 'Blocked',
    expired: 'Not answered in time',
    unanswered: "Didn't complete (Heartwood didn't answer in time)",
    failed: "Didn't complete (Heartwood couldn't be reached)",
  } as Record<string, string>,
  as: (persona: string) => `As ${persona}`,
  onHeartwood: 'On the Heartwood',
  crypto: 'Read or sent a private message',
  mismatch: (name: string) => `Signed on the Heartwood but not reported by ${name}'s phone`,
  /** A48: a Heartwood record the guardian's own phone made, acting as the child. */
  signedByYou: 'Signed by you',
  empty: (name: string) => `What ${name}'s phone signs, and what it asks you, will appear here.`,
} as const;

/** Permissions page for a child's own phone (spec §9.3, §9.4). Guardian manages; the child sees it read-only. */
export const CHILD_PERMISSIONS_COPY = {
  title: (name: string) => `${name}'s permissions`,
  titleChild: 'What your guardian allows',
  entry: 'Permissions',
  entryBody: (name: string) => `What ${name}'s phone may sign, the apps on it, and how to stop them.`,
  childEntryBody: 'See what your guardian allows this phone to do.',
  childEntryButton: 'See permissions',
  pairedStatus: (name: string) => `${name}'s phone is paired to your Heartwood.`,
  notPaired: (name: string) => `${name}'s phone is not paired.`,
  unpairedChild: 'Your guardian has unpaired this phone.',
  noRulesYet: 'Waiting for your guardian’s rules. Until they arrive, everything is asked for.',
  stage: 'Stage',
  /** The same five names the guardian picks from (autonomy-labels.ts), so the two never drift. */
  stageName: Object.fromEntries(
    Object.entries(AUTONOMY_STAGE_INFO).map(([stage, info]) => [stage, info.label]),
  ) as Record<string, string>,
  changeStage: 'Change stage',
  rulesHeading: 'Rules',
  allPersonas: (name: string) => `All of ${name}'s identities`,
  noRules: 'No rules yet. Anything outside the stage is asked for.',
  allow: 'Always allow',
  deny: 'Always deny',
  lastUsed: (when: string) => `Last used ${when}`,
  neverUsed: 'Not used yet',
  revoke: 'Revoke',
  revoking: 'Revoking…',
  ceilingHeading: 'Allowed types on the Heartwood',
  ceilingBody: 'The Heartwood refuses any other type, whatever the phone asks. Which sites and apps may use each type is decided on the phone.',
  ceilingLocked: 'Nothing — this phone is paused.',
  everyType: 'Every type',
  relaySignIn: 'Relay sign-in',
  otherType: (n: number) => `Other type (${n})`,
  scopeName: {
    'sign-in': 'Sign-in',
    'venue-entry': 'Venue entry',
    'post-public': 'Public posts',
    'react-zap-reply': 'Reactions and replies',
    'dm-private': 'Private messages',
    'upload-photo': 'Photo uploads',
    'mutate-identity': 'Profile changes',
    'pair-device': 'Device pairing',
    'app-permission': 'App permissions',
  } as Record<string, string>,
  personasHeading: 'Identities on the phone',
  removePersona: (name: string) => `Remove from ${name}'s phone`,
  removePersonaConfirm: (persona: string, name: string) =>
    `${persona} will stop signing on ${name}'s phone at once. Pair it again to bring it back.`,
  removeNow: 'Remove now',
  removing: 'Removing…',
  removed: (name: string) => `Removed from ${name}'s phone`,
  removeFailed: 'Could not reach your Heartwood to remove it. Try again.',
  appsHeading: (name: string) => `Apps on ${name}'s phone`,
  appsHeadingChild: 'Apps on this phone',
  noApps: 'No apps have connected yet.',
  appKind: { nip46: 'App', nip55: 'Android app', site: 'Website' } as Record<string, string>,
  as: (persona: string) => `As ${persona}`,
  block: 'Block',
  blocking: 'Blocking…',
  blocked: 'Blocked',
  blockFailed: 'Could not block this app. Try again.',
  revokeFailed: 'Could not revoke this rule. Try again.',
  asksHeading: 'Past requests',
  noAsks: 'No requests yet.',
  ownAsksHeading: 'What you asked for',
  ownAskState: {
    waiting: 'Waiting for your guardian',
    unsent: "Couldn't reach your guardian",
    approved: 'Allowed',
    denied: 'Not allowed',
    expired: 'No answer in time',
    withdrawn: 'You cancelled',
  } as Record<string, string>,
  verdict: { once: 'Allowed once', always: 'Always allowed', deny: 'Denied' } as Record<string, string>,
  notSent: 'Not sent yet',
  unpairHeading: 'Unpair phone',
  cancel: 'Cancel',
} as const;

/** The "Before you pair" checklist on the guardian's Phone & Pairing card. Advisory only. */
export const PAIR_READINESS_COPY = {
  heading: 'Before you pair',
  ok: 'Ready',
  fail: 'Needs attention',
  checking: 'checking…',
  couldntCheck: "Couldn't check",
  needsOperator: 'Needs the operator key first',
  connected: {
    label: 'Heartwood connected',
    fix: "Check it's switched on and online.",
  },
  operator: {
    label: 'Operator key imported',
    fix: 'This phone needs your Heartwood operator key.',
    action: 'Import operator key',
  },
  firmware: {
    label: 'Heartwood firmware can pair phones',
    fix: 'Update it in Sapwood.',
  },
  slots: {
    label: 'Free slot on the Heartwood',
    fix: 'Remove one in Sapwood.',
  },
  slotsInUse: (used: number, max: number) => `${used} of ${max} in use`,
  persona: {
    label: (name: string) => `${name} has an active persona`,
    fix: 'Add or switch to a persona first.',
    action: 'Go to personas',
  },
} as const;

/**
 * A sign-in reaching the guardian's phone in child mode (device run
 * 2026-11-17, F12). See `child-mode-sign-in.ts`.
 */
export const CHILD_MODE_SIGN_IN_COPY = {
  /** The child paired straight to the Heartwood: every sign-in is refused. */
  refusalHeading: (child: string) => `${child.charAt(0).toUpperCase()}${child.slice(1)} signs in on their own phone`,
  refusalBody: (child: string) => `This phone can't sign in for ${child}. Use ${child}'s own phone.`,
  decline: 'Decline',
  /** An approval that slipped past the picker in child mode. */
  onlyAsTheChild: "This phone is being used as a child right now, so it can't sign in as anyone else.",
  /** The same, for an app asking to connect. */
  connectOnlyAsTheChild: "This phone is being used as a child right now, so it can't connect as anyone else.",
  /** The connect picker in child mode when the child has no identity on this phone to connect with. */
  connectNoChildIdentity: "This phone is being used as a child right now, and it holds none of the child's identities to connect with.",
} as const;

/**
 * Card-backdrop copy for a guardian's dependant cards and the child's own
 * phone. The device-local line stays `BACKDROP_PRIVACY_COPY` (useCardBackdrop).
 */
export const BACKDROP_COPY = {
  /** The guardian's phone, on a dependant's card: replaces the device-local line. */
  dependantPrivacy: (name: string) =>
    `Sent to ${name}'s phone, encrypted on the way. Not encrypted on either phone, and it shows while the app is locked.`,
  /** The child's phone, while the guardian's picture is the one showing. */
  fromGuardian: 'Set by your guardian',
  /** A send that did not go: the picture is still on this phone. */
  notSent: (name: string, reason: string, earlierOnTheirPhone: boolean) =>
    `Not sent to ${name}'s phone. ${reason}${earlierOnTheirPhone ? ` ${name}'s phone still shows the earlier one.` : ''}`,
  /** The picture on this phone is not the one last sent (never sent, or a replace that failed). */
  notSentYet: (name: string) => `Not sent to ${name}'s phone yet.`,
  reasons: {
    locked: 'Unlock the app, then choose it again.',
    noServer: 'Set a Blossom server in Advanced settings, then choose it again.',
    noConsent: 'Turn on Blossom uploads in Advanced settings, then choose it again.',
    failed: 'Check your connection and choose it again.',
    superseded: 'A newer change to this picture replaced it.',
  },
} as const;
