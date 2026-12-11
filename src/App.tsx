import { decideChildRequest } from './lib/child-gate';
import { createWrappedPersonaBackup, restoreWrappedPersonaBackup, verifyWrappedPersonaBackup } from './lib/wrapped-persona-backup';
import {createAccountCollection, inspectAccountCollection, restoreAccountCollection} from './lib/wrapped-account-collection';
import { childRuleId } from './lib/child-rules';
import { ContactHandshake } from './pages/ContactHandshake';
import { handshakeDirect } from './lib/handshake-nearby';
import { HANDSHAKE_COPY } from './lib/contacts-v2-copy';
import { parseKinterestRequest } from './lib/kinterest-authority';
import { useChildContactDirectory, useChildContactDirectoryPublisher } from './hooks/useChildContactDirectory';
import { useChildContactReplyInbox } from './hooks/useChildContactReplyInbox';
import { useGuardianChildContactRequests } from './hooks/useGuardianChildContactRequests';
import type { GuardianChildRequest, GuardianChildRequestSource, GuardianChildStuckRequest } from './hooks/useGuardianChildContactRequests';
import { PairedChildRequestReview } from './components/PairedChildRequestReview';
import { cancelChildContactExecution, executeChildContactPlan } from './lib/child-contact-execution';
import { deliverPendingChildContactReplies } from './lib/child-contact-reply-delivery';
import { loadChildContactReview, type ChildContactExchangePlan } from './lib/child-contact-review';
import { childContactRequestInScope, transitionChildContactReceipt, type ChildContactRequest, type ChildRequestScope } from './lib/child-contact-requests';
import type { ChildExchangeCancelReason } from './lib/contact-invite-service';
import { cancelChildContactRequest, childContactRequestHistory, childExchangeAuthority, reconcileChildContactReplies, sendChildContactReply,
  submitChildContactRequest, CHILD_ASK_HISTORY_LABEL } from './lib/child-contact-lifecycle';
import { resolveChildAskPersona, childDirectoryPersonas, publishChildContactDirectory } from './lib/child-contact-directory-publisher';
import { ChildContactDirectory } from './components/ChildContactDirectory';
import { ChildContactAsk } from './components/ChildContactAsk';
import { useChildContactOutbox } from './hooks/useChildContactOutbox';
import { childRailExtraRelays, childRailRelay, guardianRailPubkey, guardianToChildRelays, publishesToChildOn, withChildRailRelay } from './lib/paired-child-rail';
import { sanitizeDisplayName } from './lib/text-sanitize';
import { vaultPurpose } from 'signet-protocol/experimental';
import { changeProtectedCredentialBackupWords, enrolProtectedCredentials, rotatePrivateVaultDataset } from './lib/private-vault-sync';
import { generateCredentialBackupWords, loadCredentialBackupState, requireCredentialBackupChoice, saveCredentialBackupState } from './lib/credential-backup-state';
import { fetchCredentialsSync, SYNC_D_TAG as LEGACY_CREDENTIALS_TAG } from './lib/credentials-sync';
import { getSyncSeen } from './lib/sync-seen';
import { supportsPrivateVaultRotationLock, withPrivateVaultLock } from './lib/private-vault-lock';
import { useChildContactPolicy, useChildContactPolicyPublisher } from './hooks/useChildContactPolicy';
import { projectChildContactPolicy, sealChildContactPolicy } from './lib/child-contact-policy-wire';
import { contactPolicySigningBackend } from './lib/contact-policy-signing-backend';
import { storedContactInviteDecision } from './lib/contact-invite-policy';
import { approveChildContact, updateChildContactSettings } from './lib/db';
import { contactExchangeKey } from './lib/contact-exchange-key';
import { contactConnectionNotifier } from './lib/contact-connection-notifications';
import { uncheckedAppConnection } from './lib/contact-app-notice';
import { useContactAppInvites } from './hooks/useContactAppInvites';
import { ContactInviteQRCard } from './components/ContactInviteQRCard';
import { forgetContactOperationsCache, getOrCreateContactsDeviceId } from './lib/db';
import { forgetContactInviteVaultCache } from './lib/contact-invite-vault-cache';
import { BotCarouselCard } from './components/BotCarouselCard';
import { useBotInventory } from './hooks/useBotInventory';
import { publishToRelays, publishToRelaysRequiring } from './lib/sync-relays';
import { BotOwnershipService } from './lib/bot-ownership-service';
import { approveBotAuth } from './lib/bot-auth';
import { createBotSigningBackend } from './lib/bot-signing';
import { approveBotAppGrant, loadBotAppGrants, revokeBotAppGrant } from './lib/bot-app-grants';
import { useBotAppServer } from './hooks/useBotAppServer';
import { useBotOwnership } from './hooks/useBotOwnership';
import { Bots } from './pages/Bots';
import { createBot, loadBotRegistry, updateBotRegistry } from './lib/bot-registry';
import { deriveExtraPersonaPubkey, decodeNsec, bytesToHex } from './lib/signet';
import { nip19 } from 'nostr-tools';
import { ContactsCard } from './components/ContactsCard';
import { parseContactInviteLink } from './lib/contact-invite-link';
import { contactPeerAllowed, recordCompletedContactExchange, exchangeCompletionActor } from './lib/contact-exchange-record';
import { buildContactCard, contactCardInfoFor, partnerCardOf, shareCopyReady } from './lib/contact-card-share';
import { seedContactAvatarPointer } from './hooks/useContactAvatar';
import { ContactInvites } from './pages/ContactInvites';
import { ContactInviteSend } from './pages/ContactInviteSend';
import { ContactIdentityDecryptBudget, type ContactInvite } from '@forgesworn/signet-contacts';
import { ContactInviteService } from './lib/contact-invite-service';
import { contactInviteSigner } from './lib/contact-invite-signer';
import { useContactInviteMailboxes } from './hooks/useContactInviteMailboxes';
import { PrivateVaultStatus, privateVaultWarningVisible } from './components/PrivateVaultStatus';
import { relayListWithDisabled } from './lib/relay-disable';
import { toWire as profilesChangeWire } from './lib/personas-sync';
import { toSyncWire as dependantChangeWire } from './lib/dependants-sync';
import { usePrivateVaults, legacyVaultWriteAllowed, type PrivateVaultHealth } from './hooks/usePrivateVaults';
import { hasLocalVaultTree, legacyCredentialVaultJob, privateVaultJobs, protectedCredentialVaultJob } from './lib/private-vault-jobs';
import { buildIndependenceTransfer, independenceSourceRevision, independenceTransferProblem, publishIndependenceMirror } from './lib/independence-transfer';
import { closeIndependenceSource, independenceDraftWords, listIndependenceArchives, newIndependenceDeviceId, readIndependenceSource } from './lib/independence-store';
import type { IndependenceArchive } from './lib/independence-store';
import type { DependantIdentity } from './types';
import { applyOperations as applyIndependenceOperations } from './lib/contacts-v2-reducer';
import { syncPrivateVaultDataset } from './lib/private-vault-sync';
import { portableSettingsValues } from './lib/portable-settings';
import { contactsMutationQueue } from './lib/contacts-v2-queue';
import { contactsForGrant } from './lib/contacts-v2-grant-scope';
import { contactIdentityLists } from './lib/contacts-v2-identity-lists';
import { contactBelongsToList, unlinkContactList } from './lib/contacts-v2-membership';
import { useState, useCallback, useEffect, useRef, useMemo } from 'react';
import type { Page, CarouselRow, SignetIdentity, KnownPlace } from './types';
import { resolveAuthSelectionIdentity, findRowForGuardianKeypair, findRowForDependant, resolveDependantCardSlot } from './lib/carousel-utils';
import { resolveSelectedPubkey } from './lib/auth-selection';
import { deleteOwnedBlob, deleteStoppedShareCopy, findSlotBlobs, sweepOrphanBlobs, type DeleteOutcome } from './lib/blob-deletion';
import { setSlotAvatar, clearSlotAvatar, avatarChangeOutcome } from './lib/avatar-send';
import { PUBLIC_PICTURE_UPLOADER_DOMAIN, VENUE_PHOTO_UPLOADER_DOMAIN } from './lib/blossom-uploader';
import { downscaleAvatar, uploadAvatar, uploadPublicPicture, fetchAvatar, uploadContactAvatar, AVATAR_MAX_EDGE_PX, PUBLIC_PICTURE_MAX_EDGE_PX, PUBLIC_BANNER_MAX_EDGE_PX } from './lib/avatar';
import { generateContactAvatarKey } from './lib/photo-crypto';
import { publishContactAvatarPointer, retractContactAvatarPointer } from './lib/contact-avatar';
import { verifiedAuthoredEvent } from './lib/event-verify';
import { resolveSettingsViewer } from './lib/carousel-routing';
import type { IdentityDocument, StoredCredential, RememberedGrant, ChildSettings as ChildSettingsType, GrantScope, CompanionGrant } from './types';
import { COMPANION_GRANT_CAP } from './types';
import { useSwUpdate } from './hooks/useSwUpdate';
import { useIdentity } from './hooks/useIdentity';
import { useContacts } from './hooks/useContacts';
import { useContactsSync } from './hooks/useContactsSync';
import { useContactsV2Import } from './hooks/useContactsV2Import';
import { shouldMintContactsDeviceId, directoryIdForDependant } from './lib/contacts-v2-ids';
import { ownerSlotPubkeys, dependantImportRefs, pairedChildImportRefs, stableActorPubkey, guardianPubkeysFor } from './lib/contacts-v2-directories';
import {
  resolveContactsScope, scopeEffectiveContext, familyLogEnabled, contactsScopeActorPubkey,
  dependantIdsMissingChildSettings,
} from './lib/contacts-v2-scope';
import { resolveActorRights, ownBlocks } from './lib/contacts-v2-rights';
import { detailSections } from './lib/contacts-v2-detail';
import { buildManagerRows } from './lib/contacts-v2-manager-rows';
import {
  OWNER_DIRECTORY_LABEL, FAMILY_CONTACTS_PAGE_TITLE, CONTACTS_LOG_UNAVAILABLE_COPY,
  CONTACTS_BACKUP_TOO_LARGE_COPY, CONTACTS_BACKUP_STALLED_COPY,
} from './lib/contacts-v2-copy';
import { planDependantContactRemoval } from './lib/contacts-v2-removal';
import { resolveIndependenceGate } from './lib/contacts-v2-independence-gate';
import { useContactsV2 } from './hooks/useContactsV2';
import { useContactsV2Reimport } from './hooks/useContactsV2Reimport';
import { useContactsV2Sync, type ContactsV2BackupState } from './hooks/useContactsV2Sync';
import { missingBackupRailsFor } from './lib/sync-banner';
import { useFamilyContactsV2, type FamilyDirectoryRef } from './hooks/useFamilyContactsV2';
import { DEFAULT_CHILD_CEILING, OWNER_DIRECTORY_ID } from './types';
import { useKens } from './hooks/useKens';
import { useKensSync } from './hooks/useKensSync';
import { useCompanionRail } from './hooks/useCompanionRail';
import { useDependantsSync } from './hooks/useDependantsSync';
import { usePersonasSync } from './hooks/usePersonasSync';
import { useCredentialsSync } from './hooks/useCredentialsSync';
import { useGrantsSync } from './hooks/useGrantsSync';
import { useDependantStatusPublisher } from './hooks/useDependantStatusPublisher';
import { useDependantStatus } from './hooks/useDependantStatus';
import { usePersonaInventoryPublisher } from './hooks/usePersonaInventoryPublisher';
import { usePersonaInventory } from './hooks/usePersonaInventory';
import { useBackdropBackfill } from './hooks/useBackdropBackfill';
import { useBunkerServer, type BunkerRoute, type BunkerServeStatus } from './hooks/useBunkerServer';
import { useEscalations } from './hooks/useEscalations';
import {
  ESCALATION_NOTIFICATION_ID_BASE, ESCALATION_NOTIFICATION_ID_RANGE, deliveredEscalationNotificationIds,
  notificationForChildMode, takeDeliveredRequestNotificationIds,
} from './lib/child-mode-entry';
import { escalationOwner, escalationNotificationText, type EscalationOwner } from './lib/escalation-owner';
import { useHeartwoodOperator } from './hooks/useHeartwoodOperator';
import { usePolicyPush } from './hooks/usePolicyPush';
import { createClientV2 as mgmtCreateClientV2, getStatus as mgmtGetStatus } from './lib/heartwood-mgmt';
import { resolveApproval as mgmtResolveApproval, listClients as mgmtListClients, updateClientPolicy as mgmtUpdateClientPolicy, updateClientEscalate as mgmtUpdateClientEscalate, revokeClientIdentity as mgmtRevokeClientIdentity, revokeClient as mgmtRevokeClient, canRevokeClient } from './lib/heartwood-mgmt';
import type { DeviceClientSlot } from './lib/heartwood-mgmt-types';
import { awayApprovalBlocked, ownAppSlots, setAwayApproval } from './lib/away-approval';
import type { AwayApprovalListProps } from './components/AwayApprovalList';
import { ChildPermissions, ChildPermissionsGuardianRoute } from './pages/ChildPermissions';
import { blockAppRules } from './lib/child-permissions';
import { tombstonesForRemovedDependant } from './lib/child-rules';
import { CHILD_PERMISSIONS_COPY } from './lib/child-device-copy';
import { submitVerdict, resolveVerdictAvailability, pushChildCeilingLocked, removeOnceEntry, onceEntries, type OnceEntry, type PanelVerdictAction } from './lib/policy-push';
import { withOperatorLock } from './lib/operator-lock';
import type { EscalationNotice } from './lib/escalation-fetch';
import { LocalNotifications } from '@capacitor/local-notifications';
import { App as CapacitorApp } from '@capacitor/app';
import { isNativeApp, SignetNative } from './lib/native';
import { phoneDependence } from './lib/phone-dependence';
import { keyHomeFor } from './lib/key-home';
import { referrerPackageFor } from './lib/launch-referrer';
import { deriveSignInChannel, deriveSigner } from './lib/known-place-channel';
import { buildSignInKnownPlace, recordKnownPlace } from './lib/known-places-record';
import { useKnownPlaces } from './hooks/useKnownPlaces';
import { KnownPlacesCard, KnownPlacesDependantCard } from './components/KnownPlacesCard';
import { canOpenPlace } from './lib/known-place-open';
import type { KnownPlaceIdentityType, KnownPlaceCtx, KnownPlaceActions } from './components/KnownPlaceRow';
import type { ResolvedIdentity } from './lib/carousel-utils';
import { resolveActiveIdentity, childModeRowScope } from './lib/carousel-utils';
import { updateConnectedClient } from './lib/db';
import { primaryBadge, badgesFor } from './lib/known-place-badges';
import { heartwoodEntriesFor } from './lib/known-place-heartwood';
import { BunkerApprovalModal } from './components/BunkerApprovalModal';
import { Nip55ApprovalModal } from './components/Nip55ApprovalModal';
import { useNip55Server } from './hooks/useNip55Server';
import { phoneAppsKeyExpired } from './lib/phone-apps-window';
import { nip55GrantFor } from './lib/nip55';
import { usePreferences } from './hooks/usePreferences';
import { ScannerSettingsProvider, usePublishScannerSettings } from './components/ScannerSettingsContext';
import { useDocuments } from './hooks/useDocuments';
import { useCredentials } from './hooks/useCredentials';
import { useDependants } from './hooks/useDependants';
import { useChildModeSessionRestore } from './hooks/useChildModeSessionRestore';
import type { DependantDeviceDerive, ExtraPersonaDeviceDerive } from './hooks/useDependants';
import { Layout } from './components/Layout';
import { Carousel } from './components/Carousel';
import { ApprovalOverlay } from './components/ApprovalOverlay';
import { ChildSignInRefusal } from './components/ChildSignInRefusal';
import { ChildModeGuardianRefusal } from './components/ChildModeGuardianRefusal';
import { childModePageDecision, leaveRefusedPageOnExit, CHILD_MODE_SCAN_INVITE_COPY, CHILD_MODE_LINK_INVITE_COPY } from './lib/child-mode-page-allowlist';
import { useDropInviteInChildMode } from './hooks/useDropInviteInChildMode';
import { useOnChildModeEntered } from './hooks/useOnChildModeEntered';
import { useOnLeaveRefusedPage } from './hooks/useOnLeaveRefusedPage';
import { readOnlyPlaceActions } from './lib/known-place-read-only';
import { companionGrantPersonas } from './lib/companion-grant-personas';
import { childModeSignInRefusal, childModeSelectionRefused, childModeApprovalOffer, childModeState, childModeAlignStep, childRingRowFor, childModeFacts, readSavedChildMode, CHILD_MODE_UNRESOLVED, type ChildModeSignInDependant } from './lib/child-mode-sign-in';
import { GuardianBanner } from './components/GuardianBanner';
import { RepairBanner } from './components/RepairBanner';
import { RateLimitBanner } from './components/RateLimitBanner';
import { AndroidAppPromo } from './components/AndroidAppPromo';
import { ANDROID_APP_URL, shouldPromoteAndroidApp, snoozeApkPromo } from './lib/android-promo';
import { BackupCard } from './components/BackupCard';
import { shouldShowBackupNudge, backupNudgeCopy, backupNudgeSnoozeMs } from './lib/backup-nudge';
import { LegacyGuestNotice } from './components/LegacyGuestNotice';
import { DependantSwitchPicker } from './components/DependantSwitchPicker';
import { useCarousel } from './hooks/useCarousel';
import { routeQR } from './lib/qr-router';
import { safeOrigin } from './lib/origin-display';
import { AddDependant } from './pages/AddDependant';
import { ApproveAddDependant } from './pages/ApproveAddDependant';
import { ApproveAppPermission } from './pages/ApproveAppPermission';
import { ImportDependant } from './pages/ImportDependant';
import { OnboardingApp } from './pages/OnboardingApp';
import { Onboarding } from './pages/Onboarding';
import { PairChildOnboarding, type DirectPairControl } from './pages/PairChildOnboarding';
import { runChildDirectPairing, pairedChildSignerPubkey, awaitTapOffer, childTapDeps, type ChildTapChannel } from './lib/child-direct-pairing';
import type { ChildPairOffer } from './lib/child-pair-wire';
import { useChildDeviceLink } from './hooks/useChildDeviceLink';
import { ChildReadyNotice } from './components/ChildReadyNotice';
import { getPublicKey, verifyEvent } from 'nostr-tools/pure';
import { FamilyList } from './pages/FamilyList';
import { FamilyContacts } from './pages/FamilyContacts';
import { ContactsRolodex } from './pages/ContactsRolodex';
import { ContactDetail } from './pages/ContactDetail';
import { applyConfirmSteps } from './lib/contacts-v2-confirm';
import { ContactNew } from './pages/ContactNew';
import { findContactHoldingKey, saveNewContact } from './lib/contacts-v2-new-contact-save';
import { AddMember } from './pages/AddMember';
import { SettingsMenu } from './pages/SettingsMenu';
import { GuardianSettings } from './pages/GuardianSettings';
import { GuardianActivityRoute, ChildActivityRoute } from './pages/Activity';
import { SecuritySettings } from './pages/SecuritySettings';
import { CredentialBackupSettings, type CredentialBackupMode } from './components/CredentialBackupSettings';
import { Profile } from './pages/Profile';
import { Personas } from './pages/Personas';
import { AdvancedSettings } from './pages/AdvancedSettings';
import { SigningSettings } from './pages/SigningSettings';
import { ManageCarousel } from './pages/ManageCarousel';
import { EditPublicProfile } from './pages/EditPublicProfile';
import { PersonaAdvanced } from './pages/PersonaAdvanced';
import { ActivateRealIdentity } from './pages/ActivateRealIdentity';
import { RequireRealIdentity } from './components/RequireRealIdentity';
import { resolveActivationBackupStep } from './lib/activation-backup-step';
import { isNaturalPersonActive, isDependantNaturalPersonActive, hasPublicNostrProfile } from './lib/identity-display';
import { dependantGateReason } from './lib/real-identity-gate-reasons';
import { toRecoveryWords, toNsecRecoveryWords, recoveryWordsSource } from './lib/recovery-words';
import type { SlotKind as PersonaAdvancedSlotKind } from './pages/PersonaAdvanced';
import { KenAdd } from './pages/KenAdd';
import { KenDetail } from './pages/KenDetail';
import { publishPublicProfile, retractPublicProfile, adoptPublishedIntoCard, adoptRelayProfile, toPublicProfileBase } from './lib/public-profile-publish';
import { RelayProfileChangedModal, type RelayProfileChoice } from './components/RelayProfileChangedModal';
import { fetchExistingProfile, buildMatchSeed } from './lib/existing-profile';
import { fetchFollowList, fetchFollowNames, fetchKind0Profiles, shortNpub } from './lib/nostr-follows';
import { planScannedContact } from './lib/scan-add-contact';
import { SCAN_CONTACT_SAVE_FAILED_COPY } from './lib/contacts-v2-copy';
import { runFollowsImport, type FollowsHandlers } from './lib/follows-import-flow';
import { syncKind0Pictures, refreshContactPictures, removeOwnContactPicture, forgetContactPictureCache } from './lib/contact-pictures';
import { resolveBackupServer } from './lib/contact-picture-backup';
import {
  saveOwnPicture, removeOwnPicture, turnBackupOn, declineBackup, backupRefOf, createPictureBackupRunner,
  type RunnerContext,
} from './lib/contact-picture-backup-flow';
import { forgetContactPictureKeys, contactPictureGeneration } from './lib/contact-picture-crypto';
import { DEFAULT_BLOSSOM_URL } from './lib/blossom';
import { GetVerified } from './pages/GetVerified';
import { MyDocuments } from './pages/MyDocuments';
import { VerifySomeone } from './pages/VerifySomeone';
import { ShamirBackup } from './pages/ShamirBackup';
import { IdentityBridge } from './pages/IdentityBridge';
import { CredentialDetail } from './pages/CredentialDetail';
import { ApproveVerification } from './pages/ApproveVerification';
import { ApproveConnect, type ConnectSignMode } from './pages/ApproveConnect';
import { trackApproval, type ConnectOutcome } from './lib/connect-outcome';
import { ApproveCompanionGrant } from './pages/ApproveCompanionGrant';
import { CompanionApps } from './pages/CompanionApps';
import { MyKeep } from './pages/MyKeep';
import { heartwoodLookupKey } from './lib/keep-owner';
import { accountPersonas, holdsKeyFor, keepDepsFor, personaNameMap, shouldPromptUnlockForMyKeep } from './lib/keep-personas';
import { catchUp as catchUpKeeps, hasSavedKeeps } from './lib/keep-service';
import { Connections, type PhoneApp } from './pages/Connections';
import { ApproveAuth, approveAuthTitle } from './pages/ApproveAuth';
import type { AuthSelection } from './pages/ApproveAuth';
import { RelayAuthAck } from './pages/RelayAuthAck';
import { getRelayDeliveryStatus } from './lib/relay-delivery-status';
import { relayHostLabel } from './lib/relay-url';
import { armFirstOpenRelay, authBunkerRelays, deliveredToConsumer, planAuthDeliveryTargets, publishToEveryRelay } from './lib/auth-relay-delivery';
import { AuthScreen } from './pages/AuthScreen';
import { AppShell } from './components/AppShell';
import { SetupAuth } from './pages/SetupAuth';
import { WebVerify } from './pages/WebVerify';
import { VenueEntry } from './pages/VenueEntry';
import { PhotoCapture } from './pages/PhotoCapture';
import { BadgeEmbed } from './pages/BadgeEmbed';
import { VouchSomeone } from './pages/VouchSomeone';
import { TransitionCeremony } from './pages/TransitionCeremony';
import { PairDependantDevice } from './pages/PairDependantDevice';
import type { UseChildDevicePairingOpts } from './hooks/useChildDevicePairing';
import { useGuardianReadyChecks } from './hooks/useChildReadyCheck';
import { PairDependantApp } from './pages/PairDependantApp';
import { MigrateToHeartwood } from './pages/MigrateToHeartwood';
import { HeartwoodOnboardingError, type OnboardingKeys } from './lib/heartwood-onboarding';
import {
  ownerOfferState, addChildRaisesCards, realNameFirstUseAsks, OWNER_HOLD_CAP_MS, FULL_ACCESS_COPY,
  type FullAccessDecision, type HeartwoodConnectUi,
} from './lib/heartwood-one-hold';
import { useHeartwoodOwner } from './hooks/useHeartwoodOwner';
import { useOwnerHoldCap } from './hooks/useOwnerHoldCap';
import { useStickyOwnerStatus } from './hooks/useStickyOwnerStatus';
import {
  resolveHeartwoodConnect, HeartwoodConnectCancelled, HeartwoodConnectFailed, type OwnerGrantOnFile,
} from './lib/heartwood-connect';
import { PRIVATE_VAULT_NEEDS_APPROVAL_COPY } from './lib/vault-approval';
import type { OwnerChoiceKind } from './components/HeartwoodFullAccessCard';
import { PairedChildSwitcher } from './pages/PairedChildSwitcher';
import { Roster } from './pages/Roster';
import { getActivePubkey, getActiveDisplayName, signAuthChallenge, encodeNpub, hexToBytes, validateMnemonic, isValidHexKey } from './lib/signet';
import { bindHeartwoodKey, parseHeartwoodKeyUri } from './lib/heartwood-key-persona';
import { HandoffKeptError, handoffsForClient, keptHandoffCopy, mergeHandoffs, missingOperatorError, mintHandoff, prepareHandoff, priorRemovedMessage, revokeEveryHandoff, revokeHandoffSlot, runHandoffApproval, sameHandoff, settleHandoff, type KeptHandoffSlot } from './lib/heartwood-handoff';
import { HeartwoodCopyError, heartwoodMgmtErrorCopy } from './lib/heartwood-mgmt-error-copy';
import { hasHeartwoodHandoffsRow, loadExtraHeartwoodOperators, loadHeartwoodOperator, readHeartwoodHandoffs, updateHeartwoodHandoffs, type HeartwoodHandoffRecord } from './lib/db';
import { readHeartwoodSignInLinks, updateHeartwoodSignInLinks, type HeartwoodSignInLinkRecord } from './lib/db';
import {
  SIGNIN_LINK_RECONCILE_DELAY_MS,
  SIGN_IN_LINK_CANT_CARRY_COPY,
  SIGN_IN_LINK_NOT_OFFERED_COPY,
  SIGN_IN_LINK_NO_ANSWER_COPY,
  SIGN_IN_LINK_UNSUPPORTED_COPY,
  SignInLinkUnmanagedError,
  SIGN_IN_LINK_OTHER_HEARTWOOD_COPY,
  uncertainSignInLinks,
  isUncertainSignInLink,
  ackStateAfterLock,
  assertSignedByLinkPersona,
  failedAckCarriesLink,
  findSignInHolder,
  isConfirmedSignInLink,
  reconcileSignInLinks,
  revokeSignInLinkSlot,
  runSignInLinkApproval,
  settleSignInLink,
  signInLinkLabel,
  signInLinkUnavailableReason,
  signInLinkOffered,
  signInLinkSupported,
  signInLinkByDefault,
  signInLinkRoute,
  signInLinkRevokePath,
  checkDeviceLinkTarget,
  reconcileDeviceSignInLinks,
  signInRequestCanCarryLink,
  type SignInLinkEligibility,
  type SignInLinkIo,
  type SignInLinkRoute,
  type SignInLinkUnavailableReason,
} from './lib/heartwood-signin-link';
import {
  SITE_LINK_NO_ANSWER_COPY,
  SiteLinkRefusedError,
  mintSiteLinkUnderLock,
  revokeSiteLinkOnDevice,
  siteLinkDeadline,
  siteLinkLock,
  siteLinkStatusOnDevice,
  supportsSiteLinks,
  type SiteLinkRequest,
} from './lib/heartwood-site-link';
import { parseHeartwoodIdentities } from './lib/heartwood-identities';
import { useExtraHeartwoodOperators } from './hooks/useExtraHeartwoodOperators';
import type { HeartwoodMgmtClient } from './lib/heartwood-mgmt';
import { useSignerLinkRecovery } from './hooks/useSignerLinkRecovery';
import { LocalSigningBackend, BunkerSigningBackend, Nip07SigningBackend, createLocalBackends, createLocalBackendsFromKeyMaterial, generateBunkerClientSecret, CARD_REQUEST_TIMEOUT_MS, BunkerPubkeyMismatchError } from './lib/signing-backend';
import { deriveRailKeypair, publishSnapshot, revokeCompanionGrant, SNAPSHOT_D_TAG } from './lib/companion-rail';
import { ACK_KIND, buildPairingAckContent, parsePairingRequest } from './lib/companion-pair';
import { routeNativeUrl, contactInviteFromNativeUrl, isUnactionableMysignetLink, NATIVE_LINK_NOTHING_TO_OPEN_COPY } from './lib/native-url';
import { openKeepGameLink } from './lib/keep-games';
import { useKeepInviteLink } from './hooks/useKeepInviteLink';
import { dedupeAfterSettled } from './lib/keep-invite-link';
import { KeepInviteConfirm } from './components/KeepInviteConfirm';
import { ContactsGrantChildCode } from './components/ContactsGrantChildCode';
import type { PairingRequest } from './lib/companion-pair';
// Contacts v2 app grants (Phase E, Task 22). The approval screen, the pairing
// adapter, the projection builders, the three grant hooks and the pure
// directory composition the wiring below feeds them.
import { ContactsGrantApprove } from './pages/ContactsGrantApprove';
import { ContactsGrantCode } from './pages/ContactsGrantCode';
import { ContactsGrantList } from './components/ContactsGrantList';
import type { GrantChoice } from './pages/ContactsGrantApprove';
import type { ContactsGrantCodeCheck } from './pages/ContactsGrantCode';
import {
  buildPairingAckV2Content, newGrantId, newRailKeypair, parseContactsPairingRequestV2,
} from './lib/companion-pair-v2';
import type { PairingRequestV2 } from './lib/companion-pair-v2';
import { ackEventTemplate, storedAckEventTemplate, projectionTag, proposalTag } from '@forgesworn/signet-contacts/wire';
import { buildContactProjection, buildRevocationProjection, scopedIdIndex } from './lib/contact-projection';
import {
  buildProjectionDirectories, grantIdentityOptions, projectableDirectoryRefs,
} from './lib/contacts-grant-directories';
import { applyContactProposal } from './lib/contacts-v2-proposals';
import {
  useContactProjections, publishProjectionForGrant, nextProjectionStamp,
  liveProjectionStampFloor, tombstoneDeviceId,
} from './hooks/useContactProjections';
import { useContactProposals, type AddKenOutcome } from './hooks/useContactProposals';
import { useContactGrantsRail, type ContactGrantsRailBackupState } from './hooks/useContactGrantsRail';
import { applyOperations } from './lib/contacts-v2-reducer';
import { resolveEffectiveDirectory } from './lib/contacts-v2-effective';
import { isValidRelayUrl } from './lib/relay-url';
import { grantOptionKey, supersededGrantIds } from './lib/contacts-grant-supersede';
import { CONTACT_GRANT_V2_CAP } from './types';
import type { AppGrantV2 } from './types';
import {
  CONTACTS_GRANT_AT_CAP_COPY, CONTACTS_GRANT_DIRECTORY_UNAVAILABLE_COPY,
  CONTACTS_GRANT_NOT_READY_COPY, CONTACTS_GRANT_CONNECT_FAILED_COPY,
  CONTACTS_GRANT_DISCONNECT_FAILED_COPY, CONTACTS_GRANT_FORGET_FAILED_COPY,
  GRANTS_BACKUP_TOO_LARGE_COPY, GRANTS_SKIPPED_REMOTE_COPY, CONTACTS_GRANT_APPROVE_TITLE,
  CONTACTS_GRANT_CAPABILITIES_INVALID_COPY, CONTACTS_GRANT_FIRST_UPDATE_FAILED_COPY,
  CONTACTS_GRANT_DISMISS_LABEL, CONTACTS_GRANT_CODE_TITLE, CONTACTS_GRANT_CODE_LOCKED_COPY, CONTACTS_GRANT_APPROVE_LOCKED_COPY, CONTACTS_GRANT_CODE_UNLOCK_LABEL,
} from './lib/contacts-v2-copy';
import {
  saveContactGrantV2, getContactGrantV2, listContactGrantsV2, updateContactGrantV2,
  deleteContactGrantV2, listContactOperationsV2, saveContactOperationsV2, isGrantCapError,
} from './lib/db';
import { identityKeypairs } from './lib/contacts-sync';
import { deleteIdentityRecord } from './lib/db';
import { forgetCardBackdrop } from './hooks/useCardBackdrop';
import { buildDependantBackdropLookup } from './lib/backdrop-send';
import { useGuardianBackdrops } from './hooks/useGuardianBackdrops';
import { DependantBackdropContext } from './lib/backdrop-send-context';
import { forgetSyncCacheKeys } from './lib/sync-decrypt-cache';
import { forgetDerivedKeys, rememberDerivedKeysFor } from './lib/crypto-store';
import { isAppInForeground, subscribeAppForeground } from './lib/app-foreground';
import { resolveSyncRelays } from './lib/sync-relays';
import { deleteHeartwoodOperator, deleteHeartwoodVaultPubkeys, listAllChildRules, saveChildRule, clearChildDevice, addPendingChildRevoke, loadChildApprovedOnce, saveChildApprovedOnce, appendGuardianActing, listChildRules, tombstoneChildRule, type ApprovedOnceKinds } from './lib/db';
import type { ChildRule } from './types/child-rules';
import { useChildRulesSync } from './hooks/useChildRulesSync';
import { useChildRulesPublisher } from './hooks/useChildRulesPublisher';
import { useChildActivityPublisher } from './hooks/useChildActivityPublisher';
import { buildUnpairedNotice } from './lib/child-activity';
import { clearThenPublishLegacyUnpair, legacyUnpairTarget, type LegacyUnpairTarget } from './lib/legacy-child-unpair';
import { useLegacyChildUnpaired } from './hooks/useLegacyChildUnpaired';
import { pendingRuleSeeds, phoneServedDependants, usesChildDirectPairing } from './lib/child-device-pairing';
import { useChildAsks, type PendingChildAsk } from './hooks/useChildAsks';
import { createSerialQueue } from './lib/contacts-v2-queue';
import { ChildAskApprovalModal } from './components/BunkerApprovalModal';
import { CHILD_ASK_COPY, CHILD_SIDE_COPY, CHILD_MODE_SIGN_IN_COPY } from './lib/child-device-copy';
import { revokeChildDeviceSlot } from './lib/child-device-pairing';
import { createVaultPubkeyStore } from './lib/vault-pubkey-cache';
import { PrivateVaultApprovalBanner } from './components/PrivateVaultApprovalBanner';
import { contactToKindredEntry } from './lib/kindred-adapter';
import { RelayClient } from 'signet-protocol';
import { buildOwnerPersonaRoutes } from './lib/persona-bunker-routes';
import { resolveDependantRouteSlots } from './lib/dependant-route-slots';
import { resolveGuardianBackend, assertSigningIdentity, approvalGuardianPubkeys, approvalDependantSignable, isImportedGuardianPersona } from './lib/guardian-signing';
import { backendsTargetId } from './lib/backends-target';
import { signerRefusalReason, signerRefusalCopy, type SignerRefusalReason } from './lib/signer-refusal';
import { checkRepairCode, refusalDeviceKind, RepairCodeError } from './lib/signer-repair';
import { RepairSignerSheet } from './components/RepairSignerSheet';
import { BunkerBackendRouter, createRouterWithRetry, routedSignerUnavailableMessage, resolveNpBunkerBackend, resolveSlotBunkerBackend, resolveServerTransportBackend } from './lib/bunker-router';
import { addDependantRequestAllowed, childSiteAppId, buildChildDirectRoutes, childCarouselFilter, childAllowedPersonas, childDirectRelayPreferences, childDirectStubIdentity, childDirectWithheldSlots, childOwnActsBackend, childSignInBackend, escalationsAvailable, gatedSigningBackend, signInBunkerHandoff, isDirectChildInstall, legacyRailIdentity, childSignerKind, type ChildGateOutcome } from './lib/child-bunker';
import { useChildConnectStall } from './hooks/useChildConnectStall';
import { useChildHeartwoodHeartbeat, CHILD_HEARTBEAT_TIMEOUT_MS } from './hooks/useChildHeartwoodHeartbeat';
import { CHILD_READY_COPY } from './lib/child-ready-copy';
import { ChildTransportKeysUnreadableError, loadOrCreateTransportKeys } from './lib/child-transport-keys';
import { childConnectRoute, deliverChildNostrConnect } from './lib/child-nostrconnect';
import { useChildGate, reserveRequestCreatedAt } from './hooks/useChildGate';
import { guardianActingBackend } from './lib/guardian-acting';
import { dependantPersonaPubkeys } from './hooks/useChildActivity';
import type { RouterProbeState, RouteDecorator } from './lib/bunker-router';
import { awaitRoutedBackend, acquireRoutedBackend, ROUTED_APPROVAL_WAIT_MS } from './lib/await-routed-backend';
import { handOffAuthCallback, shouldRedirectDenial } from './lib/auth-redirect-handoff';
import { AuthRequestSettlement, authRequestKey, requestObjectKey } from './lib/auth-request-settlement';
import { deliverConnectApproval, ConnectWithdrawnError } from './lib/connect-delivery';
import { ConnectRouteTracker } from './lib/connect-route-cancel';
import type { SigningBackend, DecryptingSigningBackend } from './lib/signing-backend';
import { parseSignInRequest, consumerRelaysOf, getUrlAuthSiteName, relaySignInAppName, buildAuthCallbackUrl, buildAuthDeniedUrl, parseAddDependantRequest, buildAddDependantProofTemplate, buildAddDependantCallbackUrl, buildAddDependantErrorUrl } from './lib/url-auth';
import type { AddDependantRequest } from './lib/url-auth';
import { parseVerifyRequestFromUrl, buildVerifyCallbackUrl, buildVerifyDeniedUrl } from './lib/url-verify';
import type { ConsumerHint } from './types';
import { logAuthRequest, updateAuthRequestOutcome } from './lib/auth-request-log';
import type { AuthRequestLogEntry } from './lib/auth-request-log';
import { DeveloperDiagnostics } from './pages/DeveloperDiagnostics';
import { Professional } from './pages/Professional';
import { ProOnboarding } from './pages/ProOnboarding';
import { ProDashboard } from './pages/ProDashboard';
import { SubRoleProDashboard } from './pages/SubRoleProDashboard';
import { SelfCertIssue } from './pages/SelfCertIssue';
import { ProAttest } from './pages/ProAttest';
import { LeadAddStaff } from './pages/LeadAddStaff';
import { LeadManageDelegates } from './pages/LeadManageDelegates';
import { useProRoleAnchor } from './hooks/useProRoleAnchor';
import { deriveAndStoreProPersona } from './hooks/useIdentity';
import { proModeBlockedReason, publishProNameOnly } from './lib/professional/pro-persona';
import { PRO_ROSTER } from './lib/professional/kinds';
import type { RosterMember } from './lib/professional/role-anchor';
import { useAppNavigation } from './hooks/useAppNavigation';
import { pageNeedsDependant } from './lib/dependant-scope';
import { activationRouteOf, handshakeRouteOf, isPageParamLive, personaAdvancedRouteOf } from './lib/page-params';
import { useScreenWakeLock, isWakeLockSupported } from './hooks/useScreenWakeLock';
import { BunkerPanel } from './components/BunkerPanel';
import { isBarHiddenPage, isOrphanedApprovalPage, homeTapAction, bunkerTint } from './lib/app-nav';
import { stayAwakeUntil as computeStayAwakeUntil } from './lib/stay-awake';
import { resolveStayAwakeOnUnlock, mergeRestoredStayAwake, shouldRearmAlwaysOn, shouldPromptUnlockForAlwaysOn } from './lib/bunker-restore';

/**
 * How long the key stays after the app is hidden once a phone app has been
 * served over NIP-55. The calling app is in front for the whole exchange, so
 * a hide-lock here would mean a PIN for every signature it sends, even one
 * the person allowed always; the phone's own lock screen is the boundary for
 * these few minutes, as it is for a stay-awake window.
 */
const PHONE_APPS_WINDOW_MS = 5 * 60 * 1000;
/** How long a phone-dependence summary must hold before the native service is told. */
const PHONE_DEPENDENCE_SETTLE_MS = 2000;
import { useConnectedClients } from './hooks/useConnectedClients';
import { useOriginPolicies } from './hooks/useOriginPolicies';
import { useOwnBadge } from './hooks/useOwnBadge';
import { useRosterWatch } from './hooks/useRosterWatch';
import { isAuthSetUp, generateEncryptionKey, clearAuthData, getAuthMethod, authenticateGrace } from './lib/auth';
import { resolveLegacyGuestKey, nextLegacyMigrationState, isLegacyUnprotectedInstall } from './lib/legacy-guest';
import { PAGE_AUTH_CONTEXTS, type PurposeContext } from './lib/auth-purposes';
import { forgetChildRuleCache, loadIdentityDecrypted, cleanupUnencryptedIdentities, purgeAllUserData, saveBunkerSecret, deleteBunkerSecret, setPairedChildIdentityApprovals, loadBunkerSecret, getPreferences, savePreferences, migrateCleartextBunkerUri, saveIdentityEncrypted, saveChildModeSession, loadChildModeSession, clearChildModeSession, loadDependantSignInFacts, savePairedChild, loadPairedChild, markPairedChildConnected, listPairedChildMetas, listAllGrantsIncludingTombstones, getChildSettings, saveConnectedClient, deleteConnectedClient, getConnectedClient, addAppBunkerPairingAndClearSecret as dbAddAppBunkerPairingAndClearSecret, ensureAppBunkerEndpoint as dbEnsureAppBunkerEndpoint, setAppBunkerPairingSecret as dbSetAppBunkerPairingSecret, listAppBunkerPairings as dbListAppBunkerPairings, removeAppBunkerPairing as dbRemoveAppBunkerPairing, repairPairedChild, clearPairedChildPersonaRevision, saveContactAvatar, clearGraceState, clearGraceKey, listCompanionGrants, saveCompanionGrant, getContacts, getKens, loadProPersonaDecrypted, saveProPersonaEncrypted } from './lib/db';
import { stripIdentityKeys, stripDependantKeys, clearMigratedKeyReferences, restoreDependantPrivateKeys } from './lib/heartwood-strip';
import type { EnrolmentSlot } from './lib/heartwood-enrolment';
import { deriveDependantOnDevice, deriveExtraPersonaOnDevice, trackDeviceDerive } from './lib/heartwood-dependant-create';
import type { HeartwoodRequestFn } from './lib/heartwood-dependant-create';
import type { PairedChildMeta } from './lib/db';
import type { VerifyRequest, VerifyResponse } from './lib/presentation';
import { buildVerifyResponse, sendResponseViaBroadcast, parseVerifyRequest } from './lib/presentation';
import { parseStoredCredentialEvent, pickCredential, pickCredentialForSubject } from './lib/pick-credential';
import { publishVerifyResponseToRelay, publishVerifyRejectionToRelay, wrapAuthResponse, publishWrappedToRelays, getLastAuthPublishError, giftWrap } from './lib/relay-publish';
import { appPermissionNeedsRealIdentityConfirm, appPermissionRequestKey, classifyAppPermissionFailure, classifyAppPermissionSearch, routeAppPermission } from './lib/app-permission-flow';
import { APP_PERMISSION_COPY } from './lib/app-permission-copy';
import { APP_PERMISSION_KIND, buildAppPermissionApprovedRumor, buildAppPermissionDeniedRumor, validateAppPermissionTemplate } from './lib/app-permission';
import type { AppPermissionRequest } from './lib/app-permission';
import { permissionTemplate, type SignInAppPermission, type SignInAppPermissionResult } from './lib/sign-in-app-permission';
import { answerSealingBackend } from './lib/answer-seal-pass';
import type { AuthResponse } from './lib/relay-publish';
import { publishAuditEvent } from './lib/audit';
import { resolveAuditVisibility } from './lib/audit-visibility';
import { markRecentRestore, hasRecentRestore, clearRecentRestore } from './lib/recent-restore';
import { buildConnectedClientFromNostrConnect, parseNostrConnectURI, sendConnectResponse } from './lib/nip46';
import { parseCallback, buildCallbackRedirect } from './lib/nostrconnect-callback';
import { checkAutonomy } from './lib/autonomy-gate';
import { setRelays as setRelayServiceRelays, getRelayUrl as getRelayServiceUrl, connectRelay, DEFAULT_RELAY_URL, defaultRelays, fetchEvents, publishEvent, subscribeEvents } from './lib/relay-service';
import { buildServerPairingUrl, buildAuthFlowBunkerUrl } from './lib/bunker-url';
import { runtimeBunkerUriForBackend, storedBunkerUriForGuardianNaturalPerson } from './lib/bunker-handoff';
import { buildPairingURI, generatePairingSecret } from './lib/pairing-uri';
import type { NostrConnectRequest } from './lib/nip46';
import type { AuthRequest, LoginRequest } from './lib/qr-router';
import { Z } from './lib/z-index';
import { hasPendingPublishes, flushPendingPublishes } from './lib/pending-publish';
import { createLockRequester } from './lib/lock-after-flush';
import { buildDeviceWipeInventory } from './lib/device-wipe';
import { clearPickerGrace, hideGetsGrace } from './lib/picker-grace';

const INACTIVITY_TIMEOUT_MS = 15 * 60 * 1000; // 15 minutes
const NOSTRCONNECT_SERVE_MINUTES = 2;
const NOSTRCONNECT_SINGLE_RELAY_OPEN_TIMEOUT_MS = 10_000;
const NOSTRCONNECT_MULTI_RELAY_OPEN_TIMEOUT_MS = 5_000;
const AUTH_FLOW_BUNKER_FALLBACK_RELAYS = [
  'wss://relay.damus.io',
  'wss://nostr.oxtr.dev',
  'wss://relay.primal.net',
  'wss://relay.ditto.pub',
] as const;

/** Deterministic small-int hash (FNV-1a, 32-bit) — id → notification id only, not security-sensitive. */
function hashToUint32(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/**
 * Where one contacts v2 grant's projection is published: every valid
 * configured write relay AND the grant's own relay (the one the app actually
 * reads, fixed at pairing). Mirrors `useContactProjections`' own I2 target
 * rule, so a write-relay-set edit after pairing can never orphan a grant on a
 * relay nobody in `relays.write` covers — including for the revocation
 * tombstone, which is the one publish that must reach the app.
 */
function contactsGrantPublishTargets(grant: AppGrantV2, writeRelays: string[]): string[] {
  const valid = writeRelays.filter(isValidRelayUrl);
  return Array.from(new Set(isValidRelayUrl(grant.relay) ? [...valid, grant.relay] : valid));
}

function requireNostrConnectRouteBackend(backend: SigningBackend): DecryptingSigningBackend {
  if (typeof (backend as Partial<DecryptingSigningBackend>).nip44Decrypt !== 'function') {
    throw new Error('Selected signer cannot serve NostrConnect requests because it does not support NIP-44 decrypt.');
  }
  return backend as DecryptingSigningBackend;
}

function formatNostrConnectServeStatus(
  status: BunkerServeStatus,
  expectedRelayUrl: string,
  expectedRoutePubkey: string,
): string {
  const actualRelay = status.relayUrl ?? 'none';
  const hasRoute = status.routePubkeys.some(pk => pk.toLowerCase() === expectedRoutePubkey.toLowerCase());
  const routeState = hasRoute ? 'route present' : `route missing (${status.routePubkeys.length} active)`;
  const notice = status.lastNotice ? `; relay notice: ${status.lastNotice.slice(0, 120)}` : '';
  return `phase ${status.phase}; relay ${actualRelay}; expected ${expectedRelayUrl}; ${routeState}${notice}`;
}

/** Scanner camera settings reach every QRScanner / CameraCard through context. */
export function App() {
  return (
    <ScannerSettingsProvider>
      <AppContent />
    </ScannerSettingsProvider>
  );
}

/** Installed-app icon and label by package, filled lazily on native only. null = none available. */
const placeAppCache = new Map<string, { icon: string | null; label: string | null }>();
const placeIconPending = new Set<string>();

function AppContent() {
  // Auth state (must be declared before hooks that depend on encryptionKey)
  const [encryptionKey, setEncryptionKey] = useState<string | null>(null);
  // Vault keys derived from this unlock key are remembered until lock (crypto-store).
  useEffect(() => { if (encryptionKey) rememberDerivedKeysFor(encryptionKey); }, [encryptionKey]);
  const [pendingEncryptionKey, setPendingEncryptionKey] = useState<string | null>(null);
  const inactivityTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Every auto-lock path goes through this: when a relay publish is armed or
  // in flight it is started at once and the lock waits for it (capped at
  // 5 s), so an edit made just before the app hid still reaches the relay.
  // Nothing pending ⇒ locks synchronously, as before. `setEncryptionKey` is a
  // stable setter, so creating this once in a ref initialiser is safe.
  const requestLockRef = useRef(createLockRequester({
    lock: () => setEncryptionKey(null),
    hasPending: hasPendingPublishes,
    epoch: () => encryptionKeyRef.current,
    flush: flushPendingPublishes,
  }));
  const handshakeForegroundRef = useRef(false);
  const inactivityTimeoutRef = useRef(INACTIVITY_TIMEOUT_MS);

  // Stay-awake window — foreground-only; holds off the inactivity auto-lock.
  const [stayAwakeUntil, setStayAwakeUntil] = useState<number | null>(null);
  const stayAwakeUntilRef = useRef<number | null>(null);
  stayAwakeUntilRef.current = stayAwakeUntil;
  /** End of the window during which a hidden app keeps its key for the phone apps it serves (NIP-55). */
  const phoneAppsUntilRef = useRef<number | null>(null);
  /** The phone-apps key was found expired and its lock asked for; cleared once the lock has rendered. */
  const phoneAppsLockPendingRef = useRef(false);
  /** When the app was last hidden; null while it has been visible since. */
  const hiddenAtRef = useRef<number | null>(null);
  /**
   * Whether the key held for phone apps has outlived its window. By the wall
   * clock, not a timer: a timer stops with the page when Chromium freezes it
   * (see src/lib/phone-apps-window.ts). Asked on visibility, on resume, and
   * before every NIP-55 request.
   */
  const phoneAppsKeyExpiredNow = useCallback(() => !!encryptionKeyRef.current && phoneAppsKeyExpired({
    now: Date.now(),
    hiddenAt: hiddenAtRef.current,
    until: phoneAppsUntilRef.current,
    exempt: backgroundServingRef.current || (stayAwakeUntilRef.current !== null && Date.now() < stayAwakeUntilRef.current),
    lockPending: phoneAppsLockPendingRef.current,
  }), []);
  /**
   * Drops the key at once. No publish flush first, unlike the other
   * auto-locks: this runs just before a NIP-55 answer, which must not be
   * made with a key whose window has ended.
   */
  const lockExpiredPhoneAppsKey = useCallback(() => {
    phoneAppsLockPendingRef.current = true;
    phoneAppsUntilRef.current = null;
    setEncryptionKey(null);
  }, []);
  /** Refuses the NIP-55 requests held for an unlock; set once the NIP-55 server below is up. */
  const refuseHeldNip55Ref = useRef<() => void>(() => {});

  // Native always-on serving (#APK): while true, the bunker serves with the
  // screen off — the foreground service + partial wake lock keep the WebView
  // alive, and the hide/idle auto-locks are suspended exactly like an active
  // stay-awake window. Native-only; never true on web.
  const [backgroundServing, setBackgroundServing] = useState(false);
  const backgroundServingRef = useRef(backgroundServing);
  backgroundServingRef.current = backgroundServing;
  const [bunkerReconnectNonce, setBunkerReconnectNonce] = useState(0);

  // Bunker panel pending arm — set when user clicks +X while locked and requests unlock.
  // After successful unlock, the panel reopens and arms with this value.
  const [pendingBunkerArm, setPendingBunkerArm] = useState<number | null>(null);
  // Always-on tapped while locked: turned on once the unlock lands.
  const [pendingAlwaysOnArm, setPendingAlwaysOnArm] = useState(false);

  // On-demand auth prompt — shown as an overlay when a signing operation needs the encryption key
  const [showAuthPrompt, setShowAuthPrompt] = useState(false);
  const [authPromptContext, setAuthPromptContext] = useState<PurposeContext | undefined>(undefined);
  const authResolverRef = useRef<((key: string | null) => void) | null>(null);

  /**
   * Request auth from the user. Returns the encryption key, or null if
   * cancelled/failed. Single-slot: if a prior auth prompt is still pending,
   * reject immediately so the caller can handle "auth busy" rather than
   * silently overwriting the earlier resolver and leaking its promise
   * (which would orphan any try/finally cleanup — e.g. temp signing backend
   * destruction).
   *
   * Optional `ctx` describes WHY the prompt is firing — see auth-purposes.ts.
   * When omitted, defaults to the generic "unlock-app" purpose, matching
   * pre-purpose-system behaviour.
   */
  const requestAuth = useCallback((ctx?: PurposeContext): Promise<string | null> => {
    if (encryptionKey) return Promise.resolve(encryptionKey);
    if (!isAuthSetUp()) return Promise.resolve(null);
    if (authResolverRef.current) return Promise.resolve(null);
    return new Promise((resolve) => {
      authResolverRef.current = resolve;
      setAuthPromptContext(ctx);
      setShowAuthPrompt(true);
    });
  }, [encryptionKey]);

  /** Always prompt for PIN/biometric, even if already unlocked. For sensitive reveals. */
  const requestFreshAuth = useCallback((ctx?: PurposeContext): Promise<string | null> => {
    if (!isAuthSetUp()) return Promise.resolve(null);
    if (authResolverRef.current) return Promise.resolve(null);
    return new Promise((resolve) => {
      authResolverRef.current = resolve;
      setAuthPromptContext(ctx);
      setShowAuthPrompt(true);
    });
  }, []);

  const handleAuthPromptUnlock = useCallback((key: string) => {
    setEncryptionKey(key);
    setShowAuthPrompt(false);
    setAuthPromptContext(undefined);
    // If there's a pending bunker arm (user clicked +X while locked), reopen panel and arm.
    if (pendingBunkerArm !== null) {
      setBunkerPanelOpen(true);
      setStayAwakeUntil(computeStayAwakeUntil(Date.now(), pendingBunkerArm));
      setPendingBunkerArm(null);
    }
    authResolverRef.current?.(key);
    authResolverRef.current = null;
  }, [pendingBunkerArm]);

  const handleAuthPromptCancel = useCallback(() => {
    setPendingBunkerArm(null);
    setPendingAlwaysOnArm(false);
    setShowAuthPrompt(false);
    setAuthPromptContext(undefined);
    authResolverRef.current?.(null);
    authResolverRef.current = null;
  }, []);
  // The person said no to the unlock itself. An app on this phone that
  // brought us up to unlock gets its answer now, a refusal, and is put back
  // in front, instead of waiting minutes on us. Not on the navigation-away
  // cancel below: that is the app moving, not the person declining.
  const handleAuthPromptDeclined = useCallback(() => {
    handleAuthPromptCancel();
    refuseHeldNip55Ref.current();
  }, [handleAuthPromptCancel]);
  const openAndroidApp = useCallback(() => {
    window.open(ANDROID_APP_URL, '_blank', 'noopener');
  }, []);
  const getVerifiedSavedInjectorRef = useRef<((eventJsons: string[]) => void) | null>(null);

  // PWA service worker registration. Poll for a freshly-deployed SW every 60s.
  // `useRegisterSW` otherwise only checks for a new worker at registration
  // (page load), and the manifest uses launch_handler 'navigate-existing'
  // (vite.config.ts), so relaunching the installed PWA can reuse the warm
  // running instance instead of cold-starting. Without this poll a warm client
  // never re-fetches sw.js, so `needRefresh` never flips and neither the
  // lock-transition auto-update (below) nor the update banner ever fires — the
  // build badge stays stuck on the old version/time/hash until a true cold
  // start, which 'navigate-existing' keeps avoiding. sw.js is served
  // `no-store`, so each update() reliably picks up the new worker.
  const { needRefresh, updateServiceWorker } = useSwUpdate();

  const { identity, loading: identityLoading, create, restore, restoreWithProfile, importNsec, importLiteMnemonic, addImportedPersona, addImportedPersonas, addHeartwoodKeyPersona, markBackedUp, switchPrimary, activateNaturalPerson, updatePhoto, updateDisplayName: updateDisplayNameRaw, addPersona: addPersonaRaw, setExtraPersonaHidden, removeExtraPersona, reorderExtraPersonas, applyRemotePersonas, setPersonaAvatar, clearPersonaAvatar, setPersonaContactAvatar, clearPersonaContactAvatar, setPersonaPublicProfile, clearPersonaPublicProfile, setSlotNip05Check, setSlotFollowsImport, reload: reloadIdentity } = useIdentity(encryptionKey,
    // `deleteOwnBlob` is declared further down; it only runs when a persona is deleted.
    { deleteBlob: (domain, hash, server) => deleteOwnBlob(domain, hash, server) });
  const activePubkey = identity ? getActivePubkey(identity) : undefined;
  const npActive = identity ? isNaturalPersonActive(identity) : false;
  // Session-level hide for the Android app promo. Snooze persistence lives in
  // localStorage (shouldPromoteAndroidApp); this state hides it immediately on
  // "Not now" without waiting for a re-read. Resets next session; the 30-day
  // localStorage snooze keeps it hidden across sessions.
  const [apkPromoDismissed, setApkPromoDismissed] = useState(false);
  // Spec §9 — one-release migration for identities created under the retired
  // no-lock tier. 'notice' shows the explanation; 'setup' runs SetupAuth over
  // the SAME encryption key (re-wrap, not re-key: contacts, credentials and
  // kens are all encrypted under it). Null once migrated, or for everyone else.
  const [legacyMigration, setLegacyMigration] = useState<'notice' | 'setup' | null>(null);
  const [legacyMigrationKey, setLegacyMigrationKey] = useState<string | null>(null);
  const [legacyMigrationError, setLegacyMigrationError] = useState('');
  // Latched once the probe has found a legacy row, so it decides ONCE. The
  // effect below re-runs on every new `identity` object (a sync-rail merge or
  // persona reconcile is enough) and `getAuthMethod()` reads 'grace' for the
  // whole of the setup screen, so without this — and without
  // `nextLegacyMigrationState`'s prev-wins fold — a mid-setup re-run would
  // discard the entered PIN, and one landing mid-`endGraceWithPin` would strand
  // the user: wrap done, grace handle gone, marker row still there.
  const legacyMigrationCheckedRef = useRef(false);

  useEffect(() => {
    if (!identity) return;
    if (legacyMigrationCheckedRef.current) return;
    // The stored auth method alone decides it. The per-identity marker row used
    // to be required too, which left an install whose row had already gone —
    // an interrupted migration — falling through to an `AuthScreen` it has no
    // PIN or biometric to answer. See `isLegacyUnprotectedInstall`.
    if (!isLegacyUnprotectedInstall(getAuthMethod())) return;
    legacyMigrationCheckedRef.current = true;
    setLegacyMigration(prev => nextLegacyMigrationState(prev, true));
  }, [identity]);

  // The recovered master key must never outlive a lock. Keyed on
  // `encryptionKey` ALONE so it fires on the lock transition and not on every
  // render while locked — a legacy identity whose key the auto-lock already
  // nulled is the common case here, and a broader dep list would wipe its
  // in-progress setup. An abandoned setup falls back to the notice, where one
  // tap re-recovers the key from the stored handle.
  useEffect(() => {
    if (encryptionKey) return;
    setLegacyMigrationKey(null);
    setLegacyMigration(prev => (prev === 'setup' ? 'notice' : prev));
  }, [encryptionKey]);
  const { members, addMember, reload: reloadContacts } = useContacts(activePubkey, encryptionKey);
  const { kens, addKen: addKenEntry, removeKen: removeKenEntry, reload: reloadKens } = useKens(activePubkey);
  const { preferences, loading: prefsLoading, setTheme, securityTier, wordCount, setSecurityTier, setRelayUrl, setRelays, blossomConsent, setBlossomConsent, setDefaultBlossomUrl, resetDefaultBlossomUrl, blurIdentityNames, setBlurIdentityNames, setHandshakeSeamGapMm, requireNpConfirmation, setRequireNpConfirmation, preferPersonaForSignIns, setPreferPersonaForSignIns, scannerIdleSeconds, setScannerIdleSeconds, scannerAutoStart, setScannerAutoStart, preferredPersonaPubkey, setPreferredPersonaPubkey, bunkerServerEnabled, setBunkerServerEnabled, setBackgroundBunkerEnabled, setStayAwakeEndsAt, setFallbackBunkerRelays, snoozeBackupNudge, noteDependantAdded, setContactPictureBackup, setHeartwoodOwnerStyle, setShowMyKeep, reloadPreferences } = usePreferences();
  usePublishScannerSettings(scannerIdleSeconds * 1000, scannerAutoStart);
  // One paired-child flag for the whole component (ledger T15). The signer-
  // status banner, the contacts-v2 import scope and every `isPairedChild ?`
  // branch below read THIS const — never a second copy of the same test.
  const isPairedChild = preferences.signingMode === 'paired-child';

  // A child's phone never renames a persona or adds one: the guardian names
  // and creates them on their phone (the persona inventory brings them here).
  // The UI already withholds both; these are the second lock, so no screen,
  // deep link or future caller can reach the writes.
  const updateDisplayName = useCallback((...args: Parameters<typeof updateDisplayNameRaw>): ReturnType<typeof updateDisplayNameRaw> => {
    if (isPairedChild) return Promise.reject(new Error(CHILD_SIDE_COPY.namesGuardianManaged));
    return updateDisplayNameRaw(...args);
  }, [isPairedChild, updateDisplayNameRaw]);
  const addPersona = useCallback((...args: Parameters<typeof addPersonaRaw>): ReturnType<typeof addPersonaRaw> => {
    if (isPairedChild) return Promise.reject(new Error(CHILD_SIDE_COPY.guardianManages));
    return addPersonaRaw(...args);
  }, [isPairedChild, addPersonaRaw]);

  // M1 (2026-07-02 audit): AppPreferences.bunkerUri carries a reusable
  // NIP-46 reauth secret and is encrypted at rest (see db.savePreferences).
  // On unlock: (a) migrate any pre-existing cleartext value into encrypted
  // storage, then (b) refresh `preferences` React state with the decrypted
  // URI so the handoff/reconnect call sites that read `preferences.bunkerUri`
  // keep working unchanged. Both steps are no-ops when there's nothing to do.
  useEffect(() => {
    if (!encryptionKey) return;
    const key = encryptionKey;
    void (async () => {
      await migrateCleartextBunkerUri(key).catch(() => {
        // Non-fatal — worst case the legacy cleartext value survives this
        // unlock and migrates on a later one.
      });
      await reloadPreferences(key);
    })();
  }, [encryptionKey, reloadPreferences]);

  // Cross-device contacts sync, Phase 1.
  // Uses the NP backend (bunker / nip07 / local, in priority order).
  // Relay URL falls back to the app default when preferences haven't loaded.
  // Documents belong to the real identity, never to whichever keypair happens
  // to be primary (spec §7.3). No app surface writes documents today, so this
  // read-side pin cannot orphan an existing record.
  const { documents } = useDocuments(identity?.naturalPerson.publicKey, encryptionKey);
  const { credentials, addCredential, refresh: reloadCredentials } = useCredentials(encryptionKey);
  const { clients: connectedClients, loading: connectedClientsLoading, disconnect: disconnectClient } = useConnectedClients();
  const { policies: originPolicies, recordSignIn: recordOriginSignIn, setPinned: setOriginPinned } = useOriginPolicies();
  const knownPlaces = useKnownPlaces(encryptionKey);
  const { badge: ownBadge } = useOwnBadge(activePubkey, preferences.relayUrl);
  // Pro persona pubkey — null until identity is loaded and Pro persona derived.
  // Separate from NP pubkey; used for all Pro-surface acts (§4.5).
  const [proPersonaPubkey, setProPersonaPubkey] = useState<string | null>(null);
  // Widened to DecryptingSigningBackend so a Heartwood router-backed backend
  // (bunker mode, family-bunker §11.1.3) can be assigned here alongside the
  // local-mode LocalSigningBackend — both satisfy the interface.
  const [proBackend, setProBackend] = useState<DecryptingSigningBackend | null>(null);
  // Current roster for LeadAddStaff — fetched from relay before entering the page
  // to prevent the append replacing the entire existing roster (§6.9 fix).
  // null = not yet fetched; [] = fetched and empty (first-time add); populated = fetched members.
  const [leadAddStaffRoster, setLeadAddStaffRoster] = useState<RosterMember[] | null>(null);
  const [leadAddStaffRosterLoading, setLeadAddStaffRosterLoading] = useState(false);
  // Current roster+delegates for LeadManageDelegates — same fetch-then-update pattern.
  const [manageDelegatesRoster, setManageDelegatesRoster] = useState<{ members: RosterMember[]; delegates: string[] } | null>(null);
  const [manageDelegatesLoading, setManageDelegatesLoading] = useState(false);

  const { anchor: proAnchor, isLoading: proAnchorLoading, publish: proAnchorPublish } = useProRoleAnchor(
    proPersonaPubkey
  );

  // Roster-watch: on unlock, check relay for firm roster and promote pending
  // self-cert credentials to confirmed when the chain is complete. Spec §6.10.5.
  const { runPromotionCheck } = useRosterWatch(
    proPersonaPubkey,
    credentials,
    encryptionKey,
    () => { void reloadCredentials(); },
  );

  // Trigger roster promotion check whenever the Pro persona pubkey becomes
  // available (i.e. on unlock) and credentials have loaded.
  useEffect(() => {
    if (proPersonaPubkey && encryptionKey && credentials.length > 0) {
      void runPromotionCheck();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [proPersonaPubkey, encryptionKey]);

  // Derive sub-role pending state from issued self-cert credentials.
  // If the user has Pro persona but no confirmed anchor, and has issued at least
  // one pending self-cert credential, we route to SubRoleProDashboard. (§6.10.9)
  const pendingSelfCertCredentials = credentials.filter(
    c => c.verifierStatus === 'pending' && c.pendingIssuedAt !== undefined,
  );
  const hasPendingSelfCert = pendingSelfCertCredentials.length > 0;
  // Extract claimed firm/role/profession from the first pending self-cert credential's event tags.
  const firstSelfCertEvent = hasPendingSelfCert
    ? (() => {
        try { return JSON.parse(pendingSelfCertCredentials[0].event) as { tags?: string[][] }; }
        catch { return null; }
      })()
    : null;
  const selfCertClaimedFirm = firstSelfCertEvent?.tags?.find(t => t[0] === 'claimed-firm')?.[1] ?? '';
  const selfCertClaimedFirmKind = firstSelfCertEvent?.tags?.find(t => t[0] === 'claimed-firm-kind')?.[1] ?? 'URN';
  const selfCertClaimedRole = firstSelfCertEvent?.tags?.find(t => t[0] === 'claimed-role')?.[1] ?? '';
  // Profession kind is stored in the anchor data when available; otherwise infer from firm kind.
  const selfCertProfessionKind =
    selfCertClaimedFirmKind === 'URN' ? 'school' :
    selfCertClaimedFirmKind === 'CQC-ProviderID' ? 'gp-practice' :
    selfCertClaimedFirmKind === 'SRA-FirmNumber' ? 'solicitor-firm' :
    'school';

  // Derive confirmed sub-role state — credentials promoted from pending by useRosterWatch.
  // A confirmed sub-role has at least one credential with verifierStatus: 'confirmed'
  // and pendingIssuedAt set (indicating it was originally a self-cert that got promoted).
  // Phase 7, Task 16.
  const confirmedSelfCertCredentials = credentials.filter(
    c => c.verifierStatus === 'confirmed' && c.pendingIssuedAt !== undefined,
  );
  const isChainConfirmedSubRole = confirmedSelfCertCredentials.length > 0 && !proAnchor;
  const firstConfirmedSelfCertEvent = isChainConfirmedSubRole
    ? (() => {
        try { return JSON.parse(confirmedSelfCertCredentials[0].event) as { tags?: string[][] }; }
        catch { return null; }
      })()
    : null;
  const confirmedSelfCertClaimedFirm = firstConfirmedSelfCertEvent?.tags?.find(t => t[0] === 'claimed-firm')?.[1] ?? selfCertClaimedFirm;
  const confirmedSelfCertClaimedFirmKind = firstConfirmedSelfCertEvent?.tags?.find(t => t[0] === 'claimed-firm-kind')?.[1] ?? selfCertClaimedFirmKind;
  const confirmedSelfCertClaimedRole = firstConfirmedSelfCertEvent?.tags?.find(t => t[0] === 'claimed-role')?.[1] ?? selfCertClaimedRole;

  // Dependant management
  // Always use NP pubkey for dependant lookup — dependants are stored with guardianPubkey
  // as the NP key, so switching to persona must not lose sight of them.
  const guardianNpPubkey = identity?.naturalPerson.publicKey;
  const { dependants, loading: dependantsLoading, loadedWithKey: dependantsLoadedWithKey, addDependant, importDependant, removeDependant: removeDependantRecord, updateAutonomyStage, updateAuditVisibility, updatePetitionOnDeny, updateDependantName, updateDependantPhoto, switchDependantPrimary, updateDependantPersonaName, activateDependantNaturalPerson, addDependantPersona, updatePersonaVisibility, removeDependantExtraPersona, removeChildDevicePersona, reorderDependants, ensureDependantBunkerEndpoint, clearDependantBunkerEndpoint, saveDependantPairingSecret, bindDependantBunkerClient, setDependantPersonaAvatar, clearDependantPersonaAvatar, setDependantPersonaContactAvatar, clearDependantPersonaContactAvatar, setDependantPersonaBackdrop, setDependantPersonaPublicProfile, clearDependantPersonaPublicProfile, setDependantSlotNip05Check, setDepExtraPersonaHidden, reload: reloadDependants, loadFreshDependants, mutateDependantRecord, clearDependantBackdrops } = useDependants(
    guardianNpPubkey, identity?.id, encryptionKey,
    // `deleteOwnBlob` is declared just below; it only runs when a removal or an unpair fires.
    { deleteBlob: (domain, hash, server) => deleteOwnBlob(domain, hash, server) },
  );

  // Blossom blob deletion (design 2026-10-07 §2). Signs with the HMAC uploader
  // of the blob's domain and refuses any blob a stored slot still references
  // (R1). `deleteOwnedBlob` never throws, so a delete never blocks the save or
  // remove it follows. `key` is for a handler that just unlocked on demand.
  // With no key (locked, or a handler that never had one) nothing is sent and the
  // answer is `kept`: silent, never a "Couldn't delete" line (M1). The default
  // reads the live key, so a closure kept across a lock cannot delete after it.
  const deleteOwnBlob = (domain: string, hash: string, server: string, key: string | null = encryptionKeyRef.current): Promise<DeleteOutcome> =>
    deleteOwnedBlob({ hash, server, domain, encryptionKey: key });
  // A guardian-set card backdrop for a dependant's persona goes to the child's
  // phone, encrypted, over the persona inventory. This is the card-to-child link
  // `useCardBackdrop` reads from context; a paired-child install gets none, so it
  // never uploads. The key is read live at send time, and the upload is signed by
  // the backdrop-domain HMAC uploader (never a key derived from the content key).
  const dependantBackdropLookup = useMemo(() => buildDependantBackdropLookup({
    isPairedChild,
    dependants,
    getKey: () => encryptionKeyRef.current,
    blossomUrl: preferences.defaultBlossomUrl ?? DEFAULT_BLOSSOM_URL,
    blossomConsent,
    setSlot: (depId, target, meta, sentDigest, stillCurrent) => setDependantPersonaBackdrop(depId, target, meta
      ? { hash: meta.hash, blossomUrl: meta.blossomUrl, keyHex: meta.keyHex, updatedAt: meta.updatedAt, sentDigest }
      : null, { stillCurrent }),
    deleteBlob: (domain, hash, server) => deleteOwnBlob(domain, hash, server),
  // `deleteOwnBlob` reads the live key from a ref, so it is not a dependency.
  }), [isPairedChild, dependants, preferences.defaultBlossomUrl, blossomConsent, setDependantPersonaBackdrop]);
  // Backdrops picked while no phone was paired (or before a re-pair) go out on their
  // own once the dependants are loaded: the slots whose card would read "Send to ...".
  const backdropSlotPubkeys = useMemo(() => dependants.flatMap(d => [
    d.persona.publicKey, d.naturalPerson.publicKey, ...(d.extraPersonas ?? []).map(p => p.publicKey),
  ]), [dependants]);
  useBackdropBackfill({
    enabled: !isPairedChild && blossomConsent && dependantsLoadedWithKey && !!encryptionKey,
    encryptionKey,
    slotPubkeys: backdropSlotPubkeys,
    lookup: dependantBackdropLookup,
  });
  // Home-ring backup nudge (spec §10) — replaces the retired no-lock nag in
  // the same slot. `identity` and `encryptionKey` gate it to the unlocked,
  // loaded state; the rule itself lives in `shouldShowBackupNudge`. Holding a
  // dependant makes the identity worth losing regardless of age or site
  // count, so `dependantCount` is threaded through as well.
  // The words the add-dependant flow offers after creation (design §3.3).
  // Memoised: `toRecoveryWords` runs BIP-39 PBKDF2 synchronously, which must
  // not happen on every render of a page that only shows the result once.
  const addDependantRecoveryWords = useMemo<string[] | null>(() => {
    if (!identity?.mnemonic || identity.backedUp === true) return null;
    try {
      const words = toRecoveryWords(identity.mnemonic).split(' ');
      return words.length > 0 ? words : null;
    } catch {
      return null;
    }
  }, [identity?.mnemonic, identity?.backedUp]);
  const showBackupNudge = !!identity && !!encryptionKey && shouldShowBackupNudge({
    backedUp: identity.backedUp === true,
    // A Signet mnemonic or an imported nsec's own raw-nsec words (§W1). A
    // signer/extension-held key has nothing here to write down.
    hasRecoveryWords: recoveryWordsSource(identity) !== null,
    isPairedChild: preferences.signingMode === 'paired-child',
    createdAtSeconds: identity.createdAt,
    signedInSiteCount: new Set(knownPlaces.places.filter(p => p.kind === 'sign-in' && p.origin).map(p => p.origin)).size,
    snoozedUntilMs: preferences.backupNudgeSnoozedUntil,
    nowMs: Date.now(),
    dependantCount: dependants.length,
  });
  // Refs threaded into navigation so hardware/browser back can be PIN-gated
  // while child-mode is active. The targets (carousel.childMode, handleExitChildMode)
  // are defined later in the function body — assignment at render time is enough
  // since the refs are only read inside the popstate handler.
  const childModeActiveRef = useRef(false);
  const attemptExitChildModeRef = useRef<() => void>(() => {});
  // Hardware/browser back while a sign-in approval is in flight is pinned
  // like a bounded session and does nothing — the approval owns the answer.
  const authApprovalInFlightRef = useRef<() => boolean>(() => false);
  // The page, its parameter and the dependant scope move together
  // (src/lib/dependant-scope.ts, src/lib/page-params.ts): management pages
  // borrow a dependant's id with openDependantPage, reaching home puts the
  // earlier scope back, and back/forward re-shows each page under the
  // dependant, and with the target, it was opened for. The hook exposes no
  // raw page or scope setter; go through these.
  const {
    page, pageParam, navigateTo, navigateBack, navigateReplace, openDependantPage,
    activeDependantId, chooseDependantScope, borrowActiveDependantId, keepActiveDependantId, endDependantScope,
  } = useAppNavigation({
    isLive: id => dependants.some(d => d.id === id),
    isScopeLocked: () => childModeActiveRef.current,
    // A child's own install has no dependants; its activity and permissions pages stand alone.
    needsDependant: p => !isPairedChild && !childDirect && pageNeedsDependant(p),
    isPageParamLive: (p, param) => isPageParamLive(p, param, { identity, dependants }),
    isBounded: () => childModeActiveRef.current || authApprovalInFlightRef.current(),
    onAttemptBoundaryExit: () => {
      if (authApprovalInFlightRef.current()) return;
      attemptExitChildModeRef.current();
    },
  });
  // Every removal of a dependant on this device ends it as a scope for the
  // session (a sync may merge the record back; it must not become "Managing"
  // them again). The hook's own remover is not called anywhere else.
  const removeDependant = useCallback(async (dependantId: string, opts?: { keepBlobs?: boolean }) => {
    // finally: the record is deleted before the hook's follow-up steps, so a
    // throw from one of those must still end the scope.
    try {
      await removeDependantRecord(dependantId, opts);
    } finally {
      endDependantScope(dependantId);
    }
  }, [removeDependantRecord, endDependantScope]);
  // The targets of the pages that carry one (src/lib/page-params.ts), read
  // from the entry on screen, never from state a later visit overwrites.
  // Memoised on the entry's parameter so a page's props keep their identity
  // across renders (the handshake's card info feeds a live session).
  const personaAdvancedRoute = useMemo(() => page === 'persona-advanced' ? personaAdvancedRouteOf(pageParam) : null, [page, pageParam]);
  const activationRoute = useMemo(() => page === 'activate-real-identity' ? activationRouteOf(pageParam) : null, [page, pageParam]);
  const handshakeRoute = useMemo(() => page === 'contact-handshake' ? handshakeRouteOf(pageParam) : null, [page, pageParam]);
  /** Open a slot's Advanced page under its own scope: the dependant's, or the owner's. */
  const openPersonaAdvanced = useCallback((route: import('./types').PersonaAdvancedRoute) => {
    openDependantPage('persona-advanced', route.depPubkey ?? null, route);
  }, [openDependantPage]);
  const activeDependant = activeDependantId ? dependants.find(d => d.id === activeDependantId) ?? null : null;


  // Carousel state (identity ring + card column) — lifted to App so we can
  // inline-approve auth requests from whichever row the user has swiped to.
  const [botsVersion, setBotsVersion] = useState(0);
  const [botsChangeVersion, setBotsChangeVersion] = useState(0);
  const [pendingBotContacts, setPendingBotContacts] = useState<string>();
  const botInventory = useBotInventory(preferences.signingMode === 'paired-child' ? null : identity?.naturalPerson.publicKey ?? null, encryptionKey, botsVersion);
  // A51 defence in depth: a direct child's cards come only from the personas
  // its rules allow (routes are built from the same list). The rules are read
  // further down (`childDeviceLink`), so they reach the carousel through this
  // state, set by an effect there. Null = no filter.
  const [childCarouselAllowCsv, setChildCarouselAllowCsv] = useState<string | null>(null);
  const [childCarouselBound, setChildCarouselBound] = useState<string | null>(null);
  const childCarouselAllowed = useMemo(
    () => (childCarouselAllowCsv === null ? null : new Set(childCarouselAllowCsv.split(',').filter(Boolean))),
    [childCarouselAllowCsv],
  );
  // Child mode as last saved on this phone, read without the key (see the effect that reads it
  // further down): `undefined` until read, null when there is none. Declared here because the
  // ring must not be the guardian's while a saved child mode waits for its restore.
  const [savedChildMode, setSavedChildMode] = useState<ChildModeSignInDependant | null | undefined>(undefined);
  const carousel = useCarousel(identity, dependants, botInventory, childCarouselAllowed, childCarouselBound, savedChildMode !== null);
  // The identities whose cards list places in Where you're known (owner rows;
  // a dependant's card lists none). Read when a hand-off record is kept.
  const placeCardPubkeys = useMemo<ReadonlySet<string>>(() => new Set(carousel.rows
    .filter(r => r.type !== 'add')
    .map(r => resolveActiveIdentity(r))
    .filter(x => !x.isDependant && !!x.publicKey)
    .map(x => x.publicKey.toLowerCase())), [carousel.rows]);
  const placeCardPubkeysRef = useRef(placeCardPubkeys);
  placeCardPubkeysRef.current = placeCardPubkeys;
  // Refs so the __TEST__ harness (registered once) always accesses fresh values
  const identityRef = useRef(identity);
  identityRef.current = identity;
  const addCredentialRef = useRef(addCredential);
  addCredentialRef.current = addCredential;

  // PWA update refs (avoid stale closures in effects)
  const encryptionKeyRef = useRef(encryptionKey);
  encryptionKeyRef.current = encryptionKey;
  // Gap 5: once per unlock, delete the uploads a lock (or an unreachable server)
  // left on Blossom with nothing pointing at them (`blob-orphan:` rows). Bound
  // to this unlock's key; the sweep stops as soon as that key is no longer
  // live. A paired-child install never uploads, so it has nothing to sweep.
  const orphanSweepDoneRef = useRef(false);
  useEffect(() => {
    if (!encryptionKey) { orphanSweepDoneRef.current = false; return; }
    if (isPairedChild || orphanSweepDoneRef.current) return;
    orphanSweepDoneRef.current = true;
    const key = encryptionKey;
    void sweepOrphanBlobs({
      deleter: (domain, hash, server) => deleteOwnedBlob({ hash, server, domain, encryptionKey: key }),
      isLive: () => encryptionKeyRef.current === key,
    });
  }, [encryptionKey, isPairedChild]);
  // Owner-only recovery operations recheck identity/unlock after each await.
  async function authenticateWrappedBackup() {
    const ownerId = identityRef.current?.id;
    const key = await requestFreshAuth({purpose: 'reveal-recovery-words', scope: 'key'});
    const owner = identityRef.current;
    if (!key || encryptionKeyRef.current !== key || !owner || owner.id !== ownerId || !owner.mnemonic || owner.isChild) {
      throw new Error('Unlock the owner Signet with local recovery words first.');
    }
    return {owner, key, checkCurrent: () => {
      if (encryptionKeyRef.current !== key || identityRef.current?.id !== owner.id || identityRef.current?.mnemonic !== owner.mnemonic) {
        throw new Error('Signet changed or locked during backup.');
      }
    }};
  }
  if (!encryptionKey) phoneAppsLockPendingRef.current = false;
  const needRefreshRef = useRef(needRefresh);
  needRefreshRef.current = needRefresh;

  /** The page on screen, for callbacks that must not navigate away from somewhere else (M11). */
  const pageRef = useRef<Page>(page);
  pageRef.current = page;
  const ceremonyDependantRef = useRef<DependantIdentity | null>(null);
  if (page === 'transition-ceremony' && activeDependant && encryptionKey) ceremonyDependantRef.current = activeDependant;
  if (page !== 'transition-ceremony' || !encryptionKey) ceremonyDependantRef.current = null;
  const ceremonyDependant = page === 'transition-ceremony' ? activeDependant ?? ceremonyDependantRef.current : null;
  const [independenceArchives, setIndependenceArchives] = useState<IndependenceArchive[]>([]);
  useEffect(() => {
    let cancelled = false;
    setIndependenceArchives([]);
    if (page !== 'family-list' || !identity || !encryptionKey) return;
    void listIndependenceArchives(identity.naturalPerson.publicKey, encryptionKey).then(rows => {
      if (!cancelled) setIndependenceArchives(rows);
    }).catch(() => { /* Archives are optional; never present unreadable rows. */ });
    return () => { cancelled = true; };
  }, [page, identity?.naturalPerson.publicKey, encryptionKey]);
  handshakeForegroundRef.current = page === 'contact-handshake' && !!encryptionKey;
  const [selectedContactId, setSelectedContactId] = useState<string | null>(null);
  const [selectedKenPubkey, setSelectedKenPubkey] = useState<string | null>(null);
  const [selectedCredential, setSelectedCredential] = useState<StoredCredential | null>(null);
  const [powerMode, setPowerMode] = useState(false);
  // Single-shot deep-link target for GuardianSettings — set when the
  // carousel SettingsCard "Edit name" button on a dep persona row is
  // tapped, consumed by GuardianSettings on mount so it scrolls to +
  // focuses the right name editor.
  const [pendingPersonaFocus, setPendingPersonaFocus] = useState<string | null>(null);
  /**
   * Routing state for the EditPublicProfile page. `target` names the slot
   * ('natural-person' / 'persona' / 'professional-persona' / extra-persona
   * pubkey hex). `viewer` selects the editor's behaviour:
   *   - 'paired-child': kid's read-only view of a profile their guardian set up
   *   - 'race-recover': Load-latest / Keep-mine modal entered from
   *     PersonaAdvanced's PublishBlock when a §5.3 race is detected
   *     (TODO Phase 2F — entry point not wired this chunk).
   *
   * Phase 2 T28 narrowing: the field editor has moved to the persona card
   * (SlotProfileFields, T21) and the Publish flow to PersonaAdvanced
   * (PublishBlock, T23), so 'self' and 'guardian-of-dep' modes no longer
   * route here.
   */
  const [pendingPublicProfileTarget, setPendingPublicProfileTarget] = useState<{
    target: string;
    viewer: 'paired-child' | 'race-recover';
    depPubkey?: string;
  } | null>(null);
  // The Persona Advanced slot, the handshake persona and the activation
  // target / return page are history-entry parameters now
  // (`personaAdvancedRoute`, `handshakeRoute`, `activationRoute` above).
  // Bump counter that forces the kid's bunker-setup effect to rebuild from
  // a freshly-updated PairedChildRecord. Incremented by handleRepairChild
  // See deps on the big signing-backend effect
  // near `identity?.encrypted, encryptionKey, activeDependantId`.
  const [pairedChildBumpCounter, setPairedChildBumpCounter] = useState(0);
  const [inventoryMergeCount, setInventoryMergeCount] = useState(0);
  // One-shot anchor for SecuritySettings sub-sections. Set by callers that
  // route INTO Security settings to focus a specific control (currently just
  // the Bunker toggle from dep-pairing "Open Security" CTAs).
  // Consumed by SecuritySettings on mount; null otherwise.
  const [pendingSecurityFocus, setPendingSecurityFocus] = useState<string | null>(null);
  /** Contact policy map for dependants — keyed by dependant pubkey. Loaded on demand. */
  const [childSettingsMap, setChildSettingsMap] = useState<Map<string, ChildSettingsType>>(new Map());
  /**
   * R-34: the dependant ids whose `ChildSettings` read has actually COMPLETED.
   * Distinct from `childSettingsMap`, which holds only those that had a stored
   * row — a dependant with no row is a legitimate `DEFAULT_CHILD_CEILING`, but
   * a dependant whose read has not happened yet (or threw) is not, and must
   * not have a projection published under a stand-in ceiling.
   */
  const [childSettingsResolved, setChildSettingsResolved] = useState<Set<string>>(new Set());
  /** Tier-1 gate result for the cross-family contacts manager — cleared on leaving the page. */
  const [familyContactsUnlocked, setFamilyContactsUnlocked] = useState(false);
  /** Deferred persona switch — applied visually immediately, persisted when encryptionKey becomes available */
  const [pendingKeypairSwitch, setPendingKeypairSwitch] = useState<'natural-person' | 'persona' | null>(null);
  const [pendingVerifyRequest, setPendingVerifyRequest] = useState<VerifyRequest | null>(null);
  /** True when the pending verify request arrived via the ?verify= URL mount handler; triggers redirect-back on approve/deny. */
  const [verifyArrivedViaUrl, setVerifyArrivedViaUrl] = useState(false);
  const [pendingConnectRequest, setPendingConnectRequestState] = useState<NostrConnectRequest | null>(null);
  // Written synchronously (never from render) so an approval that waited for
  // its signer can tell at once whether this request is still the one pending.
  const pendingConnectRequestRef = useRef<NostrConnectRequest | null>(null);
  const setPendingConnectRequest = useCallback((request: NostrConnectRequest | null) => {
    pendingConnectRequestRef.current = request;
    setPendingConnectRequestState(request);
  }, []);
  // One answer per connect request (approve XOR cancel), keyed per request
  // object — the same guard sign-in uses (see connect-delivery.ts).
  const connectSettlementRef = useRef(new AuthRequestSettlement());
  // Route each connect approval installed, so Cancel can take it down at once.
  const connectRouteTrackerRef = useRef(new ConnectRouteTracker());
  /**
   * A parsed companion-rail pairing request (`signet-grant:` scheme), set by
   * the QR-scan / `?pair=1` entry point (companion-data-rail-plan Task 12)
   * and consumed by `ApproveCompanionGrant`. No entry point sets this yet —
   * this task only wires the confirm screen + approve action.
   */
  const [pendingPairingRequest, setPendingPairingRequest] = useState<PairingRequest | null>(null);
  /**
   * A contacts v2 pairing request (`v=2` on the same `signet-grant:` carrier),
   * set only by the SDK parser via `companion-pair-v2.ts` — never hand-built.
   * `ContactsGrantApprove` renders `appName` without re-sanitising it, so the
   * parser's own `sanitizeWireText` has to be the only way a value reaches it.
   */
  const [pendingContactsGrantV2, setPendingContactsGrantV2] = useState<PairingRequestV2 | null>(null);
  /**
   * SDK B1/F1 pairing verification-code check. Set by
   * `handleApproveContactsGrantV2` on EVERY path where the ack landed (the
   * normal finish and the first-projection-failed teardown), holding the
   * four values `pairingCode`/`matchesPairingCode` compare against and,
   * where relevant, the teardown's own error copy — carried as
   * `followUpError` rather than applied immediately, since it is applied
   * only once the check page itself finishes (`handleContactsGrantCodeDone`).
   * In memory only, never persisted; not tied to a lock-clearing effect
   * because `pendingContactsGrantV2` above has none either.
   */
  const [contactsGrantCodeCheck, setContactsGrantCodeCheck] = useState<ContactsGrantCodeCheck | null>(null);
  /**
   * R-33: a v2 pairing request parsed by a MOUNT carrier (the `?pair=1` web
   * URL, or the native launch URL), held until `preferences` and the
   * dependant roster have actually loaded. Both carriers are registered above
   * the `identityLoading || prefsLoading` early return, so on a cold start
   * they see `signingMode` at its bare default and an empty roster — which
   * made the paired-child gate a no-op and pre-selected the owner's own
   * directory for an app that asked for a child's.
   */
  const [heldContactsGrantV2, setHeldContactsGrantV2] = useState<PairingRequestV2 | null>(null);
  /**
   * R-35: TWO grant counters, not one.
   *
   * `contactsGrantsSetVersion` moves only when the SET of grants changes — one
   * approved, revoked, forgotten, or adopted off the rail. It drives the
   * proposal inbox's subscriptions and the grants rail's fetch, both of which
   * are per-grant and so genuinely have to be rebuilt when the set moves.
   *
   * `contactsGrantRowsVersion` moves for ANY row write, the set changes
   * included — an app label the inbox wrote, a `seenOperationIds` update, a
   * publish-state stamp. It drives only the projections' `changeToken` and the
   * connected-apps list's re-read, neither of which tears anything down.
   *
   * B/I4 is why they are separate: the inbox's own success path wrote a label
   * and bumped the single counter, which was in its OWN effect's dependency
   * list — so applying a `rename-app-label` scheduled the teardown of the run
   * still processing the batch. Both of that run's cancellation guards then
   * bailed, and a batch with two or more outcomes could drop its
   * `appLabels`/`seenOperationIds` write entirely; the next run re-fetched the
   * same replaceable event with a fresh `seenEvents`, re-accepted the rename
   * against a map that was never written, and bumped again. Even the
   * single-outcome case tore down and rebuilt every grant's subscription and
   * re-fetched every grant's backlog for a label change.
   */
  const [contactsGrantsSetVersion, setContactsGrantsSetVersion] = useState(0);
  const [contactsGrantRowsVersion, setContactsGrantRowsVersion] = useState(0);
  /** The grant set changed — implies a row change too. */
  const bumpContactsGrantSet = useCallback(() => {
    setContactsGrantsSetVersion((v) => v + 1);
    setContactsGrantRowsVersion((v) => v + 1);
  }, []);
  /** A row changed but the set did not. Never rebuilds a subscription. */
  const bumpContactsGrantRows = useCallback(() => setContactsGrantRowsVersion((v) => v + 1), []);
  /**
   * Bumped ONLY by block / unblock / revoke. `useContactProjections` publishes
   * a safety change at once — no jitter, and no hash-dedupe — so this must
   * never move for an ordinary edit.
   */
  const [contactsSafetyToken, setContactsSafetyToken] = useState('0');
  const bumpContactsSafety = useCallback(
    (reason: string) => setContactsSafetyToken(`${reason}:${Date.now()}`), [],
  );
  /** The grants rail's own byte-fitting state, fed by `onBackupStateChange`. */
  const [contactsGrantsBackupState, setContactsGrantsBackupState] = useState<ContactGrantsRailBackupState>('ok');
  /**
   * Optional `callback=` URL from the outer `?nostrconnect=` redirect
   * If present and valid, the user is
   * redirected to `callback + '?status=approved'` after successful
   * pairing, or `?status=denied` on deny — solving the "stranded on
   * mysignet.app after approving" desktop UX gap that matchpass-app's
   * `target=_blank` workaround alone couldn't fix.
   */
  const [pendingConnectCallback, setPendingConnectCallback] = useState<string | null>(null);
  /**
   * True when the pending `?nostrconnect=` request arrived by Android App Link
   * (another app launched us, e.g. an "Open My Signet" button). Once the user
   * approves or denies, the APK steps back to that app, as the NIP-55 server
   * does for intents. A pairing scanned or pasted inside Signet stays put.
   */
  const connectCameByIntentRef = useRef(false);
  /** Shown from the guardian banner when the guardian wants to hand the phone
   *  to a different dependant without exiting child-mode (spec §2). */
  const [showHandoffPicker, setShowHandoffPicker] = useState(false);
  const [bunkerPanelOpen, setBunkerPanelOpen] = useState(false);
  /**
   * Carousel-row selection captured when a nostrconnect:// QR is scanned.
   * Threads the row-at-scan-time through to ApproveConnect so NIP-46 pairings
   * sign with the persona (or other keypair) the user had active, not the
   * persisted primaryKeypair. Mirrors the kind-21236 auth flow's behaviour.
   */
  const [pendingConnectSelection, setPendingConnectSelection] = useState<AuthSelection | null>(null);
  const [nostrConnectServeRelayUrl, setNostrConnectServeRelayUrl] = useState<string | null>(null);
  const [nostrConnectTransientRoute, setNostrConnectTransientRoute] = useState<BunkerRoute | null>(null);
  const nostrConnectTransientRouteDestroyRef = useRef<(() => void) | null>(null);
  const nostrConnectTransientRoutePubkeyRef = useRef<string | null>(null);
  const nostrConnectServeRelayClearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [pendingAuthRequest, setPendingAuthRequestState] = useState<AuthRequest | LoginRequest | null>(null);
  /**
   * Selection captured at the moment a Sign-in QR was scanned from the carousel.
   * Mirrors `pendingConnectSelection` for the nostr-connect path. The carousel's
   * `row` integer can drift between scan and approve when an unrelated state
   * update (e.g. `useDependantsSync`'s post-merge reload) rebuilds `carousel.rows`,
   * which used to silently land the user back on the guardian's NP default.
   * Capturing here pins the persona the user actually scanned from.
   */
  const [pendingAuthSelection, setPendingAuthSelection] = useState<AuthSelection | null>(null);

  // Identifies one installed transient route, so a rollback can remove the
  // route IT installed and never a newer one for the same persona.
  const nostrConnectTransientRouteTokenRef = useRef(0);
  const installNostrConnectTransientRoute = useCallback((
    backend: DecryptingSigningBackend,
    destroyOnClear: boolean,
  ): number => {
    nostrConnectTransientRouteDestroyRef.current?.();
    nostrConnectTransientRouteDestroyRef.current = destroyOnClear ? () => backend.destroy() : null;
    nostrConnectTransientRoutePubkeyRef.current = backend.activePublicKeyHex;
    const token = ++nostrConnectTransientRouteTokenRef.current;
    setNostrConnectTransientRoute({
      pubkey: backend.activePublicKeyHex,
      backend,
    });
    return token;
  }, []);

  const clearNostrConnectTransientRoute = useCallback((pubkey?: string) => {
    const activePubkey = nostrConnectTransientRoutePubkeyRef.current;
    if (pubkey && activePubkey && activePubkey.toLowerCase() !== pubkey.toLowerCase()) return;
    const destroy = nostrConnectTransientRouteDestroyRef.current;
    nostrConnectTransientRouteDestroyRef.current = null;
    nostrConnectTransientRoutePubkeyRef.current = null;
    setNostrConnectTransientRoute(null);
    destroy?.();
  }, []);

  /** Clear the transient route only if it is still the one `token` installed. */
  const clearNostrConnectTransientRouteByToken = useCallback((token: number) => {
    if (nostrConnectTransientRouteTokenRef.current !== token) return;
    if (!nostrConnectTransientRoutePubkeyRef.current) return;
    const destroy = nostrConnectTransientRouteDestroyRef.current;
    nostrConnectTransientRouteDestroyRef.current = null;
    nostrConnectTransientRoutePubkeyRef.current = null;
    setNostrConnectTransientRoute(null);
    destroy?.();
  }, []);

  useEffect(() => () => {
    nostrConnectTransientRouteDestroyRef.current?.();
    nostrConnectTransientRouteDestroyRef.current = null;
    nostrConnectTransientRoutePubkeyRef.current = null;
  }, []);
  /**
   * Captures the error message when the carousel-overlay quick-approve path
   * (`handleApproveFromCarousel`) catches a throw from `handleApproveAuth`
   * and bounces the user to the full picker. Without this the cause was
   * silently swallowed and the user just saw "picker appeared, no idea why."
   * Surfaced via the `initialError` prop on ApproveAuth; cleared when the
   * auth request is otherwise resolved.
   */
  const [pickerInitialError, setPickerInitialError] = useState<string | null>(null);
  // Reset the picker error whenever the auth request itself goes away — covers
  // every deny / approve / cancel path without needing to thread a clear into
  // each cleanup block individually.
  useEffect(() => {
    if (!pendingAuthRequest) setPickerInitialError(null);
  }, [pendingAuthRequest]);
  // ...and when a NEW request replaces the one on screen: the error belonged
  // to the old request, and nothing else would clear it while one stays up.
  const pickerErrorRequestKey = pendingAuthRequest ? authRequestKey(pendingAuthRequest) : null;
  const lastPickerErrorRequestKey = useRef(pickerErrorRequestKey);
  useEffect(() => {
    if (lastPickerErrorRequestKey.current === pickerErrorRequestKey) return;
    lastPickerErrorRequestKey.current = pickerErrorRequestKey;
    setPickerInitialError(null);
  }, [pickerErrorRequestKey]);
  // Live view of the request an in-flight approval belongs to. An approval
  // that awaited an unlock or a signer reconnect re-checks this before it
  // delivers anything, so a request denied, replaced or finished meanwhile
  // can never receive a second callback.
  //
  // Written SYNCHRONOUSLY by the setter below (never from render), so a
  // handler that checks it sees a clear or a replacement at once, not after
  // the next commit. Every write of pendingAuthRequest goes through it.
  const pendingAuthRequestRef = useRef(pendingAuthRequest);
  const setPendingAuthRequest = useCallback((request: AuthRequest | LoginRequest | null) => {
    pendingAuthRequestRef.current = request;
    setPendingAuthRequestState(request);
  }, []);
  // One answer per request (approve XOR deny), keyed by requestId+challenge.
  const authSettlementRef = useRef(new AuthRequestSettlement());
  // Render-visible mirror of the in-flight approval, so an approval that
  // outlived its page (a lock unmounted it mid-wait) still shows "Signing…"
  // on the remounted page instead of a fresh Approve.
  const [authApprovalInFlightKey, setAuthApprovalInFlightKey] = useState<string | null>(null);
  // The user's explicit picker choice, per request. Lives here, not in
  // ApproveAuth, because a lock unmounts the page (identity state clears) and
  // the remount must come back on the identity the user chose.
  const [authPickerChoice, setAuthPickerChoice] = useState<{ key: string; selection: AuthSelection | null } | null>(null);
  // The sign-in's "Straight to my Heartwood" / other pick, per request, so a lock/unlock remount keeps it.
  const [authSignChoice, setAuthSignChoice] = useState<{ key: string; choice: 'heartwood' | 'other' } | null>(null);
  // A chosen device-held slot shows "waiting" while its route comes back;
  // once this bounded wait lapses Approve is re-enabled so the approval's own
  // bounded wait can end in the honest unavailable copy instead of a
  // permanently disabled button.
  const [routeWaitLapsed, setRouteWaitLapsed] = useState(false);
  // Same per-request choice for the NIP-46 connect picker.
  const [connectPickerChoice, setConnectPickerChoice] = useState<{ key: string; selection: AuthSelection | null } | null>(null);
  // Where this connect request's approval ended. Held here, not in the page: a
  // lock remounts the page, and the request must not come back looking unanswered.
  const [connectOutcome, setConnectOutcome] = useState<ConnectOutcome | null>(null);
  // The sign mode chosen for this request: a remount must not swap it ("Ask me each time" never becomes automatic).
  const [connectSignChoice, setConnectSignChoice] = useState<{ key: string; mode: ConnectSignMode } | null>(null);
  // Requests that arrived as a Sign in with Signet URL (web ?auth=1 or the
  // native App Link). Their denial goes back to the consumer's callback even
  // when the consumer sent no name= (an empty urlAuthSiteName).
  const urlAuthRequestsRef = useRef(new WeakSet<object>());
  const signInAppPermissionsRef = useRef(new WeakMap<object, SignInAppPermission>());
  /** Package that launched a native sign-in link. UNTRUSTED: display and Open
   *  only. Kept beside the request object, never in the URL or AuthRequest. */
  const signInReferrerRef = useRef(new WeakMap<object, string>());
  authApprovalInFlightRef.current = () => {
    const current = pendingAuthRequestRef.current;
    if (current && authSettlementRef.current.isInFlight(authRequestKey(current))) return true;
    const connect = pendingConnectRequestRef.current;
    return !!connect && connectSettlementRef.current.isInFlight(requestObjectKey(connect));
  };
  const [urlAuthSiteName, setUrlAuthSiteName] = useState<string>('');
  /**
   * Snapshot of the Sign-in-with-Signet URL the user arrived at, captured
   * before history.replaceState clears the query string. The
   * value currently has no in-app reader after the desktop phone-pairing
   * surface was removed, but the capture/clear lifecycle is kept so the
   * snapshot stays available for future cross-device pairing surfaces.
   */
  const [, setOriginalAuthUrl] = useState<string | null>(null);
  /** Consumer hint (accept/prefer/accept_reason) from the incoming URL, if any. */
  const [consumerHint, setConsumerHint] = useState<ConsumerHint | null>(null);
  /** Parser warnings to surface back to the consumer via the redirect-back URL. */
  const [consumerWarnings, setConsumerWarnings] = useState<string[]>([]);
  /** Display name volunteered by the consumer in the sign-in request, if any. */
  const [consumerDisplayName, setConsumerDisplayName] = useState<string | null>(null);
  /**
   * Optional post-approval redirect URL from the sign-in request (`?post=<url>`).
   * Validated same-origin by `parseSignInRequest`. Surfaced on the relay-ack
   * screen as an "Open <hostname>" CTA.
   */
  const [pendingPostUrl, setPendingPostUrl] = useState<string | null>(null);
  /** Pending third-party-initiated add-dependant request. */
  const [pendingAddDependantRequest, setPendingAddDependantRequest] = useState<AddDependantRequest | null>(null);
  /** A41: an add-dependant request that reached a child's phone (shown, then answered `denied`). */
  const [addDependantRefused, setAddDependantRefused] = useState<AddDependantRequest | null>(null);
  /**
   * A pending `?action=app-permission` request. Stashed on arrival and routed
   * after unlock, once preferences have loaded: whether this phone is a
   * child's or an adult's is not known before then (R-33).
   */
  const [pendingAppPermissionRequest, setPendingAppPermissionRequest] = useState<AppPermissionRequest | null>(null);
  const pendingAppPermissionRef = useRef<AppPermissionRequest | null>(null);
  pendingAppPermissionRef.current = pendingAppPermissionRequest;
  /** A link that could not be used, shown once as a banner. */
  const [appPermissionNotice, setAppPermissionNotice] = useState<string | null>(null);
  /** One answer per request: 'approving' until the answer is wrapped, 'answered' once it is out (or declined). */
  /** The request the unlock prompt was last raised for (once per request). */
  const appPermissionAuthAskedRef = useRef<AppPermissionRequest | null>(null);
  const appPermissionMarksRef = useRef(new WeakMap<AppPermissionRequest, 'approving' | 'answered'>());
  /** M2: per request, withdraws a child's held ask on Cancel (a later Allow is never forwarded). */
  const appPermissionWithdrawRef = useRef(new WeakMap<AppPermissionRequest, AbortController>());
  /** Current request's entry in the developer auth-request log. */
  const currentLogEntryRef = useRef<AuthRequestLogEntry | null>(null);

  /**
   * Short-lived auth-flow pairing register (redirect-bunker handoff).
   *
   * After "Sign in with Signet" approval, App.tsx generates a fresh
   * pairing secret, builds a `bunker://` URI, and appends it to the
   * consumer's redirect callback. The consumer's NIP-46 client will
   * later issue a `connect` carrying this secret. The guardian-route
   * connect handler in `useBunkerServer` consults this map: a hit
   * means "the user just authorised this app via redirect — auto-set
   * allowAlways on the connecting client_pubkey, no prompt".
   *
   * Held in a ref (not state) because it's mutated from the connect
   * handler without needing to re-render the tree, and TTL'd in-memory
   * so a stale entry from a never-completed pairing can't poison a
   * later sign-in.
   */
  const pendingAuthPairingsRef = useRef<Map<string, {
    origin: string;
    appName: string;
    signingPubkey: string;
    expiresAt: number;
  }>>(new Map());

  /** State for the relay-mode in-app acknowledgement screen. */
  type RelayAuthAckState =
    | { status: 'approved'; siteName: string; postUrl?: string; variant?: 'app-permission'; byGuardian?: boolean }
    | { status: 'denied'; siteName: string; variant?: 'app-permission'; byGuardian?: boolean }
    | { status: 'failed'; /** The answer being retried holds a Straight-to-my-Heartwood link (a bearer secret): cleared on lock. */ carriesLink?: boolean; relayHost: string; requestedRelay?: string; requestedRelays?: string[]; primaryRelay?: string; failureReason?: string; siteName?: string; variant?: 'app-permission'; retry: () => Promise<void> };
  const [relayAuthAckState, setRelayAuthAckState] = useState<RelayAuthAckState | null>(null);

  // Transient confirmation chip rendered on a dependant's card after the user
  // signs in as one of that dep's personas/extras. The parent ring shows one
  // row per dep (the NP card), so persona-level disambiguation isn't visible
  // there — the chip closes the gap by saying "Signed in as <persona name>".
  // Cleared automatically after RECENT_SIGN_IN_ACK_TTL_MS or when the user
  // navigates away from the matching dep row. Dep-NP and guardian sign-ins
  // don't set this — for those, the carousel landing card already conveys
  // the keypair.
  const [recentSignInAck, setRecentSignInAck] = useState<{ dependantId: string; label: string } | null>(null);

  // Signing backend state — created at unlock, destroyed at lock. Widened
  // from LocalSigningBackend to DecryptingSigningBackend (family-bunker
  // §11.1.3): in dependant mode a slot with no local private key (future
  // §11.1.2 key-stripping) can be routed to the device via bunkerRouter
  // instead, which hands back a RoutedBunkerSigningBackend — both satisfy
  // the interface, no runtime behaviour change for the local-key path.
  const [backends, setBackends] = useState<{
    naturalPerson: DecryptingSigningBackend;
    persona: DecryptingSigningBackend;
  } | null>(null);

  // Bunker backend state (Heartwood NIP-46 remote signer)
  const [bunkerBackend, setBunkerBackend] = useState<BunkerSigningBackend | null>(null);
  const [signerStatus, setSignerStatus] = useState<'connected' | 'connecting' | 'unavailable' | null>(null);
  // Set when the Heartwood ANSWERED the unlock/retry `connect` with a refusal
  // (pairing removed, storage full, no free slots) rather than going quiet.
  // Only meaningful while `signerStatus === 'unavailable'` (read it through
  // `signerRefusal`); the effect below drops a stale value on the next status
  // change (lock, retry, connect, disconnect).
  const [signerRefusalRaw, setSignerRefusalRaw] = useState<SignerRefusalReason | null>(null);
  const signerRefusal: SignerRefusalReason | null = signerStatus === 'unavailable' ? signerRefusalRaw : null;
  // Whether the refused device is known to be a Heartwood — picks "Your
  // Heartwood" or "Your signer" in the refusal copy.
  const refusalDevice = refusalDeviceKind({
    bunkerUri: preferences.bunkerUri,
    naturalPersonPubkey: identity?.naturalPerson.publicKey,
    heartwoodOwnerStyle: preferences.heartwoodOwnerStyle,
  });
  const refusalDeviceRef = useRef(refusalDevice);
  refusalDeviceRef.current = refusalDevice;
  const [repairSheetOpen, setRepairSheetOpen] = useState(false);
  // Pair again is only for a refused pairing: a reconnect, a lock or any other
  // state closes the sheet, so it never reopens over a working signer.
  useEffect(() => { if (signerRefusal !== 'unpaired') setRepairSheetOpen(false); }, [signerRefusal]);
  // The repair's candidate connection, so a lock can close it mid-attempt.
  const repairCandidateRef = useRef<BunkerSigningBackend | null>(null);
  useEffect(() => { if (signerStatus !== 'unavailable') setSignerRefusalRaw(null); }, [signerStatus]);
  // Per-slot routing over the Heartwood pairing (family-bunker §11.1.3).
  // Null when no bunker is connected OR the signer is not Heartwood-capable.
  const [bunkerRouter, setBunkerRouter] = useState<BunkerBackendRouter | null>(null);
  // Generation guard for the async BunkerBackendRouter.create() probe.
  // Incremented at every site that destroys/nulls bunkerRouter (including
  // lock). A create() site captures the generation before the async call and
  // discards its result if the generation moved on by the time it resolves —
  // guards against an out-of-order/stale probe reviving a router after a
  // newer create (or a lock) has already superseded it.
  const bunkerRouterGenRef = useRef(0);
  // Bumped by every lock and every new signer attempt (unlock reconnect, Retry,
  // connect, disconnect). A reconnect's late .then/.catch acts only if its
  // attempt is still current, so a destroyed or superseded one never sets a
  // status over a newer one.
  const signerAttemptGenRef = useRef(0);
  // Where per-persona routing stands on the current pairing, so a slot with
  // no local key can say "signer not answering yet — retrying" instead of
  // "no local signing key". Null when no probe applies (locked, no bunker).
  const [routerProbeState, setRouterProbeState] = useState<RouterProbeState | null>(null);
  // Live views of the signer state for an approval that has to WAIT for its
  // route (awaitRoutedBackend): the handler's closure is frozen at tap time,
  // but the unlock/reconnect/probe it is waiting for lands in later renders.
  const bunkerRouterRef = useRef(bunkerRouter);
  bunkerRouterRef.current = bunkerRouter;
  const signerStatusRef = useRef(signerStatus);
  signerStatusRef.current = signerStatus;
  const signerRefusalRef = useRef(signerRefusal);
  signerRefusalRef.current = signerRefusal;
  const routerProbeStateRef = useRef(routerProbeState);
  routerProbeStateRef.current = routerProbeState;
  const bunkerBackendRef = useRef(bunkerBackend);
  bunkerBackendRef.current = bunkerBackend;
  // Relays from the QR of each key held as its own identity on a Heartwood
  // (filled during render, below). Every router reads it when it builds a
  // route, so no route a consumer already holds is ever rebuilt under it.
  const heartwoodRelaysRef = useRef<ReadonlyMap<string, readonly string[]>>(new Map());
  // Every router-install site goes through here: bumps the generation, probes
  // with retry/backoff for as long as this generation is current and the
  // primary stays connected, and installs the router only if still current.
  const startRouterProbe = useCallback((primary: BunkerSigningBackend, clientSecretHex: string, assumeHeartwood = false) => {
    const gen = ++bunkerRouterGenRef.current;
    const isCurrent = () => bunkerRouterGenRef.current === gen;
    void createRouterWithRetry({
      primary, clientSecretHex, isCurrent, assumeHeartwood,
      onState: (state) => { if (isCurrent()) setRouterProbeState(state); },
    }).then((router) => {
      if (!isCurrent()) {
        router?.destroy();
        return;
      }
      router?.setRelayResolver(pk => heartwoodRelaysRef.current.get(pk));
      setBunkerRouter((prev) => {
        prev?.destroy();
        return router;
      });
    });
  }, []);

  // The backend that signs as the guardian's NATURAL PERSON in bunker mode.
  // On the family bunker the primary pairing is bound to the master/tree-root
  // and the NP is a derived persona with a DIFFERENT pubkey (an earlier
  // hardware finding) — so no NP-signing seam may use `bunkerBackend`
  // directly. Null until the primary has connected (nothing may queue
  // requests at a not-yet-known identity); collapses to the primary for
  // legacy NP-only bunkers and a legacy phone-paired child (identity == the
  // dependant the guardian phone serves); on a family bunker it is the
  // router's NP route, or null while the capabilities probe is still pending
  // / has failed (never the master). On a child paired straight to the
  // Heartwood the primary is the bound PERSONA and the NP is the dependant's
  // dormant real identity: withheld (A26) ⇒ null until it is activated.
  // `signerStatus` is a dependency because the primary's pubkey only becomes
  // known on connect.
  // The whole decrypted paired-child record, for the child-direct link (rules
  // rail, identity-approvals ceremony, the child's bunker). Cleared with the
  // keypair on lock (loaded further down).
  const [pairedChildRecord, setPairedChildRecord] = useState<import('./types').PairedChildRecord | null>(null);
  // A child's phone paired straight to the Heartwood (spec §8).
  const childDirect = isDirectChildInstall({ signingMode: preferences.signingMode, record: pairedChildRecord, identity });
  // Its card says "Connecting…" while the router is down; after a minute
  // unlocked without it, that the Heartwood cannot be reached. A lock or the
  // connection coming up starts the minute again.
  const childConnectStalled = useChildConnectStall(childDirect && !!encryptionKey && !bunkerRouter);
  // Once it is up, the Heartwood is pinged every minute while the app is open
  // and unlocked; two missed pings in a row and the card says it cannot be
  // reached (a power loss mid-session otherwise goes unnoticed).
  const childHeartbeatPing = useMemo(
    () => (bunkerBackend ? () => bunkerBackend.request('ping', [], CHILD_HEARTBEAT_TIMEOUT_MS) : null),
    [bunkerBackend],
  );
  const childHeartwoodLost = useChildHeartwoodHeartbeat({
    enabled: childDirect && !!encryptionKey && !!bunkerRouter,
    ping: childHeartbeatPing,
  });
  // A26: slots nothing may address on this install (the dependant's dormant
  // real identity on a direct child). Every slot resolver below gets it, so no
  // router route is ever requested for it.
  const withheldSlotsCsv = childDirectWithheldSlots({ signingMode: preferences.signingMode, record: pairedChildRecord, identity }).join(',');
  const slotResolveOpts = useMemo(() => ({ withheld: withheldSlotsCsv ? withheldSlotsCsv.split(',') : [] }), [withheldSlotsCsv]);
  // A48: the guardian's own phone signing as one of a direct-paired child's
  // personas (any feature, through the routed Heartwood backend) is stamped
  // and recorded locally, so the merged timeline shows the Heartwood's record
  // as "Signed by you" instead of "not reported by their phone". Applied at the
  // router, before any memo below asks it for a backend.
  const guardianActingPersonasCsv = isPairedChild ? '' : [...new Set(dependants
    .filter(d => d.childDevice?.mode === 'heartwood-direct')
    .flatMap(dependantPersonaPubkeys))].sort().join(',');
  const guardianActingRef = useRef<{ personas: Set<string>; key: string | null }>({ personas: new Set(), key: null });
  guardianActingRef.current = { personas: new Set(guardianActingPersonasCsv ? guardianActingPersonasCsv.split(',') : []), key: encryptionKey };
  const guardianActingWrappersRef = useRef(new WeakMap<object, DecryptingSigningBackend>());
  const guardianActingDecorator = useCallback<RouteDecorator>((pk, route) => {
    if (!guardianActingRef.current.personas.has(pk)) return route;
    const cache = guardianActingWrappersRef.current;
    let wrapped = cache.get(route);
    if (!wrapped) {
      wrapped = guardianActingBackend(route, pk, {
        stamp: (p) => reserveRequestCreatedAt(p),
        record: (e) => {
          const key = guardianActingRef.current.key;
          if (key) void appendGuardianActing(e, key).catch(() => { /* bookkeeping only */ });
        },
      });
      cache.set(route, wrapped);
    }
    return wrapped;
  }, []);
  bunkerRouter?.setRouteDecorator(isPairedChild ? null : guardianActingDecorator);
  // A41: on a direct child every NP seam (Venue Entry, Blossom, audit, the
  // legacy fallbacks) signs through the child's gate as appId `mysignet` once
  // the real identity is active. `childGateRef` is read at call time.
  const npBunkerBackend = useMemo<DecryptingSigningBackend | null>(
    () => childOwnActsBackend({
      childDirect,
      backend: resolveNpBunkerBackend(bunkerBackend, bunkerRouter, identity?.naturalPerson.publicKey, slotResolveOpts),
      authorise: (req) => childGateRef.current.authorise(req),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- signerStatus: primary pubkey lands on connect
    [childDirect, bunkerBackend, bunkerRouter, signerStatus, identity?.naturalPerson.publicKey, slotResolveOpts],
  );

  /**
   * The persona slot's device-signing route. Mirrors `npBunkerBackend` — needed
   * because the NIP-46 server transport now follows `primaryKeypair` (§8), and
   * a persona-primary identity on a family bunker must serve from the persona
   * route rather than the master pairing.
   */
  const personaBunkerBackend = useMemo<DecryptingSigningBackend | null>(
    () => childOwnActsBackend({
      childDirect,
      backend: resolveSlotBunkerBackend(bunkerBackend, bunkerRouter, identity?.persona.publicKey, slotResolveOpts),
      authorise: (req) => childGateRef.current.authorise(req),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- signerStatus: primary pubkey lands on connect
    [childDirect, bunkerBackend, bunkerRouter, signerStatus, identity?.persona.publicKey, slotResolveOpts],
  );

  // Migration-wizard pending connection (family-bunker §11.1.2). Holds a
  // freshly-paired bunker backend that has NOT yet been committed — the
  // wizard drives enrolment/verification against it via its own request fn
  // before `handleMigrationFinalize` strips local keys and swaps it into
  // `bunkerBackend`. Deliberately a ref, not React state: nothing in this
  // pending window should trigger a re-render of backend-consuming effects,
  // and it must never be read by anything outside the migration handlers.
  const migrationRef = useRef<{ backend: BunkerSigningBackend; clientSecret: string; bunkerUri: string } | null>(null);
  // Set for the duration of handleMigrationFinalize's body. Lets
  // handleMigrationAbort detect "finalize is currently mid-flight" and
  // no-op instead of racing it (see handleMigrationAbort below).
  const migrationFinalizeInFlightRef = useRef(false);

  // Heartwood guard: Pro mode is blocked when the mnemonic has been deleted
  // (Heartwood-connect path). Pro persona requires the mnemonic locally. (§4.5.10)
  // Heartwood-capable routers (bunkerRouter non-null) can serve the Professional
  // key directly per persona — lifts the block once the pro pubkey is known.
  const isProModeBlocked = proModeBlockedReason({
    hasMnemonic: !!(identity?.mnemonic),
    bunkerActive: !!bunkerBackend,
    bunkerServesPersonas: !!bunkerRouter,
    proPubkeyKnown: !!identity?.professionalPersona?.publicKey,
  });

  // Effective Pro signing backend: prefer the local-mode proBackend (set by
  // applyProPersonaState when the mnemonic is present); fall back to the
  // Heartwood router resolving the Professional persona's own key when in
  // bunker mode. Single source used at every Pro-signing consumption site.
  const effectiveProBackend = useMemo(
    () => proBackend ?? bunkerRouter?.backendFor(identity?.professionalPersona?.publicKey) ?? null,
    [proBackend, bunkerRouter, identity?.professionalPersona?.publicKey]
  );

  // NIP-07 browser extension backend
  const [nip07Backend, setNip07Backend] = useState<Nip07SigningBackend | null>(null);

  // Extra persona backend — used when a dependant's active keypair is an extra persona pubkey.
  // Widened to DecryptingSigningBackend alongside `backends` (see above).
  const [extraBackend, setExtraBackend] = useState<DecryptingSigningBackend | null>(null);

  // Companion rail backends — one LocalSigningBackend per active grant, derived
  // from the mnemonic. Requires the local mnemonic (disabled in bunker mode).
  const [railBackends, setRailBackends] = useState<Map<string, DecryptingSigningBackend>>(new Map());

  useEffect(() => {
    const mnemonic = identity?.mnemonic;
    if (!mnemonic || !encryptionKey) {
      // Lock (or bunker mode with no mnemonic) — destroy outgoing backends
      // to scrub the derived rail privkeys, same hygiene as the NP/persona/
      // extra backends above.
      setRailBackends(prev => {
        for (const b of prev.values()) b.destroy();
        return new Map();
      });
      return;
    }
    let cancelled = false;
    (async () => {
      const grants = await listCompanionGrants();
      if (cancelled || !identity?.mnemonic) return;
      const map = new Map<string, DecryptingSigningBackend>();
      for (const g of grants) {
        if (g.revokedAt) continue;
        const kp = deriveRailKeypair(mnemonic, g.appPubkey);
        map.set(g.appPubkey, new LocalSigningBackend(kp.privateKey));
      }
      if (!cancelled && identity?.mnemonic) {
        // Full rebuild — every entry in `map` is a fresh instance, so the
        // outgoing map's backends are wholly superseded and safe to destroy.
        setRailBackends(prev => {
          for (const b of prev.values()) b.destroy();
          return map;
        });
      } else {
        for (const backend of map.values()) backend.destroy();
      }
    })().catch(() => { /* non-fatal */ });
    return () => { cancelled = true; };
  }, [identity?.mnemonic, encryptionKey]);

  // Live count of companion-app grants — feeds the "Companion apps" Settings
  // row and the CompanionApps page's at-cap banner. Unlike `railBackends`,
  // this doesn't require the mnemonic/unlock (the store holds no secrets),
  // so it stays accurate in bunker mode too. Refreshed on identity change
  // and after the two mutators (approve, revoke).
  const [companionGrantCount, setCompanionGrantCount] = useState(0);
  const reloadCompanionGrantCount = useCallback(async () => {
    const grants = await listCompanionGrants();
    setCompanionGrantCount(grants.length);
  }, []);
  useEffect(() => {
    if (!identity) { setCompanionGrantCount(0); return; }
    void reloadCompanionGrantCount();
  }, [identity, reloadCompanionGrantCount]);

  // I1 retry — grants that got soft-tombstoned locally (revokedAt set, row
  // NOT deleted) because their tombstone publish failed at revoke time
  // (`revokeCompanionGrant`, companion-rail.ts). Re-attempt on every unlock
  // with a freshly-derived rail backend: `revokeCompanionGrant` itself makes
  // the same publish-succeeded -> kind-5 + delete vs. still-failing ->
  // re-save-the-soft-tombstone decision, so calling it again here is the
  // whole retry — no separate logic needed. Best-effort; a still-failing
  // relay just leaves the row soft-tombstoned for the next unlock to retry.
  useEffect(() => {
    const mnemonic = identity?.mnemonic;
    if (!mnemonic) return;
    let cancelled = false;
    (async () => {
      const grants = await listCompanionGrants();
      const pending = grants.filter(g => g.revokedAt);
      if (!pending.length) return;
      for (const g of pending) {
        if (cancelled) return;
        const backend = new LocalSigningBackend(deriveRailKeypair(mnemonic, g.appPubkey).privateKey);
        try {
          await revokeCompanionGrant(g, backend, preferences.relayUrl ?? DEFAULT_RELAY_URL);
        } catch {
          /* best-effort — retried again next unlock */
        } finally {
          backend.destroy();
        }
      }
      if (!cancelled) await reloadCompanionGrantCount();
    })().catch(() => { /* non-fatal */ });
    return () => { cancelled = true; };
  }, [identity?.mnemonic, preferences.relayUrl, reloadCompanionGrantCount]);

  // Whole configured relay pool (sync-relays.ts) shared by every sync rail
  // below (personas, dependants, contacts, credentials, grants) — not just
  // the single legacy `relayUrl` some of these still fall back to. Declared
  // here, above the rail cluster, so every rail can consume it; it has no
  // TDZ dependencies other than `preferences`, which is declared earlier.
  const syncRelays = useMemo(() => resolveSyncRelays(preferences, DEFAULT_RELAY_URL), [preferences.relays, preferences.relayUrl]);

  // Contacts v2 (Phase B): mint this device's operation-authorship id once,
  // then lift the legacy `contacts` / `ken` rows into the v2 operation log.
  // Local only — no relay traffic, and the legacy stores keep working.
  //
  // Gated on `shouldMintContactsDeviceId` (never while `prefsLoading`):
  // Wait for initial preferences to load. The allocator patches only the ID
  // inside one transaction, preserving concurrent relay/settings changes.
  useEffect(() => {
    if (!shouldMintContactsDeviceId({ prefsLoading, encryptionKey, contactsDeviceId: preferences.contactsDeviceId })) return;
    void getOrCreateContactsDeviceId().then(() => reloadPreferences());
  }, [prefsLoading, encryptionKey, preferences.contactsDeviceId]);

  // Controller ruling: a paired-child install has no guardian roster to read —
  // its own identity IS the dependant, so it imports into its OWN
  // `dependant:${identity.id}` directory (never `owner`) with `actorRole:
  // 'dependant'`, and never touches a guardian slot. Everywhere else
  // (`signingMode !== 'paired-child'`) keeps the existing owner + dependants
  // scope. This mirrors the existing `bunkerRouter`/`heartwoodRequestFn`
  // paired-child gating pattern already used elsewhere in this file.
  //
  // ownerPubkeys/dependants are memoised (not recomputed array literals) so
  // useContactsV2Import's once-per-unlock latch isn't defeated by a fresh
  // array identity on every App.tsx render — see the hook's own comment on
  // why a failing import must not retry until the next unlock.
  //
  // C1: the import must NOT run before the dependant roster has loaded. The
  // once-per-unlock latch means the first run is the only run of this unlock,
  // and a run against an empty roster routes every dependant-owned legacy row
  // to quarantine. `dependantsLoading` gates `enabled` AND feeds the memo, so
  // the refs array is rebuilt (new identity ⇒ effect re-runs) at the moment
  // the roster lands.
  const contactsV2OwnerPubkeys = useMemo(
    () => (isPairedChild ? [] : ownerSlotPubkeys(identity)),
    [isPairedChild, identity],
  );
  const contactsV2DependantRefs = useMemo(
    () => (isPairedChild
      ? pairedChildImportRefs(identity)
      : (dependantsLoading ? [] : dependantImportRefs(dependants))),
    [isPairedChild, identity, dependants, dependantsLoading],
  );

  // Change signal for the contacts v2 rail. The rail re-reads the
  // authoritative operation log from IDB when it publishes; this counter only
  // tells it that something changed. Bumped from four places (ruling R3): both
  // Phase C hooks' `onMutated`, the hot re-import's `onImported`, and the cold
  // import finishing having written something.
  const privateVaultSupported = useMemo(() => !isPairedChild &&
    (preferences.signingMode === 'bunker' || hasLocalVaultTree(identity)),
  [isPairedChild, preferences.signingMode, identity?.id, identity?.mnemonic]);
  const privateVaultSession = `${identity?.id ?? ''}:${preferences.signingMode ?? 'local'}`;
  const [privateVaultStatus, setPrivateVaultStatus] = useState<{
    session: string; health: PrivateVaultHealth;
  } | null>(null);
  const privateVaultHealth: PrivateVaultHealth = privateVaultStatus?.session === privateVaultSession
    ? privateVaultStatus.health : { phase: 'checking', datasets: {} };
  const credentialBackupOwner = identity?.naturalPerson.publicKey;
  const [credentialBackupModeRow, setCredentialBackupModeRow] = useState<{
    owner: string; unlockKey: string; mode: CredentialBackupMode;
  } | null>(null);
  const credentialBackupMode = credentialBackupModeRow && credentialBackupModeRow.owner === credentialBackupOwner
    && credentialBackupModeRow.unlockKey === encryptionKey ? credentialBackupModeRow.mode : 'checking';
  const credentialsUseLegacy = credentialBackupMode === 'legacy';
  const refreshCredentialBackupMode = useCallback(async (owner: string, unlockKey: string) => {
    const mode = await loadCredentialBackupState(owner, unlockKey).then(s => s.mode, () => 'unavailable' as const);
    if (encryptionKeyRef.current === unlockKey && identityRef.current?.naturalPerson.publicKey === owner) {
      setCredentialBackupModeRow({ owner, unlockKey, mode });
    }
  }, []);
  useEffect(() => {
    if (!credentialBackupOwner || !encryptionKey || isPairedChild) {
      setCredentialBackupModeRow(null);
      return;
    }
    const check = () => { void refreshCredentialBackupMode(credentialBackupOwner, encryptionKey); };
    check();
    window.addEventListener('focus', check);
    return () => window.removeEventListener('focus', check);
  }, [credentialBackupOwner, encryptionKey, isPairedChild, refreshCredentialBackupMode]);
  const legacyPrivateWrite = (dataset: Parameters<typeof legacyVaultWriteAllowed>[1]) =>
    !privateVaultSupported || legacyVaultWriteAllowed(privateVaultHealth, dataset);
  const legacyExcludedDirectories = [
    ...(!legacyPrivateWrite('contacts:owner') ? ['owner'] : []),
    ...dependants.filter(d => /^dependant-(0|[1-9][0-9]*)$/.test(d.derivationPath)
      && !legacyPrivateWrite({ dependant: Number(d.derivationPath.slice(10)) }))
      .map(d => `dependant:${d.id}`),
  ];

  const [contactsV2Version, setContactsV2Version] = useState(0);
  const bumpContactsV2 = useCallback(() => setContactsV2Version((v) => v + 1), []);

  // R10: the cheap stand-in for the spec's `v2-canonical` ceremony. False until
  // `useContactsV2Sync` has READ BACK a checkpoint naming this device; until
  // then the legacy contacts and kens rails keep publishing, so there is never
  // a window in which v2 is the only writer and nothing has confirmed it
  // landed. Declared here, above the two legacy rails that consume it, rather
  // than at the rail mount further down.
  const [contactsV2Verified, setContactsV2Verified] = useState(false);

  // The hook only ever emits `true` (R10) — reset back to `false` here on
  // lock and on an identity change, so a stale "verified" from a PREVIOUS
  // identity/unlock can never wrongly gate the legacy publishers off before
  // this rail has proven itself against the current one. Mirrors the rail
  // hook's own `identityGenerationRef` reset condition.
  useEffect(() => {
    setContactsV2Verified(false);
  }, [encryptionKey, identity?.naturalPerson.publicKey]);

  // R-VERIFIED-TWO-WAY (controller ruling, whole-branch review): fed by the
  // rail hook's `onBackupStateChange` — declared here, ABOVE the legacy
  // rails' `publishEnabled` below, because `useContactsV2Sync` itself isn't
  // mounted until much further down the component. One render behind the
  // hook's own return value at worst (the callback fires synchronously
  // inside the same effect that would otherwise update the hook's state),
  // which is immaterial for a gate this coarse. Reset alongside
  // `contactsV2Verified` for the same reason: a stale 'too-large'/'stalled'
  // from a PREVIOUS identity/unlock must not linger and wrongly hold the
  // legacy publishers off (or on) for the current one before this rail has
  // evaluated it.
  const [contactsV2BackupState, setContactsV2BackupState] = useState<ContactsV2BackupState>('ok');
  useEffect(() => {
    setContactsV2BackupState('ok');
    // Same reason for the grants rail: a 'too-large' report belongs to the
    // identity/unlock that produced it, and must not be shown against the next.
    setContactsGrantsBackupState('ok');
  }, [encryptionKey, identity?.naturalPerson.publicKey]);

  // Captured (not discarded) so a reload effect further down can tell when
  // the cold import has actually written something — see the C1 note by the
  // `useContactsV2` mount below.
  const contactsImport = useContactsV2Import({
    enabled: !!encryptionKey && !!identity && !dependantsLoading,
    encryptionKey,
    deviceId: preferences.contactsDeviceId ?? null,
    // R-ACTOR: ONE stable actor pubkey per install, never the primary keypair
    // (`identity.id` moves on a switchPrimary). The guardian authors as their
    // NP pubkey — the same value `dep.guardianPubkey` holds, so the directory
    // counts their vouches and ceilings; a paired child authors as its own
    // dependant record id, which is stable there by construction.
    // I3: lowercased — `validateOperation` requires strict lowercase 64-hex,
    // and `identity.id` is user/device-sourced, not guaranteed already
    // lowercase. Must stay value-identical to `contactsActorPubkey` below.
    actorPubkey: isPairedChild ? (identity?.id?.toLowerCase() ?? null) : stableActorPubkey(identity),
    ownerPubkeys: contactsV2OwnerPubkeys,
    dependants: contactsV2DependantRefs,
  });
  // R-VERIFIED-TWO-WAY: the v2 rail is the single writer only once it has
  // BOTH proven a round trip against this device (`contactsV2Verified`, R10)
  // AND is currently able to carry the log at all (`contactsV2BackupState
  // === 'ok'`) — a later 'too-large' or 'stalled' report un-flips this even
  // after verification, so contacts always has a writer.
  const contactsV2SingleWriter = contactsV2Verified && contactsV2BackupState === 'ok';

  // Cross-device contacts sync, Phase 1.
  // Publishes on mutation (debounced), fetches + merges on unlock.
  // Bunker > NIP-07 > local NP backend, in priority order.
  const { remoteState: contactsRemoteState } = useContactsSync({
    // §8: the five guardian-self rails are off on every paired-child install.
    identity: legacyRailIdentity(preferences.signingMode, identity),
    npBackend: npBunkerBackend ?? nip07Backend ?? backends?.naturalPerson ?? null,
    relays: syncRelays,
    encryptionKey,
    contacts: members,
    onRemoteMerged: reloadContacts,
    // R10/R-VERIFIED-TWO-WAY: single writer only while the v2 rail is BOTH
    // verified and reads 'ok'; until then (or again, if it later regresses)
    // both rails keep publishing so there is never a gap.
    publishEnabled: !contactsV2SingleWriter && legacyPrivateWrite('contacts:owner'),
  });

  // Ken cross-device sync (kindred integration).
  // Mirrors useContactsSync — fetch+merge on unlock, debounced publish on mutation.
  useKensSync({
    identity: legacyRailIdentity(preferences.signingMode, identity),
    npBackend: npBunkerBackend ?? nip07Backend ?? backends?.naturalPerson ?? null,
    relayUrl: preferences.relayUrl ?? DEFAULT_RELAY_URL,
    encryptionKey,
    kens,
    onRemoteMerged: reloadKens,
    publishEnabled: !contactsV2SingleWriter && legacyPrivateWrite('contacts:owner'),
  });

  // Companion data rail — publish-on-change of scoped, secret-stripped
  // snapshots to each paired companion app's grant. Mirrors useKensSync.
  useCompanionRail({
    identity,
    railBackends,
    relayUrl: preferences.relayUrl ?? DEFAULT_RELAY_URL,
    encryptionKey,
    contacts: members,
    kens,
    enabled: !!identity?.mnemonic && !!encryptionKey,
  });

  // Dependant metadata sync, Phase 2.
  // Only metadata + derivation paths cross the wire; private keys
  // re-derived on the receiver from the guardian's mnemonic. View-only
  // imports also sync. Imported-with-mnemonic dependants stay local.
  // deviceHeldKeys (family-bunker §11.1.8): this device has no mnemonic
  // of its own because its family keys live on Heartwood — a derived
  // dependant should still sync in keyless rather than being skipped.
  const { remoteState: dependantsRemoteState } = useDependantsSync({
    publishEnabled: legacyPrivateWrite('profiles'),
    identity: legacyRailIdentity(preferences.signingMode, identity),
    npBackend: npBunkerBackend ?? nip07Backend ?? backends?.naturalPerson ?? null,
    relays: syncRelays,
    encryptionKey,
    // Both options key off signingMode, NOT identity.mnemonic: after the
    // handover, generic signer connections may still have stale identity
    // state. signingMode is the persistent fact and prevents sync from
    // re-deriving and saving private keys after deletion.
    guardianMnemonic: preferences.signingMode === 'bunker' ? null : (identity?.mnemonic ?? null),
    deviceHeldKeys: preferences.signingMode === 'bunker',
    dependants,
    onRemoteMerged: reloadDependants,
  });

  // Credentials sync, Phase 3. Publishes full
  // StoredCredential records including merkleLeaves (encrypted in
  // transit via NIP-44). Receiver can do selective disclosure as if
  // the credential had been earned locally.
  const legacyCredentialBackend = preferences.signingMode === 'bunker'
    ? npBunkerBackend : nip07Backend ?? backends?.naturalPerson ?? null;
  const { remoteState: credentialsRemoteState } = useCredentialsSync({
    readEnabled: credentialsUseLegacy,
    publishEnabled: credentialsUseLegacy && legacyPrivateWrite('credentials'),
    identity: legacyRailIdentity(preferences.signingMode, identity),
    npBackend: legacyCredentialBackend,
    relays: syncRelays,
    encryptionKey,
    credentials,
    onRemoteMerged: reloadCredentials,
  });
  const credentialBackupSourceReady = (credentialsRemoteState === 'present' || credentialsRemoteState === 'never-seen')
    && (preferences.signingMode !== 'bunker' || (signerStatus === 'connected' && legacyCredentialBackend !== null));

  // Grants sync. Guardian with 2+ devices no
  // longer re-prompts on iPad after approving on phone. Publishes the
  // FULL grants set including tombstones so revocations propagate under
  // LWW. Reload is driven by onGrantMutated from useBunkerServer (local
  // writes) and by onRemoteMerged (inbound fetch).
  const [grantsForSync, setGrantsForSync] = useState<RememberedGrant[] | null>(null);
  const reloadGrants = useCallback(async () => {
    if (!encryptionKey) {
      setGrantsForSync(null);
      return;
    }
    try {
      const all = await listAllGrantsIncludingTombstones();
      setGrantsForSync(all);
    } catch { /* non-fatal — next mutation retries */ }
  }, [encryptionKey]);
  useEffect(() => {
    if (!encryptionKey) { setGrantsForSync(null); return; }
    reloadGrants();
  }, [encryptionKey, reloadGrants]);
  const { remoteState: grantsRemoteState } = useGrantsSync({
    publishEnabled: legacyPrivateWrite('settings'),
    identity: legacyRailIdentity(preferences.signingMode, identity),
    npBackend: npBunkerBackend ?? nip07Backend ?? backends?.naturalPerson ?? null,
    relays: syncRelays,
    encryptionKey,
    grants: grantsForSync,
    onRemoteMerged: reloadGrants,
  });

  // Child-direct rules (spec §5): guardian source of truth, all dependants,
  // INCLUDING tombstones. Null while loading — the policy push and the
  // guardian→child rules publisher both wait for it. Guardian installs only.
  const [childRules, setChildRules] = useState<ChildRule[] | null>(null);
  const reloadChildRules = useCallback(async () => {
    if (!encryptionKey || isPairedChild) { setChildRules(null); return; }
    const key = encryptionKey;
    try {
      const rows = await listAllChildRules(key);
      if (encryptionKeyRef.current === key) setChildRules(rows);
    } catch {
      // A22: a failed read is "unknown", never "none" — null keeps the push
      // and the publisher waiting rather than compiling an empty rule set.
      if (encryptionKeyRef.current === key) setChildRules(null);
    }
  }, [encryptionKey, isPairedChild]);
  useEffect(() => { void reloadChildRules(); }, [reloadChildRules]);
  // Spec §7: kinds a guardian allowed ONCE for a child's phone, widening its
  // Heartwood ceiling for 10 minutes. Memory + an encrypted row; expired
  // entries drop on load and whenever the state is next written.
  // A38: null while the stored row is loading — the policy push waits for it.
  const [approvedOnceKinds, setApprovedOnceKinds] = useState<ApprovedOnceKinds | null>(null);
  const approvedOnceRef = useRef<ApprovedOnceKinds | null>(null);
  const approvedOnceSaveQueue = useMemo(() => createSerialQueue(), []);
  useEffect(() => {
    approvedOnceRef.current = null;
    setApprovedOnceKinds(null);
    if (!encryptionKey || isPairedChild) return;
    let cancelled = false;
    const settle = (m: ApprovedOnceKinds) => {
      if (cancelled) return;
      const nowS = Math.floor(Date.now() / 1000);
      const live: ApprovedOnceKinds = {};
      for (const [k, v] of Object.entries(m)) { const l = v.filter(a => a.until > nowS); if (l.length) live[k] = l; }
      approvedOnceRef.current = live;
      setApprovedOnceKinds(live);
    };
    loadChildApprovedOnce(encryptionKey).then(settle).catch(() => settle({}));
    return () => { cancelled = true; };
  }, [encryptionKey, isPairedChild]);
  // The ref is updated synchronously (A31/A32 read it as the CURRENT state);
  // saves run on one chain and always write the latest ref, so an older save
  // can never land over a newer one.
  const writeApprovedOnce = useCallback(async (next: ApprovedOnceKinds) => {
    const nowS = Math.floor(Date.now() / 1000);
    const live: ApprovedOnceKinds = {};
    for (const [k, v] of Object.entries(next)) { const l = v.filter(a => a.until > nowS); if (l.length) live[k] = l; }
    approvedOnceRef.current = live;
    setApprovedOnceKinds(live);
    const key = encryptionKey;
    if (!key) return;
    try {
      await approvedOnceSaveQueue.run(async () => {
        const latest = approvedOnceRef.current;
        if (latest && encryptionKeyRef.current === key) await saveChildApprovedOnce(latest, key);
      });
    } catch { /* memory copy still widens this session */ }
  }, [encryptionKey, approvedOnceSaveQueue]);
  const approvedOnceStore = useMemo(() => ({
    get: () => approvedOnceRef.current,
    set: (next: ApprovedOnceKinds) => writeApprovedOnce(next),
  }), [writeApprovedOnce]);

  // A25: a phone minted before grants had loaded is seeded from legacy grants
  // on the next rules load, then its `seedPending` flag clears.
  const seedingRef = useRef(false);
  useEffect(() => {
    if (!encryptionKey || isPairedChild || childRules === null || grantsForSync === null || seedingRef.current) return;
    const work = pendingRuleSeeds(dependants, childRules, grantsForSync, Date.now());
    if (work.length === 0) return;
    const key = encryptionKey;
    seedingRef.current = true;
    void (async () => {
      try {
        for (const { dep, seed } of work) {
          for (const r of seed) await saveChildRule(r, key);
          await mutateDependantRecord(dep.id, key, fresh => (fresh?.childDevice
            ? { ...fresh, childDevice: { ...fresh.childDevice, seedPending: undefined } }
            : null));
        }
        await reloadChildRules();
        await reloadDependants();
      } catch { /* retried on the next change */ } finally { seedingRef.current = false; }
    })();
  }, [encryptionKey, isPairedChild, childRules, grantsForSync, dependants, mutateDependantRecord, reloadChildRules, reloadDependants]);

  useChildRulesSync({
    publishEnabled: !isPairedChild && legacyPrivateWrite('settings'),
    identity: isPairedChild ? null : identity,
    npBackend: npBunkerBackend ?? nip07Backend ?? backends?.naturalPerson ?? null,
    relays: syncRelays,
    encryptionKey: isPairedChild ? null : encryptionKey,
    rules: childRules,
    onMerged: (merged) => {
      const key = encryptionKey;
      if (!key) return;
      void (async () => {
        for (const r of merged) { try { await saveChildRule(r, key); } catch { /* next fetch retries */ } }
        await reloadChildRules();
      })();
    },
  });

  // Guardian-side per-dependant status publisher. Signals each
  // paired child device when the dependant's autonomyStage changes, so
  // child devices can render a pre-emptive dormant surface at
  // `full-control` without round-tripping through the bunker. Safe to
  // run on the paired-child install too — it's a no-op there because
  // the dependants list is empty.
  useDependantStatusPublisher({
    dependants,
    relayUrl: preferences.relayUrl ?? DEFAULT_RELAY_URL,
    encryptionKey,
    guardianName: identity?.naturalPerson.displayName || identity?.persona.displayName,
  });

  // Guardian-side persona-inventory publisher — pushes the full persona
  // roster (built-in persona + extras, minus any in `hiddenOnPairedDeviceKeys`)
  // to each paired child device so the child carousel can render the same
  // shape the guardian sees, not just an NP stub. See
  // 2026-05-15-persona-inventory-sync-to-paired-child-design.md.
  usePersonaInventoryPublisher({
    dependants,
    relayUrl: preferences.relayUrl ?? DEFAULT_RELAY_URL,
    encryptionKey,
  });

  // Child-side subscriber — reads the guardian's latest stage from the
  // relay, caches in IDB, exposes `isDormant` for UI gating. Scoped
  // to whichever paired dependant is currently active (multi-pair).
  const { isDormant: childIsDormant, guardianName: cachedGuardianName } = useDependantStatus({
    relayUrl: preferences.relayUrl ?? DEFAULT_RELAY_URL,
    encryptionKey,
    dependantPubkey: preferences.activeAccountId ?? identity?.id ?? null,
    enabled: preferences.signingMode === 'paired-child' && !!encryptionKey,
  });

  // Child-side persona-inventory subscriber — fetches the guardian's
  // published persona roster, decrypts, merges public keys + display
  // names into the stored SignetIdentity (private keys stay empty),
  // and reloads identity state so the carousel re-renders. See
  // 2026-05-15-persona-inventory-sync-to-paired-child-design.md §2.6.
  usePersonaInventory({
    relayUrl: preferences.relayUrl ?? DEFAULT_RELAY_URL,
    encryptionKey,
    dependantPubkey: preferences.activeAccountId ?? identity?.id ?? null,
    enabled: preferences.signingMode === 'paired-child' && !!encryptionKey,
    pairingGeneration: pairedChildBumpCounter,
    onInventoryMerged: async () => {
      // Reload identity from IDB so the updated persona rows propagate
      // into React state and the carousel re-renders.
      await reloadIdentity();
      setInventoryMergeCount(c => c + 1);
    },
  });
  const pairedContactPolicy = useChildContactPolicy({
    enabled: isPairedChild && !!encryptionKey, child: preferences.activeAccountId ?? identity?.id ?? null,
    key: encryptionKey, relayUrl: preferences.relayUrl ?? DEFAULT_RELAY_URL,
    pairingGeneration: pairedChildBumpCounter,
  });
  useChildContactPolicyPublisher({
    enabled: !isPairedChild && !!identity && !!encryptionKey,
    session: JSON.stringify([identity?.naturalPerson.publicKey, encryptionKey]),
    changeToken: JSON.stringify([contactsV2Version, [...childSettingsMap], dependants.map(dep => [dep.id, dep.bunkerEndpoint?.publicKey, dep.bunkerEndpoint?.authorizedClientPubkey])]),
    relayUrl: preferences.relayUrl ?? DEFAULT_RELAY_URL,
    // A56: a direct child reads this rail on its pairing's rail relay.
    extraRelays: childRailExtraRelays(dependants, preferences.relayUrl ?? DEFAULT_RELAY_URL),
    build: async (relay) => {
      const key = encryptionKey, guardian = identity?.naturalPerson.publicKey;
      if (!key || !guardian) return [];
      const current = () => encryptionKeyRef.current === key && identityRef.current?.naturalPerson.publicKey === guardian;
      const fresh = await loadFreshDependants(key);
      const events = [];
      for (const dep of fresh) {
        const endpoint = dep.bunkerEndpoint;
        if (!current()) return [];
        if (!publishesToChildOn(dep, relay, preferences.relayUrl ?? DEFAULT_RELAY_URL)) continue;
        if (dep.guardianPubkey !== guardian || !endpoint?.privateKey || !endpoint.authorizedClientPubkey) continue;
        let backend: LocalSigningBackend | undefined;
        try {
          const records = [...applyOperations(await listContactOperationsV2(`dependant:${dep.id}`, key)).values()];
          const view = projectChildContactPolicy({ child: dep.id, guardian, recipient: endpoint.authorizedClientPubkey,
            settings: await getChildSettings(dep.id), records, now: Math.floor(Date.now() / 1000) });
          backend = new LocalSigningBackend(endpoint.privateKey);
          if (backend.activePublicKeyHex !== endpoint.publicKey || !current()) continue;
          events.push(await sealChildContactPolicy(view, backend));
        } catch { /* One unavailable dependant must not block the others. */ }
        finally { backend?.destroy(); }
      }
      return current() ? events : [];
    },
  });

  useChildContactDirectoryPublisher({
    enabled: !isPairedChild && !!identity && !!encryptionKey,
    session: JSON.stringify([identity?.naturalPerson.publicKey, encryptionKey]),
    changeToken: JSON.stringify([contactsV2Version, [...childSettingsMap], dependants.map(dep => [dep.id,
      dep.autonomyStage, dep.bunkerEndpoint, childDirectoryPersonas(dep)])]),
    relayUrl: preferences.relayUrl ?? DEFAULT_RELAY_URL,
    // A56: a direct child reads this rail on its pairing's rail relay.
    extraRelays: childRailExtraRelays(dependants, preferences.relayUrl ?? DEFAULT_RELAY_URL),
    publish: async (send, active, relay, resend) => {
      const key = encryptionKey, guardian = identity?.naturalPerson.publicKey;
      if (!key || !guardian) return;
      const current = () => active() && encryptionKeyRef.current === key && identityRef.current?.naturalPerson.publicKey === guardian;
      const fresh = await loadFreshDependants(key);
      for (const dep of fresh) {
        if (!current()) return;
        if (!publishesToChildOn(dep, relay, preferences.relayUrl ?? DEFAULT_RELAY_URL)) continue;
        if (dep.guardianPubkey !== guardian || !dep.bunkerEndpoint?.authorizedClientPubkey) continue;
        try {
          // A retry of unchanged content sends the same publication again (no new revision).
          await publishChildContactDirectory({ guardian, child: dep.id, key, isCurrent: current, resend,
            readScope: async () => {
              const dependant = (await loadFreshDependants(key)).find(row => row.id === dep.id && row.guardianPubkey === guardian);
              if (!dependant) throw new Error('Dependant is no longer managed here');
              const settings = await getChildSettings(dep.id);
              const records = [...applyOperations(await listContactOperationsV2(`dependant:${dep.id}`, key)).values()];
              return { dependant, settings, records };
            },
            signer: async scope => new LocalSigningBackend(scope.dependant.bunkerEndpoint!.privateKey), send,
          });
        } catch { /* Unavailable directories expire; other dependants still receive theirs. */ }
      }
    },
  });
  const guardianChildRequestSources = useCallback(async () => {
    if (!encryptionKey || !identity || isPairedChild) return [];
    const guardian = identity.naturalPerson.publicKey;
    const fresh = await loadFreshDependants(encryptionKey);
    return fresh.filter(dep => dep.guardianPubkey === guardian && !!dep.bunkerEndpoint?.privateKey
      && !!dep.bunkerEndpoint?.publicKey && !!dep.bunkerEndpoint?.authorizedClientPubkey).map(dep => ({
        scope: { guardian, child: dep.id, endpoint: dep.bunkerEndpoint!.publicKey, client: dep.bunkerEndpoint!.authorizedClientPubkey!, personas: childDirectoryPersonas(dep) },
        endpointPrivateKey: dep.bunkerEndpoint!.privateKey,
        ...(childRailRelay(dep) ? { railRelay: childRailRelay(dep)! } : {}),
      }));
  }, [encryptionKey, identity, isPairedChild, loadFreshDependants]);
  const guardianChildLifecycle = useRef<{
    cancel(item: GuardianChildStuckRequest, current: () => boolean): Promise<void>;
    retry(source: GuardianChildRequestSource, current: () => boolean): Promise<void>;
  }>({ cancel: async () => {}, retry: async () => {} });
  const pendingGuardianChildRequests = useGuardianChildContactRequests({
    enabled: !!encryptionKey && !!identity && !isPairedChild,
    key: encryptionKey,
    relayUrl: preferences.relayUrl ?? DEFAULT_RELAY_URL,
    sources: guardianChildRequestSources,
    // A56: a direct child asks on its rail relay; the listener restarts when that set changes.
    extraRelays: childRailExtraRelays(dependants, preferences.relayUrl ?? DEFAULT_RELAY_URL),
    changeToken: JSON.stringify(dependants.map(dep => [dep.id, dep.bunkerEndpoint?.publicKey, dep.bunkerEndpoint?.authorizedClientPubkey, childDirectoryPersonas(dep), childRailRelay(dep)])),
    // Defined below, after the invite services they need; read at call time.
    expireStuck: (item, current) => guardianChildLifecycle.current.cancel(item, current),
    retryReplies: (source, current) => guardianChildLifecycle.current.retry(source, current),
  });
  const guardianChildReviewCurrent = useCallback(() => !!encryptionKey && !!identity && !isPairedChild
    && inviteSession.current.key === encryptionKey && inviteSession.current.owner === identity.naturalPerson.publicKey
    && inviteSession.current.mode !== 'paired-child', [encryptionKey, identity, isPairedChild]);
  /** The live pairing still covers this request (no contact-policy check). */
  const guardianChildInScope = useCallback(async (request: ChildContactRequest | undefined, child: string) => {
    if (!guardianChildReviewCurrent()) return null;
    const fresh = await loadFreshDependants(encryptionKey!);
    const dep = fresh.find(row => row.id === child && row.guardianPubkey === identity?.naturalPerson.publicKey);
    if (!dep || !guardianChildReviewCurrent() || !request || !childContactRequestInScope(request, {
      guardian: dep.guardianPubkey, child: dep.id, endpoint: dep.bunkerEndpoint?.publicKey ?? '',
      client: dep.bunkerEndpoint?.authorizedClientPubkey ?? '', personas: childDirectoryPersonas(dep),
    })) return null;
    return dep;
  }, [encryptionKey, identity, guardianChildReviewCurrent, loadFreshDependants]);
  const guardianChildPeerAllowed = useCallback(async (peer: string, request: ChildContactRequest | undefined, child: string) => {
    const dep = await guardianChildInScope(request, child);
    if (!dep) return false;
    const settings = await getChildSettings(dep.id);
    return await storedContactInviteDecision(peer, encryptionKey!, { directoryId: `dependant:${dep.id}`, settings, activeGuardianPubkeys: guardianPubkeysFor(dep) }) === 'allow'
      && guardianChildReviewCurrent();
  }, [encryptionKey, guardianChildInScope, guardianChildReviewCurrent]);
  const guardianChildMayConnect = useCallback((peer: string, item: GuardianChildRequest) =>
    guardianChildPeerAllowed(peer, item.receipt.request, item.source.scope.child), [guardianChildPeerAllowed]);

  // Multi-pairing metas for the switcher. Public-only (display name +
  // pair timestamp); safe to load before the user has unlocked. Re-fetched
  // after any pairing mutation (add / remove) so the switcher list stays
  // fresh without re-opening the app.
  const [pairedChildMetas, setPairedChildMetas] = useState<PairedChildMeta[]>([]);
  const reloadPairedChildMetas = useCallback(async () => {
    try {
      setPairedChildMetas(await listPairedChildMetas());
    } catch { /* non-fatal — picker will refresh on next open */ }
  }, []);
  useEffect(() => {
    reloadPairedChildMetas();
  }, [reloadPairedChildMetas, preferences.signingMode, preferences.activeAccountId]);

  // Paired-child client keypair (v2). The dep's
  // device holds its NIP-46 client privkey on the `PairedChildRecord`
  // row, encrypted at rest. We load+decrypt it on unlock so the
  // child-side audit surface can decrypt the dual-address gift-wraps
  // addressed to the client pubkey. Cleared on lock — the privkey is
  // sensitive material.
  const [pairedChildClientKeypair, setPairedChildClientKeypair] = useState<{ publicKey: string; privateKey: string; guardianPubkey: string | null } | null>(null);
  /**
   * M9: the identity whose paired-child record load has settled (found or
   * not) since the last unlock; null while it is loading or cannot be current.
   * Anything that decides child-or-adult on a paired-child install waits for it.
   */
  const [pairedChildLoadedFor, setPairedChildLoadedFor] = useState<string | null>(null);
  useEffect(() => {
    if (preferences.signingMode !== 'paired-child') {
      setPairedChildClientKeypair(null);
      setPairedChildRecord(null);
      setPairedChildLoadedFor(null);
      return;
    }
    if (!encryptionKey || !identity?.id) {
      setPairedChildClientKeypair(null);
      setPairedChildRecord(null);
      setPairedChildLoadedFor(null);
      return;
    }
    let cancelled = false;
    setPairedChildLoadedFor(null);
    loadPairedChild(identity.id, encryptionKey).then(record => {
      if (cancelled) return;
      setPairedChildRecord(record);
      setPairedChildLoadedFor(identity.id);
      if (!record) {
        setPairedChildClientKeypair(null);
        return;
      }
      setPairedChildClientKeypair({
        publicKey: record.clientKeypair.publicKey,
        privateKey: record.clientKeypair.privateKey,
        // C1: pinned at pair time — null for pre-C1 pairings until re-pair.
        guardianPubkey: record.guardianPubkey ?? null,
      });
    }).catch(() => {
      if (cancelled) return;
      setPairedChildClientKeypair(null);
      setPairedChildRecord(null);
      setPairedChildLoadedFor(identity.id);
    });
    return () => { cancelled = true; };
  }, [preferences.signingMode, encryptionKey, identity?.id, pairedChildBumpCounter]);

  // Child-direct Heartwood pairing (spec §4 step 6, §5.2): rules cache + rail,
  // identity-approvals ceremony. Inert for a legacy phone pairing.
  const childLinkInventory = useMemo(() => {
    if (!identity || pairedChildRecord?.mode !== 'heartwood-direct') return [];
    const out: { pubkey: string; name: string }[] = [];
    if (identity.persona.publicKey) out.push({ pubkey: identity.persona.publicKey, name: identity.persona.displayName || identity.naturalPerson.displayName });
    if (isNaturalPersonActive(identity) && identity.naturalPerson.publicKey) {
      out.push({ pubkey: identity.naturalPerson.publicKey, name: identity.naturalPerson.displayName });
    }
    for (const x of identity.extraPersonas ?? []) if (!x.hidden && x.publicKey) out.push({ pubkey: x.publicKey, name: x.displayName });
    return out;
  }, [identity, pairedChildRecord?.mode]);
  const childDeviceLink = useChildDeviceLink({
    record: preferences.signingMode === 'paired-child' ? pairedChildRecord : null,
    encryptionKey,
    router: preferences.signingMode === 'paired-child' ? bunkerRouter : null,
    inventoryPersonas: childLinkInventory,
    withheldSlots: slotResolveOpts.withheld,
    onRecordUpdated: async (r) => { await setPairedChildIdentityApprovals(r.id, r.identityApprovals ?? {}, r.identityPressedAt ?? {}); },
  });
  // A legacy phone-paired child learns of a Revoke from the guardian's
  // unpaired notice (the direct reader is `childDeviceLink`). Either way the
  // phone is "unpaired": banner, card notice with Pair again, no guardian backdrops.
  const legacyChildUnpaired = useLegacyChildUnpaired({
    record: preferences.signingMode === 'paired-child' ? pairedChildRecord : null,
    encryptionKey,
    relayUrl: preferences.relayUrl ?? DEFAULT_RELAY_URL,
  });
  const childUnpaired = childDeviceLink.unpaired || legacyChildUnpaired;
  // The guardian's card backdrops for this child's personas: fetched while
  // unlocked on a paired-child install, retried on every inventory apply. Not
  // once the guardian has unpaired this phone: `markUnpaired` just dropped the
  // rows, and the stored slots still name the (deleted) blobs.
  useGuardianBackdrops({
    enabled: preferences.signingMode === 'paired-child' && !!encryptionKey && !childUnpaired,
    encryptionKey,
    identity,
    mergeCount: inventoryMergeCount,
  });

  // The child's gate (spec §8): the one choke point for sign-in, the child's
  // NIP-46 server, NIP-55 and the app's own acts on a direct-paired child.
  // Activity goes to `childActivitySinkRef` (Task 12 hooks the activity rail
  // in there); connected apps accumulate in `childGate.connectedApps`.
  const childActivitySinkRef = useRef<(e: import('./lib/child-activity').ChildActivityEntry) => void>(() => {});
  const childGate = useChildGate({
    record: preferences.signingMode === 'paired-child' ? pairedChildRecord : null,
    rules: childDeviceLink.rules,
    relays: pairedChildRecord?.railRelay ? [pairedChildRecord.railRelay] : [],
    unpaired: childDeviceLink.unpaired,
    // Locking clears the paired record: a request it cuts short says the app
    // locked, not that the phone is unpaired (device run 2026-11-17, F15).
    locked: !encryptionKey,
    onActivity: (e) => childActivitySinkRef.current(e),
    // A deferred persona ("Later") is approved on the Heartwood the first time
    // a request is routed as it. The gate decides first (A39): only a request
    // it allows runs the ALLOW AS probe, and the request stamp is taken after
    // the probe, so the wait never ages it.
    beforeStamp: childDeviceLink.ensureApproved,
  });
  const childGateRef = useRef(childGate);
  childGateRef.current = childGate;
  // Child → guardian rails (spec §9.1, §9.2): every gate decision, and the
  // connected-apps record, on the rail relay.
  const childActivityPublisher = useChildActivityPublisher({
    record: preferences.signingMode === 'paired-child' ? pairedChildRecord : null,
    unpaired: childDeviceLink.unpaired,
    connectedApps: childGate.connectedApps,
    noteConnectedApp: childGate.noteConnectedApp,
  });
  childActivitySinkRef.current = childActivityPublisher.report;

  // A51: the personas the guardian allows on this phone (rules payload `personas`).
  const childAllowedInventory = useMemo(
    () => childAllowedPersonas(childLinkInventory, childDeviceLink.rules, pairedChildRecord?.personaPubkey),
    [childLinkInventory, childDeviceLink.rules, pairedChildRecord?.personaPubkey],
  );
  // Before the rules payload has loaded, only the bound persona has a route
  // (A50), so it is the only card: never a card that cannot sign. While the
  // record itself loads nothing is decided (no filter, never an empty list);
  // a record that will not load falls back to the identity's own persona.
  const { allow: childCarouselAllowNext, bound: childCarouselBoundNext } = childCarouselFilter({
    direct: childDirect,
    record: pairedChildRecord,
    loadSettled: !!identity && pairedChildLoadedFor === identity.id,
    identity,
    rules: childDeviceLink.rules,
  });
  useEffect(() => { setChildCarouselAllowCsv(childCarouselAllowNext); }, [childCarouselAllowNext]);
  useEffect(() => { setChildCarouselBound(childCarouselBoundNext); }, [childCarouselBoundNext]);
  // Local NIP-46 transport key per non-dormant persona (child-transport-keys.ts).
  const childBunkerPersonasCsv = childDirect
    ? [...new Set([pairedChildRecord?.personaPubkey ?? '', ...childAllowedInventory.map(p => p.pubkey)].filter(Boolean).map(p => p.toLowerCase()))].join(',')
    : '';
  const [childTransportKeys, setChildTransportKeys] = useState<Record<string, { publicKey: string; privateKey: string }>>({});
  // A45: a stored row that will not decrypt is surfaced, never minted over.
  const [childTransportKeysUnreadable, setChildTransportKeysUnreadable] = useState(false);
  useEffect(() => {
    if (!childBunkerPersonasCsv || !encryptionKey) { setChildTransportKeys({}); setChildTransportKeysUnreadable(false); return; }
    let cancelled = false;
    loadOrCreateTransportKeys(childBunkerPersonasCsv.split(','), encryptionKey)
      .then((keys) => { if (!cancelled) { setChildTransportKeys(keys); setChildTransportKeysUnreadable(false); } })
      .catch((e) => {
        if (cancelled) return;
        setChildTransportKeys({});
        setChildTransportKeysUnreadable(e instanceof ChildTransportKeysUnreadableError);
      });
    return () => { cancelled = true; };
  }, [childBunkerPersonasCsv, encryptionKey]);

  // Child mode for sign-ins, connects and phone apps (device run 2026-11-17,
  // F12). The child-mode restore below waits for the key, so child mode as last
  // saved is read here without it: a request that cold-starts the app in child
  // mode must not ask for the guardian's PIN or list the guardian's identities
  // first. `undefined` until read; dropped once child mode is live again, or
  // once unlocked it can never be restored (`useChildModeSessionRestore` below).
  // Set by that restore once it has decided (and by entering child mode): a
  // start-up read that lands after the decision must not put back what it dropped.
  const childModeRestoredRef = useRef(false);
  useEffect(() => {
    let live = true;
    // A failed read is not "no session": it stays child mode, with no child to
    // resolve (home only), until the PIN exit clears it. A missing or
    // independent dependant still drops the session (null).
    readSavedChildMode({ loadSession: loadChildModeSession, loadFacts: loadDependantSignInFacts })
      .then(facts => { if (live) setSavedChildMode(childModeActiveRef.current || childModeRestoredRef.current ? null : facts); });
    return () => { live = false; };
  }, []);
  useEffect(() => {
    if (carousel.childMode) setSavedChildMode(null);
  }, [carousel.childMode]);
  // A lock empties `dependants` for a moment (identity → null → reload), so the
  // child-mode dependant is held while child mode lasts: the refusal must not
  // blink off and let a PIN prompt open over it.
  const childModeDependantRef = useRef<ChildModeSignInDependant | null>(null);
  if (!carousel.childMode) childModeDependantRef.current = null;
  else if (carousel.childDependant) childModeDependantRef.current = childModeFacts(carousel.childDependant);
  const signInChildMode = carousel.childMode || !!savedChildMode;
  const signInChildDependant: ChildModeSignInDependant | null = carousel.childMode ? childModeDependantRef.current : savedChildMode ?? null;
  // Phone apps (NIP-55) only ever get the owner's keys: refused outright in child mode.
  const nip55ChildMode = childModeState({ live: carousel.childMode, saved: savedChildMode });
  // The one three-state child-mode signal ('unknown' counts as on, D4): every
  // child-mode gate reads this. The ref is for callbacks that run later (the
  // hot NIP-46 request path, native notifications), which must see it fresh.
  const childModeNow = nip55ChildMode;
  const childModeNowRef = useRef(childModeNow);
  childModeNowRef.current = childModeNow;

  // Which contacts directory this surface acts in, and as what role. Child mode
  // is the child acting (R-CHILD-MODE reversed 2026-11-18): the scope reads the
  // three-state `childModeNow` (live, or saved and not yet restored, or not
  // yet known) plus the live child's id, so the saved-session window idles on
  // `directoryId: null` instead of resolving to the owner's directory.
  const contactsScope = useMemo(() => resolveContactsScope({
    signingMode: preferences.signingMode ?? 'local',
    identityId: identity?.id ?? null,
    activeDependant: activeDependant
      ? { id: activeDependant.id, displayName: activeDependant.displayName }
      : null,
    childModeNow,
    childDependantId: carousel.childDependant?.id ?? null,
    dependantCount: dependants.length,
  }), [preferences.signingMode, identity, activeDependant, childModeNow, carousel.childDependant?.id, dependants.length]);

  const contactsIdentityLists = useMemo(() => contactIdentityLists(identity, activeDependant), [identity, activeDependant]);
  const defaultContactsIdentity = contactsIdentityLists.find(l => l.ownerIdentityPubkey === carousel.activeIdentity.publicKey)?.ownerIdentityPubkey
    ?? contactsIdentityLists[0]?.ownerIdentityPubkey ?? '';
  const [contactCardSearch, setContactCardSearch] = useState('');
  // Carousel contacts card "Import following": open the panel on arrival.
  const [contactsOpenFollows, setContactsOpenFollows] = useState(false);
  useEffect(() => { if (page !== 'contacts') setContactsOpenFollows(false); }, [page]);
  const [contactsIdentityChoice, setContactsIdentityChoice] = useState<string | null>(null);
  useEffect(() => { setContactsIdentityChoice(null); }, [contactsScope.directoryId, defaultContactsIdentity]);
  const contactsListIdentity = contactsIdentityChoice ?? defaultContactsIdentity;
  const contactsWriteIdentity = contactsListIdentity === 'all' ? defaultContactsIdentity : contactsListIdentity;
  const pairedContactDirectory = useChildContactDirectory({
    enabled: isPairedChild && !!encryptionKey,
    child: preferences.activeAccountId ?? identity?.id ?? null,
    key: encryptionKey, relayUrl: preferences.relayUrl ?? DEFAULT_RELAY_URL,
    availablePersonas: identity ? childDirectoryPersonas(identity) : [],
    pairingGeneration: pairedChildBumpCounter,
  });
  const pairedContactReplies = useChildContactReplyInbox({
    enabled: isPairedChild && !!encryptionKey,
    child: preferences.activeAccountId ?? identity?.id ?? null,
    key: encryptionKey,
    relayUrl: preferences.relayUrl ?? DEFAULT_RELAY_URL,
    guardian: pairedChildClientKeypair?.guardianPubkey ?? null,
    personas: identity ? childDirectoryPersonas(identity) : [],
    pairingGeneration: pairedChildBumpCounter,
  });

  // D4 (child): the child's own request history — the durable outbox
  // `submitChildContactRequest` writes to, merged with the reply inbox
  // above. Read-only; `childAskVersion` bumps after a new ask is queued.
  const [childAskVersion, setChildAskVersion] = useState(0);
  const childContactOutbox = useChildContactOutbox({
    enabled: isPairedChild && !!encryptionKey,
    child: preferences.activeAccountId ?? identity?.id ?? null,
    key: encryptionKey,
    guardian: pairedChildClientKeypair?.guardianPubkey ?? null,
    personas: identity ? childDirectoryPersonas(identity) : [],
    version: childAskVersion,
    pairingGeneration: pairedChildBumpCounter,
  });
  const childContactHistory = useMemo(() => childContactRequestHistory(childContactOutbox, pairedContactReplies),
    [childContactOutbox, pairedContactReplies]);
  // D6: ask the guardian to connect instead of connecting directly. The ask
  // screen's label and the request's persona both come from `childAskPersona`
  // — never `contactsWriteIdentity` directly, which can fall back to the
  // dormant real-identity stub the pairing URI seeded before the guardian's
  // first persona inventory lands.
  const childAskPersona = useMemo(() => isPairedChild && identity ? resolveChildAskPersona(identity, contactsWriteIdentity) : null,
    [isPairedChild, identity, contactsWriteIdentity]);
  const askGuardianToConnect = useCallback(async (invite: ContactInvite): Promise<'sent' | 'full'> => {
    if (!encryptionKey || !identity?.id || !isPairedChild) throw new Error('Unlock your Signet first.');
    const childId = preferences.activeAccountId ?? identity.id;
    const guardian = pairedChildClientKeypair?.guardianPubkey;
    if (!guardian) throw new Error('Pairing details are not available yet.');
    const key = encryptionKey;
    const current = () => encryptionKeyRef.current === key && identityRef.current?.id === identity.id;
    const pair = await loadPairedChild(childId, key);
    if (!current() || !pair || pair.guardianPubkey !== guardian) throw new Error('Pairing details are not available yet.');
    // The guardian opens requests with `dep.bunkerEndpoint` — the rail key on a direct pairing.
    const endpoint = guardianRailPubkey(pair);
    if (!endpoint) throw new Error('Pairing details are not available yet.');
    const persona = childAskPersona?.pubkey;
    const personas = childDirectoryPersonas(identity);
    if (!persona || !personas.includes(persona)) throw new Error('Choose a persona to ask with first.');
    const scope: ChildRequestScope = { guardian, child: childId, endpoint, client: pair.clientKeypair.publicKey, personas };
    const transport = new LocalSigningBackend(pair.clientKeypair.privateKey);
    try {
      const relays = [preferences.relayUrl ?? DEFAULT_RELAY_URL].filter(isValidRelayUrl);
      await submitChildContactRequest({ scope, key, persona, invite, now: Math.floor(Date.now() / 1000), isCurrent: current,
        transport, relays, publish: (event, r) => publishToRelays(event, r, {
          beforeSend: async () => { if (!current()) throw new Error('Child request session changed'); }, isCurrent: current,
        }) });
      setChildAskVersion(v => v + 1);
      return 'sent';
    } catch (cause) {
      if (cause instanceof Error && cause.message === 'Child request outbox is full') return 'full';
      throw cause;
    } finally { transport.destroy(); }
  }, [encryptionKey, identity, isPairedChild, preferences.activeAccountId, preferences.relayUrl, pairedChildClientKeypair, childAskPersona]);

  const contactsDefaultCeiling = activeDependant
    ? (childSettingsMap.get(activeDependant.id)?.defaultChildCeiling ?? DEFAULT_CHILD_CEILING)
    : DEFAULT_CHILD_CEILING;

  // Per the deleted NOTE this replaces: a paired-child's MutationActor is
  // `identity.id`, never the active-persona pubkey — the directory is
  // `dependant:${identity.id}` and only that id is a valid author there.
  // I3: lowercased, matching the cold `useContactsV2Import` mount's
  // `actorPubkey` above exactly — `validateOperation` requires strict
  // lowercase 64-hex, and the two must stay value-identical.
  const contactsActorPubkey = isPairedChild ? (identity?.id?.toLowerCase() ?? '') : (stableActorPubkey(identity) ?? '');
  // The pubkey that authors THIS surface's contact ops and is read for its
  // rights: the child's id in child mode (what a paired child stamps), empty
  // while child mode has no resolved child. `contactsActorPubkey` above stays
  // the install-wide guardian identity for the owner directory's guardian set,
  // the family hook, the legacy import, the picture sweep and app proposals;
  // child mode must never re-stamp those.
  const contactsScopeActor = contactsScopeActorPubkey({
    childModeNow, childDependantId: carousel.childDependant?.id ?? null, isPairedChild, actorPubkey: contactsActorPubkey,
  });

  // Child mode on the guardian's phone (live, saved, or not yet known: D4 treats
  // unknown as on). Gates the surfaces that would otherwise read the GUARDIAN's
  // data: legacy members/kens, the guardian's real name, picture refresh, the
  // own-picture controls.
  const childContactsMode = !isPairedChild && childModeNow !== 'off';

  // R-ACTOR: whose vouches and ceilings count in the acting
  // directory. Deliberately never the kid's own `naturalPerson.publicKey` —
  // that is the kid's own (possibly dormant) slot, not a guardian, and using
  // it would make every guardian vouch/ceiling invisible on the kid's own
  // device. Three cases, matching `resolveContactsScope`:
  //   - paired-child: the guardian pinned on this device's pairing record
  //     (`pairedChildClientKeypair.guardianPubkey`, from the PairedChildRecord);
  //   - guardian device scoped to a dependant (child mode, or a picked dep
  //     row): that dependant's own `guardianPubkey` field. In child mode the
  //     child is the actor and this guardian's vouches and ceilings still
  //     bind it, exactly as on a paired child;
  //   - the owner's own directory: this install's one stable actor pubkey.
  const contactsActiveGuardianPubkeys = useMemo(() => {
    if (isPairedChild) {
      return guardianPubkeysFor(
        pairedChildClientKeypair
          ? { guardianPubkey: pairedChildClientKeypair.guardianPubkey ?? undefined }
          : null,
      );
    }
    if (activeDependant) return guardianPubkeysFor(activeDependant);
    const self = stableActorPubkey(identity);
    return self ? [self] : [];
  }, [isPairedChild, pairedChildClientKeypair, activeDependant, identity]);

  // I2: memoised so `useContactsV2` gets the SAME `context` object across
  // renders that don't actually change any of the three inputs, instead of
  // re-resolving the whole directory (`resolveEffectiveDirectory`) on every
  // App render. `contactsScope` and `contactsActiveGuardianPubkeys` are
  // themselves already memoised above; `contactsDefaultCeiling` is a
  // primitive string, compared by value.
  const contactsEffectiveContext = useMemo(
    () => scopeEffectiveContext(contactsScope, contactsActiveGuardianPubkeys, contactsDefaultCeiling),
    [contactsScope, contactsActiveGuardianPubkeys, contactsDefaultCeiling],
  );

  const contactsV2 = useContactsV2({
    ownerIdentityPubkey: contactsListIdentity === 'all' ? undefined : contactsWriteIdentity || undefined,
    directoryId: encryptionKey ? contactsScope.directoryId : null,
    encryptionKey,
    actor: encryptionKey && contactsScopeActor && preferences.contactsDeviceId
      ? {
          actorPubkey: contactsScopeActor,
          actorRole: contactsScope.actorRole,
          actorDeviceId: preferences.contactsDeviceId,
        }
      : null,
    context: contactsEffectiveContext,
    onMutated: bumpContactsV2,
  });

  /**
   * "Import who this account follows" for one of the OWNER's personas. Owner
   * personas only, and only while the contacts hook is scoped to the owner's
   * directory and has finished loading — never a dependant's slot, never a
   * paired-child install, and a dormant real identity gets nothing. The hook's
   * mutators are bound to the scope's directory, so a stale dependant scope
   * hides the offer rather than writing into the wrong directory.
   */
  const followsPendingFor = (slotTarget: string): string | undefined => {
    if (!identity || isPairedChild || childDirect || !encryptionKey) return undefined;
    if (slotTarget === 'natural-person' && !isNaturalPersonActive(identity)) return undefined;
    if (contactsScope.directoryId !== 'owner') return 'Open this from your own card to import follows.';
    if (contactsV2.loading) return 'Loading your contacts…';
    return undefined;
  };

  const followsHandlersFor = (slotTarget: string, personaPubkey: string, personaName: string): FollowsHandlers | undefined => {
    if (followsPendingFor(slotTarget)) return undefined;
    if (!identity || isPairedChild || childDirect || !encryptionKey) return undefined;
    if (slotTarget === 'natural-person' && !isNaturalPersonActive(identity)) return undefined;
    return {
      // Pictures only when the user agreed to the download step for this run.
      picturesAvailable: !isPairedChild,
      onImportFollows: (opts) => {
        // Captured now: a lock while the follow list is fetched stops the picture run.
        const pictureGeneration = contactPictureGeneration();
        return runFollowsImport({
          personaPubkey,
          personaName,
          records: contactsV2.records,
          fetchList: (pubkey) => fetchFollowList(pubkey, syncRelays.read),
          fetchNames: (pubkeys) => fetchFollowNames(pubkeys, syncRelays.read),
          pictures: !isPairedChild && opts?.pictures === true,
          fetchProfiles: (pubkeys) => fetchKind0Profiles(pubkeys, syncRelays.read),
          syncPictures: (pubkeys, profiles) => syncKind0Pictures(encryptionKey, pubkeys, profiles, { generation: pictureGeneration }),
          recogniseContacts: contactsV2.recogniseContacts,
          recordImport: (state) => setSlotFollowsImport(slotTarget, state),
        });
      },
      onUnlinkFollows: (contactIds) => contactsV2.unlinkContactsFromList(contactIds, personaPubkey),
    };
  };

  const botSession = useRef({ key: encryptionKey, owner: identity?.naturalPerson.publicKey, mode: preferences.signingMode });
  botSession.current = { key: encryptionKey, owner: identity?.naturalPerson.publicKey, mode: preferences.signingMode };
  const makeBotAppSigner = useCallback(async (botPubkey: string, valid: () => boolean) => {
    const key = encryptionKey, root = identity?.naturalPerson.publicKey, mode = preferences.signingMode;
    const current = () => valid() && !!key && botSession.current.key === key && botSession.current.owner === root && botSession.current.mode === mode;
    if (!identity || !root || !key || mode === 'paired-child' || !current()) throw new Error('Unlock to use this bot.');
    return createBotSigningBackend({ identityId: identity.id, ownerRoot: root, botPubkey, encryptionKey: key, mode: mode ?? 'local',
      isCurrent: current, routed: target => mode === 'nip07' ? nip07Backend?.activePublicKeyHex === target ? nip07Backend : null
        : resolveSlotBunkerBackend(bunkerBackend, bunkerRouter, target, slotResolveOpts) });
  }, [identity?.id, identity?.naturalPerson.publicKey, encryptionKey, preferences.signingMode, nip07Backend, bunkerBackend, bunkerRouter, slotResolveOpts]);
  const botAppServer = useBotAppServer({ root: !isPairedChild ? identity?.naturalPerson.publicKey ?? null : null,
    encryptionKey, version: botsVersion, signer: makeBotAppSigner });
  const makeBotOwnershipService = useCallback((valid: () => boolean) => {
    const key = encryptionKey, root = identity?.naturalPerson.publicKey, mode = preferences.signingMode;
    const current = () => valid() && !!key && botSession.current.key === key && botSession.current.owner === root && botSession.current.mode === mode;
    return new BotOwnershipService({ root: root ?? '', encryptionKey: key ?? '', isCurrent: current,
      onChanged: () => { if (current()) { setBotsVersion(v => v + 1); setBotsChangeVersion(v => v + 1); } },
      sign: async (owner, event) => {
        if (!identity || !key || !current()) throw new Error('Unlock this identity first.');
        const fresh = await loadIdentityDecrypted(identity.id, key);
        if (!fresh || !current() || owner === root) throw new Error('Select an owned persona.');
        const signer = contactInviteSigner(owner, { identity: fresh, mode: mode ?? 'local', isCurrent: current,
          routed: target => mode === 'nip07' ? nip07Backend?.activePublicKeyHex === target ? nip07Backend : null
            : resolveSlotBunkerBackend(bunkerBackend, bunkerRouter, target, slotResolveOpts) });
        return signer.signEvent(event);
      },
      publish: event => publishToRelays(event, syncRelays.write),
    });
  }, [identity, encryptionKey, preferences.signingMode, nip07Backend, bunkerBackend, bunkerRouter, syncRelays, slotResolveOpts]);
  useBotOwnership({ root: !isPairedChild ? identity?.naturalPerson.publicKey ?? null : null,
    encryptionKey, session: preferences.signingMode ?? 'local', service: makeBotOwnershipService });

  const inviteAutomaticAttempts = useMemo(() => new Set<string>(), [encryptionKey]);
  const inviteBudget = useMemo(() => new ContactIdentityDecryptBudget(), [encryptionKey]);
  const inviteSession = useRef({ key: encryptionKey, owner: identity?.naturalPerson.publicKey, mode: preferences.signingMode });
  inviteSession.current = { key: encryptionKey, owner: identity?.naturalPerson.publicKey, mode: preferences.signingMode };
  const inviteNotifications = useRef<ReturnType<typeof contactConnectionNotifier> | null>(null);
  useEffect(() => {
    const key = encryptionKey, owner = identity?.naturalPerson.publicKey, mode = preferences.signingMode;
    const notifier = contactConnectionNotifier({ port: LocalNotifications, native: isNativeApp,
      current: () => !!key && !!owner && mode !== 'paired-child' && inviteSession.current.key === key
        && inviteSession.current.owner === owner && inviteSession.current.mode === mode,
      // The shell's word, not the page's: the always-on pulse marks a
      // backgrounded page visible for a second every 30 s.
      background: () => !isAppInForeground(),
    });
    inviteNotifications.current = notifier;
    return () => { inviteNotifications.current = null; void notifier.stop(); };
  }, [encryptionKey, identity?.naturalPerson.publicKey, preferences.signingMode]);
  // Keeps this account has claimed (K1e): when the app runs, and when a persona is made, read their acks, link
  // the new persona on an All-my-personas Keep, keep each owner persona's games invite renewed, and send what is due.
  const keepPersonaKey = identity ? accountPersonas(identity).map(p => `${p.pubkey}${p.canSign ? '+' : '-'}`).join(',') : '';
  useEffect(() => {
    if (!encryptionKey || !identity || identity.encrypted || activeDependant || childDirect || isPairedChild || !keepPersonaKey) return;
    // A device that already holds a Keep shows the My Keep row (a local read, no network).
    let cancelled = false;
    void hasSavedKeeps(encryptionKey).then(has => { if (has && !cancelled) void setShowMyKeep(true); });
    const timer = setTimeout(() => { void catchUpKeeps(keepDepsFor(identity, encryptionKey)).catch(() => undefined); }, 4000);
    return () => { cancelled = true; clearTimeout(timer); };
    // The identity object changes with every edit; the persona keys and the lock are what matter here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [encryptionKey, keepPersonaKey, activeDependant?.id, childDirect, isPairedChild]);
  const inviteScopes = useMemo(() => identity && !isPairedChild
    ? [{ directoryId: 'owner', identities: contactIdentityLists(identity, null).map(i => i.ownerIdentityPubkey) },
      ...dependants.map(dep => ({ directoryId: `dependant:${dep.id}`, identities: contactIdentityLists(identity, dep).map(i => i.ownerIdentityPubkey) }))] : [],
  [identity, isPairedChild, dependants]);
  const makeInviteService = useCallback((directoryId: string, valid: () => boolean, authority?: () => Promise<boolean>, actAsChild = false) => {
    const key = encryptionKey, owner = identity?.naturalPerson.publicKey;
    const current = () => valid() && !!key && inviteSession.current.key === key && inviteSession.current.owner === owner && inviteSession.current.mode === preferences.signingMode;
    const freshDependant = async () => {
      if (!key || !owner || !current() || isPairedChild || !directoryId.startsWith('dependant:')) throw new Error('Unlock the guardian identity first.');
      const dep = (await loadFreshDependants(key)).find(dep => `dependant:${dep.id}` === directoryId && dep.guardianPubkey === owner);
      if (!dep || !current()) throw new Error('This dependant is no longer managed here.');
      return dep;
    };
    const peerDecision = async (peer: string) => {
      if (!key || !current()) return 'deny' as const;
      if (authority && !await authority()) return 'deny' as const;
      if (directoryId === 'owner') return await contactPeerAllowed(directoryId, key, peer) ? 'allow' as const : 'deny' as const;
      const dep = await freshDependant();
      const settings = await getChildSettings(dep.id);
      return storedContactInviteDecision(peer, key, { directoryId, settings, activeGuardianPubkeys: guardianPubkeysFor(dep) });
    };
    const sendChildCompletionReply = async (dep: NonNullable<Awaited<ReturnType<typeof freshDependant>>>, exchangeId: string, contactId: string, current: () => boolean) => {
      if (!key || !owner || !dep.bunkerEndpoint?.privateKey || !dep.bunkerEndpoint.authorizedClientPubkey || !dep.bunkerEndpoint.publicKey) return;
      const scope = { guardian: owner, child: dep.id, endpoint: dep.bunkerEndpoint.publicKey, client: dep.bunkerEndpoint.authorizedClientPubkey, personas: childDirectoryPersonas(dep) };
      const plan = (await loadChildContactReview(scope, key, current)).find(row => row.exchangeId === exchangeId);
      if (!plan || plan.status !== 'approved' || !current()) return;
      const backend = new LocalSigningBackend(dep.bunkerEndpoint.privateKey);
      const mayReply = async () => {
        const fresh = await freshDependant();
        return childContactRequestInScope(plan.request, { guardian: fresh.guardianPubkey, child: fresh.id,
          endpoint: fresh.bunkerEndpoint?.publicKey ?? '', client: fresh.bunkerEndpoint?.authorizedClientPubkey ?? '',
          personas: childDirectoryPersonas(fresh) }) && await peerDecision(plan.peer) === 'allow';
      };
      try {
        if (!await mayReply()) throw new Error('Child pairing or contact policy changed');
        // D1: the receipt records completion before the completed reply is queued.
        await transitionChildContactReceipt({ scope, key, requestId: plan.requestId, from: ['pending', 'approved'], to: 'completed',
          now: Math.floor(Date.now() / 1000), isCurrent: current });
        // A56: a direct child reads replies on its rail relay only, so that one must accept.
        await sendChildContactReply({ scope, key, plan, status: 'completed', exchangeId: plan.exchangeId, contactId,
          now: Math.floor(Date.now() / 1000), isCurrent: current, transport: backend, relays: guardianToChildRelays(dep, syncRelays.write), mayDeliver: mayReply,
          publish: (signed, relays) => publishToRelaysRequiring(signed, relays, childRailRelay(dep), { isCurrent: current, beforeSend: async () => {
            if (!await mayReply()) throw new Error('Child pairing or contact policy changed');
          } }) });
      } finally { backend.destroy(); }
    };
    // D5: a child exchange belongs to the pairing it was approved under.
    const childPairing = async () => {
      if (!key || !owner || !current()) throw new Error('Unlock the guardian identity first.');
      const dep = (await loadFreshDependants(key)).find(dep => `dependant:${dep.id}` === directoryId && dep.guardianPubkey === owner);
      if (!current()) throw new Error('Unlock the guardian identity first.');
      return dep?.bunkerEndpoint?.publicKey && dep.bunkerEndpoint.authorizedClientPubkey
        ? { endpoint: dep.bunkerEndpoint.publicKey, client: dep.bunkerEndpoint.authorizedClientPubkey } : null;
    };
    const childExchangeScope = async (exchange: import('./lib/contact-invite-store').StoredContactExchange) => {
      if (!key || !owner || !exchange.pairing || !current()) return null;
      const child = directoryId.slice('dependant:'.length);
      const dep = (await loadFreshDependants(key)).find(dep => dep.id === child && dep.guardianPubkey === owner);
      if (!dep || !current()) return null;
      return { dep, scope: { guardian: owner, child, endpoint: exchange.pairing.endpoint, client: exchange.pairing.client, personas: childDirectoryPersonas(dep) } };
    };
    // Review finding 1: publish or record only for an approved request.
    const childAuthority = async (exchange: import('./lib/contact-invite-store').StoredContactExchange) => {
      const found = await childExchangeScope(exchange);
      if (!found || !key) return 'withdraw' as const;
      return childExchangeAuthority({ scope: found.scope, key, exchangeId: exchange.request.id, now: Math.floor(Date.now() / 1000), isCurrent: current });
    };
    const onChildExchangeCancelled = async (exchange: import('./lib/contact-invite-store').StoredContactExchange, reason: ChildExchangeCancelReason) => {
      if (!key || !owner || !current()) return;
      if (reason === 'expired') {
        // The peer never answered: expire the approval and tell the child.
        const found = await childExchangeScope(exchange);
        if (!found?.dep.bunkerEndpoint?.privateKey) return;
        const plan = (await loadChildContactReview(found.scope, key, current)).find(row => row.exchangeId === exchange.request.id);
        if (!plan) return;
        const transport = new LocalSigningBackend(found.dep.bunkerEndpoint.privateKey);
        const inScope = async () => !!await guardianChildInScope(plan.request, found.scope.child) && current();
        try {
          await cancelChildContactRequest({ scope: found.scope, key, requestId: plan.requestId, now: Math.floor(Date.now() / 1000), isCurrent: current,
            ...(await inScope() ? { reply: { transport, relays: guardianToChildRelays(found.dep, syncRelays.write), mayDeliver: inScope,
              publish: (signed: import('signet-protocol').NostrEvent, relays: string[]) => publishToRelaysRequiring(signed, relays, childRailRelay(found.dep), { isCurrent: current, beforeSend: async () => {
                if (!await inScope()) throw new Error('Child pairing changed');
              } }) } } : {}) });
        } finally { transport.destroy(); }
        return;
      }
      const child = directoryId.slice('dependant:'.length);
      const dep = (await loadFreshDependants(key)).find(dep => dep.id === child && dep.guardianPubkey === owner);
      // An unstamped row can only be traced in the live pairing's stores.
      const endpoint = exchange.pairing?.endpoint ?? dep?.bunkerEndpoint?.publicKey, client = exchange.pairing?.client ?? dep?.bunkerEndpoint?.authorizedClientPubkey;
      if (!endpoint || !client || !current()) return;
      const scope = { guardian: owner, child, endpoint, client, personas: dep ? childDirectoryPersonas(dep) : [] };
      try {
        const plan = (await loadChildContactReview(scope, key, current)).find(row => row.exchangeId === exchange.request.id);
        if (!plan) return;
        // No reply: a re-pair's old endpoint is gone and the new pairing never
        // saw it; a withdrawn request already has its status of record.
        await cancelChildContactRequest({ scope, key, requestId: plan.requestId, now: Math.floor(Date.now() / 1000), isCurrent: current });
      } catch { if (!current()) throw new Error('Contact invite session changed'); }
    };
    return new ContactInviteService({ directoryId, encryptionKey: key ?? '', budget: inviteBudget, isCurrent: current,
      onChanged: bumpContactsV2, direct: handshakeDirect,
      // Child mode: the child starts these exchanges (stamped on the exchange, so completing it
      // later, from any service, still counts as the child).
      ...(actAsChild && directoryId.startsWith('dependant:') ? { actAsChild: true } : {}),
      automaticAttempts: inviteAutomaticAttempts,
      appAllowed: async (app, own, action, automatic) => {
        if (!key || !current() || directoryId !== 'owner') return false;
        const grant = await getContactGrantV2(app.grantId, key);
        return !!grant && !grant.revokedAt && grant.directoryId === directoryId && grant.ownerIdentityPubkey === own
          && grant.capabilities.some(cap => (cap as string) === `signet.contacts.invites:${action === 'create' ? 'create' : 'receive'}`)
          && (!automatic || grant.autoAcceptInvites !== false) && current();
      },
      mayConnect: async peer => await peerDecision(peer) === 'allow',
      mayReceive: async peer => await peerDecision(peer) !== 'deny',
      needsGuardian: async peer => await peerDecision(peer) === 'guardian-review',
      ...(directoryId.startsWith('dependant:') ? { childPairing, onChildExchangeCancelled, childAuthority } : {}),
      onCompleted: async exchange => {
        if (!key || !owner || !current()) throw new Error('Contacts are not ready.');
        if (directoryId !== 'owner') await freshDependant();
        // A service may have been created before the preferences reload that
        // exposes this installation's ID. Resolve the durable ID at write time.
        const actorDeviceId = await getOrCreateContactsDeviceId();
        if (!current()) throw new Error('Unlock this identity first.');
        const contactId = await recordCompletedContactExchange({ directoryId, key, exchange, isCurrent: current,
          actor: exchangeCompletionActor({ directoryId, exchange, guardianPubkey: owner, actorDeviceId }) });
        // Their shared photo (key and fallback) was stored with the contact; let
        // the avatar hook find it without a relay round trip for the first minute.
        const sharedPhoto = partnerCardOf(exchange)?.photo;
        if (sharedPhoto) seedContactAvatarPointer(exchange.role === 'requester' ? exchange.request.to : exchange.request.from,
          { hash: sharedPhoto.hash, blossomUrl: sharedPhoto.server });
        if (current()) {
          void contactsV2.reload(); bumpContactsV2();
          if (directoryId === 'owner') void inviteNotifications.current?.completed(exchange);
        }
        if (directoryId.startsWith('dependant:')) {
          const depForChildCompletion = await freshDependant();
          await sendChildCompletionReply(depForChildCompletion, exchange.request.id, contactId, current);
        }
        return contactId;
      },
      signer: async pubkey => {
        if (!identity || !current()) throw new Error('Unlock this identity first.');
        const fresh = directoryId === 'owner' ? key ? await loadIdentityDecrypted(identity.id, key) : null : await freshDependant();
        if (!fresh || !current()) throw new Error('Unlock this identity first.');
        return contactInviteSigner(pubkey, { identity: fresh, mode: preferences.signingMode ?? 'local', isCurrent: current,
          imported: 'derivationPath' in fresh && /^imported-(?!view-)/.test(fresh.derivationPath),
          routed: target => preferences.signingMode === 'nip07'
            ? nip07Backend?.activePublicKeyHex === target ? nip07Backend : null
            : resolveSlotBunkerBackend(bunkerBackend, bunkerRouter, target, slotResolveOpts) });
      },
    });
  }, [encryptionKey, identity, inviteBudget, inviteAutomaticAttempts, preferences.signingMode, preferences.contactsDeviceId, nip07Backend, bunkerBackend, bunkerRouter, slotResolveOpts, bumpContactsV2, contactsV2.reload, isPairedChild, loadFreshDependants, guardianChildInScope, syncRelays.write]);
  const ownerInviteService = useMemo(() => makeInviteService('owner', () => true), [makeInviteService]);
  // The page's own service acts as the child while the scope is the child's (child mode).
  const scopeActsAsChild = !isPairedChild && contactsScope.actorRole === 'dependant';
  const inviteService = useMemo(() => makeInviteService(contactsScope.directoryId ?? 'owner', () => true, undefined, scopeActsAsChild), [makeInviteService, contactsScope.directoryId, scopeActsAsChild]);
  const guardianChildService = useCallback((child: string, peer: string, request: ChildContactRequest) =>
    makeInviteService(`dependant:${child}`, guardianChildReviewCurrent, () => guardianChildPeerAllowed(peer, request, child)),
  [makeInviteService, guardianChildReviewCurrent, guardianChildPeerAllowed]);
  const guardianChildTransport = useCallback((source: GuardianChildRequestSource, plan: ChildContactExchangePlan, status: string, current: () => boolean) => ({
    // A56: a direct child reads replies on its rail relay only, so that one must accept.
    relays: withChildRailRelay(syncRelays.write, source.railRelay),
    // Saying no, or that a request ended, cannot widen access: scope only (D2).
    mayDeliver: async () => status === 'pending' || status === 'completed'
      ? await guardianChildPeerAllowed(plan.peer, plan.request, source.scope.child) && current()
      : !!await guardianChildInScope(plan.request, source.scope.child) && current(),
    publish: (signed: import('signet-protocol').NostrEvent, relays: string[]) => publishToRelaysRequiring(signed, relays, source.railRelay, { isCurrent: current, beforeSend: async () => {
      const allowed = status === 'pending' || status === 'completed'
        ? await guardianChildPeerAllowed(plan.peer, plan.request, source.scope.child)
        : !!await guardianChildInScope(plan.request, source.scope.child);
      if (!allowed) throw new Error('Child pairing or contact policy changed');
    } }),
  }), [syncRelays.write, guardianChildPeerAllowed, guardianChildInScope]);
  const guardianChildExecute = useCallback(async (item: GuardianChildRequest, plan: ChildContactExchangePlan) => {
    if (!encryptionKey || !guardianChildReviewCurrent()) throw new Error('Unlock the guardian identity first.');
    const service = guardianChildService(item.source.scope.child, plan.peer, plan.request);
    await executeChildContactPlan({ scope: item.source.scope, key: encryptionKey, requestId: plan.requestId, now: Math.floor(Date.now() / 1000),
      isCurrent: guardianChildReviewCurrent, mayConnect: peer => guardianChildMayConnect(peer, item),
      sign: () => service.requestChildPlan({ identityPubkey: plan.persona, exchangeId: plan.exchangeId, nonce: plan.nonce,
        replySecret: plan.replySecret, invite: plan.request.invite, now: Math.floor(Date.now() / 1000),
        pairing: { endpoint: item.source.scope.endpoint, client: item.source.scope.client } }) });
  }, [encryptionKey, guardianChildReviewCurrent, guardianChildService, guardianChildMayConnect]);
  const guardianChildExchangeKey = (plan: ChildContactExchangePlan) => contactExchangeKey({ id: plan.exchangeId, from: plan.persona, to: plan.peer });
  const guardianChildAbandon = useCallback(async (item: GuardianChildRequest, plan: ChildContactExchangePlan) => {
    if (!encryptionKey || !guardianChildReviewCurrent()) return;
    await guardianChildService(item.source.scope.child, plan.peer, plan.request).cancel(guardianChildExchangeKey(plan));
    await cancelChildContactExecution({ scope: item.source.scope, key: encryptionKey, exchangeId: plan.exchangeId, now: Math.floor(Date.now() / 1000),
      isCurrent: guardianChildReviewCurrent }).catch(() => undefined);
  }, [encryptionKey, guardianChildReviewCurrent, guardianChildService]);
  const guardianChildReply = useCallback(async (item: GuardianChildRequest, plan: ChildContactExchangePlan, status: 'pending' | 'denied') => {
    if (!encryptionKey || !guardianChildReviewCurrent()) throw new Error('Unlock the guardian identity first.');
    // The exchange request publishes only after the receipt left pending.
    if (status === 'pending') await guardianChildService(item.source.scope.child, plan.peer, plan.request).flush(Math.floor(Date.now() / 1000));
    const transport = new LocalSigningBackend(item.source.endpointPrivateKey);
    try {
      await sendChildContactReply({ scope: item.source.scope, key: encryptionKey, plan, status, now: Math.floor(Date.now() / 1000),
        isCurrent: guardianChildReviewCurrent, transport, ...guardianChildTransport(item.source, plan, status, guardianChildReviewCurrent) });
    } finally { transport.destroy(); }
  }, [encryptionKey, guardianChildReviewCurrent, guardianChildService, guardianChildTransport]);
  /** D3 Cancel (and the expiry sweep): expire the receipt and tell the child. */
  const guardianChildCancel = useCallback(async (item: GuardianChildStuckRequest, current: () => boolean = guardianChildReviewCurrent) => {
    if (!encryptionKey || !current()) throw new Error('Unlock the guardian identity first.');
    const transport = new LocalSigningBackend(item.source.endpointPrivateKey);
    try {
      const live = !!await guardianChildInScope(item.plan.request, item.source.scope.child);
      await cancelChildContactRequest({ scope: item.source.scope, key: encryptionKey, requestId: item.plan.requestId, now: Math.floor(Date.now() / 1000),
        isCurrent: current,
        cancelExchange: plan => guardianChildService(item.source.scope.child, plan.peer, plan.request).cancel(guardianChildExchangeKey(plan)),
        ...(live ? { reply: { transport, ...guardianChildTransport(item.source, item.plan, 'expired', current) } } : {}) });
    } finally { transport.destroy(); }
  }, [encryptionKey, guardianChildReviewCurrent, guardianChildInScope, guardianChildService, guardianChildTransport]);
  const guardianChildRetry = useCallback(async (source: GuardianChildRequestSource, current: () => boolean) => {
    if (!encryptionKey || !current()) return;
    // D1 crash gap: a receipt swapped without its reply gets it now.
    const transport = new LocalSigningBackend(source.endpointPrivateKey);
    try {
      await reconcileChildContactReplies({ scope: source.scope, key: encryptionKey, now: Math.floor(Date.now() / 1000), isCurrent: current,
        transport: async (plan, status) => {
          const reply = guardianChildTransport(source, plan, status, current);
          return await reply.mayDeliver() ? { transport, ...reply } : null;
        },
        completedContactId: async plan => (await makeInviteService(`dependant:${source.scope.child}`, current).read()).exchanges
          .find(e => contactExchangeKey(e.request) === guardianChildExchangeKey(plan))?.contactId });
    } finally { transport.destroy(); }
    const plans = await loadChildContactReview(source.scope, encryptionKey, current);
    await deliverPendingChildContactReplies({ scope: source.scope, key: encryptionKey, now: Math.floor(Date.now() / 1000), isCurrent: current,
      mayDeliver: entry => {
        const plan = plans.find(row => row.requestId === entry.requestId);
        return !!plan && guardianChildTransport(source, plan, entry.reply!.status, current).mayDeliver();
      },
      publish: (signed, relays, entry) => {
        const plan = plans.find(row => row.requestId === entry.requestId);
        return plan ? guardianChildTransport(source, plan, entry.reply!.status, current).publish(signed, relays) : Promise.resolve(false);
      } });
  }, [encryptionKey, guardianChildTransport, makeInviteService]);
  guardianChildLifecycle.current = { cancel: guardianChildCancel, retry: guardianChildRetry };
  useContactAppInvites({ encryptionKey, enabled: !!identity && !isPairedChild, serveInBackground: backgroundServing,
    identities: inviteScopes[0]?.identities ?? [], relays: syncRelays.write.filter(url => url.startsWith('wss:')),
    service: valid => makeInviteService('owner', valid) });
  useContactInviteMailboxes({ encryptionKey, scopes: inviteScopes, version: contactsV2Version,
    service: makeInviteService, onChanged: bumpContactsV2, onRequest: id => { void inviteNotifications.current?.requested(id); } });
  const [pendingContactInvite, setPendingContactInvite] = useState<string | undefined>(() => {
    const value = new URLSearchParams(window.location.hash.slice(1)).get('contact-invite');
    return value && value.length <= 8192 ? value : undefined;
  });
  // The persona whose camera card scanned the invite; the send screen defaults to it.
  const [pendingInviteSender, setPendingInviteSender] = useState<string | undefined>(undefined);
  const sendPageOpenRef = useRef(false);
  useEffect(() => {
    // Leaving the send page by any route (back, Done, Cancel, other navigation)
    // retires the invite and the scanning persona, so neither can leak into a later invite.
    if (page === 'contact-invite-send') { sendPageOpenRef.current = true; return; }
    if (!sendPageOpenRef.current) return;
    sendPageOpenRef.current = false;
    setPendingContactInvite(undefined); setPendingInviteSender(undefined);
  }, [page]);
  // The effect that opens the invite page lives below `nip55ChildMode`: it also
  // waits for child mode, which is declared further down (a dependency read here
  // would be in its temporal dead zone).

  // C1: `useContactsV2`'s own mount-time `reload()` and the cold
  // `useContactsV2Import` above are two independent async effects racing
  // each other — on the very first unlock after this upgrade, `useContactsV2`
  // typically reloads from an EMPTY operation log (the cold import hasn't
  // written anything yet), and nothing re-reads afterwards: the hot-path
  // `useContactsV2Reimport` below sees the cold import's markers already
  // written and reports `operations: 0`, so its own `onImported` never
  // fires either. Net effect without this: the contacts screen stays empty
  // for the rest of that unlock. Reload exactly once per unlock (keyed by
  // `encryptionKey`, mirroring `useContactsV2Import`'s own once-per-unlock
  // latch) the first time the cold import finishes having written
  // something.
  //
  // F2: folded with the R3 opsVersion bump below (the cold import writes
  // operations directly to IDB, bypassing both Phase C hooks, so its
  // completion is its own change signal) — the two used to be separate
  // effects with an identical guard and their own latch ref; one effect,
  // one latch.
  const contactsColdImportReloadedForKeyRef = useRef<string | null>(null);
  useEffect(() => {
    if (!encryptionKey) return;
    if (contactsImport.status !== 'done') return;
    if (!contactsImport.result || contactsImport.result.operations === 0) return;
    if (contactsColdImportReloadedForKeyRef.current === encryptionKey) return;
    contactsColdImportReloadedForKeyRef.current = encryptionKey;
    void contactsV2.reload();
    bumpContactsV2();
  }, [encryptionKey, contactsImport.status, contactsImport.result, contactsV2.reload, bumpContactsV2]);

  // I4/M1: gated on the cold import having SETTLED (done or error) — before
  // that, both hooks are working from the same empty marker set and would
  // otherwise fire their own debounced imports ~400ms into the SAME cold
  // run, doubling the per-op PBKDF2 encrypt cost on every unlock for no
  // benefit (the cold import's own markers make the parallel hot run a
  // guaranteed no-op). `!!identity && !dependantsLoading` mirrors the cold
  // mount's own gate exactly, for the same C1 reason given there: a run
  // against an unloaded dependant roster quarantines every dependant-owned
  // legacy row.
  //
  // Legacy writes (AddMember, KenAdd, VouchSomeone, the v1 sync rails) still
  // own the `contacts` / `ken` stores this phase. Re-run Phase B's idempotent
  // import whenever those arrays change so v2 stays a complete mirror — the
  // ownerPubkeys/dependants inputs are the SAME memoised
  // `contactsV2OwnerPubkeys` / `contactsV2DependantRefs` locals the
  // once-per-unlock `useContactsV2Import` mount above already uses, not a
  // second computation of them.
  useContactsV2Reimport({
    enabled: !!encryptionKey && !!identity && !dependantsLoading
      && (contactsImport.status === 'done' || contactsImport.status === 'error'),
    encryptionKey,
    deviceId: preferences.contactsDeviceId ?? null,
    actorPubkey: contactsActorPubkey || null,
    ownerPubkeys: contactsV2OwnerPubkeys,
    dependants: contactsV2DependantRefs,
    contacts: members,
    kens,
    onImported: () => { void contactsV2.reload(); bumpContactsV2(); },
  });

  // Tier-1 gate for the cross-family contacts manager (Task 14). Unlocked
  // state is cleared on leaving the page so a later re-entry re-prompts.
  const handleOpenFamilyContacts = useCallback(async () => {
    const key = await requestAuth({ purpose: 'manage-family-contacts' });
    if (!key) return;
    setFamilyContactsUnlocked(true);
    navigateTo('family-contacts');
  }, [requestAuth, navigateTo]);

  const familyDirectoryRefs = useMemo<FamilyDirectoryRef[]>(() => ([
    {
      // I2: the owner directory's "active guardian" is this install's own
      // stable actor — the same value `contactsActiveGuardianPubkeys`
      // resolves to when `useContactsV2`'s scope is the owner directory
      // (no activeDependant, not paired-child). Never a dependant's
      // `guardianPubkey` here; this row IS the guardian's own directory.
      directoryId: OWNER_DIRECTORY_ID, label: OWNER_DIRECTORY_LABEL, isOwner: true,
      activeGuardianPubkeys: contactsActorPubkey ? [contactsActorPubkey] : [],
      defaultChildCeiling: DEFAULT_CHILD_CEILING,
    },
    ...dependants.map(dep => ({
      directoryId: directoryIdForDependant(dep),
      label: dep.displayName,
      isOwner: false,
      // I2: must agree with the Contacts page's own `contactsActiveGuardianPubkeys`
      // (`guardianPubkeysFor(activeDependant)` there) — an imported dependant's
      // real `guardianPubkey` can diverge from this install's own identity,
      // and using `identity.naturalPerson.publicKey` here silently dropped
      // that dependant's actual active guardian.
      activeGuardianPubkeys: guardianPubkeysFor(dep),
      defaultChildCeiling: childSettingsMap.get(dep.id)?.defaultChildCeiling ?? DEFAULT_CHILD_CEILING,
    })),
  ]), [dependants, contactsActorPubkey, childSettingsMap]);

  // P7: the family-hook `enabled` expression, pulled out to a pure,
  // independently-tested helper (contacts-v2-scope.test.ts) — see
  // `familyLogEnabled`'s docstring for why it's still exactly this
  // expression, paired-child-never and stale-`activeDependantId` cases
  // included. Also the gate for the "load every dependant's child settings"
  // effect below (I2), so both consult the same condition.
  const familyLogEnabledNow = familyLogEnabled(
    encryptionKey, page, contactsScope, familyContactsUnlocked, personaAdvancedRoute?.depPubkey,
  );

  const familyContacts = useFamilyContactsV2({
    enabled: familyLogEnabledNow,
    encryptionKey,
    actor: encryptionKey && contactsActorPubkey && preferences.contactsDeviceId
      ? { actorPubkey: contactsActorPubkey, actorRole: 'guardian', actorDeviceId: preferences.contactsDeviceId }
      : null,
    directories: familyDirectoryRefs,
    onMutated: bumpContactsV2,
  });

  // M3: memoised so a render that touches neither the resolved directories
  // nor the actor pubkey doesn't re-run the row-grouping union-find on
  // every App render.
  const familyManagerRows = useMemo(
    () => buildManagerRows(familyContacts.directories, { actorPubkey: contactsActorPubkey }),
    [familyContacts.directories, contactsActorPubkey],
  );

  // ---- Encrypted backup of your own contact pictures -----------------------
  //
  // Policy lives in `contact-picture-backup-flow.ts`; this is only the live
  // wiring. `pictureHostRef` is the LATEST hook state, read when a background
  // upload finishes (the page may have moved to another directory by then).
  const contactPictureServer = resolveBackupServer(preferences.defaultBlossomUrl);
  const [pictureAskKey, setPictureAskKey] = useState<string | null>(null);
  const pictureHostRef = useRef({ directoryId: contactsScope.directoryId, setPicture: contactsV2.setPicture });
  pictureHostRef.current = { directoryId: contactsScope.directoryId, setPicture: contactsV2.setPicture };
  const pictureRunnerCtxRef = useRef<RunnerContext | null>(null);
  pictureRunnerCtxRef.current = {
    encryptionKey,
    pairedChild: isPairedChild,
    server: contactPictureServer,
    pref: preferences.contactPictureBackup,
    actor: contactsActorPubkey && preferences.contactsDeviceId
      ? { actorPubkey: contactsActorPubkey, actorDeviceId: preferences.contactsDeviceId }
      : null,
    // Same as `onRemoteMerged` (both hooks reseed their Lamport clocks from the
    // log the sweep just wrote to), plus the counter so the rail publishes.
    onSweepWrote: () => {
      void contactsV2.reload();
      if (familyLogEnabledNow) void familyContacts.reload();
      bumpContactsV2();
    },
  };
  const pictureRunner = useMemo(() => createPictureBackupRunner(() => pictureRunnerCtxRef.current!), []);
  // Once per unlock: restore from the log, then upload anything a save left pending.
  useEffect(() => {
    if (!encryptionKey || prefsLoading || isPairedChild || contactsV2.loading) return;
    if (!preferences.contactsDeviceId || !contactsActorPubkey) return;
    void pictureRunner.runOnUnlock();
  }, [encryptionKey, prefsLoading, isPairedChild, contactsV2.loading, preferences.contactsDeviceId, contactsActorPubkey, pictureRunner]);

  // ---- Contacts v2 app grants (Phase E, Task 22) ---------------------------

  /**
   * R-14: the projection directories, composed from the SAME memoised
   * `familyDirectoryRefs` the family manager already uses, so a grant can
   * never read a directory under a different context than the app's own
   * surfaces resolve for it. MUST stay memoised: `useContactProjections`
   * holds this array in its effect's dependency list BY REFERENCE, and a
   * fresh literal per render re-arms the publish timer forever.
   */
  const contactGrantDirectories = useMemo(
    // R-34: a dependant directory is projectable only once its `ChildSettings`
    // read has completed — see `projectableDirectoryRefs`.
    () => buildProjectionDirectories(
      projectableDirectoryRefs(familyDirectoryRefs, dependants, childSettingsResolved),
      identity, dependants,
    ),
    [familyDirectoryRefs, identity, dependants, childSettingsResolved],
  );

  /**
   * R-8: a paired-child install has no v2 grant surface at all — it publishes
   * no projections, accepts no proposals and holds no owner grants to put on
   * the registry rail. One flag for all three hooks and for the grant list.
   */
  const contactsV2GrantSurfaceEnabled = !!encryptionKey && !!identity && !isPairedChild;

  /**
   * The projection publisher's change token: any contacts change (every Phase
   * B/C mutator routes through `onMutated` → `bumpContactsV2`, as does the
   * import) plus any grant-row change. Deliberately DERIVED rather than a
   * third counter of its own — a counter some call sites remember to bump and
   * others do not is exactly how a projection goes stale unnoticed.
   */
  const contactsChangeToken = `${contactsV2Version}:${contactsGrantRowsVersion}`;

  /**
   * M1: the one option list both the approval picker and the connected-apps
   * list read — composed from the RESOLVED directories, so the picker can
   * only ever offer a choice `handleApproveContactsGrantV2` would accept.
   */
  const contactsGrantDirectoryOptions = useMemo(
    () => grantIdentityOptions(familyDirectoryRefs, contactGrantDirectories, identity, dependants),
    [familyDirectoryRefs, contactGrantDirectories, identity, dependants],
  );

  /** Surfaced on the connected-apps list when a revoke or forget fails. */
  const [contactsGrantActionError, setContactsGrantActionError] = useState<string | null>(null);
  /** M7: the pairing request that reached a paired-child install, which has no
   *  v2 grant surface at all (R-8). Shown as a code the guardian's own My
   *  Signet scans (`ContactsGrantChildCode`). A newer request replaces it;
   *  dismissable; otherwise not auto-cleared, so a request the user walked
   *  away from is still there when they come back (the code itself stops
   *  being shown once the request goes stale). */
  const [contactsGrantPairedChildRequest, setContactsGrantPairedChildRequest] = useState<PairingRequestV2 | null>(null);
  /** Set when a mysignet.app App Link opened the app carrying nothing it can
   *  act on. Only ever set from `handleNativeUrl`, never on a plain launch. */
  const [nativeLinkNothingToOpen, setNativeLinkNothingToOpen] = useState(false);
  /** Inline confirm/busy state for the connected-apps rows — mirrors
   *  `CompanionApps`' own confirm toggle rather than a `window.confirm`. */
  const [contactsGrantConfirmId, setContactsGrantConfirmId] = useState<string | null>(null);
  const [contactsGrantBusyId, setContactsGrantBusyId] = useState<string | null>(null);

  /**
   * Land an app's accepted `add-ken` proposal as contact operations in the
   * named directory, authored as the APP (R-7).
   *
   * Not through `useContactsV2`: that hook is mounted for exactly one
   * directory (`contactsScope.directoryId`) and its mutators take no directory
   * argument, so a proposal for `dependant:<id>` has nowhere to land there.
   * `applyContactProposal` is the pure builder; App persists what it returns
   * and reloads both Phase C views so a proposal accepted while the contacts
   * page is open appears without waiting for the next unlock.
   */
  const handleProposedAddKen = useCallback(async (
    directoryId: string, value: { pubkey: string; displayName: string }, _appName: string, grantId: string,
  ): Promise<AddKenOutcome> => contactsMutationQueue.run(async () => {
    if (!encryptionKey) return 'refused';
    const actorDeviceId = preferences.contactsDeviceId;
    if (!contactsActorPubkey || !actorDeviceId) return 'refused';
    const grant = await getContactGrantV2(grantId, encryptionKey);
    if (!grant || grant.revokedAt || grant.directoryId !== directoryId || !grant.ownerIdentityPubkey
      || !contactsGrantDirectoryOptions.some(o => o.directoryId === directoryId && o.ownerIdentityPubkey === grant.ownerIdentityPubkey)) return 'refused';
    const existingOps = await listContactOperationsV2(directoryId, encryptionKey);
    const result = applyContactProposal(directoryId, value, {
      actorPubkey: contactsActorPubkey, actorDeviceId, existingOps, now: Date.now(),
      grantId, ownerIdentityPubkey: grant.ownerIdentityPubkey, appName: grant.appName,
    });
    // R-28: a structural refusal (a directory this device does not own, an
    // unusable key) is FINAL — throwing here would only make the inbox
    // re-attempt it forever — but `directory-full` is reported as itself, so
    // the inbox counts it as a rejection and reconsiders it if the app asks
    // again after the owner has made room.
    if (!result.ok) return result.reason === 'directory-full' ? 'directory-full' : 'refused';
    // R-28(a): the key is already in the directory, so there is nothing to
    // write. Still an acceptance — the app's requested state holds.
    if (result.outcome === 'existing') return 'existing';
    await saveContactOperationsV2(result.operations, encryptionKey);
    bumpContactsV2();
    void contactsV2.reload();
    if (familyLogEnabledNow) void familyContacts.reload();
    return 'created';
  }), [
    encryptionKey, contactsActorPubkey, preferences.contactsDeviceId, bumpContactsV2, contactsGrantDirectoryOptions,
    contactsV2.reload, familyLogEnabledNow, familyContacts.reload,
  ]);

  /**
   * `rename-app-label` never touches the contact log — the inbox hook is the
   * enforcing writer for `AppGrantV2.appLabels` and has already applied it by
   * the time this runs. Bumping the ROW version is what makes the next
   * projection carry the new label and the registry rail republish it.
   *
   * R-35/B-I4: the ROW version, never the SET version. The grant set has not
   * changed, and the set version is in the inbox's own effect dependencies —
   * bumping it here scheduled the teardown of the very run that was applying
   * the rename.
   */
  const handleProposedRenameAppLabel = useCallback(async () => {
    bumpContactsGrantRows();
  }, [bumpContactsGrantRows]);

  /**
   * Revoke a contacts v2 grant.
   *
   * B-Critical (whole-branch review B), resolved by R-31: the tombstone is
   * built from the GRANT ROW ALONE — grant id, capabilities, rail key, relay.
   * It used to re-derive the directory's owner persona from live roster state,
   * which returns null in at least three reachable states (the dependant has
   * since been removed, `dependants` has not finished loading, the record has
   * no persona slot) — and the handler then took a bare `return` AFTER the row
   * was already stamped `revokedAt`, so the owner was told the app was
   * disconnected while no tombstone was ever published. R-31 took `ownerPubkey`
   * off the wire entirely, so there is nothing left to re-derive and no path
   * out of this handler between "revoked locally" and "tombstone attempted".
   *
   * The LOCAL record is stamped first and the tombstone published second: the
   * local row is the authority for "stop publishing", so a relay that cannot
   * be reached must never leave the grant live. The publish is awaited inside
   * its own guard for the same reason — the grant is already revoked by then,
   * and the consumer's own staleness window bounds how long it keeps trusting
   * what it already holds, which is exactly what the approval screen says out
   * loud. The registry rail republishes on its own, because `revokedAt` makes
   * the merged registry strictly richer (R-25).
   *
   * NOTE: this is declared ABOVE `handleApproveContactsGrantV2` (rather than
   * in call order) so `supersedeGrantsAfterCodeCheck` below, and
   * `applyContactsGrantCodeExit` further down, can list it as a `useCallback`
   * dependency without a temporal-dead-zone error — a `const` referenced in a
   * hook's dependency array must already be initialised by the time that
   * render reaches it.
   */
  const handleRevokeContactsGrantV2 = useCallback(async (grantId: string, opts?: { keepError?: boolean }) => {
    if (!encryptionKey) return;
    // A supersede runs just after the code page applied its own follow-up
    // error; clearing here would wipe that before the owner ever saw it.
    if (!opts?.keepError) setContactsGrantActionError(null);
    try {
      const nowS = Math.floor(Date.now() / 1000);
      let didRevoke = false;
      const revoked = await updateContactGrantV2(grantId, encryptionKey, (current) => {
        if (current.revokedAt) return null;
        didRevoke = true;
        // `updatedAt` IS bumped here: a revocation is the most user-meaningful
        // edit a grant ever gets, and it has to win the rail's last-writer race.
        return { ...current, revokedAt: nowS, updatedAt: Date.now() };
      });
      if (!revoked || !didRevoke) return;
      await ownerInviteService.disableAppInvites(grantId, nowS).catch(() => {});
      bumpContactsGrantSet();
      bumpContactsSafety(`revoke:${grantId}`);

      const relays = resolveSyncRelays(preferences, DEFAULT_RELAY_URL);
      const targets = contactsGrantPublishTargets(revoked, relays.write);
      try {
        await publishProjectionForGrant(
          revoked,
          buildRevocationProjection(
            grantId,
            revoked.capabilities,
            nextProjectionStamp(grantId, await liveProjectionStampFloor(revoked, targets)),
            tombstoneDeviceId(revoked, preferences.contactsDeviceId),
          ),
          targets,
        );
      } catch {
        // Guarded: the grant is already revoked locally, and a failed
        // tombstone must never read as a failed revocation.
      }
    } catch {
      setContactsGrantActionError(CONTACTS_GRANT_DISCONNECT_FAILED_COPY);
    }
  }, [encryptionKey, preferences, bumpContactsGrantSet, bumpContactsSafety, ownerInviteService]);

  /**
   * Supersede: disconnect every grant a just-confirmed pairing-code check
   * replaced (`ContactsGrantCodeCheck.supersedes`, set by
   * `handleApproveContactsGrantV2` from `supersededGrantIds`). Fire-and-forget,
   * never throws; called ONLY on a code match (`handleContactsGrantCodeMatch`),
   * the one moment that proves the app holds the new pairing. Keep it, Back
   * and a mismatch leave the old grant alone. Not persisted: if the app dies
   * between approve and match, both grants stay live (never neither).
   *
   * The NEW grant is still read back first as a guard, and superseding
   * proceeds only if it exists and is not revoked.
   */
  const supersedeGrantsAfterCodeCheck = useCallback(async (check: ContactsGrantCodeCheck) => {
    if (!check.supersedes || check.supersedes.length === 0) return;
    if (!encryptionKey) return;
    try {
      const row = await getContactGrantV2(check.grantId, encryptionKey);
      if (!row || row.revokedAt) return;
      for (const id of check.supersedes) {
        await handleRevokeContactsGrantV2(id, { keepError: true });
      }
    } catch {
      // Best-effort: a failed supersede leaves the superseded grant live
      // (safe — it is simply not disconnected), and the owner can disconnect
      // it manually from Companion apps.
    }
  }, [encryptionKey, handleRevokeContactsGrantV2]);

  /**
   * Approve a contacts v2 grant: mint a grant id and a FRESH RANDOM rail
   * keypair, persist the encrypted grant, ack the app over its rendezvous
   * relay from an ephemeral key, and publish the first projection immediately
   * rather than making the app wait out the jitter.
   *
   * The ack is the hinge (fix round 1 / M3). BEFORE it reaches the relay the
   * app knows nothing — no grant id, no rail key — so any failure up to and
   * including the ack deletes the row again: a grant the app never learned
   * about is a rail nobody reads, and leaving it would consume a slot against
   * `CONTACT_GRANT_V2_CAP`. AFTER the ack the app believes it is paired and
   * will start reading that rail, so a later failure must NOT delete the
   * grant — the pairing is real, only this device's first publish fell over,
   * and the publisher retries on the next change. That is said out loud
   * rather than silently swallowed.
   *
   * Every thrown message is copy-module text — `ContactsGrantApprove` renders
   * `error.message` verbatim.
   */
  const handleApproveContactsGrantV2 = useCallback(async (choice: GrantChoice) => {
    const req = pendingContactsGrantV2;
    const deviceId = preferences.contactsDeviceId;
    if (!req || !identity || !encryptionKey || !deviceId) throw new Error(CONTACTS_GRANT_NOT_READY_COPY);
    const directory = contactGrantDirectories.find((d) => d.directoryId === choice.directoryId);
    // Both come from the same refs, so one without the other means the picked
    // directory is not one this device can resolve — refuse rather than
    // project under a borrowed context or an empty owner key.
    if (!directory || !contactsGrantDirectoryOptions.some(o => o.directoryId === choice.directoryId && o.ownerIdentityPubkey === choice.ownerIdentityPubkey)) throw new Error(CONTACTS_GRANT_DIRECTORY_UNAVAILABLE_COPY);

    // M2: the request is the CEILING (R-12), and this handler is where that
    // stops being the screen's own good behaviour and becomes a rule. A
    // capability the app never asked for must never end up on the grant, and
    // an empty tick-list is not a grant at all.
    const requested = new Set(req.capabilities);
    if (choice.directoryId !== 'owner' && choice.capabilities.some(cap => cap.startsWith('signet.contacts.invites:'))) throw new Error('App invitations are currently available for your own identities only.');
    if (choice.capabilities.length === 0 || choice.capabilities.some((c) => !requested.has(c))) {
      throw new Error(CONTACTS_GRANT_CAPABILITIES_INVALID_COPY);
    }

    // R-13: the cap counts ACTIVE grants, and it is checked BEFORE anything is
    // minted so the refusal is a plain sentence rather than a failed save.
    //
    // Supersede: an active grant already held by this SAME app on this SAME
    // directory is not a second connection — it is replaced once the new
    // grant's pairing code MATCHES (see `handleContactsGrantCodeMatch`),
    // never revoked here. So it must not count against the cap either, or
    // reconnecting an app already at the cap would be refused for a slot the
    // reconnect itself is about to free.
    const active = (await listContactGrantsV2(encryptionKey)).filter((g) => !g.revokedAt);
    const supersedes = supersededGrantIds(active, req.appPubkey, choice);
    if (active.length - supersedes.length >= CONTACT_GRANT_V2_CAP) throw new Error(CONTACTS_GRANT_AT_CAP_COPY);

    const relays = resolveSyncRelays(preferences, DEFAULT_RELAY_URL);
    const grantId = newGrantId();
    const rail = newRailKeypair();
    const nowS = Math.floor(Date.now() / 1000);
    const grant: AppGrantV2 = {
      grantId,
      directoryId: choice.directoryId,
      ownerIdentityPubkey: choice.ownerIdentityPubkey,
      appPubkey: req.appPubkey,
      createdAt: nowS,
      updatedAt: Date.now(),
      appName: req.appName,
      capabilities: choice.capabilities,
      railPubkey: rail.publicKey,
      railPrivateKey: rail.privateKey,
      relay: relays.write[0] ?? DEFAULT_RELAY_URL,
      maxStalenessSeconds: choice.maxStalenessSeconds,
      appLabels: {},
      seenOperationIds: [],
    };

    // Phase 1 — save the row, then ack the app. Either failing undoes both.
    //
    // A/I6: `ackSent` is the hinge, not "did we reach the end of the try".
    // The `try` also wraps the two `finally` blocks below, so a throw out of
    // `rendezvous.disconnect()` or `ephemeral.destroy()` — AFTER the relay
    // accepted the ack — landed in the `catch` and deleted the row. The app
    // then held a valid pairing (grant id, rail key, tags, relay) for a grant
    // the owner's device no longer had: it would poll that rail for ever, and
    // the owner would see nothing in the connected-apps list to disconnect.
    let ackSent = false;
    try {
      await saveContactGrantV2(grant, encryptionKey);

      const ephemeral = new LocalSigningBackend(generateBunkerClientSecret());
      try {
        const content = await buildPairingAckV2Content({
          v: 2, grantId, railPubkey: rail.publicKey,
          projectionTag: projectionTag(grantId), proposalTag: proposalTag(grantId, req.appPubkey),
          relay: grant.relay, grantedCapabilities: choice.capabilities,
          maxStalenessSeconds: choice.maxStalenessSeconds, challenge: req.challenge,
        }, ephemeral, req.appPubkey);
        // P8: the ack's event shape is the SDK's, not a hand-built copy — a
        // tag change there has to reach here, and a second spelling is a
        // second thing to keep in step.
        const ackAt = Math.floor(Date.now() / 1000);
        const ackEvent = await ephemeral.signEvent(
          ackEventTemplate(ephemeral.activePublicKeyHex, req.appPubkey, ackAt, content),
        );
        // The stored, NIP-40-expiring copy (same content) is what a
        // BACKGROUNDED app fetches when it comes back — on one phone the app
        // is always backgrounded while the owner approves here, and the
        // ephemeral copy goes past its frozen socket (2026-09-27 field test).
        const storedAckEvent = await ephemeral.signEvent(
          storedAckEventTemplate(ephemeral.activePublicKeyHex, req.appPubkey, ackAt, content, req.challenge),
        );
        const rendezvous = new RelayClient(req.rendezvousRelay);
        try {
          await rendezvous.connect();
          // M3: NOT best-effort. An ack that never landed leaves a grant the
          // app has never heard of, holding a cap slot for nothing — so a
          // relay rejection is a failed approval the owner can retry, not a
          // silent half-pairing.
          // The gate is "the app can learn of it": either copy landing will
          // do, and the stored one first, since it is the one that survives.
          const stored = await rendezvous.publish(storedAckEvent).catch(() => ({ ok: false }));
          const ephemeralAck = await rendezvous.publish(ackEvent).catch(() => ({ ok: false }));
          if (!stored.ok && !ephemeralAck.ok) throw new Error('ack rejected');
          ackSent = true;
        } finally {
          rendezvous.disconnect();
        }
      } finally {
        ephemeral.destroy();
      }
    } catch (err) {
      // A/I6: the pairing is REAL once the ack landed — only the teardown
      // fell over. Deleting the grant here is the one thing that can make the
      // two sides permanently disagree about whether they are paired, so it
      // happens only while the app still knows nothing.
      if (!ackSent) await deleteContactGrantV2(grantId).catch(() => { /* nothing to undo */ });
      if (ackSent) {
        setPendingContactsGrantV2(null);
        bumpContactsGrantSet();
        // B1/F1: the pairing code check comes first — the teardown's own
        // error is carried as `followUpError` and applied only once that
        // page finishes, not on arrival here.
        setContactsGrantCodeCheck({
          grantId, appName: req.appName,
          input: { appPubkey: req.appPubkey, challenge: req.challenge, grantId, railPubkey: rail.publicKey },
          mismatches: 0,
          followUpError: CONTACTS_GRANT_FIRST_UPDATE_FAILED_COPY,
          ...(supersedes.length ? { supersedes } : {}),
        });
        navigateReplace('contacts-grant-code');
        return;
      }
      // I2: a cap reached in the race between the check above and the save is
      // a different fact from a relay that would not take the ack, and the
      // remedy is different too. The typed guard, not a regex over prose.
      throw new Error(isGrantCapError(err) ? CONTACTS_GRANT_AT_CAP_COPY : CONTACTS_GRANT_CONNECT_FAILED_COPY);
    }

    // Phase 2 — the app is paired. From here nothing deletes the grant.
    // B1/F1: any failure here is carried as `followUpError` rather than set
    // on `contactsGrantActionError` directly — it is applied only once the
    // pairing code check below finishes.
    let followUpError: string | undefined;
    try {
      const ops = await listContactOperationsV2(choice.directoryId, encryptionKey);
      const effective = resolveEffectiveDirectory([...applyOperations(ops).values()], {
        ...directory.context, creatingActorRole: undefined,
      });
      // R-24: one stamp from the shared per-grant chain, used for `issuedAt`
      // and `frontier.publishedAt`; the publisher draws its own for the
      // event's `created_at`.
      const issuedAt = nextProjectionStamp(grantId);
      const projection = buildContactProjection({
        grantId, capabilities: choice.capabilities, contacts: contactsForGrant(grant, effective, ops),
        frontier: {
          maxClock: 0, opCount: 0,
          publishedAt: issuedAt, deviceId: grantId,
        },
        appLabels: {},
        issuedAt, maxStalenessSeconds: choice.maxStalenessSeconds,
      });
      const res = await publishProjectionForGrant(
        grant, projection, contactsGrantPublishTargets(grant, relays.write),
      );
      // R-22: a scoped read-modify-write, not a whole-row overwrite — and no
      // `updatedAt` bump (I3), because publish state is device-local
      // bookkeeping rather than a user-meaningful edit the rail should win with.
      await updateContactGrantV2(grantId, encryptionKey, (current) => (current.revokedAt ? null : {
        ...current,
        ...(res.ok ? { lastProjectionHash: res.hash, lastProjectionAt: issuedAt } : {}),
        lastPublishState: res.state,
      }));
      if (!res.ok) followUpError = CONTACTS_GRANT_FIRST_UPDATE_FAILED_COPY;
    } catch {
      // The grant stands. Say what did not happen rather than implying the
      // connection failed — the publisher retries on the next change, and the
      // connected-apps list carries `lastPublishState` besides.
      followUpError = CONTACTS_GRANT_FIRST_UPDATE_FAILED_COPY;
    }

    setPendingContactsGrantV2(null);
    bumpContactsGrantSet();
    setContactsGrantCodeCheck({
      grantId, appName: req.appName,
      input: { appPubkey: req.appPubkey, challenge: req.challenge, grantId, railPubkey: rail.publicKey },
      mismatches: 0,
      ...(followUpError ? { followUpError } : {}),
      ...(supersedes.length ? { supersedes } : {}),
    });
    navigateReplace('contacts-grant-code');
  }, [
    pendingContactsGrantV2, identity, encryptionKey, preferences, dependants,
    contactGrantDirectories, contactsGrantDirectoryOptions, navigateReplace, bumpContactsGrantSet,
  ]);

  const handleDenyContactsGrantV2 = useCallback(() => {
    setPendingContactsGrantV2(null);
    navigateReplace('companion-apps');
  }, [navigateReplace]);

  /**
   * B1/F1: apply a finished pairing-code check's teardown error (if any) and
   * clear the state. Shared by `handleContactsGrantCodeDone` (every in-page
   * exit) and the popstate-recovery effect below (browser/hardware back,
   * which skips the page entirely — see finding 3), so the error is applied
   * exactly once no matter which path leaves the page.
   *
   * Deliberately does NOT supersede the app's earlier grant — only a code
   * match does (`handleContactsGrantCodeMatch`).
   */
  const applyContactsGrantCodeExit = useCallback((check: ContactsGrantCodeCheck) => {
    if (check.followUpError) setContactsGrantActionError(check.followUpError);
    setContactsGrantCodeCheck(null);
  }, []);

  /**
   * B1/F1: every way off the pairing-code check page — match+Done,
   * second-mismatch-disconnected+Done, Keep it, a successful not-showing
   * Disconnect, and Back/leave (wired the same as Keep it by the render
   * below) — funnels through here. The teardown-path error the approval
   * handler carried is applied now, not on arrival, because the page-leave
   * effect above clears `contactsGrantActionError` on every page that is not
   * `companion-apps`, which would have wiped it immediately had it been set
   * before this navigation.
   */
  const handleContactsGrantCodeDone = useCallback(() => {
    if (contactsGrantCodeCheck) applyContactsGrantCodeExit(contactsGrantCodeCheck);
    navigateReplace('companion-apps');
  }, [contactsGrantCodeCheck, applyContactsGrantCodeExit, navigateReplace]);

  /** Finding 1: the mismatch count lives here, not in the page — a remount
   *  after an auto-lock must not hand back tries already used. */
  const handleContactsGrantCodeMismatch = useCallback(() => {
    setContactsGrantCodeCheck((prev) => (prev ? { ...prev, mismatches: prev.mismatches + 1 } : prev));
  }, []);

  /** A match survives a remount too — see `ContactsGrantCodeCheck.matched`. */
  /** A match is also the ONLY trigger for replacing the app's earlier grant:
   *  "Keep it", Back or a mismatch prove nothing about whether the app got the
   *  new pairing, and superseding then could leave the app with no working
   *  grant at all. The page is unlocked at the moment of a match, so the
   *  revoke has its key. `supersedes` is cleared so a remount's re-report of
   *  the match cannot fire it twice. */
  const handleContactsGrantCodeMatch = useCallback(() => {
    const check = contactsGrantCodeCheck;
    setContactsGrantCodeCheck((prev) => (prev ? { ...prev, matched: true, supersedes: undefined } : prev));
    if (check?.supersedes?.length) void supersedeGrantsAfterCodeCheck(check);
  }, [contactsGrantCodeCheck, supersedeGrantsAfterCodeCheck]);

  /**
   * Finding 3: browser/hardware back goes through popstate (`setPage`
   * directly — see `useNavigation.ts`), which skips `handleContactsGrantCodeDone`
   * entirely: `followUpError` is lost, `contactsGrantCodeCheck` is left set,
   * and Forward can re-enter the page (the render guard below only checks
   * that the state is gone). This is the fallback: whenever `page` has moved
   * off `'contacts-grant-code'` while the check is still set, it applies the
   * teardown error and clears the state, sharing `applyContactsGrantCodeExit`
   * with the in-page exit above so the error is applied exactly once.
   *
   * Guarded on `encryptionKey`: locking never itself changes `page` (nothing
   * calls `setPage` on lock), so this stays inert while locked regardless —
   * kept explicit anyway so a future change there can't silently wipe the
   * mismatch count finding 1 relies on surviving a lock.
   */
  useEffect(() => {
    if (page === 'contacts-grant-code') return;
    if (!contactsGrantCodeCheck) return;
    if (!encryptionKey) return;
    applyContactsGrantCodeExit(contactsGrantCodeCheck);
  }, [page, contactsGrantCodeCheck, encryptionKey, applyContactsGrantCodeExit]);

  /**
   * The pairing-code page's own revoke call. `handleRevokeContactsGrantV2`
   * above never throws — every failure path there sets
   * `contactsGrantActionError` (app state) and resolves normally, which
   * suits the connected-apps list's fire-and-forget disconnect button but
   * gives THIS caller no signal: a state update made inside the awaited call
   * is not visible through this closure until the next render. Success is
   * proven independently instead, by reading the row back and checking
   * `revokedAt` — throwing here (rather than returning a boolean) is what
   * lets the page's own retry-on-failure logic reuse the same shape as every
   * other action on this screen.
   */
  const revokeContactsGrantForCodeCheck = useCallback(async (grantId: string): Promise<void> => {
    await handleRevokeContactsGrantV2(grantId);
    const row = encryptionKey ? await getContactGrantV2(grantId, encryptionKey).catch(() => undefined) : undefined;
    if (!row?.revokedAt) throw new Error(CONTACTS_GRANT_DISCONNECT_FAILED_COPY);
  }, [handleRevokeContactsGrantV2, encryptionKey]);

  /**
   * B/I7: tombstone every matching active grant, best-effort, inside one
   * shared budget.
   *
   * Account deletion retracted public profiles but published no revocation
   * projections, and `purgeAllUserData` then dropped the rail keys — so
   * nothing could ever publish one afterwards, and a connected app went on
   * reading the last live projection (names, tiers, identity pubkeys,
   * methods) for up to its `maxStalenessSeconds` (seven days) after the
   * identity had been deleted. Removing a dependant had the same shape: its
   * grants were neither revoked nor listed as orphaned.
   *
   * `markRevoked` is what separates the two. A removed dependant's grant rows
   * SURVIVE the removal (nothing else deletes them), so they are stamped
   * `revokedAt` — otherwise the publisher would go on treating them as live
   * against a directory that no longer exists. On account deletion every row
   * is about to be purged, so stamping first would only be work.
   *
   * Nothing here throws, and the whole thing is bounded: the caller's own
   * budget must still expire on a relay that never answers, because the
   * destructive operation this precedes has to happen either way.
   */
  const tombstoneGrantsFor = useCallback(async (
    matches: (grant: AppGrantV2) => boolean,
    markRevoked: boolean,
  ): Promise<Array<Promise<unknown>>> => {
    if (!encryptionKey) return [];
    let active: AppGrantV2[];
    try {
      active = (await listContactGrantsV2(encryptionKey)).filter((g) => !g.revokedAt && matches(g));
    } catch {
      return [];
    }
    const relays = resolveSyncRelays(preferences, DEFAULT_RELAY_URL);
    const published: Array<Promise<unknown>> = [];
    for (const grant of active) {
      if (markRevoked) {
        const nowS = Math.floor(Date.now() / 1000);
        await updateContactGrantV2(grant.grantId, encryptionKey, (current) => (
          current.revokedAt ? null : { ...current, revokedAt: nowS, updatedAt: Date.now() }
        )).catch(() => { /* the tombstone below is still worth attempting */ });
      }
      const targets = contactsGrantPublishTargets(grant, relays.write);
      published.push((async () => {
        try {
          await publishProjectionForGrant(
            grant,
            buildRevocationProjection(
              grant.grantId,
              grant.capabilities,
              nextProjectionStamp(grant.grantId, await liveProjectionStampFloor(grant, targets)),
              tombstoneDeviceId(grant, preferences.contactsDeviceId),
            ),
            targets,
          );
        } catch { /* best-effort — the local record is already the authority */ }
      })());
    }
    return published;
  }, [encryptionKey, preferences]);

  /**
   * R-13: forget a REVOKED grant outright. Revoked rows are kept for audit by
   * default, but an owner who wants one gone can have it gone — and since the
   * cap counts active grants only, this is about tidiness, not headroom. A
   * live grant is never forgotten: deleting it would stop the publisher
   * without ever telling the app.
   */
  const handleForgetContactsGrantV2 = useCallback(async (grantId: string) => {
    if (!encryptionKey) return;
    setContactsGrantActionError(null);
    try {
      const grant = await getContactGrantV2(grantId, encryptionKey);
      if (!grant || !grant.revokedAt) return;
      await deleteContactGrantV2(grantId);
      bumpContactsGrantSet();
    } catch {
      setContactsGrantActionError(CONTACTS_GRANT_FORGET_FAILED_COPY);
    }
  }, [encryptionKey, bumpContactsGrantSet]);

  // Publish each active grant's projection on a contacts or grant change.
  useContactProjections({
    enabled: contactsV2GrantSurfaceEnabled,
    encryptionKey,
    relays: syncRelays,
    directories: contactGrantDirectories,
    deviceId: preferences.contactsDeviceId ?? null,
    changeToken: contactsChangeToken,
    safetyToken: contactsSafetyToken,
  });

  const contactsProposalScopedIds = useCallback(async (directoryId: string, grantId: string) => {
    if (!encryptionKey) return new Map<string, string>();
    const ops = await listContactOperationsV2(directoryId, encryptionKey);
    const grant = await getContactGrantV2(grantId, encryptionKey);
    const directory = contactGrantDirectories.find(d => d.directoryId === directoryId);
    if (!grant || !directory || grant.directoryId !== directoryId) return new Map<string, string>();
    const effective = resolveEffectiveDirectory([...applyOperations(ops).values()], directory.context);
    const scoped = contactsForGrant(grant, directory.ownerIdentityPubkeys?.includes(grant.ownerIdentityPubkey ?? '') ? effective : [], ops);
    const visible = buildContactProjection({ grantId, capabilities: grant.capabilities, contacts: scoped,
      frontier: { maxClock: 0, opCount: 0, deviceId: grantId, publishedAt: 1 }, issuedAt: 1,
      maxStalenessSeconds: grant.maxStalenessSeconds, appLabels: {},
    });
    const index = scopedIdIndex(grantId, scoped);
    return new Map(visible.contacts.map(c => [c.contactId, index.get(c.contactId)!]));
  }, [encryptionKey, contactGrantDirectories]);

  // Inbound app proposals. `grantsToken` is the grant SET version (R-35) — the
  // inbox subscribes per grant, so neither an ordinary contact edit nor a row
  // write (an app label the inbox itself just applied) may tear down and
  // rebuild every subscription.
  useContactProposals({
    enabled: contactsV2GrantSurfaceEnabled,
    encryptionKey,
    relays: syncRelays,
    grantsToken: String(contactsGrantsSetVersion),
    directoryScopedIds: contactsProposalScopedIds,
    onAddKen: handleProposedAddKen,
    onRenameAppLabel: handleProposedRenameAppLabel,
  });

  // R-2: the grant registry's own sealed rail, so a second device can publish
  // the same grant's projections. Never on a paired-child install.
  const { skippedRemote: contactsGrantsSkippedRemote, remoteState: contactsGrantsRemoteState } = useContactGrantsRail({
    publishExcludedDirectories: legacyExcludedDirectories,
    enabled: contactsV2GrantSurfaceEnabled,
    encryptionKey,
    backend: npBunkerBackend ?? nip07Backend ?? backends?.naturalPerson ?? null,
    relays: syncRelays,
    grantsVersion: contactsGrantsSetVersion,
    onMerged: bumpContactsGrantSet,
    onBackupStateChange: setContactsGrantsBackupState,
  });

  // The connected-apps list's own view of the registry. Re-read on every
  // grant-row change (approval, revoke, forget, a rail merge, a label the
  // inbox wrote). A failed read leaves the previous rows on screen rather
  // than blanking a list the owner may be part-way through acting on.
  const [contactsGrantRows, setContactsGrantRows] = useState<AppGrantV2[]>([]);
  useEffect(() => {
    if (!contactsV2GrantSurfaceEnabled || !encryptionKey) { setContactsGrantRows([]); return; }
    let cancelled = false;
    void listContactGrantsV2(encryptionKey)
      .then((rows) => { if (!cancelled) setContactsGrantRows(rows); })
      .catch(() => { /* keep what is on screen */ });
    return () => { cancelled = true; };
  }, [contactsV2GrantSurfaceEnabled, encryptionKey, contactsGrantRowsVersion]);

  /**
   * The approve screen's own "this replaces an earlier connection" notice
   * (`contactsGrantReplacesCopy`): every directoryId where the REQUESTING app
   * already holds an active grant. Uses the same `supersededGrantIds` rule
   * the approval handler applies for real, so the notice and the outcome
   * never disagree.
   */
  const contactsGrantReplacesDirectoryIds = useMemo(() => {
    if (!pendingContactsGrantV2) return [];
    const appPubkey = pendingContactsGrantV2.appPubkey;
    const ids = new Set<string>();
    for (const d of contactsGrantDirectoryOptions) {
      if (supersededGrantIds(contactsGrantRows, appPubkey, d).length > 0) ids.add(grantOptionKey(d));
    }
    return [...ids];
  }, [pendingContactsGrantV2, contactsGrantDirectoryOptions, contactsGrantRows]);

  /**
   * M4: a failed disconnect/forget is about the page the owner was on. Leaving
   * `companion-apps` clears it (and any half-open confirm), so returning later
   * does not re-present a stale failure as if it had just happened. The
   * approval handler sets the error and navigates TO this page in the same
   * commit, so its own warning survives.
   */
  useEffect(() => {
    if (page === 'companion-apps') return;
    setContactsGrantActionError(null);
    setContactsGrantConfirmId(null);
  }, [page]);

  /** One wrapper for both row actions: neither handler throws (each surfaces
   *  its own failure through `contactsGrantActionError`), so this only has to
   *  clear the confirm toggle and hold the busy marker. */
  const runContactsGrantAction = useCallback(async (
    grantId: string, action: (id: string) => Promise<void>,
  ) => {
    setContactsGrantConfirmId(null);
    setContactsGrantBusyId(grantId);
    try {
      await action(grantId);
    } finally {
      setContactsGrantBusyId(null);
    }
  }, []);

  // Contacts v2 relay rail. Single writer for contacts once `contactsV2Verified`
  // flips; until then the legacy rails above keep publishing too (R10).
  //
  // R8: NOT mounted on a paired-child install. The kid's own
  // `dependant:<id>` directory stays device-local this phase — the guardian's
  // family manager holds the authoritative dependant directory, and re-homing
  // the kid's own log is Phase E. A kid's self-added contacts are therefore
  // lost with the device until then; that is an accepted limitation.
  //
  // `backupState` is NOT destructured here — `contactsV2SingleWriter`
  // (consumed by the legacy rails ABOVE this mount) needs the current value
  // before this hook's own return value exists in this render, so
  // `onBackupStateChange` feeds the `contactsV2BackupState` state declared
  // near `contactsV2Verified` instead; that state is the one source of
  // truth this component reads (here for the banner too, further down).
  const { remoteState: contactsV2RemoteState } = useContactsV2Sync({
    publishExcludedDirectories: legacyExcludedDirectories,
    identity: isPairedChild ? null : identity,
    npBackend: npBunkerBackend ?? nip07Backend ?? backends?.naturalPerson ?? null,
    relays: syncRelays,
    encryptionKey,
    deviceId: preferences.contactsDeviceId ?? null,
    opsVersion: contactsV2Version,
    // R4: a counter bump is not a reload. Both hooks reseed their Lamport
    // clocks from the merged frontier; without this the next local mutation
    // would stamp a clock below what just arrived and lose every conflict
    // against it. `familyContacts` is only reloaded when it is actually loaded.
    onRemoteMerged: () => {
      void contactsV2.reload();
      if (familyLogEnabledNow) void familyContacts.reload();
      // Pointers may have arrived: bring own pictures in line (a fresh fold, no sweep).
      void pictureRunner.runRestore();
    },
    onVerifiedChange: setContactsV2Verified,
    onBackupStateChange: setContactsV2BackupState,
  });

  // Post-restore re-pair prompt. The per-dependant endpoint
  // keypairs don't round-trip through the mnemonic, so every
  // paired child device is orphaned after the guardian restores onto
  // a new phone. Show a banner while ALL three hold:
  //   - a restore happened in the last 7 days (recent-restore marker)
  //   - the guardian has at least one dependant (synced cross-device)
  //   - no dependant has a bunkerEndpoint record
  const needsRepair = dependants.length > 0 && dependants.every(d => !d.bunkerEndpoint);
  const [showRepairBanner, setShowRepairBanner] = useState(false);
  useEffect(() => {
    if (!encryptionKey) { setShowRepairBanner(false); return; }
    // Re-check on every dependants change so the banner disappears the
    // moment the guardian pairs any one of them.
    setShowRepairBanner(hasRecentRestore() && needsRepair);
  }, [encryptionKey, needsRepair]);

  // Rate-limit notification. When the bunker server rate-limits a
  // dependant's sign requests, surface a banner so the guardian can
  // check whether the flood is benign (chatty app) or hostile
  // (compromised child device). Auto-dismisses after 5 minutes per
  // spec. Only the most-recent dependant-in-trouble is shown — a flood
  // across multiple dependants collapses to whichever fired last,
  // matching holodeck OQ8's serial-modal principle.
  const [rateLimitAlert, setRateLimitAlert] = useState<{ dependantId: string; name: string; firedAt: number } | null>(null);
  const rateLimitAutoDismissRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (rateLimitAutoDismissRef.current) clearTimeout(rateLimitAutoDismissRef.current);
  }, []);

  // NIP-46 bunker server (Phase 2; per-dependant
  // routes added later).
  //
  // Off by default — users opt in via Security settings. When on, listens
  // for inbound sign_event requests and surfaces an approval modal (see
  // BunkerApprovalModal below).
  //
  // Routes list:
  // - Guardian route (always present when the server is enabled): identifies
  //   the PRIMARY keypair's pubkey — the persona for new identities and Lite
  //   imports, the natural person for existing real-name identities. See
  //   `resolveServerTransportBackend`: a generic pairing made while the real
  //   identity is dormant must never bind to the real-name pubkey.
  // - One dependant route per dependant that has a `bunkerEndpoint` keypair
  //   (generated via `ensureDependantBunkerEndpoint` when the guardian pairs
  //   a child device). Endpoint backend handles transport; a fresh
  //   `LocalSigningBackend` over the dependant's natural-person private key
  //   signs inner templates. Dependants lacking `bunkerEndpoint` are skipped
  //   — they simply don't have a paired device yet.
  const bunkerBackendForServer = resolveServerTransportBackend({
    primaryKeypair: identity?.primaryKeypair ?? 'natural-person',
    npBunkerBackend,
    personaBunkerBackend,
    nip07Backend,
    localNaturalPerson: backends?.naturalPerson ?? null,
    localPersona: backends?.persona ?? null,
  });

  // The NATURAL PERSON's own serving backend — the pre-§8 resolution, verbatim.
  // Two consumers, deliberately gated differently:
  //
  // - Audit publishing (ungated). Audit gift-wraps are addressed to, and
  //   decrypted with, the NP key: `GuardianActivityRoute` queries `#p` =
  //   `identity.naturalPerson.publicKey` and `guardianAuditBackend` decrypts
  //   with the NP route. Publishing to the persona would put every record where
  //   the Activity page can never find it, so audit does NOT follow
  //   `primaryKeypair`.
  // - The NP owner route below (gated on `npActive`). A dormant real identity
  //   gets no NP route — exactly as before §8 — but an ACTIVATED one keeps a
  //   persistent route even on a persona-primary install, so a client paired to
  //   the NP pubkey still resolves after a reload.
  const naturalPersonServingBackend = npBunkerBackend ?? nip07Backend ?? backends?.naturalPerson ?? null;

  // The child's bunker (spec §8.2): one gated route per persona — local
  // transport key, the persona's Heartwood route for signing, the gate for
  // every decision. The NP is never listed while dormant (A26).
  const childBunkerRoutes = useMemo<BunkerRoute[]>(() => {
    if (!childDirect || !encryptionKey || signerStatus !== 'connected') return [];
    const labelFor = (client: string) => childGateRef.current.connectedApps.find(a => a.appId === client)?.label
      || `App ${client.slice(0, 8)}`;
    return buildChildDirectRoutes({
      personas: childBunkerPersonasCsv ? childBunkerPersonasCsv.split(',') : [],
      transportKeys: childTransportKeys,
      signingBackendFor: (persona) => resolveSlotBunkerBackend(bunkerBackend, bunkerRouter, persona, slotResolveOpts),
      gateFor: (persona) => ({
        authorise: (req) => childGateRef.current.authorise({
          persona, appId: req.clientPubkey, appLabel: labelFor(req.clientPubkey), method: req.method,
          ...(req.template ? { template: req.template } : {}), ...(req.peer ? { peer: req.peer } : {}),
        }),
        onConnect: (client, meta) => {
          const now = Math.floor(Date.now() / 1000);
          childGateRef.current.noteConnectedApp({
            appId: client, kind: 'nip46', label: meta.label || `App ${client.slice(0, 8)}`,
            ...(meta.url ? { url: meta.url } : {}), persona, firstSeen: now, lastUsed: now,
          });
        },
      }),
    }, (priv) => new LocalSigningBackend(priv));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- signerStatus: the persona routes need a connected primary
  }, [childDirect, encryptionKey, signerStatus, childBunkerPersonasCsv, childTransportKeys, bunkerBackend, bunkerRouter, slotResolveOpts]);
  const childBunkerRoutesRef = useRef(childBunkerRoutes);
  childBunkerRoutesRef.current = childBunkerRoutes;
  // A45: each rebuild (lock, unpair, a new persona, a reconnect) retires the
  // previous routes' LOCAL transport backends (their key reference dropped).
  useEffect(() => () => { for (const r of childBunkerRoutes) { try { r.backend.destroy(); } catch { /* already gone */ } } }, [childBunkerRoutes]);

  const bunkerRoutes = useMemo(() => {
    // A direct-paired child serves only its own gated persona routes.
    if (childDirect) return childBunkerRoutes;
    const routes: BunkerRoute[] = [];
    // Owner-persona routes (NP + default Persona + extra personas +
    // Professional). The "Sign in with Signet" redirect-flow auto-pair
    // (#redirect-bunker) needs a NIP-46 listener for whichever keypair the
    // user picked at approval time. Each route is guardian-shape (transport
    // key === signing key, no dependantId). Extracted to a pure, tested
    // builder — see src/lib/persona-bunker-routes.ts.
    routes.push(
      ...buildOwnerPersonaRoutes(
        {
          primaryBackend: bunkerBackendForServer,
          naturalPersonBackend: npActive ? naturalPersonServingBackend : null,
          unlocked: !!encryptionKey,
          personaBackend: backends?.persona ?? null,
          extraPersonas: identity?.extraPersonas,
          professionalPersona: identity?.professionalPersona ?? null,
          // A persona whose key is on the Heartwood is served by passing each
          // request on to the device (other apps on this phone, and apps
          // paired "Through My Signet").
          routedBackendFor: bunkerRouter && signerStatus === 'connected' && preferences.signingMode === 'bunker'
            ? (pk) => bunkerRouter.backendFor(pk)
            : null,
          personaPubkey: identity?.persona.publicKey,
        },
        (priv) => new LocalSigningBackend(priv),
      ),
    );
    if (nostrConnectTransientRoute
        && !routes.some(r => r.pubkey.toLowerCase() === nostrConnectTransientRoute.pubkey.toLowerCase())) {
      routes.push(nostrConnectTransientRoute);
    }
    // Dependant routes — only once the user is unlocked (private keys must
    // be decrypted for LocalSigningBackend construction to succeed).
    if (encryptionKey) {
      // A19: a phone paired straight to the Heartwood gets no route here.
      for (const dep of phoneServedDependants(dependants)) {
        const slots = resolveDependantRouteSlots(dep);
        const endpoint = dep.bunkerEndpoint;
        const guarded = (backend: LocalSigningBackend, routeKind: 'device' | 'app') => contactPolicySigningBackend(backend, async (peer, signer) => {
          const guardian = identity?.naturalPerson.publicKey;
          const current = () => encryptionKeyRef.current === encryptionKey && identityRef.current?.naturalPerson.publicKey === guardian;
          if (!guardian || !current()) return 'deny';
          const fresh = (await loadFreshDependants(encryptionKey)).find(row => row.id === dep.id && row.guardianPubkey === guardian);
          const oldEndpoint = routeKind === 'device' ? dep.bunkerEndpoint : dep.appBunkerEndpoint;
          const freshEndpoint = routeKind === 'device' ? fresh?.bunkerEndpoint : fresh?.appBunkerEndpoint;
          if (!fresh || !oldEndpoint || freshEndpoint?.publicKey !== oldEndpoint.publicKey
            || (routeKind === 'device' && fresh.bunkerEndpoint?.authorizedClientPubkey !== dep.bunkerEndpoint?.authorizedClientPubkey)
            || !resolveDependantRouteSlots(fresh)?.addressableSlots.some(slot => slot.publicKey === signer)) return 'deny';
          const result = await storedContactInviteDecision(peer, encryptionKey, {
            directoryId: `dependant:${dep.id}`, settings: await getChildSettings(dep.id), activeGuardianPubkeys: [guardian],
          });
          return current() ? result : 'deny';
        });
        // I4: a route whose DEFAULT slot cannot sign answers get_public_key and
        // then fails every signature, so skip the dependant outright — both
        // halves — before constructing any backend. This used to depend on
        // `new LocalSigningBackend('')` throwing inside the try/catch below,
        // which dropped the device and app routes silently and by accident.
        const routable = !!slots && slots.defaultSlotSignable;
        if (routable && slots && endpoint?.publicKey && endpoint?.privateKey) {
          try {
            // Per-persona signing-backend resolver — §5.4.1 publicProfile
            // pre-auth needs to sign kind-0 as the right slot. A DORMANT real
            // identity is absent from `addressableSlots`, so the resolver
            // returns null for it and the bunker falls back to manual approval
            // rather than signing under a key the guardian has not activated.
            const defaultBackend = guarded(new LocalSigningBackend(slots.defaultSlot.privateKey), 'device');
            const personaBackends = new Map<string, ReturnType<typeof guarded>>();
            for (const s of slots.addressableSlots) {
              if (s.publicKey.toLowerCase() === slots.defaultSlot.publicKey.toLowerCase()) {
                personaBackends.set(s.publicKey.toLowerCase(), defaultBackend);
                continue;
              }
              try { personaBackends.set(s.publicKey.toLowerCase(), guarded(new LocalSigningBackend(s.privateKey), 'device')); } catch { /* skip slot */ }
            }
            routes.push({
              pubkey: endpoint.publicKey,
              backend: new LocalSigningBackend(endpoint.privateKey),
              signingBackend: defaultBackend,
              dependantId: dep.id,
              autonomyStage: dep.autonomyStage,
              defaultSchedule: dep.defaultSchedule,
              pairingSecret: endpoint.pairingSecret,
              authorizedClientPubkey: endpoint.authorizedClientPubkey,
              routeKind: 'device',
              personaSigningBackendByPubkey: (eventPubkey) =>
                personaBackends.get(eventPubkey.toLowerCase()) ?? null,
            });
          } catch {
            // Malformed private keys for this dependant — skip rather than
            // failing the entire guardian bunker.
          }
        }
        // App-bunker route — additive, not replacement. Allows
        // third-party apps to act-as-dependant without evicting the
        // child's own paired device. Pairings live in
        // dep.appBunkerEndpoint.pairings; the per-request gate consults
        // IDB on each inbound request via listAppBunkerPairings.
        const appEndpoint = dep.appBunkerEndpoint;
        if (routable && slots && appEndpoint?.publicKey && appEndpoint?.privateKey) {
          try {
            routes.push({
              pubkey: appEndpoint.publicKey,
              backend: new LocalSigningBackend(appEndpoint.privateKey),
              signingBackend: guarded(new LocalSigningBackend(slots.defaultSlot.privateKey), 'app'),
              dependantId: dep.id,
              autonomyStage: dep.autonomyStage,
              defaultSchedule: dep.defaultSchedule,
              pairingSecret: appEndpoint.pairingSecret,
              routeKind: 'app',
            });
          } catch {
            // Malformed private keys — skip this app endpoint, leave
            // the device endpoint above intact.
          }
        }
      }
    }
    return routes;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bunkerBackendForServer, naturalPersonServingBackend, npActive, dependants, encryptionKey, backends, identity, nostrConnectTransientRoute, childDirect, childBunkerRoutes, bunkerRouter, signerStatus, preferences.signingMode]);
  // Subscription is live for dependant reachability (guardian approval must
  // work whenever the app is open) OR while an owner serve session is armed.
  // Owner-route requests are additionally gated per-request on the session
  // (isOwnerServingActive below); dependant routes are always served.
  const hasDependantRoutes = bunkerRoutes.some((r) => !!r.dependantId);
  // Native: handles for which we posted a "needs approval" local notification,
  // so we can cancel each one once its approval leaves the pending queue
  // (resolved in-app, or dropped when serving stops). Cancelling an id that was
  // never posted or already dismissed is a harmless no-op.
  const notifiedApprovalHandlesRef = useRef<Set<number>>(new Set());
  // Apps handed to a Heartwood (Straight to my Heartwood): the device answers
  // them, so the phone's server stays silent for them and Disconnect revokes
  // the device slot. Loaded on unlock.
  const [heartwoodHandoffs, setHeartwoodHandoffs] = useState<HeartwoodHandoffRecord[]>([]);
  const heartwoodHandoffsRef = useRef(heartwoodHandoffs);
  heartwoodHandoffsRef.current = heartwoodHandoffs;
  // Tracked but not saved: a hand-off still being saved, or one whose save
  // failed and is held for this session. Every refresh from the store keeps them.
  const unsavedHandoffsRef = useRef<HeartwoodHandoffRecord[]>([]);
  // The unlock load: until it lands the in-memory list is empty, so the NIP-46
  // server waits on it, and decisions read the store instead.
  const handoffsLoadRef = useRef<{ done: boolean; ready: Promise<void> }>({ done: true, ready: Promise.resolve() });
  useEffect(() => {
    if (!encryptionKey) {
      heartwoodHandoffsRef.current = [];
      setHeartwoodHandoffs([]);
      handoffsLoadRef.current = { done: true, ready: Promise.resolve() };
      return;
    }
    let cancelled = false;
    const load = { done: false, ready: Promise.resolve() };
    // Read in turn with the writes, so it never lands over a newer list.
    load.ready = readHeartwoodHandoffs(encryptionKey).then(r => {
      if (cancelled) return;
      const next = mergeHandoffs(r, unsavedHandoffsRef.current);
      heartwoodHandoffsRef.current = next;
      setHeartwoodHandoffs(next);
    }).catch(() => { /* none stored */ }).finally(() => { load.done = true; });
    handoffsLoadRef.current = load;
    return () => { cancelled = true; };
  }, [encryptionKey]);

  // Sign-in links (Straight to my Heartwood on a "Sign in with Signet"): a slot
  // the Heartwood holds for one site. Loaded on unlock; only used to show the
  // place as held by the Heartwood and to revoke the slot.
  const [heartwoodSignInLinks, setHeartwoodSignInLinks] = useState<HeartwoodSignInLinkRecord[]>([]);
  useEffect(() => {
    if (!encryptionKey) { setHeartwoodSignInLinks([]); return; }
    let cancelled = false;
    readHeartwoodSignInLinks(encryptionKey).then(r => { if (!cancelled) setHeartwoodSignInLinks(r); }).catch(() => { /* none stored */ });
    return () => { cancelled = true; };
  }, [encryptionKey]);

  const { pendingApproval: bunkerPendingApproval, pendingApprovals: bunkerPendingApprovals, approveOnce: bunkerApproveOnce, approveAlways: bunkerApproveAlways, deny: bunkerDeny, clearApproval: bunkerClearApproval, serveStatus: bunkerServeStatus } = useBunkerServer({
    isHandedOffClient: (pk) => {
      const held = () => heartwoodHandoffsRef.current.some(h => h.clientPubkey === pk.toLowerCase());
      const load = handoffsLoadRef.current;
      return load.done ? held() : load.ready.then(held);
    },
    // Subscription live when dependant routes exist (guardian approval must
    // work whenever the app is open) OR while an owner serve session is armed.
    // Owner-route requests are gated per-request via isOwnerServingActive.
    // A direct-paired child's bunker is on whenever it has routes (§8.2): the
    // gate is its policy, not a time-boxed owner-serve window.
    enabled: childDirect
      ? (!!encryptionKey && childBunkerRoutes.length > 0)
      : bunkerServerEnabled && !!encryptionKey && (hasDependantRoutes || stayAwakeUntil !== null || backgroundServing),
    // Owner serving is time-boxed (stay-awake) or always-on (native background):
    // read live (via ref) at request time.
    isOwnerServingActive: () => backgroundServingRef.current || (stayAwakeUntilRef.current !== null && Date.now() < stayAwakeUntilRef.current),
    // Child mode: the guardian's own persona routes are answered as paused,
    // read at request time. Dependant routes and a child's own are unaffected.
    childModeNow: () => childModeNowRef.current,
    reconnectNonce: bunkerReconnectNonce,
    relayUrl: nostrConnectServeRelayUrl ?? preferences.relayUrl ?? DEFAULT_RELAY_URL,
    persistentRelayUrl: preferences.relayUrl ?? DEFAULT_RELAY_URL,
    routes: bunkerRoutes,
    kinterestChildLabel: (pk) => {
      if (!npActive || !identity) return null;
      const p = dependants.find(dep => dep.guardianPubkey === identity.naturalPerson.publicKey && (dep.persona.publicKey === pk || dep.id === pk))?.persona;
      return p ? { name:p.displayName, ...(p.contactAvatarHash && p.contactAvatarBlossomUrl && p.contactAvatarKey ? { avatar: { hash:p.contactAvatarHash,blossomUrl:p.contactAvatarBlossomUrl,keyHex:p.contactAvatarKey } } : {}) } : null;
    },
    kinterestAuthorityPubkey: npActive && identity ? identity.naturalPerson.publicKey : undefined,
    kinterestChildConsent: async (template) => {
      const request = parseKinterestRequest(template);
      const key = encryptionKey;
      const guardian = identity?.naturalPerson.publicKey;
      if (!request?.child || !key || !guardian || !npActive) throw new Error('Activate your real identity to authorise a child');
      const { child, familyPk } = request;
      const fresh = (await loadFreshDependants(key)).find(dep => dep.guardianPubkey === guardian && (dep.persona.publicKey === child.identityPk || dep.id === child.identityPk));
      if (!fresh || encryptionKeyRef.current !== key || identityRef.current?.naturalPerson.publicKey !== guardian) throw new Error('Dependant unavailable');
      const persona = fresh.persona;
      const identityPk = persona.publicKey;
      const signing = new LocalSigningBackend(persona.privateKey);
      try {
        const statement = await signing.signEvent({ pubkey: identityPk, kind: 30078, created_at: template.created_at,
          content: 'Authorise this device for Kinterest child actions only.',
          tags: [['d', `kin-jar/device/v2/${familyPk}/${child.devicePk}`], ['scope', 'kin-jar:child-actions:v2'], ['family', familyPk], ['child', identityPk], ['device', child.devicePk], ['role', child.role]],
        });
        if (encryptionKeyRef.current !== key || identityRef.current?.naturalPerson.publicKey !== guardian) throw new Error('Identity locked');
        const avatar = persona.contactAvatarBlossomUrl && persona.contactAvatarHash && persona.contactAvatarKey
          ? { url: persona.contactAvatarBlossomUrl, hash: persona.contactAvatarHash, key: persona.contactAvatarKey } : undefined;
        return JSON.stringify({ v: 2, familyPk, identityPk, name: persona.displayName, ...(avatar ? { avatar } : {}), devicePk: child.devicePk, role: child.role, statement });
      } finally { signing.destroy(); }
    },
    onApprovalPending: (entry) => {
      // Native: raise a local notification when the app isn't visible —
      // the screen-off guardian must learn a human decision is needed.
      // Foregrounded, the in-app modal is already showing; skip the banner.
      if (!isNativeApp() || isAppInForeground()) return;
      const who = entry.route.dependantId
        ? (dependants.find(d => d.id === entry.route.dependantId)?.displayName ?? 'Your child')
        : entry.client.appName;
      // Child mode: no names, apps or family details on a locked screen.
      const text = notificationForChildMode(childModeNowRef.current, { title: `${who} needs an approval`, body: entry.description });
      notifiedApprovalHandlesRef.current.add(entry.handle);
      void LocalNotifications.schedule({
        notifications: [{
          id: entry.handle,
          channelId: 'signet-requests',
          title: text.title,
          body: text.body,
          smallIcon: 'ic_stat_signet',
          // Shown now, not scheduled: without this the plugin opens Android's
          // "Alarms & reminders" settings over whatever app is in front.
          isExactNotification: false,
        }],
      }).catch(() => { /* permission denied / not granted yet — non-fatal */ });
    },
    onPairingComplete: async (dependantId, clientPubkey) => {
      // Lock-during-bind: if the encryption key was nulled between the
      // secret check (in useBunkerServer) and now, we can't persist the
      // pairing. Throw so the dispatcher refuses to ACK the connect
      // rather than ACK-without-persist (silent lie that breaks every
      // subsequent request from this client with 'not paired'). Matches
      // the app-pairing callback below; previously silently `return`-ed,
      // which was the root cause of a bug where a kid's app
      // stored a PairedChildRecord and considered itself paired, but
      // guardian's `authorizedClientPubkey` was never written, breaking
      // every downstream feature that gates on the bound client.
      if (!encryptionKey) throw new Error('locked');
      await bindDependantBunkerClient(dependantId, clientPubkey, encryptionKey);
    },
    onAppPairingComplete: async (dependantId, clientPubkey, label, origin) => {
      // Lock-during-bind: if the encryption key was nulled between the
      // secret check (in useBunkerServer) and now, we cannot persist the
      // pairing. Throw so the dispatcher surfaces an error to the
      // consumer rather than ACK-without-persist (silent lie that breaks
      // every subsequent request from this client with 'not paired').
      if (!encryptionKey) throw new Error('locked');
      // Append to the dependant's appBunkerEndpoint.pairings AND clear
      // the in-flight pairing secret in a SINGLE saveDependant write
      // (TOCTOU fix). Splitting the two writes leaves a window
      // where the just-used secret is still valid in IDB and a second
      // concurrent connect from a different clientPubkey could pass
      // the secret check and consume an extra slot. The
      // bindingInFlightRef in useBunkerServer only covers this call's
      // duration — it does NOT span the gap between two writes.
      // Bubbles up as Error('pairing slot limit reached') on cap; the
      // dispatcher surfaces it to the consumer as the NIP-46 error.
      const now = Math.floor(Date.now() / 1000);
      await dbAddAppBunkerPairingAndClearSecret(dependantId, {
        clientPubkey: clientPubkey.toLowerCase(),
        label,
        origin,
        pairedAt: now,
        lastSeenAt: now,
      }, encryptionKey);
      await reloadDependants();
    },
    appPairingsEncryptionKey: encryptionKey ?? null,
    pendingAuthPairingsRef,
    onAuthFlowPairingComplete: async ({ clientPubkey, appName, origin, signingPubkey }) => {
      // Persist the connecting client with allowAlways: true. The user
      // already authorised this app via the redirect-flow approval
      // screen, so it'd be redundant to prompt them again on first
      // sign_event. The standard Connections settings page exposes
      // a Revoke button that flips allowAlways back off (or deletes the
      // record entirely) if they change their mind.
      const now = Math.floor(Date.now() / 1000);
      const existing = await getConnectedClient(clientPubkey.toLowerCase());
      await saveConnectedClient({
        ...(existing?.permissions !== undefined ? { permissions: existing.permissions } : {}),
        // A re-pair must not silently undo a user's "ask each time" choice.
        ...(existing?.askToSign ? { askToSign: true } : {}),
        clientPubkey: clientPubkey.toLowerCase(),
        appName,
        appUrl: origin,
        connectedAt: now,
        lastSeenAt: now,
        allowAlways: true,
        boundPubkey: signingPubkey.toLowerCase(),
      });
    },
    onAuditEvent: (params) => {
      // Publish asynchronously — audit must never block the signing flow
      // that triggered it. Failure is logged by returning false from
      // publishAuditEvent; the caller's try/catch here swallows throws.
      const guardianPubkey = naturalPersonServingBackend?.activePublicKeyHex;
      const relayUrl = preferences.relayUrl ?? DEFAULT_RELAY_URL;
      if (!naturalPersonServingBackend || !guardianPubkey) return;

      // Dual-address gift-wrap (v2). When audit
      // visibility resolves to true for the dep AND the dep has an
      // active paired-child binding (so there's an actual recipient
      // pubkey to address), pass the child's NIP-46 client pubkey
      // through. The publisher emits a SECOND wrap addressed there.
      // We use `bunkerEndpoint.authorizedClientPubkey` (the child's
      // OWN paired device), NOT `appBunkerEndpoint` (which is for
      // trusted apps like Fathom — those clients aren't the dep).
      let childClientPubkey: string | undefined;
      const dep = dependants.find(d => d.id === params.dependantPubkey);
      if (dep) {
        const visible = resolveAuditVisibility(dep.autonomyStage, dep.auditVisibility);
        if (visible) {
          childClientPubkey = dep.bunkerEndpoint?.authorizedClientPubkey;
        }
      }

      publishAuditEvent(params, guardianPubkey, naturalPersonServingBackend, relayUrl, childClientPubkey).catch(() => {
        // Non-fatal — auditing is secondary. A dropped audit record does
        // not break the child's sign flow.
      });
    },
    onGrantMutated: () => {
      // Refresh local grants state so useGrantsSync's debounced publish
      // picks up the change. Non-blocking — a miss here just delays sync
      // until the next mutation.
      reloadGrants();
    },
    onRateLimit: (dependantId) => {
      // Rate-limit notification UI. Debounced at the hook layer (once per 60s
      // window), so a flood produces one banner, not 600. Look up the
      // dependant name at fire time — if the record is gone we still
      // surface a generic fallback so the guardian knows something fired.
      const dep = dependants.find(d => d.id === dependantId);
      const name = dep?.displayName ?? 'A paired child device';
      setRateLimitAlert({ dependantId, name, firedAt: Date.now() });
      if (rateLimitAutoDismissRef.current) clearTimeout(rateLimitAutoDismissRef.current);
      rateLimitAutoDismissRef.current = setTimeout(() => {
        setRateLimitAlert(null);
        rateLimitAutoDismissRef.current = null;
      }, 5 * 60 * 1000);
    },
  });


  // A contact invite that arrives by link or hash is dropped while the phone is in
  // child mode (live, or only saved on a locked cold start), as a scanned one is
  // refused: nothing waits for the guardian's exit, and the child gets the same
  // refusal. While child mode is still `unknown` (the start-up read) it waits for
  // the answer. This is declared here, below `nip55ChildMode`, rather than beside
  // the invite state: a dependency read up there would be a TDZ error.
  const [childModeInviteDropped, setChildModeInviteDropped] = useState(false);
  useDropInviteInChildMode({
    childMode: nip55ChildMode, pendingInvite: pendingContactInvite,
    onDrop: () => {
      setPendingContactInvite(undefined); setPendingInviteSender(undefined);
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
      setChildModeInviteDropped(true);
    },
  });
  useEffect(() => {
    if (!pendingContactInvite || !identity || !encryptionKey || activeDependantId) return;
    if (nip55ChildMode !== 'off') return;
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
    // D6: a paired-child install asks the guardian instead of connecting.
    navigateTo(isPairedChild ? 'child-contact-ask' : 'contact-invite-send');
  }, [!!identity, !!encryptionKey, isPairedChild, pendingContactInvite, activeDependantId, nip55ChildMode]);

  // NIP-55: requests from other apps on this phone (Amethyst, KithMoot,
  // anything Amber-shaped), served by the same owner-persona backends the
  // NIP-46 server signs with, decided by the table in src/lib/nip55.ts.
  // Native only; the web bundle never registers a listener.
  // On a direct-paired child the NIP-55 routes are the personas themselves
  // (the child's NIP-46 routes are keyed by their LOCAL transport keys), and
  // every sign / NIP-44 request goes through the child's gate (§8.3).
  const nip55Routes = useMemo<BunkerRoute[]>(() => (childDirect
    ? childBunkerRoutes.filter(r => r.signingBackend).map(r => ({ pubkey: r.signingBackend!.activePublicKeyHex, backend: r.signingBackend! }))
    : bunkerRoutes), [childDirect, childBunkerRoutes, bunkerRoutes]);
  const nip55Gate = useMemo(() => (childDirect
    ? (req: Parameters<NonNullable<Parameters<typeof useNip55Server>[0]['gate']>>[0]) => {
      const now = Math.floor(Date.now() / 1000);
      childGateRef.current.noteConnectedApp({ appId: req.appId, kind: 'nip55', label: req.appLabel, persona: req.persona, firstSeen: now, lastUsed: now });
      return childGateRef.current.authorise(req);
    }
    : undefined), [childDirect]);
  const nip55 = useNip55Server({
    enabled: isNativeApp(),
    routes: nip55Routes,
    gate: nip55Gate,
    locked: !encryptionKey,
    activePubkey: activePubkey ?? null,
    onNeedsUnlock: () => { setAuthPromptContext(undefined); setShowAuthPrompt(true); },
    onServed: () => { phoneAppsUntilRef.current = Date.now() + PHONE_APPS_WINDOW_MS; },
    keyExpired: phoneAppsKeyExpiredNow,
    onKeyExpired: lockExpiredPhoneAppsKey,
    childMode: nip55ChildMode,
  });
  refuseHeldNip55Ref.current = nip55.refuseHeld;
  // The remembered NIP-55 decisions, as the Connected apps page lists them; grants keep milliseconds, the page reads seconds.
  const phoneApps = useMemo<PhoneApp[]>(() => Object.entries(nip55.grants)
    .flatMap(([packageName, grants]) => grants.map(g => ({ packageName, label: g.label ?? null, pubkey: g.pubkey, allowAlways: g.allowAlways, denyAlways: g.denyAlways, grantedAt: Math.floor(g.grantedAt / 1000) })))
    .sort((a, b) => b.grantedAt - a.grantedAt), [nip55.grants]);
  const nip55Identities = useMemo(() => {
    if (!identity) return [];
    // Persona first, and the real identity only once activated — same rule as
    // the NIP-46 server: a dormant real identity has no owner route, so it can
    // never be the key another app on this phone signs with.
    const out = [{ pubkey: identity.persona.publicKey.toLowerCase(), label: identity.persona.displayName || 'Persona' }];
    if (npActive) {
      out.push({ pubkey: identity.naturalPerson.publicKey.toLowerCase(), label: identity.naturalPerson.displayName || 'Real identity' });
    }
    for (const ep of identity.extraPersonas ?? []) if (ep.publicKey) out.push({ pubkey: ep.publicKey.toLowerCase(), label: ep.displayName });
    if (identity.professionalPersona?.publicKey) out.push({ pubkey: identity.professionalPersona.publicKey.toLowerCase(), label: identity.professionalPersona.displayName || 'Professional' });
    // The same routes the NIP-55 server signs with (on a direct-paired child
    // these are the personas, not the NIP-46 transport keys).
    const owned = new Set(nip55Routes.filter(r => !r.dependantId).map(r => r.pubkey.toLowerCase()));
    return out.filter((id, i) => owned.has(id.pubkey) && out.findIndex(o => o.pubkey === id.pubkey) === i);
  }, [identity, npActive, nip55Routes]);
  const bunkerServeStatusRef = useRef(bunkerServeStatus);
  bunkerServeStatusRef.current = bunkerServeStatus;

  // Native: cancel the "needs an approval" notification once its request leaves
  // the pending queue — the guardian resolved it in-app (approve/deny) or it
  // was dropped when serving stopped. Without this a stale banner lingers in
  // the shade after the decision is already made.
  useEffect(() => {
    if (!isNativeApp()) return;
    const tracked = notifiedApprovalHandlesRef.current;
    if (tracked.size === 0) return;
    const stillPending = new Set(bunkerPendingApprovals.map((a) => a.handle));
    const toCancel: number[] = [];
    tracked.forEach((handle) => {
      if (!stillPending.has(handle)) { toCancel.push(handle); tracked.delete(handle); }
    });
    if (toCancel.length > 0) {
      void LocalNotifications.cancel({ notifications: toCancel.map((id) => ({ id })) }).catch(() => { /* already dismissed — no-op */ });
    }
  }, [bunkerPendingApprovals]);

  const armNostrConnectServe = useCallback(async (
    routePubkey: string,
    relayUrl: string,
    timeoutMs: number = NOSTRCONNECT_SINGLE_RELAY_OPEN_TIMEOUT_MS,
  ) => {
    const until = computeStayAwakeUntil(Date.now(), NOSTRCONNECT_SERVE_MINUTES);
    setNostrConnectServeRelayUrl(relayUrl);
    if (nostrConnectServeRelayClearTimerRef.current) {
      clearTimeout(nostrConnectServeRelayClearTimerRef.current);
      nostrConnectServeRelayClearTimerRef.current = null;
    }
    nostrConnectServeRelayClearTimerRef.current = setTimeout(() => {
      nostrConnectServeRelayClearTimerRef.current = null;
      setNostrConnectServeRelayUrl(current => current === relayUrl ? null : current);
      clearNostrConnectTransientRoute(routePubkey);
    }, NOSTRCONNECT_SERVE_MINUTES * 60_000 + 5_000);
    setStayAwakeUntil(prev => (prev !== null && prev > until ? prev : until));
    if (!bunkerServerEnabled) await setBunkerServerEnabled(true);

    const target = routePubkey.toLowerCase();
    const targetRelay = relayUrl.toLowerCase();
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const status = bunkerServeStatusRef.current;
      if (
        status.phase === 'open'
        && status.relayUrl?.toLowerCase() === targetRelay
        && status.routePubkeys.some(pk => pk.toLowerCase() === target)
      ) {
        return;
      }
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    throw new Error(`listener not ready (${formatNostrConnectServeStatus(
      bunkerServeStatusRef.current,
      relayUrl,
      routePubkey,
    )})`);
  }, [bunkerServerEnabled, setBunkerServerEnabled, clearNostrConnectTransientRoute]);

  useEffect(() => () => {
    if (nostrConnectServeRelayClearTimerRef.current) {
      clearTimeout(nostrConnectServeRelayClearTimerRef.current);
      nostrConnectServeRelayClearTimerRef.current = null;
    }
  }, []);

  const effectivePrimaryKeypair = activeDependant
    ? activeDependant.primaryKeypair
    : (pendingKeypairSwitch ?? identity?.primaryKeypair);

  const isExtraPersonaActive = !!effectivePrimaryKeypair
    && effectivePrimaryKeypair !== 'natural-person'
    && effectivePrimaryKeypair !== 'persona';

  const rawActiveBackend: SigningBackend | null = !activeDependant
    && isImportedGuardianPersona(identity, effectivePrimaryKeypair)
    ? extraBackend
    : (bunkerBackend && !activeDependant)
    ? (isExtraPersonaActive
        ? (bunkerRouter?.backendFor(effectivePrimaryKeypair)
            ?? extraBackend
            ?? null)
        : effectivePrimaryKeypair === 'persona'
          // Persona: routed slot, else the local persona key (pre-strip);
          // never the primary — on the family bunker that's the master, and
          // on a legacy NP-only bunker it's the NP, neither is the persona.
          ? (bunkerRouter?.backendFor(identity?.persona.publicKey)
              ?? backends?.persona
              ?? null)
          // NP is a DERIVED persona on the family bunker — never the
          // master-bound primary (an earlier hardware finding); see npBunkerBackend.
          : npBunkerBackend)
    : (nip07Backend && !activeDependant)
      ? nip07Backend
      : isExtraPersonaActive && extraBackend
        ? extraBackend
        : backends
          ? (effectivePrimaryKeypair === 'persona' ? backends.persona : backends.naturalPerson)
          : null;

  const rawNpBackend: SigningBackend | null = (bunkerBackend && !activeDependant)
    ? npBunkerBackend
    : (nip07Backend && !activeDependant)
      ? nip07Backend
      : backends?.naturalPerson
      ?? null;

  const handoffBunkerUriForBackend = useCallback((backend: SigningBackend): string | undefined => {
    return runtimeBunkerUriForBackend(backend, bunkerBackend, preferences);
  }, [bunkerBackend, preferences.signingMode, preferences.bunkerUri]);

  const resolveBunkerHandoffUri = useCallback(async (
    backend: SigningBackend,
    selection: AuthSelection,
    signingPubkey: string,
  ): Promise<string | undefined> => {
    const runtimeUri = handoffBunkerUriForBackend(backend);
    if (runtimeUri) return runtimeUri;

    // Heartwood onboarding persists signingMode/bunkerUri directly to IDB
    // before the preferences hook necessarily re-renders. When an approval
    // lands in that window, fall back to fresh persisted prefs so the brokered
    // auth response can still hand the consumer the live hardware signer URI.
    const stateUri = storedBunkerUriForGuardianNaturalPerson(selection, signingPubkey, identity, preferences);
    if (stateUri) return stateUri;

    try {
      // M1: bunkerUri is encrypted at rest — pass the key so this fallback
      // gets a usable URI, not ciphertext.
      const freshPrefs = await getPreferences(encryptionKey ?? undefined);
      return storedBunkerUriForGuardianNaturalPerson(selection, signingPubkey, identity, freshPrefs);
    } catch {
      // Plain auth still works if IDB is temporarily unavailable.
    }
    return undefined;
  }, [
    handoffBunkerUriForBackend,
    identity,
    encryptionKey,
    preferences.activeAccountId,
    preferences.signingMode,
    preferences.bunkerUri,
  ]);

  const authResponseCredentialForSigner = useCallback((
    request: AuthRequest | LoginRequest,
    signingPubkey: string,
  ): AuthResponse['credential'] | undefined => {
    if (request.type !== 'signet-login-request') return undefined;
    const selected = pickCredentialForSubject(
      credentials,
      request,
      signingPubkey,
      Math.floor(Date.now() / 1000),
    );
    if (!selected) return undefined;
    const parsed = parseStoredCredentialEvent(selected);
    if (!parsed || parsed.pubkey.toLowerCase() !== signingPubkey.toLowerCase()) return undefined;
    return parsed;
  }, [credentials]);

  const authSelectionLabel = useCallback((selection: AuthSelection): string => {
    return selection.source === 'guardian'
      ? selection.keypairType
      : `dependant:${selection.dependantId}:${selection.keypairType}`;
  }, []);

  const npBackend = rawNpBackend;
  // A direct-paired child: the app's own acts go through the child's gate
  // (appId `mysignet`, spec §8.4), stamped for the activity join.
  const activeBackend = useMemo<SigningBackend | null>(() => {
    if (!childDirect || !rawActiveBackend) return rawActiveBackend;
    const inner = rawActiveBackend as DecryptingSigningBackend;
    const persona = inner.activePublicKeyHex;
    return gatedSigningBackend(inner, (req) => childGateRef.current.authorise({
      persona, appId: 'mysignet', appLabel: 'My Signet', method: req.method,
      ...(req.template ? { template: req.template } : {}), ...(req.peer ? { peer: req.peer } : {}),
    }));
  }, [childDirect, rawActiveBackend]);

  /**
   * Guardian's NIP-44 decrypt backend, kept independent of dependant
   * activation so `useAuditLog` works while viewing a child's settings.
   * Audit gift-wraps are addressed to the guardian's pubkey; without this,
   * `npBackend` would point at the dependant's NP whenever a dependant is
   * active and decrypt would silently return empty.
   *
   * Falls back to a fresh LocalSigningBackend over the guardian's NP
   * private key when no remote signer is connected. Returns null when the
   * guardian's key isn't available locally (e.g. bunker mode without a
   * connected signer) — the audit page surfaces this as a load error.
   */
  const guardianAuditBackend = useMemo<DecryptingSigningBackend | null>(() => {
    if (npBunkerBackend) return npBunkerBackend; // NP route, never the master-bound primary
    if (nip07Backend) return nip07Backend;
    if (identity && !identity.encrypted && isValidHexKey(identity.naturalPerson.privateKey)) {
      return new LocalSigningBackend(identity.naturalPerson.privateKey);
    }
    return null;
  }, [npBunkerBackend, nip07Backend, identity]);

  // "Family asks" inbox (C4/C5) — parked-approval + petition notices a
  // Heartwood-connected guardian device has published for itself. Gated on
  // the same "Heartwood-connected guardian surface" shape as the rest of
  // the bunker UI: mnemonic gone (Heartwood connect deletes it), a bunker
  // signer connected, unlocked, and not currently viewing as a dependant.
  // A41: never on a paired-child install.
  const escalationsEnabled = escalationsAvailable({
    signingMode: preferences.signingMode, hasMnemonic: !!identity?.mnemonic,
    bunkerConnected: !!bunkerBackend, unlocked: !!encryptionKey, viewingDependant: !!activeDependant,
  });

  // Whose ask an escalation notice is, from its `identityPubkey` (the identity
  // the held request would sign as). A dependant's NP (== `id`), persona or
  // extra persona makes it a family ask; the owner's own slots, or the
  // primary pairing's pubkey (the master on a family bunker, which an owner's
  // own app pairing signs as), make it the owner's. Notices don't carry the
  // dependant id, so this is keyed on the raw pubkey.
  const resolveEscalationOwner = useCallback((identityPubkey: string): EscalationOwner => {
    const family = dependants.map((dep) => ({
      displayName: dep.displayName,
      publicKeys: [dep.naturalPerson.publicKey, dep.persona.publicKey, ...(dep.extraPersonas ?? []).map((ep) => ep.publicKey)],
    }));
    const own = identity ? [
      { displayName: identity.naturalPerson.displayName, publicKey: identity.naturalPerson.publicKey },
      { displayName: identity.persona.displayName, publicKey: identity.persona.publicKey },
      ...(identity.extraPersonas ?? []).map((ep) => ({ displayName: ep.displayName, publicKey: ep.publicKey })),
      ...(identity.professionalPersona ? [{ displayName: identity.professionalPersona.displayName, publicKey: identity.professionalPersona.publicKey }] : []),
      { displayName: identity.naturalPerson.displayName, publicKey: bunkerBackend?.activePublicKeyHex ?? '' },
    ] : [];
    return escalationOwner(identityPubkey, family, own);
  }, [dependants, identity, bunkerBackend]);

  // The display label of the owner persona a Bunker request addresses, by its
  // route pubkey: the persona, an extra persona, the Professional persona, or
  // the real identity once it is active. Shown on the request card and in the
  // approval modal only; the native notification never carries it (the real
  // identity's label can be a legal name, and the lock screen is public).
  const bunkerOwnerLabelFor = useCallback((routePubkey: string): string | undefined => {
    if (!identity) return undefined;
    const pk = routePubkey.toLowerCase();
    const slots = [
      { publicKey: identity.persona.publicKey, displayName: identity.persona.displayName },
      ...(identity.extraPersonas ?? []).map((ep) => ({ publicKey: ep.publicKey, displayName: ep.displayName })),
      ...(identity.professionalPersona ? [{ publicKey: identity.professionalPersona.publicKey, displayName: identity.professionalPersona.displayName }] : []),
      ...(isNaturalPersonActive(identity) ? [{ publicKey: identity.naturalPerson.publicKey, displayName: identity.naturalPerson.displayName }] : []),
    ];
    const hit = slots.find((slot) => slot.publicKey && slot.publicKey.toLowerCase() === pk);
    return hit?.displayName?.trim() || undefined;
  }, [identity]);

  // Native nudge — fired by the hook itself, ONLY for a genuinely-new LIVE
  // notice (never the backlog; see useEscalations.ts's header comment for
  // why that decision lives inside the hook rather than as an App-level
  // "have I seen this id before" baseline: the hook re-seeds its knowledge
  // of what's backlog vs. live on every effect re-run, so it stays correct
  // across a mid-session relay-URL edit or Heartwood reconnect, not just
  // across enable/disable). Distinct id range from the pending-approval
  // notifications above (`entry.handle`, small sequential ints) so the two
  // notification id spaces can't collide.
  const handleLiveEscalationNotice = useCallback((notice: EscalationNotice) => {
    if (notice.kind !== 'approval' || !isNativeApp()) return;
    const { title, body } = notificationForChildMode(childModeNowRef.current, escalationNotificationText(resolveEscalationOwner(notice.identityPubkey), notice.identityPubkey.slice(0, 8)));
    void LocalNotifications.schedule({
      notifications: [{
        id: ESCALATION_NOTIFICATION_ID_BASE + (hashToUint32(notice.id) % ESCALATION_NOTIFICATION_ID_RANGE),
        channelId: 'signet-requests',
        title,
        body,
        smallIcon: 'ic_stat_signet',
        isExactNotification: false,
      }],
    }).catch(() => { /* permission denied / not granted yet — non-fatal */ });
  }, [resolveEscalationOwner]);

  const escalations = useEscalations({
    relayUrl: preferences.relayUrl ?? DEFAULT_RELAY_URL,
    guardianPubkey: identity?.naturalPerson.publicKey,
    backend: guardianAuditBackend,
    enabled: escalationsEnabled,
    onLiveNotice: handleLiveEscalationNotice,
  });

  // Heartwood operator key + kind-24134 management client (C3, family-bunker
  // §11.1.4/9). Loaded on unlock, stopped on lock by the hook itself (the
  // `enabled`/`encryptionKey` flip is the same trigger as the lock effect
  // below). NEVER on a paired-child install — the operator key manages the
  // FAMILY device and has no business on the kid's phone; the kid's own
  // signing goes through its NIP-46 client, not the operator channel.
  const operatorEnabled = !!encryptionKey && preferences.signingMode !== 'paired-child';
  const heartwoodOperator = useHeartwoodOperator({ encryptionKey, enabled: operatorEnabled });
  // Operator keys for other Heartwoods (personas held on a second device).
  const extraOperators = useExtraHeartwoodOperators({ encryptionKey, enabled: operatorEnabled, primaryDeviceHex: heartwoodOperator.credential?.deviceHex ?? null });
  const handoffClients = useMemo(
    () => [heartwoodOperator.client, ...extraOperators.clients].filter((c): c is HeartwoodMgmtClient => !!c),
    [heartwoodOperator.client, extraOperators.clients],
  );
  const handoffClientsRef = useRef(handoffClients);
  handoffClientsRef.current = handoffClients;
  // A key held on another Heartwood is reached on its own relays (from its QR).
  // Read by the router when it builds a route (installed in startRouterProbe).
  heartwoodRelaysRef.current = useMemo(() => new Map(
    (identity?.extraPersonas ?? [])
      .filter(ep => ep.heartwoodKey && ep.heartwoodRelays?.length)
      .map(ep => [ep.publicKey.toLowerCase(), ep.heartwoodRelays!] as const),
  ), [identity?.extraPersonas]);
  /** Set the hand-off list in memory now (ref first, so the NIP-46 server ignores a handed-off app at once). */
  const showHandoffs = useCallback((next: HeartwoodHandoffRecord[]) => {
    heartwoodHandoffsRef.current = next;
    setHeartwoodHandoffs(next);
  }, []);
  /** Refresh memory from the stored list, keeping records tracked but not saved. */
  const showStoredHandoffs = useCallback((stored: HeartwoodHandoffRecord[]) => {
    showHandoffs(mergeHandoffs(stored, unsavedHandoffsRef.current));
  }, [showHandoffs]);
  /**
   * The records held for one app, from the store (never the in-memory list,
   * which is empty until the unlock load lands) plus any tracked but not saved.
   * With nothing stored, no key is asked for.
   */
  const heldHandoffsFor = useCallback(async (clientPubkey: string, getKey: () => Promise<string | null>) => {
    if (!(await hasHeartwoodHandoffsRow())) return { records: handoffsForClient(unsavedHandoffsRef.current, clientPubkey), key: null };
    const key = await getKey();
    if (!key) throw new Error('Authentication required');
    const stored = await readHeartwoodHandoffs(key);
    return { records: handoffsForClient(mergeHandoffs(stored, unsavedHandoffsRef.current), clientPubkey), key };
  }, []);
  /** Devices this phone stores an operator key for (primary and others); null while locked or unreadable. */
  const storedOperatorDevices = useCallback(async (): Promise<string[] | null> => {
    const k = encryptionKeyRef.current;
    if (!k) return null;
    try {
      const [primary, extras] = await Promise.all([loadHeartwoodOperator(k), loadExtraHeartwoodOperators(k)]);
      return [...(primary ? [primary.deviceHex] : []), ...extras.map(c => c.deviceHex)];
    } catch { return null; }
  }, []);
  /** Revoke a handed-off app's slot on its Heartwood; throws (keep the record) unless it is gone. */
  const revokeHandoffOnDevice = useCallback(async (rec: HeartwoodHandoffRecord) => {
    const client = handoffClientsRef.current.find(c => c.deviceHex === rec.deviceHex);
    if (!client) throw missingOperatorError(await storedOperatorDevices(), rec.deviceHex);
    // A slot already gone (removed in Sapwood) counts only once the device's
    // client list confirms the app isn't on it under another index.
    const target = { targetHex: rec.targetHex };
    await withOperatorLock(client, () => revokeHandoffSlot({
      clientPubkey: rec.clientPubkey,
      slot: { slotIndex: rec.slotIndex, secretFingerprint: rec.secretFingerprint },
      revoke: slot => mgmtRevokeClient(client, slot, target),
      listClients: () => mgmtListClients(client, { ...target, strict: true }),
    }));
  }, [storedOperatorDevices]);
  /** Disconnect an app handed to a Heartwood: revoke its slot on the device, then drop the record. */
  const revokeHeartwoodHandoff = useCallback(async (rec: HeartwoodHandoffRecord, key?: string) => {
    const k = key ?? encryptionKeyRef.current;
    if (!k) throw new Error('Unlock My Signet first.');
    // Put in plain words once, here, wherever it surfaces (Disconnect, or an
    // approval that revokes first); the row shows it as it is.
    try { await revokeHandoffOnDevice(rec); } catch (e) { throw e instanceof HeartwoodCopyError ? e : new HeartwoodCopyError(heartwoodMgmtErrorCopy(e)); }
    // The device call is done before the write, never inside it: the writes queue behind one another.
    unsavedHandoffsRef.current = unsavedHandoffsRef.current.filter(h => !sameHandoff(h, rec));
    showStoredHandoffs(await updateHeartwoodHandoffs(k, list => list.filter(h => !sameHandoff(h, rec))));
  }, [revokeHandoffOnDevice, showStoredHandoffs]);

  // How "Straight to my Heartwood" would make a link for an identity right now. Defined
  // further down (it reads the owner status); read through this ref by the revokes above it.
  const signInLinkRouteRef = useRef<(pubkey: string) => SignInLinkRoute>(() => ({ kind: 'unavailable', reason: null }));
  // The name this phone shows for an identity (the device's refusal copy names it).
  const identityNameRef = useRef<(pubkey: string) => string>(() => '');
  /** The primary pairing's raw request, for the site-link methods; null when there is no primary. */
  const primarySiteLinkRequest = useCallback((expectedDeviceHex?: string): SiteLinkRequest | null => {
    if (!bunkerBackendRef.current) return null;
    // Read on every call: a backend rebuilt mid-wait must carry the later polls and the resend. With an
    // expected Heartwood, a call goes only to a pairing that reaches exactly it (empty while reconnecting
    // included), so a re-paired phone never speaks for a link to some other board.
    return (method, params, timeoutMs) => {
      const bunker = bunkerBackendRef.current;
      if (!bunker || (expectedDeviceHex !== undefined && bunker.activePublicKeyHex.toLowerCase() !== expectedDeviceHex.toLowerCase())) {
        return Promise.reject(new Error('Not connected to bunker'));
      }
      return bunker.request(method, params, timeoutMs);
    };
  }, []);
  /** Revoke a sign-in link's slot on its Heartwood; throws (keep the record) unless it is gone. */
  const revokeSignInLinkOnDevice = useCallback(async (rec: HeartwoodSignInLinkRecord) => {
    const client = rec.route === 'device' ? undefined : handoffClientsRef.current.find(c => c.deviceHex === rec.deviceHex);
    const path = signInLinkRevokePath(rec, {
      hasOperatorClient: !!client,
      deviceRouteForIdentity: signInLinkRouteRef.current(rec.persona).kind === 'device',
      // Which Heartwood the pairing reaches is checked below, inside the lock, when sending.
      primaryDeviceHex: null,
    });
    if (path === 'device') {
      // Over the phone's own pairing, by fingerprint (a link made by an operator key goes too), after any create in flight.
      // Which Heartwood the pairing reaches is read INSIDE the lock, at the moment of sending: a revoke can queue
      // behind a create for minutes, and a re-pair or a reconnect can land meanwhile.
      await siteLinkLock.run(async () => {
        const gate = checkDeviceLinkTarget(rec, {
          connected: signerStatusRef.current === 'connected',
          primaryDeviceHex: bunkerBackendRef.current?.activePublicKeyHex || null,
        });
        if (gate === 'no-answer') throw new HeartwoodCopyError(SITE_LINK_NO_ANSWER_COPY);
        if (gate === 'other-heartwood') throw new SignInLinkUnmanagedError(SIGN_IN_LINK_OTHER_HEARTWOOD_COPY);
        const request = primarySiteLinkRequest(rec.deviceHex);
        if (!request) throw new HeartwoodCopyError(SITE_LINK_NO_ANSWER_COPY);
        await revokeSiteLinkOnDevice(request, rec, identityNameRef.current(rec.persona));
      });
      return;
    }
    if (!client) {
      const stored = await storedOperatorDevices();
      // No operator key for that Heartwood on this phone: Forget on this phone is the way out.
      if (stored && !stored.some(d => d.toLowerCase() === rec.deviceHex.toLowerCase())) throw new SignInLinkUnmanagedError();
      throw missingOperatorError(stored, rec.deviceHex);
    }
    const target = { targetHex: rec.targetHex };
    try {
      await withOperatorLock(client, () => revokeSignInLinkSlot({
        rec,
        revoke: slot => mgmtRevokeClient(client, slot, target),
        listClients: () => mgmtListClients(client, { ...target, strict: true }),
      }));
    } catch (e) {
      throw e instanceof HeartwoodCopyError ? e : new HeartwoodCopyError(heartwoodMgmtErrorCopy(e));
    }
  }, [storedOperatorDevices]);
  /** One writer at a time against the store, then the in-memory list follows it. The device is never called inside. */
  const changeSignInLinks = useCallback(async (key: string, change: (list: HeartwoodSignInLinkRecord[]) => HeartwoodSignInLinkRecord[]) => {
    const saved = await updateHeartwoodSignInLinks(key, change);
    // A write that lands after a lock must not put the records back on screen.
    if (encryptionKeyRef.current) setHeartwoodSignInLinks(saved);
  }, []);
  // Set while a device create waits for the hold: the approval screen shows the hold line instead of the generic hint.
  const [signInLinkHoldHost, setSignInLinkHoldHost] = useState<string | null>(null);
  // A device create holds the device-link lock: the C3 policy push waits for it (decision 3).
  const [siteLinkCreating, setSiteLinkCreating] = useState(siteLinkLock.createInFlight);
  useEffect(() => siteLinkLock.subscribe(setSiteLinkCreating), []);
  const heartwoodOwnerBusyRef = useRef(false);
  /** The I/O of one Straight-to-my-Heartwood sign-in (the order it runs in is `runSignInLinkApproval`'s). */
  const buildSignInLinkIo = useCallback((
    req: { origin: string; appName: string; persona: string },
    key: string,
    device?: { requestTimestamp: number | undefined },
  ): SignInLinkIo => {
    if (device) {
      // Over the phone's own owner pairing: one hold on the Heartwood, no operator key.
      const startedAt = Date.now();
      let host = '';
      try { host = new URL(req.origin).hostname; } catch { /* the label says "site" */ }
      return {
        request: req,
        route: 'device',
        now: () => Math.floor(Date.now() / 1000),
        label: () => signInLinkLabel(req.origin),
        findHolder: async () => {
          const bunker = bunkerBackendRef.current;
          if (!bunker || !bunker.activePublicKeyHex) throw new HeartwoodCopyError(SITE_LINK_NO_ANSWER_COPY);
          // The device finds the master itself: the record names the pairing and the identity.
          return { deviceHex: bunker.activePublicKeyHex.toLowerCase(), targetHex: req.persona };
        },
        ensureCapable: async () => { /* the router listed the link methods */ },
        putRecord: rec => changeSignInLinks(key, list => [...list.filter(r => r.label !== rec.label), rec]),
        dropRecord: rec => changeSignInLinks(key, list => list.filter(r => r.label !== rec.label)),
        revokeRecord: revokeSignInLinkOnDevice,
        mint: (holder, label, policy) => {
          const request = primarySiteLinkRequest(holder.deviceHex);
          // Nothing was sent, so nothing can have been made: the pending record goes.
          if (!request) return Promise.reject(new SiteLinkRefusedError(SITE_LINK_NO_ANSWER_COPY));
          return mintSiteLinkUnderLock({
            lock: siteLinkLock,
            ownerBusy: () => heartwoodOwnerBusyRef.current,
            // The same signal as the rest of the Heartwood requests: nothing is sent to a signer that is not connected.
            connected: () => signerStatusRef.current === 'connected',
            args: {
              request,
              identity: req.persona,
              label,
              policy,
              deadlineMs: siteLinkDeadline(startedAt, device.requestTimestamp),
              name: identityNameRef.current(req.persona),
              onWaiting: waiting => setSignInLinkHoldHost(waiting ? (host || 'this site') : null),
            },
          });
        },
      };
    }
    let holderClient: HeartwoodMgmtClient | null = null;
    const needClient = (): HeartwoodMgmtClient => {
      if (!holderClient) throw new HeartwoodCopyError(SIGN_IN_LINK_NO_ANSWER_COPY);
      return holderClient;
    };
    return {
      request: req,
      now: () => Math.floor(Date.now() / 1000),
      label: () => signInLinkLabel(req.origin),
      findHolder: async () => {
        const holder = await findSignInHolder({ clients: handoffClientsRef.current, persona: req.persona });
        holderClient = holder.client;
        return { deviceHex: holder.client.deviceHex, targetHex: holder.targetHex };
      },
      ensureCapable: async () => {
        // A status that can't be read is unverified, not unsupported: the echo check is the real gate.
        let status: Awaited<ReturnType<typeof mgmtGetStatus>> | null = null;
        try { status = await mgmtGetStatus(needClient()); } catch { /* unverified */ }
        if (!signInLinkSupported(status)) throw new HeartwoodCopyError(SIGN_IN_LINK_UNSUPPORTED_COPY);
      },
      putRecord: rec => changeSignInLinks(key, list => [...list.filter(r => r.label !== rec.label), rec]),
      dropRecord: rec => changeSignInLinks(key, list => list.filter(r => r.label !== rec.label)),
      revokeRecord: revokeSignInLinkOnDevice,
      mint: (holder, label, policy) => {
        const client = needClient();
        return withOperatorLock(client, () => mgmtCreateClientV2(client, { label, identity: req.persona, policy }, { targetHex: holder.targetHex }));
      },
    };
  }, [changeSignInLinks, revokeSignInLinkOnDevice, primarySiteLinkRequest]);
  /** The sign-in links of one place (one site, one identity), stored order. */
  const signInLinksOfPlace = useCallback(async (place: { origin?: string; pubkey: string }): Promise<{ key: string; links: HeartwoodSignInLinkRecord[] }> => {
    const key = encryptionKeyRef.current;
    if (!key) throw new Error('Unlock My Signet first.');
    const origin = (place.origin ?? '').toLowerCase();
    const links = (await readHeartwoodSignInLinks(key)).filter(l => l.origin.toLowerCase() === origin && l.persona === place.pubkey.toLowerCase());
    return { key, links };
  }, []);
  /** Revoke every link a site holds for one identity, dropping each record once its slot is gone; throws the first failure after trying all. */
  const revokeSignInLinksOfPlace = useCallback(async (place: { origin?: string; pubkey: string }) => {
    const { key, links } = await signInLinksOfPlace(place);
    let failure: { error: unknown } | null = null;
    for (const rec of links) {
      try {
        await revokeSignInLinkOnDevice(rec);
        await changeSignInLinks(key, list => list.filter(l => l.label !== rec.label));
      } catch (e) {
        failure ??= { error: e };
      }
    }
    if (failure) throw failure.error;
  }, [signInLinksOfPlace, revokeSignInLinkOnDevice, changeSignInLinks]);

  // One reconcile pass at a time (see `reconcileSignInLinks`): a request that comes in mid-pass queues
  // ONE follow-up. The pass reads and drops through the same serialised store writer as everything else.
  const signInReconcileRunning = useRef(false);
  const signInReconcileQueued = useRef(false);
  const reconcileSignInLinksNow = useCallback(async () => {
    if (signInReconcileRunning.current) { signInReconcileQueued.current = true; return; }
    signInReconcileRunning.current = true;
    try {
      do {
        signInReconcileQueued.current = false;
        const key = encryptionKeyRef.current;
        if (!key) break;
        const records = await readHeartwoodSignInLinks(key);
        if (records.length === 0) continue;
        const clientFor = (deviceHex: string) => handoffClientsRef.current.find(c => c.deviceHex === deviceHex);
        await reconcileSignInLinks(records, {
          nowMs: () => Date.now(),
          listSlots: async t => {
            const client = clientFor(t.deviceHex);
            if (!client) return null;
            return withOperatorLock(client, () => mgmtListClients(client, { targetHex: t.targetHex, strict: true }));
          },
          revokeSlot: async (t, slot) => {
            const client = clientFor(t.deviceHex);
            if (!client) throw new Error('no operator client');
            await withOperatorLock(client, () => mgmtRevokeClient(client, slot, { targetHex: t.targetHex }));
          },
          dropRecord: async rec => {
            if (encryptionKeyRef.current !== key) throw new Error('locked');
            await changeSignInLinks(key, list => list.filter(l => l.label !== rec.label));
          },
        });
        // Links made over the phone's own pairing: by fingerprint over the primary, never beside a create.
        const deviceRecords = records.filter(r => r.route === 'device');
        if (deviceRecords.length > 0 && signerStatusRef.current === 'connected') {
          await siteLinkLock.run(async () => {
            // Read INSIDE the lock, when sending: a reconnect gap or no pairing yet can't be checked now, so
            // nothing is touched (a record is never dropped because the primary was momentarily absent).
            const hex = bunkerBackendRef.current?.activePublicKeyHex || '';
            const request = hex && signerStatusRef.current === 'connected' ? primarySiteLinkRequest(hex) : null;
            if (!request) return;
            await reconcileDeviceSignInLinks(deviceRecords, {
              nowMs: () => Date.now(),
              primaryDeviceHex: hex,
              status: rec => siteLinkStatusOnDevice(request, rec),
              revoke: rec => revokeSiteLinkOnDevice(request, rec),
              dropRecord: async rec => {
                if (encryptionKeyRef.current !== key) throw new Error('locked');
                await changeSignInLinks(key, list => list.filter(l => l.label !== rec.label));
              },
            });
          });
        }
      } while (signInReconcileQueued.current && encryptionKeyRef.current);
    } catch { /* a pass never throws out; the next one looks again */ }
    finally { signInReconcileRunning.current = false; }
  }, [changeSignInLinks, primarySiteLinkRequest]);
  // Once per unlock for each Heartwood whose operator client is up (a second one that comes up later gets its own pass).
  const signInReconciled = useRef<{ key: string | null; devices: Set<string> }>({ key: null, devices: new Set() });
  useEffect(() => {
    const seen = signInReconciled.current;
    if (!encryptionKey) { seen.key = null; seen.devices = new Set(); return; }
    if (seen.key !== encryptionKey) { seen.key = encryptionKey; seen.devices = new Set(); }
    const fresh = handoffClients.filter(c => !seen.devices.has(c.deviceHex));
    if (fresh.length === 0) return;
    for (const c of fresh) seen.devices.add(c.deviceHex);
    void reconcileSignInLinksNow();
  }, [encryptionKey, handoffClients, reconcileSignInLinksNow]);
  // And once per unlock and pairing when the primary is up on a Heartwood that makes site links (device records).
  const signInDeviceReconciled = useRef<{ key: string | null; router: BunkerBackendRouter | null }>({ key: null, router: null });
  useEffect(() => {
    const seen = signInDeviceReconciled.current;
    if (!encryptionKey || signerStatus !== 'connected' || !bunkerRouter || !supportsSiteLinks(bunkerRouter.capabilities.methods)) return;
    if (seen.key === encryptionKey && seen.router === bunkerRouter) return;
    seen.key = encryptionKey;
    seen.router = bunkerRouter;
    void reconcileSignInLinksNow();
  }, [encryptionKey, signerStatus, bunkerRouter, reconcileSignInLinksNow]);
  // And once, a little after the unbound window, for each link handed over while unlocked. Cleared on lock.
  const signInReconcileTimers = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());
  const armSignInLinkReconcile = useCallback(() => {
    if (!encryptionKeyRef.current) return;
    const timer = setTimeout(() => {
      signInReconcileTimers.current.delete(timer);
      void reconcileSignInLinksNow();
    }, SIGNIN_LINK_RECONCILE_DELAY_MS);
    signInReconcileTimers.current.add(timer);
  }, [reconcileSignInLinksNow]);
  useEffect(() => {
    if (encryptionKey) return;
    for (const timer of signInReconcileTimers.current) clearTimeout(timer);
    signInReconcileTimers.current.clear();
  }, [encryptionKey]);
  useEffect(() => () => {
    for (const timer of signInReconcileTimers.current) clearTimeout(timer);
    signInReconcileTimers.current.clear();
  }, []);
  /** Deleting a persona: take its sign-in links off the Heartwood if it will, drop the records either way. Never throws, never blocks. */
  const releaseSignInLinksOfPersona = useCallback(async (persona: string) => {
    const key = encryptionKeyRef.current;
    if (!key) return;
    try {
      const links = (await readHeartwoodSignInLinks(key)).filter(l => l.persona === persona.toLowerCase());
      for (const rec of links) {
        let timer: ReturnType<typeof setTimeout> | undefined;
        try {
          await Promise.race([
            revokeSignInLinkOnDevice(rec),
            new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), 8_000); }),
          ]);
        } catch { /* best effort: the persona goes whether or not its links could be undone */ }
        finally { if (timer) clearTimeout(timer); }
      }
      if (links.length > 0) await changeSignInLinks(key, list => list.filter(l => !links.some(x => x.label === l.label)));
    } catch { /* never blocks the delete */ }
  }, [revokeSignInLinkOnDevice, changeSignInLinks]);

  // One-hold pairing (spec A1b, A8-A11): is this phone's pairing an owner
  // pairing, and in which style. Gated on the Heartwood listing the bundle
  // method, so older firmware sees no new request at all. Never on a
  // paired-child install. The real identity joins `act_as` only when it is
  // positively in use: activated, or a legacy sync rail is still free to sign
  // as it (an unknown state leaves it out; its first use then asks once).
  const legacyRailsMaySignAsRealName = privateVaultSupported
    && Object.values(privateVaultHealth.datasets).some(d => !d.canonical && d.state !== 'unusable' && d.state !== 'unavailable' && d.state !== 'waiting-legacy');
  const heartwoodOwner = useHeartwoodOwner({
    enabled: !!encryptionKey && preferences.signingMode === 'bunker' && !isPairedChild,
    bunker: bunkerBackend,
    router: bunkerRouter,
    connected: signerStatus === 'connected',
    operatorClient: heartwoodOperator.client,
    naturalPersonPubkey: identity?.naturalPerson.publicKey ?? '',
    personaPubkey: identity?.persona.publicKey ?? '',
    includeRealName: !!identity && (isNaturalPersonActive(identity) || legacyRailsMaySignAsRealName),
    storedStyle: preferences.heartwoodOwnerStyle,
    onStyleChange: setHeartwoodOwnerStyle,
  });

  // ── Straight to my Heartwood over the phone's own pairing (site links) ──
  // A full-access bundle in flight: no device create starts beside its card.
  heartwoodOwnerBusyRef.current = heartwoodOwner.busy;
  const signInLinkMethodsListed = !!bunkerRouter && supportsSiteLinks(bunkerRouter.capabilities.methods);
  const signInLinkOwnerPairing = heartwoodOwner.status ? heartwoodOwner.status.owner : null;
  /** The device route is up at all (methods listed, the pairing not definitely non-owner). */
  const signInLinkDeviceRouteUp = signInLinkMethodsListed && signInLinkOwnerPairing !== false;
  // The identities the primary's own master serves (`heartwood_list_identities`), read once per
  // router, at connect, never at approval time. Only the paired master is listed: an identity on
  // another master of the same Heartwood is not in it (see `signInLinkRoute`).
  const [primaryIdentityList, setPrimaryIdentityList] = useState<{ router: BunkerBackendRouter; pubkeys: ReadonlySet<string> | null } | null>(null);
  const primaryIdentityListWanted = !!encryptionKey && preferences.signingMode === 'bunker' && !isPairedChild
    && signerStatus === 'connected' && signInLinkDeviceRouteUp && signInLinkOwnerPairing === true;
  useEffect(() => {
    if (!primaryIdentityListWanted || !bunkerRouter || !bunkerBackend) return;
    if (primaryIdentityList?.router === bunkerRouter) return;
    let cancelled = false;
    const router = bunkerRouter;
    bunkerBackend.request('heartwood_list_identities', [], 20_000).then(
      raw => { if (!cancelled) setPrimaryIdentityList({ router, pubkeys: new Set(parseHeartwoodIdentities(raw).map(i => i.pubkey)) }); },
      () => { if (!cancelled) setPrimaryIdentityList({ router, pubkeys: null }); },
    );
    return () => { cancelled = true; };
  }, [primaryIdentityListWanted, bunkerRouter, bunkerBackend, primaryIdentityList]);
  const primaryIdentities = primaryIdentityList && primaryIdentityList.router === bunkerRouter ? primaryIdentityList.pubkeys : null;
  /** How a link would be made for this identity right now (decision 1). */
  const signInLinkRouteFor = useCallback((pubkey: string): SignInLinkRoute => {
    const pk = pubkey.toLowerCase();
    return signInLinkRoute({
      router: bunkerRouter ? 'ready' : routerProbeState === 'unsupported' ? 'generic' : 'pending',
      routerMethods: bunkerRouter?.capabilities.methods ?? null,
      ownerPairing: signInLinkOwnerPairing,
      primaryList: primaryIdentities === null ? 'unknown' : primaryIdentities.has(pk) ? 'listed' : 'not-listed',
      heartwoodKeyIdentity: !!identity?.extraPersonas?.some(ep => ep.heartwoodKey && ep.publicKey.toLowerCase() === pk),
      ownerStyle: heartwoodOwner.status?.owner ? heartwoodOwner.status.style : null,
      operatorClientCount: handoffClients.length,
    });
  }, [bunkerRouter, routerProbeState, signInLinkOwnerPairing, primaryIdentities, identity?.extraPersonas, heartwoodOwner.status, handoffClients.length]);
  signInLinkRouteRef.current = signInLinkRouteFor;
  identityNameRef.current = (pubkey: string) => {
    const pk = pubkey.toLowerCase();
    if (!identity) return '';
    if (identity.persona.publicKey.toLowerCase() === pk) return identity.persona.displayName;
    if (identity.naturalPerson.publicKey.toLowerCase() === pk) return identity.naturalPerson.displayName;
    if (identity.professionalPersona?.publicKey.toLowerCase() === pk) return identity.professionalPersona.displayName;
    return identity.extraPersonas?.find(ep => ep.publicKey.toLowerCase() === pk)?.displayName ?? '';
  };
  /** The eligibility of "Straight to my Heartwood" for this identity on this request. */
  const signInLinkEligibilityFor = useCallback((
    pubkey: string,
    selectionSource: 'guardian' | 'dependant' | undefined,
    selectionKeypairType: string | undefined,
    combinedPermission: boolean,
    request: { relay?: string; sessionPubkey?: string; callbackUrl?: string },
  ): SignInLinkEligibility => ({
    signingMode: preferences.signingMode,
    isPairedChild: preferences.signingMode === 'paired-child',
    childDirect,
    hasActiveDependant: !!activeDependant,
    selectionSource,
    importedPersona: isImportedGuardianPersona(identity, pubkey),
    route: signInLinkRouteFor(pubkey),
    combinedPermission,
    selectionKeypairType,
    requestCanCarryLink: signInRequestCanCarryLink(request),
  }), [preferences.signingMode, childDirect, activeDependant, identity, signInLinkRouteFor]);
  /** Whether "Straight to my Heartwood" can be offered, or honoured, for this identity on this request. */
  const signInLinkOfferedFor = useCallback((
    pubkey: string,
    selectionSource: 'guardian' | 'dependant' | undefined,
    selectionKeypairType: string | undefined,
    combinedPermission: boolean,
    request: { relay?: string; sessionPubkey?: string; callbackUrl?: string },
  ): boolean => signInLinkOffered(signInLinkEligibilityFor(pubkey, selectionSource, selectionKeypairType, combinedPermission, request)), [signInLinkEligibilityFor]);
  /** Why it is shown greyed out instead (never honoured), or null when it is offered or not shown at all. */
  const signInLinkUnavailableFor = useCallback((
    pubkey: string,
    selectionSource: 'guardian' | 'dependant' | undefined,
    selectionKeypairType: string | undefined,
    combinedPermission: boolean,
    request: { relay?: string; sessionPubkey?: string; callbackUrl?: string },
  ): SignInLinkUnavailableReason | null => signInLinkUnavailableReason(signInLinkEligibilityFor(pubkey, selectionSource, selectionKeypairType, combinedPermission, request)), [signInLinkEligibilityFor]);
  /** "Straight to my Heartwood" is the pre-selected sign-in choice wherever it is offered. */
  const signInLinkDefault = signInLinkByDefault(handoffClients.length, heartwoodOperator.status, signInLinkDeviceRouteUp);
  // A2: the first use of the real name asks once on the Heartwood, unless the
  // grant the device echoed already covers it (an `act_as` with natural-person).
  const realNameCardExpected = realNameFirstUseAsks({
    supported: heartwoodOwner.supported,
    storedActAs: preferences.heartwoodOwnerActAs,
    ownerOn: heartwoodOwner.status?.owner ?? null,
  });
  // A8: the offer to approve this phone again, dismissable for the session.
  const [ownerAgainDismissed, setOwnerAgainDismissed] = useState(false);
  // A lock ends the session's "Not now": a later unlock that finds the mark gone offers it again.
  useEffect(() => { if (!encryptionKey) setOwnerAgainDismissed(false); }, [encryptionKey]);
  const [pendingOwnerChoice, setPendingOwnerChoice] = useState<OwnerChoiceKind | null>(null);
  // A8: while a style is on file, backups wait for the router probe AND the
  // first owner-status answer. "Settled" is success or failure; the wait is
  // also capped (OWNER_HOLD_CAP_MS) so a Heartwood that never answers cannot
  // stop backups for the whole session.
  const ownerRouterSettled = bunkerRouter !== null || routerProbeState === 'unsupported';
  // "The mark is gone" is sticky for the unlock: a failed later status read must not
  // release the backups held for the owner's answer, nor hide the prompt offering it.
  const ownerStatusSticky = useStickyOwnerStatus(
    heartwoodOwner.status?.owner ?? null,
    !!encryptionKey && preferences.signingMode === 'bunker' && !isPairedChild && heartwoodOwner.everHadFullAccess,
  );
  const { lost: ownerLost, offer: ownerAgainOffer, holdBackups: ownerHoldBackupsAll, holdUntilAnswered: ownerHoldUntilAnswered } = ownerOfferState({
    // Unlocked only: preferences load without the key, so a locked app would
    // otherwise count as "holding" and run the cap on the PIN screen.
    bunkerMode: !!encryptionKey && preferences.signingMode === 'bunker' && !isPairedChild,
    routerSettled: ownerRouterSettled,
    supported: heartwoodOwner.supported,
    everHadFullAccess: heartwoodOwner.everHadFullAccess,
    statusOwner: ownerStatusSticky,
    awaitingFirstStatus: heartwoodOwner.awaitingFirstStatus,
    vaultNeedsApproval: privateVaultHealth.needsApproval === true,
    dismissed: ownerAgainDismissed,
  });
  // The 60 s cap bounds only the wait for the device. The A8 hold (mark gone, the
  // re-approve prompt not yet answered) waits for the owner and is never capped:
  // it ends when the hold works, or the prompt is declined or closed.
  const ownerHoldsBackups = useOwnerHoldCap(ownerHoldBackupsAll, signerStatus === 'connected', OWNER_HOLD_CAP_MS, ownerHoldUntilAnswered);
  // The owner declined the re-approve prompt (banner "Not now", or the choice screen's
  // "Not now" / "Close"): release the hold. A lost mark drops the style on file so
  // the offer does not come back on every start. A refused backup alone leaves it.
  const declineOwnerAgain = useCallback(() => {
    setOwnerAgainDismissed(true);
    if (ownerLost) void setHeartwoodOwnerStyle(undefined);
  }, [ownerLost, setHeartwoodOwnerStyle]);

  // C3 policy push: whenever dependants / grants change (or the client
  // comes up), debounce and push each changed family slot's compiled
  // policy to the device. `grantsForSync` is the live set incl. tombstones.
  const policyPush = usePolicyPush({
    client: heartwoodOperator.client,
    enabled: operatorEnabled,
    encryptionKey,
    signingMode: preferences.signingMode,
    dependants,
    grants: grantsForSync,
    childRules: isPairedChild ? [] : childRules,
    approvedOnceKinds: isPairedChild ? {} : approvedOnceKinds,
    // A31: the push compiles from reads taken inside the operator lock.
    getApprovedOnce: isPairedChild ? undefined : approvedOnceStore.get,
    loadChildRules: isPairedChild || !encryptionKey ? undefined : () => listAllChildRules(encryptionKey),
    // A full-access hold is a slot change on the device. A push whose list read
    // came before the press and whose update lands after it would write back a
    // methods list without the mark, so no push runs while the hold waits.
    // A device site-link create is waiting for its hold: a push now could close the card (decision 3).
    paused: heartwoodOwner.busy || siteLinkCreating,
  });


  // Approve from my phone, per app, for the owner's own pairings (Advanced
  // settings, inside the operator key card). The compiler's classification
  // decides what is "own": a pairing it compiles (the guardian's, a
  // dependant's) is never listed, so the policy push and this switch never
  // fight over a slot. Every read and write runs inside the operator lock.
  const awayApproval = useMemo<AwayApprovalListProps | undefined>(() => {
    if (isPairedChild) return undefined;
    const client = heartwoodOperator.client;
    const blocked = awayApprovalBlocked({
      asksInboxOn: escalationsEnabled,
      hasOperatorKey: !!heartwoodOperator.credential && !!client,
      canVerdict: heartwoodOperator.canVerdict,
    });
    const family = { dependants, guardianClientPubkey: policyPush.guardianClientPubkey };
    const load = async () => {
      if (!client) throw new Error('The operator channel is not running.');
      return ownAppSlots(await withOperatorLock(client, () => mgmtListClients(client)), family);
    };
    const set = async (slot: { slotIndex: number; secretFingerprint: string }, on: boolean) => {
      if (!client) throw new Error('The operator channel is not running.');
      const fresh = await withOperatorLock(client, () => setAwayApproval({
        listClients: () => mgmtListClients(client),
        updateEscalate: (target, value) => mgmtUpdateClientEscalate(client, target, value),
      }, slot, on));
      return ownAppSlots(fresh, family);
    };
    return { blocked, load, set };
  }, [isPairedChild, heartwoodOperator.client, heartwoodOperator.credential, heartwoodOperator.canVerdict, escalationsEnabled, dependants, policyPush.guardianClientPubkey]);

  // ── Known places: the card strip and the list column (col 3) ──────────────
  // A chip tap on the identity card names the place to open; the column expands
  // it on arrival and says so, which clears this. The nonce keeps a repeat tap
  // on the same chip a new event.
  const [knownPlaceFocus, setKnownPlaceFocus] = useState<{ id: string; nonce: number } | null>(null);
  const [placeIconVersion, setPlaceIconVersion] = useState(0); // bumped when an icon lands, so cards repaint
  const [heartwoodSlots, setHeartwoodSlots] = useState<DeviceClientSlot[] | null>(null);
  const familyForSlotsRef = useRef({ dependants, guardianClientPubkey: policyPush.guardianClientPubkey });
  familyForSlotsRef.current = { dependants, guardianClientPubkey: policyPush.guardianClientPubkey };

  // Apps paired straight to the Heartwood, read from the device through the
  // operator key. Nothing is stored; without a started operator client the
  // column points at Sapwood instead.
  const operatorForPlaces = isPairedChild ? null : heartwoodOperator.client;
  const refreshHeartwoodSlots = useCallback(async (): Promise<void> => {
    if (!operatorForPlaces) { setHeartwoodSlots(null); return; }
    try {
      const all = await withOperatorLock(operatorForPlaces, () => mgmtListClients(operatorForPlaces));
      setHeartwoodSlots(ownAppSlots(all, familyForSlotsRef.current));
    } catch { /* leave the last list; the next unlock tries again */ }
  }, [operatorForPlaces]);
  useEffect(() => {
    if (!operatorForPlaces || !encryptionKey) { setHeartwoodSlots(null); return; }
    void refreshHeartwoodSlots();
  }, [operatorForPlaces, encryptionKey, refreshHeartwoodSlots]);

  // App icons and names come from the phone's own package manager, native only,
  // for any place that names a package (an app sign-in as well as a NIP-55 app).
  useEffect(() => {
    if (!encryptionKey || !isNativeApp()) return;
    for (const place of knownPlaces.places) {
      const pkg = place.nativePackage;
      if (!pkg || placeAppCache.has(pkg) || placeIconPending.has(pkg)) continue;
      placeIconPending.add(pkg);
      void SignetNative.getAppIcon({ package: pkg })
        .then(r => { placeAppCache.set(pkg, { icon: r.iconPngBase64 ? `data:image/png;base64,${r.iconPngBase64}` : null, label: r.label || null }); })
        .catch(() => { placeAppCache.set(pkg, { icon: null, label: null }); })
        .finally(() => { placeIconPending.delete(pkg); setPlaceIconVersion(v => v + 1); });
    }
  }, [encryptionKey, knownPlaces.places]);

  const pinnedOrigins = useMemo(() => new Set(originPolicies.filter(p => p.pinned).map(p => p.origin)), [originPolicies]);
  /** Places to show: a pairing that was disconnected elsewhere is no longer a place, and a pin kept in the per-origin policy still counts. */
  const visibleKnownPlaces = useMemo(() => knownPlaces.places
    // An app handed to a Heartwood has no phone-side pairing; its record is the handoff.
    .filter(p => p.kind !== 'nip46' || connectedClientsLoading || connectedClients.some(c => `nc:${c.clientPubkey}` === p.placeKey)
      || heartwoodHandoffs.some(h => `nc:${h.clientPubkey}` === p.placeKey))
    .map(p => (p.kind === 'sign-in' && !p.pinned && p.origin && pinnedOrigins.has(p.origin) ? { ...p, pinned: true } : p)),
  [knownPlaces.places, connectedClients, connectedClientsLoading, pinnedOrigins, heartwoodHandoffs]);
  const knownPlacesFor = useCallback((pubkey: string) => (encryptionKey ? visibleKnownPlaces.filter(p => p.pubkey === pubkey) : []), [encryptionKey, visibleKnownPlaces]);
  // Settings rows land on column 3 of the active row. Position is App state, so no
  // arrow API is needed: set it, then show the home carousel.
  // What "Remove MySignet from this phone" costs, for the Settings confirm card.
  // Active grants come from the same registry rows `tombstoneGrantsFor` reads.
  const deviceWipeInventory = useMemo(() => buildDeviceWipeInventory({
    identity,
    dependants,
    signingMode: preferences.signingMode,
    hasOperatorKey: !!heartwoodOperator.credential,
    activeGrantCount: contactsGrantRows.filter((g) => !g.revokedAt).length,
    childDirect,
    hasBunkerRouter: !!bunkerRouter,
  }), [identity, dependants, preferences.signingMode, heartwoodOperator.credential, contactsGrantRows, childDirect, bunkerRouter]);
  const knownPlaceCountActive = carousel.activeIdentity.publicKey ? knownPlacesFor(carousel.activeIdentity.publicKey).length : 0;
  const openKnownPlaces = useCallback(() => {
    // Only owner and bot rows have a places column; from a dependant or the
    // add row, land on the first owner row (the ring always starts with one).
    const here = carousel.rows[carousel.row]?.type;
    const ownerRow = here && here !== 'dependant' && here !== 'add' && !here.startsWith('dependant-')
      ? carousel.row
      : Math.max(0, carousel.rows.findIndex(r => r.type === 'persona' || r.type === 'natural-person' || r.type === 'extra-persona' || r.type === 'bot'));
    carousel.commitPosition(ownerRow, 3);
    navigateTo('home');
  }, [carousel.commitPosition, carousel.row, carousel.rows, navigateTo]);
  const knownPlaceCtx = useCallback((place: KnownPlace): KnownPlaceCtx => {
    const app = place.nativePackage && isNativeApp() ? placeAppCache.get(place.nativePackage) : undefined;
    // A browser sign-in records the browser's package for the channel only; the
    // place is the site, so it keeps its own tile and name, not the browser's.
    const appLabel = place.channel === 'browser' ? undefined : app?.label ?? undefined;
    const appIcon = place.channel === 'browser' ? null : app?.icon ?? null;
    // What signs for the place's key now, not what was recorded when it was approved.
    const signedBy = place.kind === 'nip46' || place.kind === 'nip55'
      ? keyHomeFor(place.pubkey, { identity, signingMode: preferences.signingMode, routerPresent: !!bunkerRouter })
      : undefined;
    if (place.kind === 'nip46') {
      // Handed to a Heartwood: the device signs for it, so the phone's ask setting doesn't apply.
      if (heartwoodHandoffs.some(h => `nc:${h.clientPubkey}` === place.placeKey)) return { heartwoodHeld: true, signedBy: 'heartwood', appLabel, appIcon };
      // Until the paired clients have loaded, whether this one asks is unknown: say nothing.
      if (connectedClientsLoading) return { askToSign: undefined, loading: true, signedBy, appLabel, appIcon };
      const client = connectedClients.find(c => `nc:${c.clientPubkey}` === place.placeKey);
      return { askToSign: !!client?.askToSign, lastSeenAt: client?.lastSeenAt, signedBy, appLabel, appIcon };
    }
    // A site that signs straight on the Heartwood: the device answers it, not this phone.
    if (place.kind === 'sign-in' && place.origin) {
      const mine = heartwoodSignInLinks.filter(l => l.origin.toLowerCase() === place.origin!.toLowerCase() && l.persona === place.pubkey.toLowerCase());
      const signInLinkUncertain = uncertainSignInLinks(mine, { creating: siteLinkCreating }).length > 0;
      if (mine.some(l => isConfirmedSignInLink(l))) return { heartwoodSignIn: true, signInLinkRecords: true, signInLinkUncertain, signedBy: 'heartwood', appLabel, appIcon };
      // Only a pending record (a mint that never answered): not shown as held, but Forget can have to deal with it.
      if (mine.length > 0) return { signInLinkRecords: true, signInLinkUncertain, appLabel, appIcon };
    }
    if (place.kind === 'nip55') {
      const appGrants = place.nativePackage ? nip55.grants[place.nativePackage] : undefined;
      const grant = nip55GrantFor(appGrants, place.pubkey);
      return {
        nip55Grant: grant ? { allowAlways: grant.allowAlways, denyAlways: grant.denyAlways } : null,
        nip55OtherIdentity: !!appGrants?.length && !grant,
        signedBy,
        appLabel,
        appIcon,
      };
    }
    return { appLabel, appIcon };
    // placeIconVersion: an app label that has just landed must reach the rows.
  }, [connectedClients, connectedClientsLoading, nip55.grants, placeIconVersion, heartwoodHandoffs, heartwoodSignInLinks, siteLinkCreating, identity, preferences.signingMode, bunkerRouter]);
  const knownPlaceActions = useMemo<KnownPlaceActions>(() => {
    const clientOf = (place: KnownPlace) => place.placeKey.startsWith('nc:') ? place.placeKey.slice(3) : '';
    // Every delete is awaited; one that fails reaches the row's error line, none is left running.
    const forgetPlaceRows = async (place: KnownPlace) => {
      const origin = place.origin;
      const results = await Promise.allSettled([
        knownPlaces.forget(place.id),
        ...(origin ? [setOriginPinned(origin, false)] : []),
      ]);
      if (results.some(r => r.status === 'rejected')) throw new Error('Could not forget every record of this place.');
    };
    return {
      pin: async (id, pinned) => {
        const place = knownPlaces.places.find(p => p.id === id);
        await knownPlaces.setPinned(id, pinned);
        // The per-origin sign-in policy keeps its own pin; the two stay together.
        if (place?.kind === 'sign-in' && place.origin) await setOriginPinned(place.origin, pinned);
      },
      setAlias: (id, alias) => knownPlaces.setAlias(id, alias),
      setAuto: async (place, value) => {
        if (place.kind === 'nip46' && heartwoodHandoffsRef.current.some(h => `nc:${h.clientPubkey}` === place.placeKey)) {
          throw new Error('Your Heartwood signs for this app. To change that, disconnect it and pair it again.');
        }
        if (place.kind === 'nip46') {
          await updateConnectedClient(clientOf(place), { askToSign: value === 'ask' });
        } else if (place.kind === 'nip55' && place.nativePackage) {
          nip55.setAllowAlways(place.nativePackage, value === 'always', place.pubkey);
        }
      },
      open: async place => {
        if (!canOpenPlace(place, isNativeApp())) return;
        if (place.channel === 'phone-app' && place.nativePackage && isNativeApp()) {
          const r = await SignetNative.openApp({ package: place.nativePackage }).catch(() => ({ opened: false }));
          if (r.opened) return;
        }
        if (place.origin) window.open(place.origin, '_blank', 'noopener');
      },
      forget: async place => {
        // A site that signs on the Heartwood is taken off it first: forgetting the row alone would
        // leave a live slot with nothing in the app that can reach it. A failure stops here, row intact.
        if (place.kind === 'sign-in') await revokeSignInLinksOfPlace(place);
        await forgetPlaceRows(place);
      },
      dismissUncertainLink: async label => {
        // The owner has looked in Sapwood: this phone stops tracking the record (nothing on the Heartwood is touched).
        const key = encryptionKeyRef.current;
        if (!key) throw new Error('Unlock My Signet first.');
        await changeSignInLinks(key, list => list.filter(l => !(l.label === label && isUncertainSignInLink(l))));
      },
      forgetSignInLinksHere: async (place, forgetPlace) => {
        // Offered once a Forget or Disconnect on a sign-in row has failed to take its link off the
        // Heartwood (no operator key, no answer, wiped). The records go from this phone only; the
        // confirm says the link may still be on the Heartwood (Sapwood). A Forget takes the place too.
        const { key, links } = await signInLinksOfPlace(place);
        await changeSignInLinks(key, list => list.filter(l => !links.some(x => x.label === l.label)));
        if (forgetPlace) await forgetPlaceRows(place);
      },
      disconnect: async place => {
        // A site that signs on the Heartwood: take its slot off the device. The site stays a place
        // it signed in to; it just no longer signs on the Heartwood.
        if (place.kind === 'sign-in') { await revokeSignInLinksOfPlace(place); return; }
        // From the store: the in-memory list is empty until the unlock load lands.
        const held = place.kind === 'nip46'
          ? await heldHandoffsFor(clientOf(place), async () => encryptionKeyRef.current)
          : null;
        if (held && held.records.length > 0) {
          // An earlier phone pairing of this app goes first (inert while the hand-off stands),
          // so revoking the device slot can't wake it up again.
          await disconnectClient(clientOf(place));
          // Every record is tried; each one that goes is dropped. If any is
          // left, this throws and the row offers Forget on this phone.
          await revokeEveryHandoff(held.records, rec => revokeHeartwoodHandoff(rec, held.key ?? undefined));
        } else if (place.kind === 'nip46') await disconnectClient(clientOf(place));
        // Pubkey-scoped: a grant pinned to another identity is left alone.
        else if (place.kind === 'nip55' && place.nativePackage) nip55.forget(place.nativePackage, place.pubkey);
        await knownPlaces.forget(place.id);
      },
      forgetHandoffHere: async place => {
        // Offered once a Disconnect on the row has failed (the Heartwood can't
        // be managed from here, or won't answer, or no longer holds the master
        // the app was handed to). Every record the app still has goes, with its
        // row; the confirm says it may still sign on the Heartwood (Sapwood).
        const k = encryptionKeyRef.current;
        if (!k) throw new Error('Unlock My Signet first.');
        const held = await heldHandoffsFor(clientOf(place), async () => k);
        // An earlier phone pairing goes too, as Disconnect does, so it can't wake up.
        await disconnectClient(clientOf(place));
        const gone = (h: HeartwoodHandoffRecord) => held.records.some(r => sameHandoff(r, h));
        unsavedHandoffsRef.current = unsavedHandoffsRef.current.filter(h => !gone(h));
        showStoredHandoffs(await updateHeartwoodHandoffs(k, list => list.filter(h => !gone(h))));
        await knownPlaces.forget(place.id);
      },
      revokeOnHeartwood: async fingerprint => {
        const client = operatorForPlaces;
        const slot = heartwoodSlots?.find(s => s.secretFingerprint === fingerprint);
        if (!client || !slot) throw new Error('The Heartwood app is no longer listed.');
        await withOperatorLock(client, () => mgmtRevokeClient(client, { slotIndex: slot.slotIndex, secretFingerprint: slot.secretFingerprint }));
        await refreshHeartwoodSlots();
        // A sign-in place whose slot was just revoked here loses its record and its Heartwood facts.
        await reconcileSignInLinksNow();
      },
    };
  }, [reconcileSignInLinksNow, knownPlaces, setOriginPinned, nip55, disconnectClient, operatorForPlaces, heartwoodSlots, refreshHeartwoodSlots, revokeHeartwoodHandoff, revokeSignInLinksOfPlace, signInLinksOfPlace, changeSignInLinks, heldHandoffsFor, showStoredHandoffs]);
  const knownPlacesColumn = (row: CarouselRow, resolved: ResolvedIdentity): React.ReactNode => {
    // Child mode: a row that is not the child's gets nothing, and the child's own rows are read only (Open).
    const rowScope = childModeRowScope(row, carousel.childMode, signInChildDependant?.id ?? null);
    if (rowScope === 'foreign') return null;
    const inChildMode = rowScope === 'child';
    if (resolved.isDependant) return <KnownPlacesDependantCard key={resolved.publicKey || resolved.displayName} name={resolved.displayName} />;
    if (!resolved.publicKey) return null;
    const names = new Map(carousel.rows.filter(r => r.type !== 'add').map(r => { const x = resolveActiveIdentity(r); return [x.publicKey.toLowerCase(), x.displayName] as const; }));
    const identityType: KnownPlaceIdentityType = row.type === 'natural-person' ? 'natural-person' : row.type === 'extra-persona' ? 'extra' : row.type === 'bot' ? 'bot' : 'persona';
    const places = knownPlacesFor(resolved.publicKey);
    // Unconfirmed device links for a site this identity has no place row for (a site with a row says so inside it).
    const uncertainLinks = uncertainSignInLinks(heartwoodSignInLinks, { creating: siteLinkCreating })
      .filter(l => l.persona === resolved.publicKey.toLowerCase()
        && !places.some(p => p.kind === 'sign-in' && !!p.origin && p.origin.toLowerCase() === l.origin.toLowerCase()))
      .map(l => ({ label: l.label, origin: l.origin }));
    return (
      <KnownPlacesCard
        key={resolved.publicKey}
        identityName={resolved.displayName}
        identityType={identityType}
        places={places}
        locked={!encryptionKey}
        onUnlock={() => { void requestAuth({ purpose: 'unlock-app' }); }}
        // Only the card that owns the place takes the hand-off; a neighbouring row must not swallow it.
        focusId={knownPlaceFocus && places.some(p => p.id === knownPlaceFocus.id) ? knownPlaceFocus.id : null}
        onFocusConsumed={() => setKnownPlaceFocus(null)}
        ctxFor={knownPlaceCtx}
        heartwoodClients={heartwoodSlots ? heartwoodEntriesFor(heartwoodSlots, resolved.publicKey, pk => names.get(pk)) : null}
        hideHeartwood={isPairedChild}
        canRevokeOnHeartwood={canRevokeClient(heartwoodOperator.status) !== false}
        readOnly={inChildMode}
        uncertainLinks={isPairedChild ? [] : uncertainLinks}
        actions={inChildMode ? readOnlyPlaceActions(knownPlaceActions) : knownPlaceActions}
      />
    );
  };

  // The child-direct ready check, once for every direct dependant (not tied
  // to any screen): reads the Heartwood, sends this phone's own natural-person
  // probe after a pairing, keeps an owed press across a lock or a restart, and
  // hands the child its reading through the rules payload (`approved`).
  const guardianReady = useGuardianReadyChecks({
    enabled: !!encryptionKey && !isPairedChild,
    dependants,
    operator: heartwoodOperator.client,
    guardianClientPubkey: policyPush.guardianClientPubkey,
    guardianNpPubkey: identity?.naturalPerson.publicKey ?? '',
    npBackend: npBunkerBackend,
    encryptionKey,
    operatorPending: heartwoodOperator.loading,
  });

  // Guardian → child rules rail for every dependant whose own phone is
  // paired straight to the Heartwood (spec §5.2), on the rail relay.
  useChildRulesPublisher({
    enabled: !!encryptionKey && !isPairedChild && approvedOnceKinds !== null && guardianReady.loaded,
    dependants,
    childRules,
    approvedOnceKinds: approvedOnceKinds ?? undefined,
    approvedByDep: guardianReady.approvedByDep,
    approvedAtByDep: guardianReady.approvedAtByDep,
    relayUrl: preferences.relayUrl ?? DEFAULT_RELAY_URL,
  });

  // Spec §7 guardian half: widen one child phone's Heartwood ceiling now,
  // before a verdict is sent. A31/A32: under the operator lock, compiled from
  // fresh reads (the rule an "Always" just wrote is not in React state yet);
  // a failure removes only the approved-once entry this call added.
  const pushChildCeiling = useCallback(async (depId: string, extraOnce?: OnceEntry | OnceEntry[]): Promise<'ok' | 'failed'> => {
    const c = heartwoodOperator.client;
    const key = encryptionKey;
    if (!c || !c.isOpen || !key) return 'failed';
    return pushChildCeilingLocked({
      lockKey: c,
      io: { listClients: () => mgmtListClients(c), updateClientPolicy: (slot, policy) => mgmtUpdateClientPolicy(c, slot, policy) },
      depId,
      extraOnce,
      store: approvedOnceStore,
      read: async () => ({
        dependants: await loadFreshDependants(key),
        grants: grantsForSync ?? [],
        guardianClientPubkey: policyPush.guardianClientPubkey,
        childRules: await listAllChildRules(key),
        nowSeconds: Math.floor(Date.now() / 1000),
      }),
    });
  }, [heartwoodOperator.client, encryptionKey, approvedOnceStore, loadFreshDependants, grantsForSync, policyPush.guardianClientPubkey]);
  // A34: a `once` whose verdict never reached the child gives its entries back (A32 path).
  const dropChildOnce = useCallback(async (depId: string, entry: OnceEntry | OnceEntry[]) => {
    const cur = approvedOnceRef.current;
    if (cur) await writeApprovedOnce(onceEntries(entry).reduce((m, e) => removeOnceEntry(m, depId, e), cur));
  }, [writeApprovedOnce]);

  // Native: a child's fresh request raises the same "needs an approval"
  // notification as a phone-served one, in its own id range.
  const notifiedChildAsksRef = useRef<Map<string, number>>(new Map());
  const childAskRelays = useMemo(() => [preferences.relayUrl ?? DEFAULT_RELAY_URL], [preferences.relayUrl]);
  const childAsks = useChildAsks({
    dependants: isPairedChild ? [] : dependants,
    relays: childAskRelays,
    encryptionKey: isPairedChild ? null : encryptionKey,
    approvedOnceKinds: approvedOnceKinds ?? undefined,
    pushCeiling: pushChildCeiling,
    dropOnce: dropChildOnce,
    onRulesChanged: () => { void reloadChildRules(); },
    onNewAsk: (p: PendingChildAsk) => {
      if (!isNativeApp() || isAppInForeground()) return;
      const id = 0x40000000 + (parseInt(p.ask.id.slice(0, 7), 16) % 0x10000000);
      notifiedChildAsksRef.current.set(p.ask.id, id);
      const text = notificationForChildMode(childModeNowRef.current, { title: CHILD_ASK_COPY.notificationTitle(p.dependantName), body: p.ask.targetLabel });
      void LocalNotifications.schedule({
        notifications: [{
          id,
          channelId: 'signet-requests',
          title: text.title,
          body: text.body,
          smallIcon: 'ic_stat_signet',
          // Shown now, not scheduled: without this the plugin opens Android's
          // "Alarms & reminders" settings over whatever app is in front.
          isExactNotification: false,
        }],
      }).catch(() => { /* permission denied / not granted yet — non-fatal */ });
    },
  });
  useEffect(() => {
    if (!isNativeApp()) return;
    const tracked = notifiedChildAsksRef.current;
    if (tracked.size === 0) return;
    const live = new Set(childAsks.asks.map(a => a.ask.id));
    const toCancel: number[] = [];
    tracked.forEach((nid, askId) => { if (!live.has(askId)) { toCancel.push(nid); tracked.delete(askId); } });
    if (toCancel.length > 0) {
      void LocalNotifications.cancel({ notifications: toCancel.map((id) => ({ id })) }).catch(() => { /* already dismissed */ });
    }
  }, [childAsks.asks]);
  // Entering child mode takes back the request notifications already delivered (they
  // were posted with names and app text, before the generic line applied).
  useOnChildModeEntered(childModeNow, () => {
    if (!isNativeApp()) return;
    const ids = takeDeliveredRequestNotificationIds(notifiedApprovalHandlesRef.current, notifiedChildAsksRef.current);
    if (ids.length > 0) void LocalNotifications.cancel({ notifications: ids.map(id => ({ id })) }).catch(() => { /* already dismissed */ });
    // "Family asks" notices carry deterministic ids tracked nowhere, and a process that was
    // killed since posting them has no tracker at all: ask the shade what it holds.
    void LocalNotifications.getDeliveredNotifications().then(({ notifications }) => {
      const escalationIds = deliveredEscalationNotificationIds(notifications);
      if (escalationIds.length > 0) return LocalNotifications.cancel({ notifications: escalationIds.map(id => ({ id })) });
    }).catch(() => { /* already dismissed, or the shade cannot be read */ });
  });
  // A37: asks the guardian put off with "Later" leave the sheet (they stay in
  // the Bunker panel until they expire); a new ask raises the sheet again.
  const [laterChildAskIds, setLaterChildAskIds] = useState<ReadonlySet<string>>(() => new Set());
  const sheetChildAsks = useMemo(() => childAsks.asks.filter(a => !laterChildAskIds.has(a.ask.id)), [childAsks.asks, laterChildAskIds]);
  const putOffChildAsks = useCallback((ids: string[]) => {
    setLaterChildAskIds(prev => {
      const live = new Set(childAsks.asks.map(a => a.ask.id));
      const next = new Set([...prev].filter(id => live.has(id)));
      for (const id of ids) next.add(id);
      return next;
    });
  }, [childAsks.asks]);
  const childAskAlwaysAvailable = useCallback((depId: string) =>
    dependants.find(d => d.id.toLowerCase() === depId.toLowerCase())?.autonomyStage !== 'full-control', [dependants]);

  const childAskStandingAvailable = useCallback((depId: string) =>
    dependants.find(d => d.id.toLowerCase() === depId.toLowerCase())?.autonomyStage === 'full-autonomy', [dependants]);

  // C4 verdict leg — `resolve_approval` for a parked "Family asks" row.
  // Single stale-challenge retry lives in `submitVerdict`. Requires the
  // notice to carry a park id (petitions don't — the panel never offers
  // Approve/Deny on those).
  const handleEscalationVerdict = useCallback(async (notice: EscalationNotice, action: PanelVerdictAction) => {
    const c = heartwoodOperator.client;
    if (!c) throw new Error('Operator key not loaded — Settings → Advanced → Heartwood operator key');
    if (!notice.parkId) throw new Error('This ask carries no park id — nothing to resolve');
    return submitVerdict({ resolveApproval: (p) => mgmtResolveApproval(c, p) }, notice.parkId, action);
  }, [heartwoodOperator.client]);
  const verdictAvailability = resolveVerdictAvailability(!!heartwoodOperator.credential, heartwoodOperator.status);
  const forgetHeartwoodOperator = heartwoodOperator.forget;

  // A Sapwood handoff link scanned from the carousel lands here and is
  // handed to the Advanced-settings import card pre-filled.
  const [pendingOperatorImportText, setPendingOperatorImportText] = useState<string | null>(null);

  // Live values for the DEV bench helpers below (the harness effect has [] deps).
  const benchRef = useRef({ setRelayUrl, encryptionKey, dependants, updateAutonomyStage, updateAuditVisibility, updatePetitionOnDeny, reloadDependants, mutateDependantRecord });
  benchRef.current = { setRelayUrl, encryptionKey, dependants, updateAutonomyStage, updateAuditVisibility, updatePetitionOnDeny, reloadDependants, mutateDependantRecord };
  // The harness effect has [] deps, so the grant-set bump is read through a
  // ref too rather than captured from the first render's closure.
  const bumpContactsGrantSetRef = useRef(bumpContactsGrantSet);
  bumpContactsGrantSetRef.current = bumpContactsGrantSet;
  // Test harness — DEV only, tree-shaken in production builds
  useEffect(() => {
    if (!(import.meta as any).env?.DEV) return;
    (window as any).__TEST__ = {
      // A jump to `page` that replaces the current history entry (current
      // scope, no parameter), so the entry on screen always describes it.
      setPage: (p: Page) => navigateReplace(p),
      setSelectedCredential,
      setPendingConnectRequest,
      setPendingVerifyRequest,
      setPendingAuthRequest,
      // D6 e2e seam: inject a scanned/opened contact invite without a real
      // camera or link click. Same state the QR scanner and the `#contact-
      // invite=` link both feed — takes the JSON-stringified ContactInvite.
      setPendingContactInvite,
      setRelayUrl: (url: string) => benchRef.current.setRelayUrl(url),
      getRelayUrl: () => getRelayServiceUrl(),
      setInactivityTimeout: (ms: number) => { inactivityTimeoutRef.current = ms; },
      // Deterministically lock the app, as the inactivity / visibility-hidden
      // grace timers do at runtime. Lets e2e exercise an auto-lock landing on an
      // approval screen without waiting out the 30s grace.
      lock: (showPrompt = true) => {
        setEncryptionKey(null);
        setAuthPromptContext(undefined);
        setShowAuthPrompt(showPrompt);
      },
      isLocked: () => encryptionKeyRef.current === null,
      // True once the unlocked identity's key material is decrypted. Unlocking
      // sets the key first and decrypts the stored record afterwards, so for a
      // moment the public (still-encrypted) record is what the pages hold.
      isIdentityDecrypted: () => encryptionKeyRef.current !== null && identityRef.current?.encrypted === false,
      getActivePubkey: () => identityRef.current ? getActivePubkey(identityRef.current) : null,
      getSignerStatus: () => signerStatusRef.current,
      getContactInviteProgress: async () => {
        const key = benchRef.current.encryptionKey;
        if (!key) return null;
        const { loadContactInviteVault } = await import('./lib/contact-invite-store');
        const state = await loadContactInviteVault('owner', key);
        return {
          invites: state.invites.map(i => ({ id: i.id, enabled: i.enabled, expiresAt: i.invite.expiresAt })),
          arrivals: state.arrivals.map(a => ({ id: a.id, channel: a.channel, dismissedAt: a.dismissedAt, opened: !!a.request })),
          exchanges: state.exchanges.map(e => ({ phase: e.phase, role: e.role, handshake: e.handshake })),
          outbox: state.outbox.map(o => ({ type: o.messageType, acknowledgedAt: o.acknowledgedAt })),
        };
      },
      addCredential: (cred: Parameters<typeof addCredentialRef.current>[0]) => addCredentialRef.current(cred),
      /**
       * Seed one identity document through the encrypted writer the app uses
       * (`saveDocument`). Documents are encrypted at rest under the unlock key,
       * so a raw IndexedDB `put` of plaintext fields can no longer be read back;
       * only the live unlock key can write a row the My Documents page opens.
       * `ownerPubkey` defaults to the real identity's pubkey, which is what the
       * page lists. The page's list only reloads on the next unlock, so reload
       * and unlock before opening it.
       */
      seedIdentityDocument: async (doc: Partial<IdentityDocument> & Pick<IdentityDocument, 'id' | 'country' | 'documentType' | 'fullName' | 'dateOfBirth' | 'documentNumber'>) => {
        const key = benchRef.current.encryptionKey;
        const owner = identityRef.current?.naturalPerson.publicKey;
        if (!key || !owner) throw new Error('locked');
        const { saveDocument } = await import('./lib/db');
        const now = Date.now();
        await saveDocument({ ownerPubkey: owner, createdAt: now, updatedAt: now, ...doc }, key);
      },
      injectGetVerifiedSaved: (eventJsons: string[]) => getVerifiedSavedInjectorRef.current?.(eventJsons),
      // Hardware-bench helpers — go through the real setters so the change
      // republishes on the dependants sync rail (a raw IDB write is
      // reverted by the remote-wins merge on the next unlock).
      // (Read live values through the ref — this effect has [] deps.)
      setDependantStage: (pubkey: string, stage: import('./types').AutonomyStage) => benchRef.current.updateAutonomyStage(pubkey, stage),
      setDependantVisibility: (pubkey: string, v: 'default' | 'force-visible' | 'force-hidden') => benchRef.current.updateAuditVisibility(pubkey, v),
      setDependantPetition: (pubkey: string, on: boolean) => benchRef.current.updatePetitionOnDeny(pubkey, on),
      /**
       * Seed one contacts-v2 grant row, for the connected-apps e2e.
       *
       * The real approval path cannot be driven headlessly: the pairing ack
       * is a hard gate (Task 22 ruling), so without a reachable rendezvous
       * relay every approval fails by design. Writing the row through the
       * SAME encrypted writer the approval handler uses — and bumping the
       * same version — exercises everything downstream of the ack, which is
       * the half the list actually renders.
       */
      seedContactsGrantV2: async (over: Partial<AppGrantV2> & { grantId: string; appName: string }) => {
        const key = benchRef.current.encryptionKey;
        if (!key) throw new Error('locked');
        const rail = newRailKeypair();
        await saveContactGrantV2({
          directoryId: 'owner',
          appPubkey: 'a'.repeat(64),
          createdAt: Math.floor(Date.now() / 1000),
          updatedAt: Date.now(),
          capabilities: ['signet.contacts.read:directory'],
          railPubkey: rail.publicKey,
          railPrivateKey: rail.privateKey,
          relay: DEFAULT_RELAY_URL,
          maxStalenessSeconds: 21600,
          appLabels: {},
          seenOperationIds: [],
          ...over,
        }, key);
        bumpContactsGrantSetRef.current();
      },
      setDependantDefaultSchedule: async (pubkey: string, schedule: import('./types').GrantSchedule | undefined) => {
        const { encryptionKey: key, mutateDependantRecord: mutateDep, reloadDependants: reload } = benchRef.current;
        if (!key) throw new Error('locked');
        await mutateDep(pubkey, key, dep => {
          if (!dep) throw new Error('no such dependant');
          const next = { ...dep };
          if (schedule) next.defaultSchedule = schedule; else delete next.defaultSchedule;
          return next;
        });
        await reload();
      },
    };
    return () => { delete (window as any).__TEST__; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Create backends when identity is decrypted, destroy on lock
  const backendsIdentityId = useRef<string | null>(null);
  useEffect(() => {
    if (!identity || !encryptionKey) {
      // A pending (not-yet-finalized) migration connection must never
      // survive a lock — it holds a live bunker secret + socket that
      // nothing else will ever tear down once the wizard's own state is
      // gone. Best-effort: the secret delete is fire-and-forget here (no
      // caller left to await/report it), mirroring handleMigrationAbort.
      if (migrationRef.current) {
        const pending = migrationRef.current;
        migrationRef.current = null;
        void deleteBunkerSecret();
        pending.backend.destroy();
      }
      if (backends) {
        backends.naturalPerson.destroy();
        backends.persona.destroy();
        setBackends(null);
        backendsIdentityId.current = null;
      }
      // Read via functional update — bunkerRouter isn't in this effect's
      // deps array, so a closure read here could be stale. Bump the
      // generation so any in-flight create() from before lock discards its
      // result instead of reviving a router post-lock.
      bunkerRouterGenRef.current++;
      setBunkerRouter((prev) => {
        prev?.destroy();
        return null;
      });
      setRouterProbeState(null);
      // A lock ends every signer attempt: a reconnect still in flight must not
      // set a status afterwards, and the status itself is always cleared, so
      // the next unlock never sees a stale value.
      signerAttemptGenRef.current++;
      setSignerStatus(null);
      repairCandidateRef.current?.destroy();
      repairCandidateRef.current = null;
      if (bunkerBackend) {
        bunkerBackend.destroy();
        setBunkerBackend(null);
        backendsIdentityId.current = null;
      }
      // A failed sign-in answer waiting to be retried holds the response, and with it a Straight link
      // (a bearer secret): it does not outlive the lock. Any other failed delivery is left as it was.
      setRelayAuthAckState(ackStateAfterLock);
      // Drop the memoised sync-cache AES keys (family-bunker §11.1.10). The
      // encrypted rows stay in IDB — only the derived key is forgotten, so a
      // locked device can't read the cached sync plaintexts.
      forgetSyncCacheKeys();
      forgetContactOperationsCache();
      forgetContactInviteVaultCache();
      // The vault keys derived from the unlock key this session.
      forgetDerivedKeys();
      // A52: and the decrypted child-rule memo.
      forgetChildRuleCache();
      // Contact pictures: the derived key and the decrypted thumbnails.
      forgetContactPictureKeys();
      forgetContactPictureCache();
      // The Heartwood operator client (kind-24134) is stopped by
      // useHeartwoodOperator's own effect on the same encryptionKey flip.
      if (nip07Backend) {
        nip07Backend.destroy();
        setNip07Backend(null);
        backendsIdentityId.current = null;
      }
      if (extraBackend) {
        extraBackend.destroy();
        setExtraBackend(null);
      }
      // Clear Pro persona state on lock
      setProBackend(null);
      setProPersonaPubkey(null);
      return;
    }

    // Composite target ID includes dependant context so backends switch when
    // the guardian selects a different dependant (or switches back).
    // Include encrypted flag so the dedup guard doesn't match across
    // encrypted (public-only) and decrypted (full key material) states.
    // A re-pair (pairedChildBumpCounter) is a new target too — bug 5.
    const targetId = backendsTargetId({
      identityId: identity.id,
      identityEncrypted: !!identity.encrypted,
      activeDependant: activeDependant ?? null,
      pairingGeneration: pairedChildBumpCounter,
    });

    // Already created for this target
    if (backendsIdentityId.current === targetId) return;

    // Dependant mode — create backends from the dependant's own keys,
    // bypassing bunker/NIP-07 (those only know the guardian's key). Local
    // key first; when a slot has no local private key (future §11.1.2
    // key-stripping), fall back to routing the same pubkey over the
    // Heartwood pairing via bunkerRouter (family-bunker §11.1.3). Routes are
    // shared/cached RoutedBunkerSigningBackend instances from
    // BunkerBackendRouter — this effect's own teardown (below, and the
    // lock-teardown block above) destroys whatever it's handed, but
    // backendFor() self-heals a destroyed cached route on the next lookup
    // (src/lib/bunker-router.ts), so destroying a routed dep backend here is
    // harmless for the router's other consumers.
    //
    // Always returns once inside this block (success or not) — an
    // activeDependant with decrypted data must never fall through to the
    // guardian-mode branches below, which would build backends from the
    // *guardian's* identity/prefs.
    if (activeDependant && !activeDependant.encrypted) {
      const depBackendFor = (privKey: string | undefined, pubKey: string | undefined): DecryptingSigningBackend | null =>
        privKey ? new LocalSigningBackend(privKey) : (bunkerRouter?.backendFor(pubKey) ?? null);

      const np = depBackendFor(activeDependant.naturalPerson.privateKey, activeDependant.naturalPerson.publicKey);
      // Preserve legacy behaviour: when the persona slot has no local key of
      // its own, prefer routing the persona's own pubkey; only if that also
      // fails do we fall back to the legacy "reuse NP's private key" path.
      // Invariant: the legacy NP fallback is local-key only — never satisfy
      // the persona slot with a routed NP backend (identity conflation: the
      // persona pubkey is this app's privacy correlator, so a persona-context
      // sign must never silently go out under the NP's on-device identity
      // just because that's what the router happened to resolve for NP).
      const persona = activeDependant.persona.privateKey
        ? new LocalSigningBackend(activeDependant.persona.privateKey)
        : (depBackendFor(undefined, activeDependant.persona.publicKey)
            // The legacy NP fallback only applies to a dependant whose real
            // identity is ACTIVE. Borrowing a dormant NP key here would make a
            // persona-context act sign under a real-name slot the guardian has
            // never activated (spec §7.6).
            ?? (activeDependant.naturalPerson.privateKey
                && isDependantNaturalPersonActive(activeDependant)
                ? new LocalSigningBackend(activeDependant.naturalPerson.privateKey)
                : null));

      if (np && persona) {
        if (backends) {
          backends.naturalPerson.destroy();
          backends.persona.destroy();
        }
        if (extraBackend) {
          extraBackend.destroy();
          setExtraBackend(null);
        }
        setBackends({ naturalPerson: np, persona });

        // If the active keypair is an extra persona, create its backend
        const pk = activeDependant.primaryKeypair;
        if (pk !== 'natural-person' && pk !== 'persona') {
          const ep = (activeDependant.extraPersonas ?? []).find(e => e.publicKey === pk);
          if (ep) {
            const extra = depBackendFor(ep.privateKey, ep.publicKey);
            if (extra) setExtraBackend(extra);
          }
        }
        backendsIdentityId.current = targetId;
      }
      // If np/persona couldn't be resolved (no local key and no router yet
      // — e.g. a Heartwood connect is still in flight), leave
      // backendsIdentityId unset so a later re-run (bunkerRouter is in this
      // effect's deps, see below) retries once the router resolves.
      return;
    }

    // Guardian re-entry after dependant mode (regression guard — misroute
    // this prevents): every branch below either rebuilds `backends`
    // unconditionally OR can early-return without touching it (bunker mode's
    // `buildLocalBackends()` returns null once local key material has been
    // stripped after a Heartwood connect; nip07 mode never touches `backends`
    // at all). Left alone, the dependant's `backends` from the block above
    // would stay live under `bunkerBackend && !activeDependant`, letting a
    // GUARDIAN persona/extra act resolve to the DEPENDANT's persona key via
    // the `backends?.persona` fallbacks in `rawActiveBackend` and the
    // approval handlers (and via `bunkerRoutes`'s `personaBackend`). Clear
    // synchronously, before any branch below (including the async
    // preferences read) runs, so there is no window where stale dependant
    // backends are live under a guardian target. Destroying is safe even for
    // routed (RoutedBunkerSigningBackend) instances — `backendFor()`
    // self-heals a destroyed cached route on the next lookup (see the
    // dependant-mode comment above).
    if (backendsIdentityId.current?.startsWith('dep:')) {
      if (backends) {
        backends.naturalPerson.destroy();
        backends.persona.destroy();
        setBackends(null);
      }
      if (extraBackend) {
        extraBackend.destroy();
        setExtraBackend(null);
      }
    }

    // Read preferences from IndexedDB directly — React state may lag behind
    // direct DB writes during onboarding (handleConnectHeartwood writes to
    // IndexedDB but doesn't update the usePreferences hook state). M1: pass
    // encryptionKey (guaranteed non-null by the guard above) so bunkerUri
    // decrypts to a usable URI rather than staying ciphertext.
    // Claim the signer attempt BEFORE the first await: a lock (which bumps
    // the generation) during the ~1 s preferences decrypt must supersede this
    // continuation, so it never builds a backend or sets a status while locked.
    const attemptGen = ++signerAttemptGenRef.current;
    void getPreferences(encryptionKey).then(prefs => {
      if (attemptGen !== signerAttemptGenRef.current) return;
      // Guard again after async — identity or key may have changed
      if (backendsIdentityId.current === targetId) return;

      /** Create local backends from the best available key material */
      function buildLocalBackends() {
        if (!identity) return null;
        if (!identity.encrypted) {
          const mnemonic = identity.mnemonic && validateMnemonic(identity.mnemonic)
            ? identity.mnemonic
            : undefined;
          const stored = createLocalBackendsFromKeyMaterial({
            naturalPersonPrivateKey: identity.naturalPerson.privateKey,
            personaPrivateKey: identity.persona.privateKey,
            professionalPrivateKey: identity.professionalPersona?.privateKey,
            mnemonicForProfessional: mnemonic,
          });
          if (stored) return stored;
          if (mnemonic) return createLocalBackends(mnemonic);
        }
        return null;
      }

      /** Sync Pro persona pubkey + backend from local backends (§4.5.10) */
      function applyProPersonaState(local: ReturnType<typeof buildLocalBackends>) {
        if (!local) return;
        if ('professional' in local && local.professional) {
          setProBackend(local.professional);
          // Populate pubkey from stored professionalPersona if available; otherwise
          // derive from the backend (activePublicKeyHex was set in LocalSigningBackend).
          setProPersonaPubkey(
            identity?.professionalPersona?.publicKey ?? local.professional.activePublicKeyHex
          );
        }
      }

      if (prefs.signingMode === 'bunker' && prefs.bunkerUri) {
        backendsIdentityId.current = targetId;

        // Always create local backends as fallback — needed for persona switching
        // and dependant signing when bunker is unavailable
        const local = buildLocalBackends();
        if (local) { setBackends(local); applyProPersonaState(local); }

        // Skip reconnect if already connected (e.g. after initial onboarding)
        if (bunkerBackend && bunkerBackend.activePublicKeyHex) {
          setSignerStatus('connected');
          return;
        }

        // Bunker mode: reconnect in background
        setSignerStatus('connecting');
        const attemptIsCurrent = () => signerAttemptGenRef.current === attemptGen;
        loadBunkerSecret(encryptionKey).then(clientSecret => {
          if (!attemptIsCurrent()) return;
          if (!clientSecret || !prefs.bunkerUri) {
            setSignerStatus(null);
            return;
          }
          const bunker = new BunkerSigningBackend(clientSecret);
          setBunkerBackend(bunker);
          // resendConnect: re-authorise this client into the Heartwood slot's
          // allowed-pubkey set on every reopen (see BunkerSigningBackend.reconnect).
          bunker.reconnect(prefs.bunkerUri, 30_000, undefined, true)
            .then(() => {
              if (!attemptIsCurrent()) return;
              setSignerStatus('connected');
              // Probe for Heartwood per-slot routing (auto-approved; generic
              // bunkers fail the probe and stay NP-only). Capture the
              // generation before the async probe so a stale/out-of-order
              // resolution (superseded by a newer create or a lock) can
              // discard its result instead of reviving a superseded router.
              startRouterProbe(bunker, clientSecret);
            })
            .catch((err: unknown) => {
              if (!attemptIsCurrent()) return;
              setSignerRefusalRaw(signerRefusalReason(err));
              setSignerStatus('unavailable');
            });
        }).catch(() => { if (attemptIsCurrent()) setSignerStatus(null); });
        return;
      }

      if (prefs.signingMode === 'paired-child') {
        // Paired-child install: signing goes to the guardian's phone bunker.
        // Credentials live in the PairedChildRecord, not the
        // bunkerSecret + prefs.bunkerUri pair used for Heartwood mode.
        backendsIdentityId.current = targetId;
        // No local backends — there's no signing material on this device.

        if (bunkerBackend && bunkerBackend.activePublicKeyHex) {
          setSignerStatus('connected');
          return;
        }

        setSignerStatus('connecting');
        // In paired-child mode `identity.id` IS the dependant pubkey — it was
        // written at pair time from `parsed.dependantPubkey`. After multi-pairing support, it's
        // also the row key of this device's PairedChildRecord, so the same
        // identifier lets us load the right pairing when multiple exist.
        loadPairedChild(identity.id, encryptionKey).then(async record => {
          if (!record) {
            setSignerStatus(null);
            return;
          }
          // Direct mode pins the bound PERSONA, legacy the dependant pubkey.
          const expectedSigner = pairedChildSignerPubkey(record);
          if (!expectedSigner) { setSignerStatus('unavailable'); return; }
          const bunker = new BunkerSigningBackend(record.clientKeypair.privateKey);
          setBunkerBackend(bunker);
          try {
            if (!record.hasPaired) {
              // First unlock after onboarding: send `connect` with the
              // secret baked into the bunker URI. On success the server
              // (guardian phone) binds our client pubkey and clears the
              // secret, after which only this device can reach the route.
              await bunker.connect(record.bunkerUri, 30_000);
              // Signer's activePublicKeyHex is set by connect. Verify
              // against the dependant pubkey from the pairing URI —
              // defence against a MITM relay subbing a different identity.
              if (bunker.activePublicKeyHex.toLowerCase() !== expectedSigner.toLowerCase()) {
                bunker.destroy();
                setSignerStatus('unavailable');
                return;
              }
              await markPairedChildConnected(identity.id, encryptionKey).catch(() => {
                // Best-effort — if this fails we retry `connect` on next
                // unlock, which is safe (server rebinds same client pubkey).
              });
              setSignerStatus('connected');
            } else {
              // Subsequent unlocks — client pubkey already bound server-
              // side, `reconnect` skips the handshake and only fetches
              // the dependant pubkey for local verification.
              await bunker.reconnect(record.bunkerUri, 30_000, expectedSigner);
              setSignerStatus('connected');
            }
            // Probe for Heartwood per-slot routing on the family device
            // (family-bunker §11.1.7). One call for both legs — the
            // first-pair branch returns early on the pubkey-mismatch path, so
            // reaching here means a verified connection either way. A guardian
            // *phone* bunker fails the capabilities probe, so the router stays
            // null and the dormant copy is unchanged. Generation-guarded
            // exactly like the Heartwood branch above so a stale resolution
            // can't revive a superseded router.
            startRouterProbe(bunker, record.clientKeypair.privateKey, record.mode === 'heartwood-direct');
          } catch {
            setSignerStatus('unavailable');
          }
        }).catch(() => setSignerStatus(null));
        return;
      }

      if (prefs.signingMode === 'nip07') {
        backendsIdentityId.current = targetId;
        // Skip recreating if already set
        if (nip07Backend && nip07Backend.activePublicKeyHex) return;
        const ext = new Nip07SigningBackend(identity.id);
        setNip07Backend(ext);
        return;
      }

      const local = buildLocalBackends();
      if (local) {
        setBackends(local);
        applyProPersonaState(local);
        backendsIdentityId.current = targetId;
      }
    }).catch(() => {
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
    // eslint-disable-next-line react-hooks/exhaustive-deps
    // `bunkerRouter` is included so the dependant branch above retries once
    // an in-flight Heartwood connect resolves the router (it's set
    // asynchronously after connect — see the create() probe below). This is
    // safe for every other branch: the `backendsIdentityId.current ===
    // targetId` dedup guard a few lines up returns before any work runs
    // once a target has already been built, so a bunkerRouter-only re-run
    // is a no-op there. Only the dependant branch's "couldn't resolve yet"
    // path leaves backendsIdentityId unset, so only it actually redoes work
    // on this dependency changing.
  }, [identity?.id, identity?.encrypted, encryptionKey, activeDependantId, activeDependant?.primaryKeypair, pairedChildBumpCounter, bunkerRouter]);

  // Load child settings whenever the active dependant changes
  useEffect(() => {
    if (!activeDependantId) return;
    getChildSettings(activeDependantId).then(s => {
      if (!s) return;
      setChildSettingsMap(prev => {
        const next = new Map(prev);
        next.set(activeDependantId, s);
        return next;
      });
    }).catch(() => {});
  }, [activeDependantId]);

  /**
   * R-34: every dependant's `ChildSettings`, loaded independent of which page
   * the user is on.
   *
   * I2 loaded the whole roster only while the family log was enabled, and the
   * effect above only ever the ACTIVE dependant — so everywhere else a
   * dependant directory resolved under `DEFAULT_CHILD_CEILING` regardless of
   * the guardian's configured ceiling. That is a display problem in the family
   * manager and a WIRE problem in the projections: child-authored contacts
   * were projected at a different tier from the one every in-app surface
   * showed, and opening the family manager re-armed the publish effect and
   * republished the same directory with different tiers. The app on the other
   * end watched the owner's tiers flip according to the owner's navigation.
   *
   * `childSettingsResolved` is the separate half of this: a dependant with no
   * stored row is a legitimate `DEFAULT_CHILD_CEILING`, so "resolved" has to
   * mean "the read completed", not "the map has an entry". An id that never
   * resolves (a throwing read) is left out, and `contactGrantDirectories`
   * below then publishes nothing for it — fail closed, never a stand-in
   * ceiling on the wire.
   */
  const dependantIdsKey = dependants.map(d => d.id).join(',');
  useEffect(() => {
    const missing = dependantIdsMissingChildSettings(dependants.map(d => d.id), [...childSettingsResolved]);
    if (missing.length === 0) return;
    let cancelled = false;
    void (async () => {
      for (const id of missing) {
        let settings: ChildSettingsType | undefined;
        try {
          settings = await getChildSettings(id) ?? undefined;
        } catch {
          // Unresolved, deliberately: the next roster change retries, and
          // until then this dependant's directory publishes nothing.
          continue;
        }
        if (cancelled) return;
        if (settings) setChildSettingsMap(prev => (prev.has(id) ? prev : new Map(prev).set(id, settings)));
        setChildSettingsResolved(prev => (prev.has(id) ? prev : new Set(prev).add(id)));
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dependantIdsKey]);

  // Wire the preferences relay set into the relay-service pool. `setRelays`
  // recomputes the primary internally, so getRelayUrl() stays correct for the
  // single-URL consumers. No persisted set yet → the default relay pool (the pool also
  // defaults to these at module load; we set explicitly so connectRelay targets
  // the right primary and a later edit is a no-op diff).
  useEffect(() => {
    if (prefsLoading) return;
    try {
      const set = (Array.isArray(preferences.relays) && preferences.relays.length > 0)
        ? preferences.relays
        : preferences.relayUrl
          ? [{ url: preferences.relayUrl, enabled: true, read: true, write: true }]
          : defaultRelays();
      setRelayServiceRelays(set);
      connectRelay().catch(() => {});
    } catch { /* invalid set — pool keeps its last good config */ }
  }, [preferences.relays, preferences.relayUrl, prefsLoading]);

  // Persist deferred persona switch when encryptionKey becomes available
  useEffect(() => {
    if (encryptionKey && pendingKeypairSwitch) {
      switchPrimary(pendingKeypairSwitch, encryptionKey).catch(() => {});
      setPendingKeypairSwitch(null);
    }
  }, [encryptionKey, pendingKeypairSwitch, switchPrimary]);

  // Display identity reflects pending switch immediately (before persistence)
  const displayIdentity = pendingKeypairSwitch && identity
    ? { ...identity, primaryKeypair: pendingKeypairSwitch }
    : identity;

  // Reset inactivity timer on user activity
  const resetInactivityTimer = useCallback(() => {
    if (inactivityTimer.current) clearTimeout(inactivityTimer.current);
    inactivityTimer.current = setTimeout(function fire() {
      if (handshakeForegroundRef.current || backgroundServingRef.current || (stayAwakeUntilRef.current !== null && Date.now() < stayAwakeUntilRef.current)) {
        // Stay-awake window or native always-on serving active — hold off the
        // foreground auto-lock, but RE-ARM so the idle countdown resumes after
        // the window. (A bare return left the app unlocked forever once this
        // fired mid-window.)
        inactivityTimer.current = setTimeout(fire, inactivityTimeoutRef.current);
        return;
      }
      if (document.visibilityState === 'hidden' && phoneAppsUntilRef.current !== null && Date.now() < phoneAppsUntilRef.current) {
        // Hidden behind a phone app it is serving: the phone-apps window
        // decides when to lock (see the visibility handler), not idleness.
        inactivityTimer.current = setTimeout(fire, inactivityTimeoutRef.current);
        return;
      }
      requestLockRef.current(); // lock the app (after flushing pending publishes)
    }, inactivityTimeoutRef.current);
  }, []);

  // Stay-awake controls — consumed by the Bunker tab (Task 5).
  const armStayAwake = useCallback((minutes: number) => {
    setStayAwakeUntil(computeStayAwakeUntil(Date.now(), minutes));
  }, []);
  const closeStayAwake = useCallback(() => {
    setStayAwakeUntil(null);
    // The user's explicit Stop: forget the stored end too.
    if (isNativeApp()) void setStayAwakeEndsAt(null).catch(() => {});
  }, [setStayAwakeEndsAt]);

  // Native: keep the open window's wall-clock end on the device, so a
  // swipe-away, process death or reboot can resume it on the next unlock.
  // Only a window being OPEN is mirrored here — a null `stayAwakeUntil` is
  // also the state of a fresh page before the restore below has run, so
  // clearing happens only where the window really ends (Stop, expiry).
  useEffect(() => {
    if (!isNativeApp() || stayAwakeUntil === null) return;
    void setStayAwakeEndsAt(stayAwakeUntil).catch(() => {});
  }, [stayAwakeUntil, setStayAwakeEndsAt]);

  // Native: on unlock, resume a window that was still running when the page
  // went away — same end, never extended, so the countdown shows what is
  // left. One check per unlock, once preferences have loaded.
  const stayAwakeRestoredForKeyRef = useRef<string | null>(null);
  useEffect(() => {
    if (!encryptionKey) { stayAwakeRestoredForKeyRef.current = null; return; }
    if (!isNativeApp() || prefsLoading) return;
    if (stayAwakeRestoredForKeyRef.current === encryptionKey) return;
    stayAwakeRestoredForKeyRef.current = encryptionKey;
    const stored = preferences.stayAwakeEndsAt;
    const end = resolveStayAwakeOnUnlock(stored, Date.now());
    if (end === null) {
      if (stored !== undefined) void setStayAwakeEndsAt(null, { endedBy: Date.now() }).catch(() => {});
      return;
    }
    setStayAwakeUntil(prev => mergeRestoredStayAwake(prev, end));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [encryptionKey, prefsLoading]);

  // Native always-on background serving: arm = permissions + battery
  // exemption + foreground service; disarm = stop service. The preference
  // (`backgroundBunkerEnabled`) survives restarts; re-arm happens in the
  // unlock effect below.
  const bunkerServePubkeysCsv = bunkerRoutes.map(r => r.pubkey).join(',');
  const bunkerServeRelayUrl = nostrConnectServeRelayUrl ?? preferences.relayUrl ?? DEFAULT_RELAY_URL;
  const alwaysOnArmInFlightRef = useRef(false);
  const handleSetBackgroundServing = useCallback(async (on: boolean) => {
    if (!isNativeApp()) return;
    if (!on) {
      void setBackgroundBunkerEnabled(false);
      try { await SignetNative.stopBunkerService(); } catch { /* already stopped */ }
      setBackgroundServing(false);
      return;
    }
    // One arm at a time: the unlock re-arm below and the user's toggle can
    // both fire while the permission/exemption awaits are pending.
    if (alwaysOnArmInFlightRef.current) return;
    alwaysOnArmInFlightRef.current = true;
    try {
      try {
        await LocalNotifications.requestPermissions();
        await LocalNotifications.createChannel({
          id: 'signet-requests',
          name: 'Signing requests',
          description: 'A child or connected app is waiting for your approval',
          importance: 5,
          visibility: 0,
        });
      } catch { /* channel/permission best-effort */ }
      try {
        const { exempt } = await SignetNative.isBatteryExempt();
        if (!exempt) await SignetNative.requestBatteryExemption();
      } catch { /* user can grant later from settings */ }
      try {
        await SignetNative.startBunkerService({ pubkeysCsv: bunkerServePubkeysCsv, relayUrl: bunkerServeRelayUrl });
      } catch { return; }
      setBackgroundServing(true);
      void setBackgroundBunkerEnabled(true);
    } finally {
      alwaysOnArmInFlightRef.current = false;
    }
  }, [bunkerServePubkeysCsv, bunkerServeRelayUrl, setBackgroundBunkerEnabled]);

  // When user clicks +X while locked, BunkerPanel calls this to:
  // 1. Track the pending minutes
  // 2. Close the panel for clean PIN entry
  // 3. Request unlock (PIN modal)
  // After unlock succeeds, panel reopens and arms with the pending time.
  const handleBunkerPendingArm = useCallback((minutes: number) => {
    setPendingBunkerArm(minutes);
    setBunkerPanelOpen(false);
    requestAuth({ purpose: 'manage-signing-session', minutes });
  }, [requestAuth]);

  // Always-on tapped while locked: same unlock-first flow as +X. The pref is
  // only set once the unlock lands, so a cancelled PIN never leaves always-on
  // armed for a later unlock; the re-arm effect below then waits for routes.
  const handleBunkerPendingAlwaysOn = useCallback(() => {
    setPendingAlwaysOnArm(true);
    setBunkerPanelOpen(false);
    requestAuth({ purpose: 'manage-signing-session' });
  }, [requestAuth]);

  // Screen stays on while a stay-awake window is open (foreground only).
  useScreenWakeLock(stayAwakeUntil !== null);

  // Upgrade path: existing account without auth — trigger setup once
  useEffect(() => {
    if (!identityLoading && !prefsLoading && identity && !isAuthSetUp() && !pendingEncryptionKey && !encryptionKey) {
      setPendingEncryptionKey(generateEncryptionKey());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [identityLoading, prefsLoading, identity?.id]);

  // Auto-prompt for unlock on paired-child installs. The kid's app is
  // functionally useless while locked: the persona-inventory consumer
  // can't decrypt the PairedChildRecord's transport privkey, the bunker
  // signing client can't connect, and the carousel stays stuck on the
  // NP stub. Fire ONCE per app mount — if the kid cancels, leave them
  // alone (they can still see their NP card). Re-prompts naturally on
  // next reload. Guardian and other surfaces are unaffected — auth
  // stays on-demand for them.
  const pairedChildAutoPromptRef = useRef(false);
  useEffect(() => {
    if (pairedChildAutoPromptRef.current) return;
    if (identityLoading || prefsLoading) return;
    if (!identity) return;
    if (preferences.signingMode !== 'paired-child') return;
    if (!isAuthSetUp() || pendingEncryptionKey || encryptionKey) return;
    if (showAuthPrompt) return;
    pairedChildAutoPromptRef.current = true;
    void requestAuth({ purpose: 'unlock-app' });
  }, [identityLoading, prefsLoading, identity, preferences.signingMode, pendingEncryptionKey, encryptionKey, showAuthPrompt, requestAuth]);

  // Attach activity listeners when authenticated
  useEffect(() => {
    // The listener below is gone while locked, so the visible branch can't clear a
    // grace that ran out: without this the next hide after unlocking would get it.
    if (!encryptionKey) { clearPickerGrace(); return; }

    const events = ['mousedown', 'mousemove', 'keydown', 'touchstart', 'scroll'] as const;
    const handler = () => resetInactivityTimer();

    events.forEach(ev => window.addEventListener(ev, handler, { passive: true }));
    resetInactivityTimer(); // start the timer immediately on unlock

    let graceTimer: ReturnType<typeof setTimeout> | null = null;
    // Hide = lock, unconditionally. A lock requested while hidden may wait up
    // to 5 s on a publish flush (`requestLockRef`); coming back to visible
    // inside that window does NOT cancel it — whether a quick app-switch
    // locks must not depend on hidden publish state (review 2026-09-27).
    const requestHideLock = () => { requestLockRef.current(); };
    // The grace runs from when the app was HIDDEN, not from the latest
    // re-run: otherwise anything that keeps changing a dependency while
    // backgrounded (a NIP-46 client repeating auth requests) would restart
    // the 30 s for ever. A visible app starts clean — a visibilitychange to
    // visible that landed while locked (listener detached) never reset it.
    if (document.visibilityState !== 'hidden') hiddenAtRef.current = null;
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        if (hiddenAtRef.current === null) hiddenAtRef.current = Date.now();
        // An ACTIVE stay-awake window suspends the hide-lock. Arming the
        // window is the user's explicit consent to serve for that period —
        // the phone's own lock screen is the security boundary while it
        // runs. Wiping the key here killed the NIP-46 server mid-window
        // (found in the 2026-06-11 stash-sync debug: "Serving" UI over a
        // dead, keyless server). Normal posture resumes at window end —
        // see the expiry effect below. Native always-on serving suspends the
        // hide-lock indefinitely (the foreground service keeps the WebView
        // alive with the screen off) until the user disarms it.
        if (backgroundServingRef.current || (stayAwakeUntilRef.current !== null && Date.now() < stayAwakeUntilRef.current)) {
          return;
        }
        // A phone app served over NIP-55 in the last few minutes: hold the
        // key until that window ends, and let a request served meanwhile
        // push the end out. Its content provider answers from here without
        // a screen, and an intent brings the app up without a PIN.
        const phoneAppsUntil = phoneAppsUntilRef.current;
        if (phoneAppsUntil !== null && Date.now() < phoneAppsUntil) {
          if (graceTimer) clearTimeout(graceTimer);
          const lockWhenWindowEnds = () => {
            graceTimer = null;
            if (document.visibilityState !== 'hidden') return;
            const until = phoneAppsUntilRef.current;
            if (until !== null && Date.now() < until) { graceTimer = setTimeout(lockWhenWindowEnds, until - Date.now()); return; }
            requestHideLock();
          };
          graceTimer = setTimeout(lockWhenWindowEnds, phoneAppsUntil - Date.now());
          return;
        }
        // A contacts grant in flight gets the same 30s: on a same-phone
        // grant the user MUST switch to the app to read its 6-digit code,
        // and an instant lock there stranded the check (found on device).
        // A file picker opened just before (armPickerGrace) hides the page too:
        // locking then would unmount the input the pick is about to land on.
        if (hideGetsGrace(!!(pendingVerifyRequest || pendingAuthRequest || page === 'venue-entry'
          || page === 'contacts-grant-approve' || page === 'contacts-grant-code'))) {
          if (graceTimer) clearTimeout(graceTimer);
          const graceLeft = Math.max(0, hiddenAtRef.current + 30000 - Date.now());
          graceTimer = setTimeout(() => { graceTimer = null; requestHideLock(); }, graceLeft);
        } else {
          requestHideLock();
        }
      } else {
        // The always-on pulse marks a backgrounded page visible for a second:
        // not the user coming back, so the grace keeps running. A real return
        // is handled here once the shell agrees (the subscription below).
        if (!isAppInForeground()) return;
        // Back in front, perhaps thawed from a freeze that stopped the timer
        // ending the phone-apps window: if the window ran out meanwhile, lock
        // now, as the timer would have. `hiddenAt` is left set so a NIP-55
        // request handled before the lock renders sees the same verdict.
        if (phoneAppsKeyExpiredNow()) { lockExpiredPhoneAppsKey(); return; }
        hiddenAtRef.current = null;
        clearPickerGrace();
        if (graceTimer) { clearTimeout(graceTimer); graceTimer = null; }
      }
    };
    // A frozen page that is thawed while still hidden gets a `resume` and no
    // visibilitychange.
    const handleResume = () => { if (phoneAppsKeyExpiredNow()) lockExpiredPhoneAppsKey(); };
    document.addEventListener('visibilitychange', handleVisibility);
    document.addEventListener('resume', handleResume);
    // The page may turn visible before the shell reports the return (or the
    // other way round): whichever comes second completes it.
    const stopForeground = subscribeAppForeground(() => { if (document.visibilityState !== 'hidden' && isAppInForeground()) handleVisibility(); });
    // A dependency change while hidden (the approve handler moving to the
    // code page, an inbound auth request) re-runs this effect, and the
    // cleanup below has just cancelled the grace timer. No visibilitychange
    // will come to re-arm it, so decide again now, or the key would sit in
    // memory until the inactivity timer instead of the grace window.
    if (document.visibilityState === 'hidden') handleVisibility();

    return () => {
      events.forEach(ev => window.removeEventListener(ev, handler));
      document.removeEventListener('visibilitychange', handleVisibility);
      document.removeEventListener('resume', handleResume);
      stopForeground();
      if (inactivityTimer.current) clearTimeout(inactivityTimer.current);
      if (graceTimer) clearTimeout(graceTimer);
    };
  }, [encryptionKey, resetInactivityTimer, pendingVerifyRequest, pendingAuthRequest, page, phoneAppsKeyExpiredNow, lockExpiredPhoneAppsKey]);

  // Stay-awake window expiry: when the deadline passes, end the window and
  // restore the normal security posture at once — a hidden app locks NOW
  // (the hide-lock was suspended for the window's duration); a visible app
  // restarts the idle countdown from zero.
  useEffect(() => {
    if (stayAwakeUntil === null) return;
    const ms = stayAwakeUntil - Date.now();
    if (ms <= 0) {
      setStayAwakeUntil(null);
      if (isNativeApp()) void setStayAwakeEndsAt(null, { endedBy: Date.now() }).catch(() => {});
      return;
    }
    const timer = setTimeout(() => {
      setStayAwakeUntil(null);
      if (isNativeApp()) void setStayAwakeEndsAt(null, { endedBy: Date.now() }).catch(() => {});
      // Native always-on serving outlives a short window: ending the window
      // must not lock a page that is serving in the background.
      if (document.visibilityState === 'hidden' && !backgroundServingRef.current) {
        requestLockRef.current();
      } else {
        resetInactivityTimer();
      }
    }, ms);
    return () => clearTimeout(timer);
  }, [stayAwakeUntil, resetInactivityTimer, setStayAwakeEndsAt]);

  // When the window ends (expiry or Close now), resume normal auto-lock by
  // re-arming the inactivity timer from this moment.
  useEffect(() => {
    if (stayAwakeUntil === null && encryptionKey) {
      resetInactivityTimer();
    }
  }, [stayAwakeUntil, encryptionKey, resetInactivityTimer]);

  // Keep the Android process serving during an explicitly approved, bounded
  // connection window. This never enables the persistent always-on preference.
  useEffect(() => {
    if (!isNativeApp() || backgroundServing) return;
    if (!encryptionKey || stayAwakeUntil === null) {
      void SignetNative.stopTemporaryBunkerService().catch(() => {});
      return;
    }
    const durationMs = stayAwakeUntil - Date.now();
    if (durationMs <= 0) return;
    void SignetNative.startTemporaryBunkerService({
      pubkeysCsv: bunkerServePubkeysCsv,
      relayUrl: bunkerServeRelayUrl,
      durationMs,
    }).catch(() => {});
  }, [encryptionKey, stayAwakeUntil, backgroundServing, bunkerServePubkeysCsv, bunkerServeRelayUrl]);

  // Native: re-arm background serving after an unlock when the preference is
  // set — after a swipe-away, process death or reboot the page starts with
  // serving off and nothing else turns it back on. Waits for preferences and
  // for the serve routes, which arrive a render or more after the key: an arm
  // with no pubkeys stores an empty set for the boot receiver and the
  // fallback poll. Re-evaluated whenever any of those change.
  useEffect(() => {
    if (childDirect) return;
    if (!shouldRearmAlwaysOn({
      native: isNativeApp(),
      unlocked: !!encryptionKey,
      prefsLoading,
      enabledPref: preferences.backgroundBunkerEnabled,
      serving: backgroundServing,
      inFlight: alwaysOnArmInFlightRef.current,
      servePubkeyCount: bunkerRoutes.length,
    })) return;
    void handleSetBackgroundServing(true);
  }, [childDirect, encryptionKey, prefsLoading, preferences.backgroundBunkerEnabled, backgroundServing, bunkerRoutes.length, handleSetBackgroundServing]);

  // A direct child's Bunker tab has no always-on or time controls, so a window
  // armed before that must not keep auto-lock suspended with no way to stop it.
  useEffect(() => {
    if (!childDirect) return;
    if (backgroundServing || preferences.backgroundBunkerEnabled) void handleSetBackgroundServing(false);
    // A nostrconnect pairing's own short window stays: it keeps the connection up
    // while the phone hands back to the app that asked.
    if (stayAwakeUntil !== null && nostrConnectServeRelayUrl === null) closeStayAwake();
  }, [childDirect, backgroundServing, preferences.backgroundBunkerEnabled, stayAwakeUntil, nostrConnectServeRelayUrl, handleSetBackgroundServing, closeStayAwake]);

  useEffect(() => {
    if (!encryptionKey || !pendingAlwaysOnArm) return;
    setPendingAlwaysOnArm(false);
    setBunkerPanelOpen(true);
    void setBackgroundBunkerEnabled(true);
  }, [encryptionKey, pendingAlwaysOnArm, setBackgroundBunkerEnabled]);

  // Native: always-on is set but this page is locked (opened from the
  // "stopped signing" notification, after a swipe-away or a reboot). Serving
  // needs the key, so ask for the unlock straight away rather than leaving
  // always-on silently off. Once per page; a cancel is left alone.
  const alwaysOnUnlockPromptRef = useRef(false);
  useEffect(() => {
    if (alwaysOnUnlockPromptRef.current) return;
    if (!shouldPromptUnlockForAlwaysOn({
      native: isNativeApp(),
      loading: identityLoading || prefsLoading,
      hasIdentity: !!identity,
      authSetUp: isAuthSetUp(),
      unlocked: !!encryptionKey || !!pendingEncryptionKey,
      promptOpen: showAuthPrompt,
      enabledPref: preferences.backgroundBunkerEnabled,
      pairedChild: preferences.signingMode === 'paired-child',
    })) return;
    alwaysOnUnlockPromptRef.current = true;
    void requestAuth({ purpose: 'unlock-app' });
  }, [identityLoading, prefsLoading, identity, encryptionKey, pendingEncryptionKey, showAuthPrompt, preferences.backgroundBunkerEnabled, preferences.signingMode, requestAuth]);

  // My Keep reads the encrypted Keeps and signs with a persona's key, so it needs the
  // unlocked app like every other page that does. Opening it locked asks for the PIN
  // once; a cancel is left alone (the page then offers Unlock), and the ask comes
  // again the next time the page is opened or after the app locks while it is open.
  const myKeepUnlockPromptRef = useRef(false);
  useEffect(() => {
    if (page !== 'my-keep' || encryptionKey) { myKeepUnlockPromptRef.current = false; return; }
    if (!shouldPromptUnlockForMyKeep({
      onMyKeep: true, loading: identityLoading || prefsLoading, hasIdentity: !!identity, pairedChild: isPairedChild,
      authSetUp: isAuthSetUp(), unlocked: !!pendingEncryptionKey, promptOpen: showAuthPrompt,
      alreadyAsked: myKeepUnlockPromptRef.current,
    })) return;
    myKeepUnlockPromptRef.current = true;
    void requestAuth({ purpose: 'unlock-app' });
  }, [page, identityLoading, prefsLoading, identity, isPairedChild, encryptionKey, pendingEncryptionKey, showAuthPrompt, requestAuth]);

  // Native: liveness heartbeat to the foreground service while serving.
  // A stale heartbeat (>90s) flips the service into fallback-poll mode and
  // the "isn't signing" notification. Only sent while the serve socket is
  // open: a backgrounded page never gets the `resume` kick below, so a dead
  // socket must surface as a stale heartbeat instead.
  useEffect(() => {
    if (!isNativeApp() || !backgroundServing || !encryptionKey) return;
    const beat = () => {
      if (bunkerServeStatusRef.current.phase !== 'open') return;
      void SignetNative.serviceHeartbeat({ pubkeysCsv: bunkerServePubkeysCsv, relayUrl: bunkerServeRelayUrl }).catch(() => {});
    };
    beat();
    const t = setInterval(beat, 20_000);
    return () => clearInterval(t);
    // phase: beat as soon as the socket opens, so the service shows
    // "serving" without a 20 s lag after unlock.
  }, [backgroundServing, encryptionKey, bunkerServePubkeysCsv, bunkerServeRelayUrl, bunkerServeStatus.phase]);

  // What, if anything, needs this phone to stay open. Tells the native service
  // whether closing My Signet should warn (and what to say), and puts one line
  // under the Always on button. A coarse clock is fine: recency is measured in days.
  const phoneDependenceSummary = useMemo(() => phoneDependence({
    install: isPairedChild ? 'child' : 'owner',
    nowS: Math.floor(Date.now() / 1000),
    connectedClients,
    handedOffClientPubkeys: heartwoodHandoffs.map(h => h.clientPubkey),
    nip55Grants: nip55.grants,
    dependants,
  }), [isPairedChild, connectedClients, heartwoodHandoffs, nip55.grants, dependants]);
  const lastPhoneDependenceRef = useRef<string | null>(null);
  const identityLoaded = !!identity;
  useEffect(() => {
    // Never send a summary built from a list that has not loaded: a premature
    // `needed: false` would quietly stop the service. The dependants list reports
    // loaded (and empty) before the identity it belongs to exists, so that counts too.
    if (!isNativeApp() || !encryptionKey || !identityLoaded || prefsLoading || connectedClientsLoading || dependantsLoading) return;
    const { needed, title, text } = phoneDependenceSummary;
    const next = JSON.stringify({ needed, title, text });
    if (lastPhoneDependenceRef.current === next) return;
    // Only a value that has held for a moment is sent; a transient one is dropped
    // by the cleanup when the inputs change again.
    const t = setTimeout(() => {
      if (lastPhoneDependenceRef.current === next) return;
      lastPhoneDependenceRef.current = next;
      void SignetNative.setPhoneDependence({ needed, title, text }).catch(() => {});
    }, PHONE_DEPENDENCE_SETTLE_MS);
    return () => clearTimeout(t);
  }, [encryptionKey, identityLoaded, prefsLoading, connectedClientsLoading, dependantsLoading, phoneDependenceSummary]);

  // Native: on app resume, kick the serve socket if it isn't open — Android
  // can kill a socket without delivering onclose to the WebView.
  useEffect(() => {
    if (!isNativeApp()) return;
    const sub = CapacitorApp.addListener('resume', () => {
      if (bunkerServeStatusRef.current.phase !== 'open') {
        setBunkerReconnectNonce(n => n + 1);
      }
    });
    return () => { void sub.then(s => s.remove()); };
  }, []);

  // Close the Bunker panel if navigation lands on a bar-hidden page (e.g. an
  // inbound approve/venue flow): the panel hides on those pages, but leaving
  // bunkerPanelOpen=true would keep suppressing the auto-approval overlay there.
  useEffect(() => {
    if (bunkerPanelOpen && isBarHiddenPage(page)) setBunkerPanelOpen(false);
  }, [bunkerPanelOpen, page]);
  // The panel holds the guardian's family asks and signing controls: never open in
  // child mode, however it was asked for (tab, arm link, always-on arm).
  useEffect(() => {
    if (bunkerPanelOpen && childModeNow !== 'off') setBunkerPanelOpen(false);
  }, [bunkerPanelOpen, childModeNow]);

  // PWA update: auto-reload when update arrives while already locked
  useEffect(() => {
    if (needRefresh && !encryptionKeyRef.current) {
      updateServiceWorker();
    }
  }, [needRefresh, updateServiceWorker]);

  // PWA update: auto-reload when user locks while update is pending
  useEffect(() => {
    if (!encryptionKey && needRefreshRef.current) {
      updateServiceWorker();
    }
  }, [encryptionKey, updateServiceWorker]);

  // handleUnlock replaced by handleAuthPromptUnlock (on-demand auth modal)

  // Clear pending auth prompt when navigating away — prevents stale overlay on the next page
  useEffect(() => {
    if (showAuthPrompt) handleAuthPromptCancel();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page]);

  // A child who signs in on their own phone: every sign-in here is refused, with no PIN.
  const childSignIn = childModeSignInRefusal({ childMode: signInChildMode, dependant: signInChildDependant });
  // No sign-in or connect PIN prompt and no picker while refused, or before saved child mode is known.
  const childSignInHold = !!childSignIn || savedChildMode === undefined;
  // Scoped to the sign-in and connect pages, so the hold settling at start-up re-runs no other page's prompt.
  const approveAuthHeld = (page === 'approve-auth' || page === 'approve-connect') && childSignInHold;
  // Who a sign-in or connect may offer: in child mode never the guardian, only the child.
  const childModeOffer = childModeApprovalOffer({ childMode: signInChildMode, dependant: signInChildDependant });
  const signInChildModeRef = useRef({ childMode: signInChildMode, dependant: signInChildDependant });
  signInChildModeRef.current = { childMode: signInChildMode, dependant: signInChildDependant };
  // Pages that act as the guardian are refused in child mode, with no PIN.
  // `childModeNow` is the three-way state: unknown until saved child mode is read.
  // The lock-proof child id (`signInChildDependant`), not `carousel.childDependant`,
  // which goes null while the dependants list reloads after a lock.
  const stableChildId = signInChildDependant?.id || null;
  const childModePage = childModePageDecision({
    page, childMode: childModeNow, live: carousel.childMode, stableChildId, activeDependantId,
    activeDependantResolved: !!activeDependant,
  });

  const cancelSignInReview = useCallback((request: AuthRequest | LoginRequest) => {
    if (pendingAuthRequestRef.current !== request) return;
    if (currentLogEntryRef.current) {
      updateAuthRequestOutcome(currentLogEntryRef.current, 'cancelled');
      currentLogEntryRef.current = null;
    }
    setPendingAuthRequest(null);
    setPendingAuthSelection(null);
    setOriginalAuthUrl(null);
    setConsumerHint(null);
    setConsumerWarnings([]);
    setConsumerDisplayName(null);
    setPendingPostUrl(null);
    setUrlAuthSiteName('');
  }, [setPendingAuthRequest]);

  const handleContextualAuthDeclined = useCallback(() => {
    if (authPromptContext?.purpose === 'review-request' && authPromptContext.request === 'sign-in') {
      const request = pendingAuthRequestRef.current;
      if (request) cancelSignInReview(request);
      navigateReplace('home');
    }
    handleAuthPromptDeclined();
  }, [authPromptContext, cancelSignInReview, navigateReplace, handleAuthPromptDeclined]);

  // On-demand auth gate: pages that require signing trigger auth prompt automatically.
  // `manage-carousel` is also gated here even though it doesn't sign anything —
  // its hide/reorder buttons call `setExtraPersonaHidden` / `reorderExtraPersonas`
  // / `reorderDependants`, all of which throw `'Cannot save identity without
  // encryption key'` when locked. Without the gate, the page renders the persona
  // list (loaded from public IDB state) and the buttons appear active, but every
  // click silently throws and the user sees no change. Listing it here turns
  // every entry into either "unlocked, buttons work" or "unlock cancelled, route
  // back to home" — no silent-failure path.
  useEffect(() => {
    // The consumer-facing approval screens ('approve-auth' / 'approve-verification'
    // / 'approve-connect' / 'approve-add-dependant' / 'approve-companion-grant')
    // are gated too: each renders from public-only IDB state, so when the app
    // auto-locks while one is open (inactivity timer / the 30s visibility-hidden
    // grace timer nulls encryptionKey) — or the screen is reached directly via a
    // cold ?pair=1 / ?auth=1-style URL load that never went through unlock —
    // the screen still *looks* unlocked but signing throws "Identity keys are
    // not yet decrypted". Listing them here re-prompts unlock the moment the
    // lock lands, instead of stranding the user on a dead screen (Task 13
    // end-to-end verification caught 'approve-companion-grant' missing here:
    // Approve silently failed with "No pending pairing request" instead of
    // prompting for the PIN).
    if (approveAuthHeld) return; // refused in child mode, sign-in or connect: no PIN
    if (childModePage !== 'allow') return; // a guardian-only page in child mode: refused (or held), no PIN
    const pagePurpose = PAGE_AUTH_CONTEXTS[page];
    // Capture the request label when entering/re-unlocking its review page.
    // Labels alone must not re-run this effect and contend with an open prompt.
    const purpose: PurposeContext | undefined = page === 'approve-auth' && pendingAuthRequest
      ? { purpose: 'review-request', request: 'sign-in', siteName: urlAuthSiteName || pendingAuthRequest.origin }
      : page === 'approve-connect' && pendingConnectRequest
        ? { purpose: 'review-request', request: 'connection', siteName: pendingConnectRequest.appName }
        : page === 'approve-app-permission' && pendingAppPermissionRequest
          ? { purpose: 'review-request', request: 'app-permission', siteName: pendingAppPermissionRequest.name }
          : pagePurpose;
    if (purpose && !encryptionKey) {
      requestAuth(purpose).then(key => {
        // Both grant pages stay put on cancel and offer Unlock again: the
        // approve page so the owner need not restart the pairing from the
        // app, the code page because the check must survive. Leaving the code page would let the
        // exit effect below clear it on the next unlock, and the grant is
        // already live, so it would stay live unchecked. The page's locked
        // state offers Unlock again instead.
        if (!key && page !== 'contacts-grant-code' && page !== 'contacts-grant-approve') navigateReplace('home'); // user cancelled or auth not set up — go back
      });
    }
  }, [page, encryptionKey, requestAuth, approveAuthHeld, childModePage]);

  // A picker choice belongs to one request; drop it once that request is gone.
  useEffect(() => {
    if (!pendingAuthRequest) {
      setAuthPickerChoice(null);
      setAuthSignChoice(null);
    }
  }, [pendingAuthRequest]);
  useEffect(() => {
    if (!pendingConnectRequest) {
      setConnectPickerChoice(null);
      setConnectOutcome(null);
      setConnectSignChoice(null);
    }
  }, [pendingConnectRequest]);

  // Bounded "waiting for your Heartwood" on the approval page: while unlocked
  // in bunker mode with the per-persona route not back, waiting slots keep
  // Approve disabled for at most ROUTED_APPROVAL_WAIT_MS.
  const approvalRouteWaiting = (page === 'approve-auth' || page === 'approve-connect')
    && (preferences.signingMode === 'bunker' || preferences.signingMode === 'paired-child')
    && !!encryptionKey
    && !(bunkerRouter && signerStatus === 'connected')
    && routerProbeState !== 'unsupported';
  useEffect(() => {
    if (!approvalRouteWaiting) { setRouteWaitLapsed(false); return; }
    const timer = setTimeout(() => setRouteWaitLapsed(true), ROUTED_APPROVAL_WAIT_MS);
    return () => clearTimeout(timer);
  }, [approvalRouteWaiting]);

  // Never strand the user on a nav-less screen: an approval page whose request
  // has gone (denied, delivered, withdrawn) goes home, which restores the nav.
  useEffect(() => {
    if (identityLoading) return;
    if (isOrphanedApprovalPage(page, { hasAuthRequest: !!pendingAuthRequest, hasRelayAuthAck: !!relayAuthAckState, hasAppPermissionRequest: !!pendingAppPermissionRequest })) {
      navigateReplace('home');
    }
  }, [page, pendingAuthRequest, relayAuthAckState, pendingAppPermissionRequest, identityLoading, navigateReplace]);

  // After unlock, navigate to approve-auth ONLY if the pending request came via
  // URL auth (?auth=1 handler set urlAuthSiteName). QR-scanned and BroadcastChannel
  // requests stay on home so the ApprovalOverlay can handle them in-place.
  useEffect(() => {
    if (!pendingAuthRequest || page !== 'home') return;
    if (childSignInHold) return; // refused in child mode: no PIN, and the refusal stays on home
    if (!encryptionKey) {
      // No identity yet — let the !identity render branch consume pendingAuthRequest
      // and show the staged onboarding flow. Don't prompt for auth that doesn't exist.
      if (!isAuthSetUp()) return;
      requestAuth({ purpose: 'review-request', request: 'sign-in', siteName: urlAuthSiteName || pendingAuthRequest.origin }).then(key => {
        if (!key) cancelSignInReview(pendingAuthRequest);
      });
      return;
    }
    if (urlAuthSiteName || urlAuthRequestsRef.current.has(pendingAuthRequest)) {
      navigateReplace('approve-auth');
    }
  }, [encryptionKey, pendingAuthRequest, urlAuthSiteName, page, requestAuth, cancelSignInReview, childSignInHold]);

  // After unlock, navigate to the third-party add-dependant approval page
  // Mirrors the auth-request unlock flow but
  // simpler — no carousel context, no consumer hint, just a single page.
  useEffect(() => {
    if (!pendingAddDependantRequest) return;
    if (page === 'approve-add-dependant' && addDependantRequestAllowed(preferences.signingMode)) return; // already there
    // Child mode: this mints under the guardian, so it is never asked for a PIN.
    // Unknown waits (the effect re-runs once it is read); on, the refusal shows.
    if (childModeNow === 'unknown') return;
    if (childModeNow === 'on') {
      if (page !== 'approve-add-dependant') navigateReplace('approve-add-dependant');
      return;
    }
    if (!encryptionKey) {
      // No identity / not unlocked yet. If auth is set up, prompt the user.
      // Otherwise wait — the !identity onboarding branch will eventually
      // surface and the user can complete onboarding before we route them.
      if (!isAuthSetUp()) return;
      requestAuth({ purpose: 'review-request', request: 'add-dependant' }).then(key => {
        if (!key) {
          // User cancelled the auth prompt — silently drop the request.
          // Don't redirect-back to the consumer; treat as "user closed the
          // tab" semantically. The consumer's `t` will time out and the
          // request becomes stale on a retry.
          setPendingAddDependantRequest(null);
        }
      });
      return;
    }
    // A41: a child's phone never becomes a guardian. Unlocked ⇒ preferences
    // are loaded, so the signing mode is the real one here.
    if (!addDependantRequestAllowed(preferences.signingMode)) {
      setAddDependantRefused(pendingAddDependantRequest);
      setPendingAddDependantRequest(null);
      if (page === 'approve-add-dependant') navigateReplace('home');
      return;
    }
    navigateReplace('approve-add-dependant');
  }, [encryptionKey, pendingAddDependantRequest, page, requestAuth, navigateReplace, preferences.signingMode, childModeNow]);

  // After unlock, show a pending app-permission request. Mirrors the
  // add-dependant effect, plus one wait: a child's phone and an adult's take
  // different routes, and the signing mode is only real once preferences and
  // the identity have loaded (R-33), so nothing is decided before then.
  useEffect(() => {
    if (!pendingAppPermissionRequest) return;
    if (page === 'approve-app-permission') return;
    if (appPermissionMarksRef.current.get(pendingAppPermissionRequest) === 'answered') return; // its answer is on its way
    if (prefsLoading || identityLoading) return;
    // Child mode: refused on this phone, so never asked for the guardian's PIN.
    // Unknown waits (the effect re-runs once it is read); on, the refusal shows.
    if (childModeNow === 'unknown') return;
    if (childModeNow === 'on') { navigateReplace('approve-app-permission'); return; }
    if (!encryptionKey) {
      if (!isAuthSetUp()) return;
      // A startup/page unlock may already own the auth slot. Its busy result
      // is not a refusal of this request: keep the link until that unlock
      // settles, then route with its key or offer this request's own prompt.
      if (showAuthPrompt || authResolverRef.current) return;
      // Ask once per request. This effect re-runs while locked (preferences and
      // identity finish loading), and a second `requestAuth` while the first is
      // still on screen answers null at once: that must not read as a cancel.
      if (appPermissionAuthAskedRef.current === pendingAppPermissionRequest) return;
      appPermissionAuthAskedRef.current = pendingAppPermissionRequest;
      requestAuth({ purpose: 'review-request', request: 'app-permission', siteName: pendingAppPermissionRequest.name }).then(key => {
        // Cancelled the unlock: treat it as closing the tab. The app's own
        // timeout ends the request; nothing is sent.
        if (!key && pendingAppPermissionRef.current === pendingAppPermissionRequest) setPendingAppPermissionRequest(null);
      });
      return;
    }
    // M9: a paired-child phone's route also depends on its record (direct or
    // legacy, and the child's persona): wait until it has loaded.
    if (preferences.signingMode === 'paired-child' && pairedChildLoadedFor !== identity?.id) return;
    navigateReplace('approve-app-permission');
  }, [encryptionKey, pendingAppPermissionRequest, page, requestAuth, navigateReplace, prefsLoading, identityLoading, preferences.signingMode, pairedChildLoadedFor, identity?.id, showAuthPrompt, childModeNow]);

  const handleSetupComplete = useCallback(() => {
    if (pendingEncryptionKey) {
      setEncryptionKey(pendingEncryptionKey);
      setPendingEncryptionKey(null);
    }
  }, [pendingEncryptionKey]);

  const handleCreate = useCallback(async (displayName: string, primaryKeypair: 'natural-person' | 'persona', isChild: boolean, guardianPubkey?: string) => {
    const key = generateEncryptionKey();
    await create(displayName, primaryKeypair, isChild, guardianPubkey, key);
    setPendingEncryptionKey(key);
  }, [create]);

  /**
   * Create my Signet (spec §4.2): one persona name, always persona-primary,
   * never a child, real-name slot dormant. Chains into `SetupAuth` via
   * `setPendingEncryptionKey`, exactly like every other create path.
   */
  const handleCreateSignet = useCallback(async (displayName: string) => {
    await handleCreate(displayName, 'persona', false);
  }, [handleCreate]);

  // Spec §9 — legacy no-lock migration handlers.
  //
  // `handleLegacyGuestSecure` resolves the key the identity is ALREADY
  // encrypted under (recovering it from the stored handle when the auto-lock
  // nulled it) and hands it to SetupAuth; nothing is written until the user
  // completes a lock there.
  const handleLegacyGuestSecure = useCallback(async () => {
    setLegacyMigrationError('');
    try {
      const key = await resolveLegacyGuestKey(encryptionKey, getAuthMethod(), authenticateGrace);
      setLegacyMigrationKey(key);
      setLegacyMigration('setup');
    } catch (e) {
      setLegacyMigrationError(e instanceof Error ? e.message : 'Could not secure this Signet — please try again');
    }
  }, [encryptionKey]);

  const handleLegacyGuestComplete = useCallback(async () => {
    if (!identity) return;
    // `endGrace*` inside SetupAuth already cleared the stored handle; drop the
    // per-identity marker so the notice never fires again, then unlock with the
    // same key the identity has always used.
    await clearGraceState(identity.id);
    await clearGraceKey();
    if (legacyMigrationKey) setEncryptionKey(legacyMigrationKey);
    setLegacyMigrationKey(null);
    setLegacyMigration(null);
  }, [identity, legacyMigrationKey]);

  // True once this session has restored an identity from a seed phrase (any
  // of the three import paths). A restored identity SHOULD have a persona
  // backup on its relay — so "no backup found" means something different
  // here than it does on a genuine first run, where there's nothing to have
  // lost. Session-scoped on purpose: cleared on lock, never persisted.
  const restoredThisSessionRef = useRef(false);

  const handleImport = useCallback(async (mnemonic: string, displayName: string, primaryKeypair: 'natural-person' | 'persona', isChild: boolean, guardianPubkey?: string) => {
    const key = generateEncryptionKey();
    await restore(mnemonic, displayName, primaryKeypair, isChild, guardianPubkey, key);
    restoredThisSessionRef.current = true;
    // The home banner prompts the guardian to re-pair
    // child devices, since per-dependant endpoint keypairs aren't
    // derived from the mnemonic and so don't restore with the identity.
    markRecentRestore();
    setPendingEncryptionKey(key);
  }, [restore]);

  const handleImportWithProfile = useCallback(async (
    mnemonic: string,
    profile: import('./lib/profile-restore').RestoredProfile,
  ) => {
    const key = generateEncryptionKey();
    await restoreWithProfile(mnemonic, profile, key);
    restoredThisSessionRef.current = true;
    markRecentRestore();
    setPendingEncryptionKey(key);
  }, [restoreWithProfile]);

  const handleImportLiteMnemonic = useCallback(async (mnemonic: string, liteIdentityName: string, displayName: string) => {
    const key = generateEncryptionKey();
    await importLiteMnemonic(mnemonic, liteIdentityName, displayName, key);
    restoredThisSessionRef.current = true;
    markRecentRestore();
    setPendingEncryptionKey(key);
  }, [importLiteMnemonic]);

  // A failed key resolve keeps the connected bunker here so "Try again" does
  // not need a fresh pairing (a bunker:// secret may be single-use).
  // `fullAccess` keeps the owner's one-hold decision so a retry after a later
  // failure does not ask again (a bundle that already worked needs no second hold).
  const heartwoodOnboardingRef = useRef<{ bunkerUri: string; bunker: BunkerSigningBackend; clientSecret: string; fullAccess?: FullAccessDecision } | null>(null);

  const handleConnectHeartwood = useCallback(async (bunkerUri: string, displayName: string, ui?: HeartwoodConnectUi) => {
    // Generate encryption key for auth setup
    const key = generateEncryptionKey();

    // A different URI drops whatever a previous failed attempt was holding.
    let held = heartwoodOnboardingRef.current;
    if (held && held.bunkerUri !== bunkerUri) {
      held.bunker.destroy();
      heartwoodOnboardingRef.current = null;
      held = null;
    }

    let bunker: BunkerSigningBackend;
    let clientSecret: string;
    if (held) {
      ({ bunker, clientSecret } = held);
    } else {
      // Generate bunker client secret and connect to get the public key
      clientSecret = generateBunkerClientSecret();
      bunker = new BunkerSigningBackend(clientSecret);
      try {
        await bunker.connect(bunkerUri, CARD_REQUEST_TIMEOUT_MS);
      } catch (err) {
        bunker.destroy();
        throw err;
      }
    }

    // On a family Heartwood the pairing is bound to the MASTER, which must
    // never become the user's identity. resolveOnboardingKeys lists or
    // derives the device's NP/Persona (a derive may need a button press) and
    // throws rather than fall back to the master; only a signer that does not
    // speak heartwood_list_identities is treated as a generic single-key one.
    let keys: OnboardingKeys;
    let ownerGrant: OwnerGrantOnFile | undefined;
    let fullAccess: FullAccessDecision | undefined;
    // One-hold pairing (A1): ONE capabilities attempt with a 20 s timeout. If
    // the Heartwood lists the bundle method, the owner chooses on a full-screen
    // card; the bundle is sent only from that tap. Anything else (an older
    // Heartwood, a generic signer, no answer) is today's flow, unchanged.
    // `resolveHeartwoodConnect` also takes the keys from the reply or from
    // today's flow, and works out what the device said was granted.
    try {
      ({ keys, ownerGrant, fullAccess } = await resolveHeartwoodConnect({
        signer: bunker,
        ui,
        held: held?.fullAccess,
        probe: async () => {
          const outcome = await BunkerBackendRouter.probe(bunker, clientSecret, undefined, 20_000);
          if (outcome.kind !== 'router') return null;
          const methods = outcome.router.capabilities.methods;
          outcome.router.destroy();
          return methods;
        },
      }));
    } catch (failure) {
      if (failure instanceof HeartwoodConnectCancelled) {
        bunker.destroy();
        heartwoodOnboardingRef.current = null;
        throw new Error(failure.message);
      }
      if (!(failure instanceof HeartwoodConnectFailed)) throw failure;
      const err = failure.original;
      if (err instanceof HeartwoodOnboardingError && err.reason === 'unreachable') {
        // The socket may be dead (the signer pool does not reconnect), so a
        // retry builds a fresh connection from the same bunker:// URI.
        bunker.destroy();
        heartwoodOnboardingRef.current = null;
      } else {
        heartwoodOnboardingRef.current = { bunkerUri, bunker, clientSecret, fullAccess: failure.fullAccess };
      }
      throw err;
    }

    // Create minimal identity record (pubkeys only, no mnemonic/private keys).
    // Heartwood: persona-first like "Create my Signet" (typed name on the
    // persona, real-name slot dormant). Generic bunker: the single key is the
    // active natural person.
    const npPubkey = keys.kind === 'heartwood' ? keys.naturalPerson : bunker.activePublicKeyHex;
    const identityRecord: import('./types').SignetIdentity = keys.kind === 'heartwood'
      ? {
        id: npPubkey,
        mnemonic: '',
        naturalPerson: { publicKey: npPubkey, privateKey: '', displayName: '' },
        persona: { publicKey: keys.persona, privateKey: '', displayName },
        primaryKeypair: 'persona',
        isChild: false,
        createdAt: Math.floor(Date.now() / 1000),
        encrypted: true,
        backedUp: true,
        naturalPersonActive: false,
      }
      : {
        id: npPubkey,
        mnemonic: '',
        naturalPerson: { publicKey: npPubkey, privateKey: '', displayName },
        persona: { publicKey: '', privateKey: '', displayName: '' },
        primaryKeypair: 'natural-person',
        isChild: false,
        createdAt: Math.floor(Date.now() / 1000),
        encrypted: true,
        backedUp: true,
        naturalPersonActive: true,
      };

    // Save identity (encrypt with the new key — fields are empty but flag must be set)
    try {
    await requireCredentialBackupChoice(npPubkey);
    await saveIdentityEncrypted(identityRecord, key);
    // M1: encrypt bunkerUri at rest — `key` is the freshly-generated
    // encryption key for this brand-new identity (global `encryptionKey`
    // state isn't set until the auth-setup flow below completes).
    await savePreferences({
      ...(await getPreferences(key)), activeAccountId: npPubkey, signingMode: 'bunker', bunkerUri,
      ...(ownerGrant ? { heartwoodOwnerStyle: ownerGrant.style, heartwoodOwnerActAs: ownerGrant.actAs } : {}),
    }, key);
    await reloadPreferences(key);
    await saveBunkerSecret(clientSecret, key);
    } catch (err) {
      // Keep the bunker held so Try again needs no fresh pairing, and drop
      // the identity row just written. (Preferences, if already saved, are
      // overwritten by the next attempt.)
      heartwoodOnboardingRef.current = { bunkerUri, bunker, clientSecret, fullAccess };
      await deleteIdentityRecord(npPubkey).catch(() => {});
      throw err;
    }
    heartwoodOnboardingRef.current = null;

    // Set bunker backend state
    setBunkerBackend(bunker);
    setSignerStatus('connected');

    // Probe for Heartwood per-slot routing (auto-approved; generic
    // bunkers fail the probe and stay NP-only). Capture the generation
    // before the async probe so a stale/out-of-order resolution discards
    // its result instead of reviving a superseded router.
    startRouterProbe(bunker, clientSecret);

    // Trigger auth setup flow
    setPendingEncryptionKey(key);
  }, [reloadPreferences]);

  const handleCancelHeartwood = useCallback(() => {
    heartwoodOnboardingRef.current?.bunker.destroy();
    heartwoodOnboardingRef.current = null;
  }, []);

  const handleConnectNip07 = useCallback(async (displayName: string) => {
    if (!window.nostr) throw new Error('NIP-07 extension not available');

    // Generate encryption key for auth setup
    const key = generateEncryptionKey();

    // Fetch public key from the browser extension
    const npPubkey = await window.nostr.getPublicKey();

    // Create minimal identity record (pubkey only — private key held by extension)
    const identityRecord: import('./types').SignetIdentity = {
      id: npPubkey,
      mnemonic: '',
      naturalPerson: { publicKey: npPubkey, privateKey: '', displayName },
      persona: { publicKey: '', privateKey: '', displayName: '' },
      primaryKeypair: 'natural-person',
      isChild: false,
      createdAt: Math.floor(Date.now() / 1000),
      encrypted: true,
      backedUp: true,
    };

    // Save identity and preferences
    await requireCredentialBackupChoice(npPubkey);
    await saveIdentityEncrypted(identityRecord, key);
    await savePreferences({ ...(await getPreferences()), activeAccountId: npPubkey, signingMode: 'nip07' });

    // Set NIP-07 backend state
    const nip07 = new Nip07SigningBackend(npPubkey);
    setNip07Backend(nip07);

    // Trigger auth setup flow
    setPendingEncryptionKey(key);
  }, []);

  const handleMarkBackedUp = useCallback(async () => {
    await markBackedUp();
  }, [markBackedUp]);

  const handleSelectKen = useCallback((pubkey: string) => {
    setSelectedKenPubkey(pubkey);
    navigateTo('ken-detail');
  }, [navigateTo]);

  const handleAddDone = useCallback(() => {
    navigateReplace('contacts');
  }, [navigateReplace]);

  const handleImportNsec = useCallback(async (
    nsec: string,
    displayName: string,
    primaryKeypair: 'natural-person' | 'persona',
    opts?: {
      publishProfile?: boolean;
      existingProfile?: Partial<import('./types').PublicProfileConfig>;
      existingEventId?: string;
      existingCreatedAt?: number;
      existingRelay?: string;
      existingBase?: import('./types').PublicProfileBase;
      existingContentHash?: string;
    },
  ) => {
    const key = generateEncryptionKey();
    await importNsec(nsec, displayName, primaryKeypair, key, opts);
    setPendingEncryptionKey(key);
  }, [importNsec]);

  /**
   * Paired-child onboarding. Persists everything the device needs to
   * reach the guardian's bunker on every subsequent unlock:
   *
   * - A minimal `SignetIdentity` record (pubkey only, no mnemonic / private
   *   keys) so the existing App.tsx `!identity` guard lands us on the home
   *   surface rather than back at Onboarding.
   * - A `PairedChildRecord` with the bunker URI + NIP-46 client keypair,
   *   both encrypted at rest.
   *
   * Chains into SetupAuth via `setPendingEncryptionKey` — the user picks PIN
   * or biometric there. Runtime wiring of `BunkerSigningBackend` against
   * this record lands in follow-up work.
   */
  const handlePairChild = useCallback(async (parsed: import('./lib/pairing-uri').PairingURIParams, rawUri: string) => {
    const key = generateEncryptionKey();

    // Generate the NIP-46 communication keypair for this device's transport
    // identity. Random, not mnemonic-derived — re-pair generates a new one.
    const clientPrivHex = generateBunkerClientSecret();
    const clientPubHex = getPublicKey(hexToBytes(clientPrivHex));

    const now = Math.floor(Date.now() / 1000);

    // Minimal identity record for this device — no signing material.
    const identityRecord: import('./types').SignetIdentity = {
      id: parsed.dependantPubkey,
      mnemonic: '',
      naturalPerson: { publicKey: parsed.dependantPubkey, privateKey: '', displayName: parsed.dependantName },
      persona: { publicKey: '', privateKey: '', displayName: '' },
      primaryKeypair: 'natural-person',
      // Dormant until the guardian's first persona inventory lands and says
      // otherwise — a paired child must not show a real-identity row built
      // from a name that arrived in a pairing URI (spec §3.1, §7.6).
      naturalPersonActive: false,
      isChild: true,
      createdAt: now,
      encrypted: true,
      backedUp: true, // no local mnemonic to back up — the guardian holds the signing key
    };

    await saveIdentityEncrypted(identityRecord, key);
    await savePreferences({
      ...(await getPreferences()),
      activeAccountId: parsed.dependantPubkey,
      signingMode: 'paired-child',
    });
    // Force usePreferences React state to re-read IDB. Without this, the
    // Carousel reads stale `preferences.signingMode === undefined` for the
    // remainder of this session and shows the guardian "Create persona"
    // AddCard variant instead of the paired-child "Personas are managed
    // for you" empty state; the persona-inventory consumer and auto-
    // unlock prompt also gate on signingMode and silently no-op until
    // the next full reload. The bunker-setup effect reads prefs straight
    // from IDB so it's unaffected, but every consumer that reads from
    // React state breaks. See systematic-debugging session 2026-05-16.
    await reloadPreferences();
    // Store the raw URI byte-for-byte as scanned. Re-encoding from `parsed`
    // fields risks drift vs. whatever the guardian's `buildPairingURI`
    // produced (URLSearchParams vs encodeURIComponent differ on spaces /
    // reserved chars). BunkerSigner.fromBunker parses this exact string.
    await savePairedChild({
      bunkerUri: rawUri,
      clientKeypair: { publicKey: clientPubHex, privateKey: clientPrivHex },
      dependantPubkey: parsed.dependantPubkey,
      dependantName: parsed.dependantName,
      pairedAt: now,
      guardianPubkey: parsed.guardianPubkey,
    }, key);

    setPendingEncryptionKey(key);
  }, [reloadPreferences]);

  const [pairChildFlow, setPairChildFlow] = useState(false);

  /**
   * Paired-child re-pair handler. When the
   * guardian's per-dep bunker endpoint has been revoked + regenerated
   * (typically because the guardian replaced their phone), the kid's
   * `PairedChildRecord` still points at the dead endpoint. This handler
   * lets the kid scan a fresh QR and update the record in place,
   * preserving PIN, audit cache, persona-inventory revision cache, etc.
   *
   * The mismatch gate (PairChildOnboarding `expectedDependantPubkey`
   * prop) already filtered out codes intended for a different
   * dependant; here we just trust the parser and write.
   *
   * After the IDB update, tear down the existing bunker backend and
   * bump `pairedChildBumpCounter` (declared near other state above) to
   * force the bunker-setup effect to re-run with the fresh record. The
   * connect handshake will use the new secret and the guardian will
   * bind this device's NEW client pubkey.
   */
  const handleRepairChild = useCallback(async (parsed: import('./lib/pairing-uri').PairingURIParams, rawUri: string) => {
    if (!encryptionKey) throw new Error('Please unlock first.');
    if (!identity) throw new Error('No identity loaded.');
    if (parsed.dependantPubkey.toLowerCase() !== identity.id.toLowerCase()) {
      // Defence-in-depth — PairChildOnboarding already gates on this.
      throw new Error('This code is for a different account.');
    }
    // Preserve the existing client keypair across re-pair. Rotation was
    // considered (for correlation-surface reduction) but rejected: it
    // breaks two things downstream — (1) `usePersonaInventory` caches a
    // `LocalSigningBackend` over the client privkey by dependant pubkey,
    // and a fresh keypair under the same pubkey leaves a stale backend
    // that can't decrypt the new guardian endpoint's NIP-44 envelopes;
    // (2) the kid's existing on-relay audit gift-wraps are encrypted to
    // the OLD client pubkey — rotating loses history. The new guardian
    // endpoint will bind whatever client pubkey turns up, so reusing
    // the existing one is fine. Verified by code review on 2026-05-16
    // before live-test.
    const existingRecord = await loadPairedChild(identity.id, encryptionKey);
    if (!existingRecord) throw new Error('No existing pairing to repair.');
    await repairPairedChild(
      identity.id,
      rawUri,
      existingRecord.clientKeypair,
      encryptionKey,
      parsed.guardianPubkey,
    );
    // Drop the cached persona-inventory revision so the next consumer
    // fetch isn't blocked by a stale revision counter (the new guardian
    // device may republish at a smaller revision if clocks differ).
    await clearPairedChildPersonaRevision().catch(() => { /* tolerated */ });
    // Force the bunker-setup effect to rebuild from the new record.
    if (bunkerBackend) {
      bunkerBackend.destroy();
      setBunkerBackend(null);
    }
    setSignerStatus(null);
    setPairedChildBumpCounter(n => n + 1);
  }, [encryptionKey, identity, bunkerBackend]);

  /**
   * Child-direct Heartwood pairing, child side (spec §4 steps 2 and 5; A2,
   * A3, A23). Runs the whole pairing — a FRESH client keypair every attempt,
   * nostrconnect on the Heartwood relays, request on the rail relay, check
   * words, guardian reply, handshake pinned to the offered persona — and
   * persists only on success. The handshake backend is torn down afterwards;
   * the paired-child signer effect reconnects from the stored secret-free
   * `bunker://<persona>` and starts the router probe as usual.
   *
   * `repair` updates the existing install in place (same dependant, new
   * client keypair and slot); otherwise a fresh stub identity is written and
   * SetupAuth follows.
   *
   * `source` is the scanned/pasted offer (QR + relay), or a `{ tap }` channel
   * (NFC tap then Bluetooth): the offer arrives over the link, the request goes
   * over it, the reply is read off the link and the relay, and no check words
   * are shown. Every check after that is the same code. The tap channel is
   * closed however this ends.
   */
  const handlePairChildDirect = useCallback(async (source: ChildPairOffer | { tap: ChildTapChannel }, ctl: DirectPairControl, repair: boolean) => {
    const tap = 'tap' in source ? source.tap : null;
    try {
      const offer: ChildPairOffer = 'tap' in source ? await awaitTapOffer(source.tap, () => Math.floor(Date.now() / 1000), { signal: ctl.signal }) : source;
      if (repair) {
        if (!encryptionKey || !identity) throw new Error('Please unlock first.');
        if (offer.dependant !== identity.id.toLowerCase()) throw new Error('This code is for a different account.');
      }
      const relayDeps = {
        publish: (ev: import('signet-protocol').NostrEvent, relays: string[]) => publishEvent(ev, { relays }),
        subscribe: (filters: import('signet-protocol').NostrFilter[], relays: string[], onEvent: (ev: import('signet-protocol').NostrEvent) => void) => subscribeEvents(filters, relays, onEvent),
      };
      const result = await runChildDirectPairing(offer, {
        ...(tap ? childTapDeps(relayDeps, tap) : relayDeps),
        handshake: async (clientPriv, ncUri, expected, timeoutMs, signal) => {
          const b = new BunkerSigningBackend(clientPriv);
          try { return await b.acceptNostrConnect(ncUri, expected, timeoutMs, signal); }
          finally { b.destroy(); }
        },
        connectPaired: async (clientPriv, persona, relays, timeoutMs, signal) => {
          const b = new BunkerSigningBackend(clientPriv);
          try { return await b.connectAsPairedClient(persona, relays, timeoutMs, signal); }
          finally { b.destroy(); }
        },
        nowS: () => Math.floor(Date.now() / 1000),
      }, { onCheckWords: ctl.onCheckWords, signal: ctl.signal, via: tap ? 'tap' : 'qr' });

      const now = Math.floor(Date.now() / 1000);
      const personaName = result.personas.find(p => p.pubkey === offer.persona)?.name || offer.name;
      const record = {
        bunkerUri: result.bunkerUri,
        clientKeypair: result.clientKeypair,
        dependantPubkey: offer.dependant,
        dependantName: offer.name,
        pairedAt: now,
        guardianPubkey: offer.guardian,
        hasPaired: true,
        mode: 'heartwood-direct' as const,
        railPubkey: offer.rail,
        personaPubkey: offer.persona,
        hwRelays: offer.hwRelays,
        railRelay: offer.relay,
        personas: result.personas,
      };

      if (repair && encryptionKey && identity) {
        await saveIdentityEncrypted({
          ...identity,
          persona: { ...identity.persona, publicKey: offer.persona, privateKey: '', displayName: identity.persona.displayName || personaName },
          // A50: a stale stub that put the bound persona in the NP slot is cleared.
          ...(identity.naturalPerson.publicKey.toLowerCase() === offer.persona
            ? { naturalPerson: { ...identity.naturalPerson, publicKey: '' }, naturalPersonActive: false } : {}),
          primaryKeypair: 'persona',
        }, encryptionKey);
        // A27: retire the old pairing's router and backends BEFORE the new
        // record is used — bump the generation so an in-flight probe for the
        // old client cannot install itself afterwards.
        bunkerRouterGenRef.current++;
        signerAttemptGenRef.current++; // supersede any signer attempt still in flight
        setBunkerRouter((prev) => { prev?.destroy(); return null; });
        setRouterProbeState(null);
        if (bunkerBackend) {
          bunkerBackend.destroy();
          setBunkerBackend(null);
        }
        setSignerStatus(null);
        await savePairedChild(record, encryptionKey);
        await savePreferences(childDirectRelayPreferences(await getPreferences(), offer.relay)); // A56
        await reloadPreferences();
        await clearPairedChildPersonaRevision().catch(() => { /* tolerated */ });
        await setBackgroundBunkerEnabled(true).catch(() => { /* the toggle stays available */ });
        await reloadIdentity();
        setPairedChildBumpCounter(n => n + 1);
        return;
      }

      const key = generateEncryptionKey();
      // A50: the stub never puts the bound persona in the real-identity slot.
      const identityRecord = childDirectStubIdentity(offer, result.personas, now);
      await saveIdentityEncrypted(identityRecord, key);
      await savePreferences({
        // A56: every guardian→child rail is read on the offer's relay.
        ...childDirectRelayPreferences(await getPreferences(), offer.relay),
        activeAccountId: offer.dependant,
        signingMode: 'paired-child',
        // §8: the child's bunker keeps its games signed in with the screen off
        // — on by default after a direct pairing (APK; ignored on the web).
        backgroundBunkerEnabled: true,
      });
      await reloadPreferences();
      await savePairedChild(record, key);
      setPendingEncryptionKey(key);
    } finally { tap?.end(); }
  }, [encryptionKey, identity, bunkerBackend, reloadIdentity, reloadPreferences, setBackgroundBunkerEnabled]);

  const handleDeleteIdentity = useCallback(async ({ takeDownOnNostr }: { takeDownOnNostr: boolean }) => {
    // Proof-of-presence gate: the most destructive action in the app must cost
    // an unlock. Falls through only if no PIN/biometric was ever set up.
    if (isAuthSetUp()) {
      const key = await requestFreshAuth({ purpose: 'delete-my-signet' });
      if (!key) return;
    }

    // Native only: tear down the foreground bunker service before wiping
    // IDB. Without this, the FGS keeps running post-delete and
    // BootReceiver re-arms it across reboots, polling the relay for the
    // just-deleted pubkeys. Best-effort — deletion proceeds regardless.
    if (isNativeApp()) {
      try { await SignetNative.stopBunkerService(); } catch { /* best-effort */ }
      setBackgroundServing(false);
    }

    // §6.9 best-effort public-profile retraction. Before wiping IDB, fire a
    // kind-5 + tombstone-kind-0 for every keypair slot with
    // `publicProfile.enabled === true && lastEventId`. Parallel, 5s total
    // budget — deletion proceeds regardless of relay outcome (success /
    // timeout / reject). Without this the relay would keep the kind-0
    // forever after local wipe, leaving the user's public profile online
    // with no way for them to reach it.
    // A42: a direct child signs nothing here — its slots live on the family
    // Heartwood behind the gate, and the guardian manages their profiles.
    // The whole block is opt-in: a phone-only removal publishes nothing.
    // A paired child's phone holds none of the guardian's published profiles to take down.
    if (takeDownOnNostr && identity && !childDirect && !isPairedChild) {
      const relayUrl = preferences.relayUrl ?? DEFAULT_RELAY_URL;
      const retractions: Array<Promise<unknown>> = [];

      const tryRetract = (slot: {
        publicKey?: string;
        privateKey?: string;
        publicProfile?: import('./types').PersonaPublicProfile;
      }) => {
        const pp = slot.publicProfile;
        if (!pp?.enabled || !pp.lastEventId) return;
        // Bunker mode (or any slot with stripped local key material) has no
        // `slot.privateKey` — every slot in bunker mode, in fact — so a local-
        // key-only check here would retract nothing and the account would be
        // wiped with the public profile still live and unrecoverable. Fall
        // back to the router's per-slot route, same Task-8 pattern used by
        // `publishPersonaProfile`/`retractPersonaProfile` above. Router-sourced
        // backend is a SHARED, CACHED route — only a locally-constructed
        // (owned) backend may be destroy()'d.
        const owned = !!slot.privateKey;
        const backend: DecryptingSigningBackend | null = owned
          ? (() => { try { return new LocalSigningBackend(slot.privateKey!); } catch { return null; } })()
          : (bunkerRouter?.backendFor(slot.publicKey) ?? null);
        if (!backend) return;
        const targetRelay = pp.lastPublishedRelay || relayUrl;
        retractions.push(
          retractPublicProfile(pp.lastEventId, backend, targetRelay, pp.lastPublishedAt)
            .finally(() => { if (owned) backend.destroy(); }),
        );
      };
      tryRetract(identity.naturalPerson);
      tryRetract(identity.persona);
      if (identity.professionalPersona) tryRetract(identity.professionalPersona);
      for (const ep of identity.extraPersonas ?? []) tryRetract(ep);

      // Dep slots: every dep persona the guardian still has on this device.
      for (const dep of dependants) {
        tryRetract(dep.naturalPerson);
        tryRetract(dep.persona);
        for (const ep of dep.extraPersonas ?? []) tryRetract(ep);
      }

      // B/I7: revocation tombstones for every active contacts-v2 grant, in the
      // SAME 5 s budget. `purgeAllUserData` drops the rail keys a moment from
      // now, so this is the last point at which a tombstone can be published
      // at all — without it a connected app keeps reading the owner's whole
      // directory for up to seven days after the identity is deleted.
      retractions.push(...await tombstoneGrantsFor(() => true, false));

      if (retractions.length > 0) {
        try {
          await Promise.race([
            Promise.allSettled(retractions),
            new Promise(resolve => setTimeout(resolve, 5_000)),
          ]);
        } catch { /* non-fatal — proceed with deletion */ }
      }
    }

    // Operator credential lives in the `identity` store, so the purge below
    // covers it — explicit for symmetry with deleteBunkerSecret call sites.
    try { await deleteHeartwoodOperator(); } catch { /* purge below covers it */ }
    await purgeAllUserData();
    clearAuthData();
    setEncryptionKey(null);
    window.location.reload();
  }, [requestFreshAuth, identity, dependants, preferences.relayUrl, bunkerRouter, tombstoneGrantsFor, childDirect]);

  const handleConnectSigner = useCallback(async (bunkerUri: string) => {
    if (!encryptionKey) return;
    if (!identity) return;
    // Backup gate: deleting the mnemonic below is irreversible without a
    // prior backup. Enforce here, not just in the UI, so any caller-path
    // hits the same check.
    if (!identity.backedUp) {
      throw new Error('Identity must be backed up before connecting a signer');
    }

    // Generate a new client secret
    const clientSecret = generateBunkerClientSecret();

    // Save encrypted client secret
    await saveBunkerSecret(clientSecret, encryptionKey);

    // Create and connect bunker backend
    const bunker = new BunkerSigningBackend(clientSecret);
    try {
      await bunker.connect(bunkerUri, 30_000);
    } catch (err) {
      await deleteBunkerSecret();
      bunker.destroy();
      throw err;
    }

    // Strip local signing material BEFORE committing bunker preferences.
    // If the encrypted save fails, roll back: the bunker secret is deleted,
    // preferences stay on 'local', and the caller sees an error. This way
    // the app can never end up in "bunker mode with local mnemonic still
    // on disk" — the scenario that would silently defeat the whole point
    // of moving root-key custody to Heartwood.
    try {
      const stripped: import('./types').SignetIdentity = {
        ...identity,
        mnemonic: '',
        naturalPerson: { ...identity.naturalPerson, privateKey: '' },
        persona: { ...identity.persona, privateKey: '' },
        extraPersonas: identity.extraPersonas?.map((ep) => ({ ...ep, privateKey: '' })),
      };
      await saveIdentityEncrypted(stripped, encryptionKey);
    } catch (err) {
      await deleteBunkerSecret();
      bunker.destroy();
      throw err;
    }

    // Save preferences now that local keys are gone — switching signingMode
    // before the strip would open a crash window where the next unlock
    // finds bunker-mode preferences but still-present local keys. M1:
    // encrypt the new bunkerUri at rest.
    const prefs = await getPreferences(encryptionKey);
    await savePreferences({ ...prefs, signingMode: 'bunker', bunkerUri }, encryptionKey);

    // Destroy local backends, switch to bunker. Destroy any stale bunker
    // first to avoid leaking a live WebSocket + client secret in memory.
    if (backends) {
      backends.naturalPerson.destroy();
      backends.persona.destroy();
      setBackends(null);
    }
    // Bump unconditionally — even if bunkerRouter is currently null, an
    // earlier create() probe may still be in flight and must not install
    // a router superseded by this connect.
    bunkerRouterGenRef.current++;
    signerAttemptGenRef.current++; // supersede any signer attempt still in flight
    if (bunkerRouter) {
      bunkerRouter.destroy();
      setBunkerRouter(null);
    }
    setRouterProbeState(null);
    if (bunkerBackend) bunkerBackend.destroy();
    setBunkerBackend(bunker);
    setSignerStatus('connected');

    // Probe for Heartwood per-slot routing (auto-approved; generic
    // bunkers fail the probe and stay NP-only). Capture the generation
    // before the async probe so a stale/out-of-order resolution discards
    // its result instead of reviving a superseded router.
    startRouterProbe(bunker, clientSecret);
  }, [encryptionKey, backends, bunkerBackend, bunkerRouter, identity]);

  // --- Migration wizard (family-bunker §11.1.2) ---
  // Decomposed connect/finalize/abort so the wizard can drive enrolment +
  // verification against a freshly-paired bunker BEFORE any local key
  // material is touched. `handleConnectSigner` above stays untouched — the
  // Settings "connect a signer" path keeps using it as-is.

  const handleMigrationConnect = useCallback(async (
    bunkerUri: string,
  ): Promise<(method: string, params: string[]) => Promise<string>> => {
    if (!encryptionKey) throw new Error('Please unlock first.');
    if (!identity) throw new Error('No identity loaded.');
    // Backup gate: identical guard + message to handleConnectSigner —
    // handleMigrationFinalize strips local keys, same irreversibility
    // argument applies here.
    if (!identity.backedUp) {
      throw new Error('Identity must be backed up before connecting a signer');
    }

    const clientSecret = generateBunkerClientSecret();
    await saveBunkerSecret(clientSecret, encryptionKey);

    const backend = new BunkerSigningBackend(clientSecret);
    try {
      await backend.connect(bunkerUri, 30_000);
    } catch (err) {
      await deleteBunkerSecret();
      backend.destroy();
      throw err;
    }

    // NOT yet committed: no strip, no prefs, no state swap. The wizard
    // drives enrolment/verification against the returned request fn;
    // handleMigrationFinalize (success) or handleMigrationAbort (bail)
    // resolve this pending connection.
    migrationRef.current = { backend, clientSecret, bunkerUri };
    return (method: string, params: string[]) => backend.request(method, params);
  }, [encryptionKey, identity]);

  const handleMigrationRequestFn = useCallback((): ((method: string, params: string[]) => Promise<string>) | null => {
    if (migrationRef.current) {
      const { backend } = migrationRef.current;
      return (method: string, params: string[]) => backend.request(method, params);
    }
    // Already-bunker entry: re-run enrolment for newly-added deps without a
    // fresh pairing, over the already-connected/committed backend.
    if (bunkerBackend && signerStatus === 'connected') {
      return (method: string, params: string[]) => bunkerBackend.request(method, params);
    }
    return null;
  }, [bunkerBackend, signerStatus]);

  // Bunker-mode dependant / persona creation (family-bunker §11.1.8, D4).
  // Post-migration the phone holds no mnemonic; the device derives the new
  // identity from ITS tree over the master pairing (heartwood_derive_persona
  // is auto-approved on the app slot) and we keep public keys only.
  //
  // `bunkerRouter` is THE signal, deliberately — not `identity.mnemonic`:
  //   - it means the paired signer answered `heartwood_capabilities`, i.e. it
  //     can actually derive. A generic bunker:// signer leaves the router null,
  //     so `deviceDerive` stays undefined and the local path (with its own
  //     "guardian has no mnemonic" error) is what fires — as it must.
  //   - it describes actual signer capability, independently of when identity
  //     state refreshes after migration or a generic signer connection.
  //
  // Excluded on a paired-child install even though its router can be non-null
  // (the kid's probe reaches the family Heartwood too, §11.1.7): the derive
  // tokens are OWNER-namespace (dependant-N-np, persona-N), so a kid-side call
  // would derive a GUARDIAN slot on the device. Kid surfaces never create
  // dependants or personas, so the functions simply stay undefined there.
  const heartwoodRequestFn = useMemo<HeartwoodRequestFn | null>(() => {
    if (!bunkerBackend || !bunkerRouter || signerStatus !== 'connected') return null;
    if (preferences.signingMode === 'paired-child') return null;
    return (method, params) => bunkerBackend.request(method, params);
  }, [bunkerBackend, bunkerRouter, signerStatus, preferences.signingMode]);

  // Owner personas cross-device sync (personas-sync rail, follow-on to
  // the earlier sync-rail phases). Placed here (rather than beside the other rails
  // near useDependantsSync above) because it needs heartwoodRequestFn,
  // which is declared above this line — hooks are unconditional, so the
  // later position in the component body doesn't change render order.
  // relays: whole configured relay pool (sync-relays.ts), declared up near
  // the rest of the rail cluster (see `syncRelays` above `useContactsSync`).
  // identity: null on a paired-child install — a paired child has no
  // owner personas of its own to sync.
  const { remoteState: personasRemoteState, skipped: personasSkipped } = usePersonasSync({
    publishEnabled: legacyPrivateWrite('profiles'),
    identity: preferences.signingMode === 'paired-child' ? null : identity,
    npBackend: npBunkerBackend ?? nip07Backend ?? backends?.naturalPerson ?? null,
    relays: syncRelays,
    encryptionKey,
    // Both options key off signingMode, NOT identity.mnemonic — see the
    // same rationale on useDependantsSync above (stale mnemonic post-
    // migration would re-derive and persist real private keys).
    mnemonic: preferences.signingMode === 'bunker' ? null : (identity?.mnemonic ?? null),
    deviceHeldKeys: preferences.signingMode === 'bunker',
    heartwoodRequestFn,
    applyRemotePersonas,
  });
  const refreshPrivateVaultData = () => {
    setBotsVersion(v => v + 1);
    void reloadIdentity(); void reloadDependants(); void reloadCredentials(); void reloadGrants();
    void reloadPreferences(encryptionKey ?? undefined); void contactsV2.reload();
    const key = encryptionKey, owner = identity?.naturalPerson.publicKey;
    void Promise.all(dependants.map(async dep => [dep.id, await getChildSettings(dep.id)] as const)).then(rows => {
      if (encryptionKeyRef.current !== key || identityRef.current?.naturalPerson.publicKey !== owner) return;
      setChildSettingsMap(new Map(rows.filter((row): row is readonly [string, ChildSettingsType] => !!row[1])));
    }).catch(() => { /* Keep the current policy view until the next successful reload. */ });
    if (familyLogEnabledNow) void familyContacts.reload();
    bumpContactsGrantSet();
    // A contacts vault merge can bring pointers (or their removal): bring own pictures in line.
    void pictureRunner.runRestore();
  };
  const rotationContext = useRef({ session: privateVaultSession, activeDependant: !!activeDependant, key: encryptionKey, generation: 0 });
  const priorRotationContext = rotationContext.current;
  rotationContext.current = { session: privateVaultSession, activeDependant: !!activeDependant, key: encryptionKey,
    generation: priorRotationContext.generation + Number(priorRotationContext.session !== privateVaultSession
      || priorRotationContext.key !== encryptionKey || priorRotationContext.activeDependant !== !!activeDependant) };
  const rotatePrivateBackup = async (purpose: string): Promise<string> => {
    const root = identity?.naturalPerson.publicKey;
    if (!identity || !root || isPairedChild || activeDependant || !privateVaultSupported) throw new Error('Owner backup session required');
    const generation = rotationContext.current.generation;
    const key = await requestFreshAuth({ purpose: 'rotate-backup-key' });
    if (!key) return 'Backup key change cancelled.';
    const isCurrent = () => encryptionKeyRef.current === key && identityRef.current?.naturalPerson.publicKey === root
      && rotationContext.current.generation === generation && rotationContext.current.session === privateVaultSession && !rotationContext.current.activeDependant;
    if (!isCurrent()) return 'Backup session changed. Unlock and try again.';
    const fresh = await loadIdentityDecrypted(identity.id, key);
    if (!fresh || fresh.naturalPerson.publicKey !== root || !isCurrent()) return 'Backup session changed. Unlock and try again.';
    const jobs = await privateVaultJobs({ identity: fresh, encryptionKey: key,
      deviceHeldKeys: preferences.signingMode === 'bunker', bunker: bunkerBackend,
      // A closure merged from another device's handover ends that dependant here too.
      onDependantClosed: endDependantScope, isCurrent });
    const job = jobs.find(item => vaultPurpose(item.adapter.dataset) === purpose);
    if (!job || !isCurrent()) return 'This backup is no longer available in this session.';
    const result = await rotatePrivateVaultDataset({ ...job, ownerPubkey: root, encryptionKey: key,
      relays: syncRelays, isCurrent, now: Math.floor(Date.now() / 1000), allowInitialPublish: false });
    if (!isCurrent()) return 'Backup session changed. Check its status after unlocking.';
    refreshPrivateVaultData();
    setBotsChangeVersion(v => v + 1);
    setPrivateVaultResync(prev => ({ token: (prev?.token ?? 0) + 1, purpose }));
    if (result.state === 'complete') return 'Backup key changed and verified. Your recovery words still restore this backup.';
    if (result.state === 'unusable') return 'The key change needs attention. Existing backups are retained; the new recovery path could not be validated.';
    if (result.state === 'cancelled') return 'Backup key change interrupted. Check its status after unlocking.';
    return 'The key change is unfinished. Existing backups are retained. Use Resume key change to try again; a signed handover may also finish during sync.';
  };
  const credentialBackupSession = async () => {
    const owner = credentialBackupOwner;
    if (!owner || !identity || isPairedChild || activeDependant) return null;
    const generation = rotationContext.current.generation;
    const key = await requestFreshAuth({ purpose: 'credential-backup' });
    if (!key) return null;
    const isCurrent = () => encryptionKeyRef.current === key && identityRef.current?.naturalPerson.publicKey === owner
      && rotationContext.current.generation === generation && pageRef.current === 'settings-security';
    if (!isCurrent()) return null;
    return { owner, key, isCurrent, identityId: identity.id };
  };
  const credentialBackupSyncArgs = async ({ owner, key, isCurrent, identityId }: NonNullable<Awaited<ReturnType<typeof credentialBackupSession>>>) => {
    const fresh = await loadIdentityDecrypted(identityId, key);
    if (!fresh || !isCurrent()) throw new Error('Unlock Signet and try again.');
    const job = await legacyCredentialVaultJob({ identity: fresh, encryptionKey: key, deviceHeldKeys: preferences.signingMode === 'bunker',
      bunker: bunkerBackend, isCurrent });
    return { ...job, ownerPubkey: owner, encryptionKey: key, isCurrent, relays: syncRelays, now: Math.floor(Date.now() / 1000) };
  };
  const resyncCredentialBackup = async (isCurrent: () => boolean) => {
    if (!isCurrent()) return;
    await reloadCredentials();
    setPrivateVaultResync(prev => ({ token: (prev?.token ?? 0) + 1, purpose: vaultPurpose('credentials') }));
  };
  const configureCredentialBackup = async (words: string, confirmation: string | null) => {
    if (!supportsPrivateVaultRotationLock()) throw new Error('This browser cannot coordinate the credential backup change across tabs.');
    const restore = confirmation === null;
    if (!restore && (!credentialBackupSourceReady || !credentialsUseLegacy
      || confirmation.trim().toLowerCase().split(/\s+/).join(' ') !== words)) throw new Error('Check your existing backup and confirm the saved words.');
    const session = await credentialBackupSession();
    if (!session) return 'Backup setup cancelled.';
    const { owner, key, isCurrent } = session;
    try {
      const args = await credentialBackupSyncArgs(session);
      const mergeOlderBackup = async () => {
        const backend = legacyCredentialBackend;
        if (!isCurrent() || !backend || backend.activePublicKeyHex !== owner) throw new Error('Unlock Signet to check the older credential backup.');
        const seen = await getSyncSeen(owner, LEGACY_CREDENTIALS_TAG);
        if (!isCurrent()) throw new Error('Credential backup session ended');
        const remote = await fetchCredentialsSync(owner, backend, syncRelays.read, undefined, undefined, 'complete');
        if (!isCurrent() || remote === 'unreachable' || (seen && (!remote || remote.createdAt < seen.createdAt))) {
          throw new Error('The older credential backup could not be checked. Try again when connected.');
        }
        if (remote) await args.adapter.merge(JSON.stringify({ v: 1, credentials: remote.credentials }), remote.createdAt);
      };
      const result = await enrolProtectedCredentials(args, words.trim().toLowerCase().split(/\s+/).join(' '), restore, mergeOlderBackup);
      await resyncCredentialBackup(isCurrent);
      if (result.state === 'verified') return restore ? 'Credentials restored and verified.' : 'Protected credential backup verified.';
      if (result.state === 'unusable') return 'The protected backup needs attention. Older credential backups on this device are paused.';
      return 'Setup saved. Signet will retry the protected backup while open.';
    } finally {
      await refreshCredentialBackupMode(owner, key);
    }
  };
  const changeCredentialBackupWords = async (replacementWords?: string) => {
    if (!supportsPrivateVaultRotationLock()) throw new Error('This browser cannot coordinate the credential backup change across tabs.');
    const session = await credentialBackupSession();
    if (!session) return 'Backup word change cancelled.';
    try {
      const result = await changeProtectedCredentialBackupWords(await credentialBackupSyncArgs(session), replacementWords);
      await resyncCredentialBackup(session.isCurrent);
      if (result.state === 'verified') return 'New backup words verified. Use them on your other devices.';
      if (result.state === 'unusable') return 'The backup word change needs attention. Check the backup and relay settings.';
      return result.state === 'cancelled' ? 'Backup word change interrupted. Check its status after unlocking.' : '';
    } finally {
      await refreshCredentialBackupMode(session.owner, session.key);
    }
  };
  const enableLegacyCredentialBackup = async () => {
    const session = await credentialBackupSession();
    if (!session) return 'Backup setup cancelled.';
    const { owner, key, isCurrent } = session;
    await withPrivateVaultLock(owner, 'credentials', () => saveCredentialBackupState(owner, key, { mode: 'legacy' }, ['choose'], isCurrent));
    await refreshCredentialBackupMode(owner, key);
    return 'This device will check the older credential backups.';
  };
  // Persist resolved Heartwood vault pubkeys across unlocks (vault-pubkey-cache.ts):
  // one store per unlock key, detached on lock. Bunker mode only — no other
  // backend resolves vault keys on a device.
  useEffect(() => {
    if (!bunkerBackend) return;
    bunkerBackend.setVaultPubkeyStore(encryptionKey && preferences.signingMode === 'bunker'
      ? createVaultPubkeyStore(encryptionKey) : null);
    return () => bunkerBackend.setVaultPubkeyStore(null);
  }, [bunkerBackend, encryptionKey, preferences.signingMode]);
  // Bumped by the "Approve on Heartwood" line: one explicit re-run after the
  // device refused (usePrivateVaults stops retrying on its own).
  const [privateVaultApproveToken, setPrivateVaultApproveToken] = useState(0);
  const [privateVaultApprovalDismissed, setPrivateVaultApprovalDismissed] = useState(false);
  // Bumped after a backup-key rotation so the rotated dataset's row re-reads its key version (#198).
  const [privateVaultResync, setPrivateVaultResync] = useState<{ token: number; purpose: string } | null>(null);
  const credentialBackupPurpose = vaultPurpose('credentials');
  const protectedBackupUsesOwnSchedule = privateVaultSupported && preferences.signingMode === 'bunker'
    && ['enrolling', 'protected', 'rotating', 'retired'].includes(credentialBackupMode);
  const protectedBackupChange = useMemo(() => Symbol(), [credentialBackupMode, credentials, identity, dependants]);
  const [protectedBackupStatus, setProtectedBackupStatus] = useState<{
    session: string; unlockKey: string; result: PrivateVaultHealth['datasets'][string];
  } | null>(null);
  const refreshModeAfterCredentialSync = (health: PrivateVaultHealth) => {
    const state = health.datasets[credentialBackupPurpose]?.state;
    if (health.phase === 'idle' && credentialBackupOwner && encryptionKey
      && ((['enrolling', 'rotating'].includes(credentialBackupMode) && state === 'verified')
        || (['enrolling', 'protected', 'rotating'].includes(credentialBackupMode) && state === 'unusable'))) {
      void refreshCredentialBackupMode(credentialBackupOwner, encryptionKey);
    }
  };
  usePrivateVaults({
    sessionKey: identity && encryptionKey ? privateVaultSession : null,
    ownerPubkey: identity?.naturalPerson.publicKey ?? null,
    encryptionKey,
    supported: privateVaultSupported,
    ready: contactsImport.status === 'done' && !dependantsLoading
      && (preferences.signingMode !== 'bunker' || signerStatus === 'connected')
      && !ownerHoldsBackups,
    migrationReady: (credentialBackupSourceReady || ['choose', 'enrolling', 'protected', 'rotating', 'retired'].includes(credentialBackupMode))
      && [personasRemoteState, dependantsRemoteState, grantsRemoteState,
        contactsRemoteState, contactsV2RemoteState, contactsGrantsRemoteState]
        .every(state => state === 'present' || state === 'never-seen'),
    changeToken: JSON.stringify([botsChangeVersion, personasRemoteState, dependantsRemoteState, credentialsRemoteState, credentialBackupMode, grantsRemoteState,
      contactsRemoteState, contactsV2RemoteState, contactsGrantsRemoteState, contactsChangeToken, contactsGrantsSetVersion,
      identity?.persona.displayName, identity?.naturalPerson.displayName,
      identity ? profilesChangeWire(identity) : null,
      dependants.map(dependantChangeWire), credentials?.map(c => c.id), grantsForSync,
      portableSettingsValues(preferences), [...childSettingsMap].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)]),
    approveToken: privateVaultApproveToken,
    resync: privateVaultResync,
    // A sign-in gets the Heartwood first: while one is on screen or being
    // signed, no new vault request goes to the device (its cards would queue
    // ahead of, or beside, the sign-in's own). Bunker mode only — local-key
    // vault work never touches a device.
    paused: preferences.signingMode === 'bunker' && (pendingAuthRequest !== null || authApprovalInFlightKey !== null || heartwoodOwner.busy),
    relays: syncRelays,
    jobs: async isCurrent => (await privateVaultJobs({ identity: identity!, encryptionKey: encryptionKey!,
      deviceHeldKeys: preferences.signingMode === 'bunker', bunker: bunkerBackend,
      // A closure merged from another device's handover ends that dependant here too.
      onDependantClosed: endDependantScope, isCurrent }))
      .filter(job => !protectedBackupUsesOwnSchedule || job.adapter.dataset !== 'credentials'),
    onMerged: refreshPrivateVaultData,
    onHealth: health => {
      setPrivateVaultStatus({ session: privateVaultSession, health });
      refreshModeAfterCredentialSync(health);
    },
  });
  // Once protected, credential sync uses the saved backup key and never queues a Heartwood card.
  usePrivateVaults({
    sessionKey: identity && encryptionKey ? privateVaultSession : null,
    ownerPubkey: credentialBackupOwner ?? null,
    encryptionKey,
    supported: protectedBackupUsesOwnSchedule,
    ready: !dependantsLoading,
    changeToken: protectedBackupChange,
    resync: privateVaultResync?.purpose === credentialBackupPurpose ? privateVaultResync : null,
    relays: syncRelays,
    jobs: async isCurrent => [protectedCredentialVaultJob({ identity: identity!, encryptionKey: encryptionKey!, isCurrent })],
    onMerged: reloadCredentials,
    onHealth: health => {
      const result = health.datasets[credentialBackupPurpose];
      setProtectedBackupStatus(result && encryptionKey ? { session: privateVaultSession, unlockKey: encryptionKey, result } : null);
      refreshModeAfterCredentialSync(health);
    },
  });
  // A failed contacts import keeps `ready` false, so no cycle starts and the
  // hook can only ever say "checking". Only the backup status reads this.
  const privateVaultStatusHealth: PrivateVaultHealth = contactsImport.status === 'error'
    ? { ...privateVaultHealth, stopped: 'contacts-import' } : { ...privateVaultHealth };
  if (protectedBackupUsesOwnSchedule) {
    const { [credentialBackupPurpose]: earlierCredentialStatus, ...otherDatasets } = privateVaultHealth.datasets;
    privateVaultStatusHealth.datasets = otherDatasets;
    if (protectedBackupStatus?.session === privateVaultSession && protectedBackupStatus.unlockKey === encryptionKey) {
      privateVaultStatusHealth.datasets[credentialBackupPurpose] = protectedBackupStatus.result;
      if (privateVaultStatusHealth.total !== undefined && !earlierCredentialStatus) privateVaultStatusHealth.total++;
    }
  }
  // Which session's warning is on screen, so a re-check can't unmount it.
  const privateVaultWarningSession = useRef<string | null>(null);
  const privateVaultWarning = !!encryptionKey && privateVaultSupported
    && privateVaultWarningVisible(privateVaultStatusHealth, privateVaultWarningSession.current === privateVaultSession);
  privateVaultWarningSession.current = privateVaultWarning ? privateVaultSession : null;
  // "N imported personas could not be added here" banner is dismissable
  // but reappears next unlock if still relevant — reset alongside lock.
  const [personasSkippedDismissed, setPersonasSkippedDismissed] = useState(false);
  // Scenario (e): the post-restore "no backup found" line is dismissable and
  // session-scoped, like the skipped-personas note.
  const [restoreNoBackupDismissed, setRestoreNoBackupDismissed] = useState(false);
  useEffect(() => {
    if (!encryptionKey) {
      setPersonasSkippedDismissed(false);
      setRestoreNoBackupDismissed(false);
      setPrivateVaultApprovalDismissed(false);
      restoredThisSessionRef.current = false;
      // M5: the family-contacts Tier-1 gate is per-unlock, not per-session —
      // a lock must force the next visit back through requestAuth.
      setFamilyContactsUnlocked(false);
      // N3: after I2, childSettingsMap holds every dependant's row (not just
      // the active one) — encrypted data held in React state must not
      // survive a lock, same as every other decrypted-on-unlock cache here.
      setChildSettingsMap(new Map());
    }
  }, [encryptionKey]);

  const HEARTWOOD_UNREACHABLE_DERIVE_COPY =
    "Your Heartwood isn't reachable yet. Check it's switched on and online, then try again.";

  const dependantDeviceDerive = useMemo<DependantDeviceDerive | undefined>(() => {
    // Same paired-child exclusion as heartwoodRequestFn — a kid install can
    // have a non-null router, and undefined (not a throwing stub) is the right
    // shape there, so useDependants takes the local path and its own error.
    if (preferences.signingMode === 'paired-child') return undefined;
    // Bunker mode with no router yet (the Heartwood was unreachable when this
    // phone unlocked): there is no mnemonic to fall back to, so say what is
    // actually wrong instead of letting useDependants report "no mnemonic".
    if (!bunkerRouter) {
      if (preferences.signingMode !== 'bunker') return undefined;
      return async () => { throw new Error(HEARTWOOD_UNREACHABLE_DERIVE_COPY); };
    }
    if (!heartwoodRequestFn) {
      return async () => { throw new Error("Your Heartwood signer isn't connected. Connect it in Settings → Advanced, then add the dependant."); };
    }
    return (path) => deriveDependantOnDevice(heartwoodRequestFn, path);
  }, [bunkerRouter, heartwoodRequestFn, preferences.signingMode]);

  const extraPersonaDeviceDerive = useMemo<ExtraPersonaDeviceDerive | undefined>(() => {
    if (preferences.signingMode === 'paired-child') return undefined; // see dependantDeviceDerive
    if (!bunkerRouter) {
      if (preferences.signingMode !== 'bunker') return undefined;
      return async () => { throw new Error(HEARTWOOD_UNREACHABLE_DERIVE_COPY); };
    }
    if (!heartwoodRequestFn) {
      return async () => { throw new Error("Your Heartwood signer isn't connected. Connect it in Settings → Advanced, then add the persona."); };
    }
    return (name) => deriveExtraPersonaOnDevice(heartwoodRequestFn, name);
  }, [bunkerRouter, heartwoodRequestFn, preferences.signingMode]);
  // While a persona derive is with the Heartwood (it waits for a hold), the add
  // screens say so under their busy label. Counted only when the derive is
  // actually called — local keys never call it, so never show the hint.
  const [heartwoodHoldCount, setHeartwoodHoldCount] = useState(0);
  const extraPersonaDeviceDeriveTracked = useMemo<ExtraPersonaDeviceDerive | undefined>(() => (
    extraPersonaDeviceDerive && preferences.signingMode === 'bunker' && bunkerRouter && heartwoodRequestFn
      ? trackDeviceDerive(extraPersonaDeviceDerive, d => setHeartwoodHoldCount(n => Math.max(0, n + d)))
      : extraPersonaDeviceDerive
  ), [extraPersonaDeviceDerive, preferences.signingMode, bunkerRouter, heartwoodRequestFn]);

  const handleMigrationFinalize = useCallback(async (verifiedSlots: EnrolmentSlot[]) => {
    migrationFinalizeInFlightRef.current = true;
    try {
    if (!encryptionKey) throw new Error('Please unlock first.');
    if (!identity) throw new Error('No identity loaded.');

    // Strip EXACTLY the verified slot set — the wizard passes the slots
    // that actually round-tripped and verified against the device this
    // run, not a recomputed plan. This is what makes the strip immune to
    // missing-pubkey slots, a vacuous zero-slot plan, and a dependant
    // merged in mid-ceremony by cross-device sync: any of those produce a
    // token that's simply absent from `verifiedTokens`, so the
    // corresponding key survives.
    const verifiedTokens = new Set(verifiedSlots.map((s) => s.token));

    // Capture originals BEFORE any write — rollback restores from these,
    // never from post-write state.
    const originalIdentity = identity;
    const originalDeps = [...dependants];
    let originalPro = await loadProPersonaDecrypted(encryptionKey);

    // Each stripped dependant as it was stored just before its strip (read in
    // the dependant write queue), for the rollback.
    const strippedOriginals: DependantIdentity[] = [];
    try {
      // 1. Strip the identity record — mnemonic + NP/Persona/Pro/
      // tree-derived-extras private keys whose token verified.
      await saveIdentityEncrypted(stripIdentityKeys(originalIdentity, verifiedTokens), encryptionKey);

      // 2. Strip the separate Pro-persona row. This row (PRO_PERSONA_KEY in
      // db.ts) is the canonical store for the Pro private key; pubkey +
      // metadata live on the identity record's professionalPersona slot,
      // already stripped above. Only touch it if a row actually exists AND
      // the 'professional' token verified this run — a pro row can exist
      // while pro was never in the plan (missing-pubkey) or never verified.
      if (originalPro !== null && verifiedTokens.has('professional')) {
        await saveProPersonaEncrypted('', encryptionKey);
      }

      // 3. Strip each tree-derived dependant against the verified set.
      // stripDependantKeys returns null for an imported dependant OR a
      // dependant with no verified tokens this run — leave it untouched,
      // don't save.
      for (const { id: depId } of originalDeps) {
        let original: DependantIdentity | null = null;
        const saved = await mutateDependantRecord(depId, encryptionKey, fresh => {
          original = fresh;
          return fresh ? stripDependantKeys(fresh, verifiedTokens) : null;
        });
        if (saved && original) strippedOriginals.push(original);
      }
    } catch (err) {
      // Rollback: best-effort, each restore in its own try so one restore
      // failure doesn't abandon the rest. Restore identity, then the pro
      // record, then every already-stripped dep's original; then tear down
      // a pending (not-yet-committed) migration connection if one exists;
      // then rethrow the ORIGINAL error.
      try { await saveIdentityEncrypted(originalIdentity, encryptionKey); } catch { /* best-effort */ }
      if (originalPro !== null) {
        try { await saveProPersonaEncrypted(originalPro, encryptionKey); } catch { /* best-effort */ }
      }
      for (const orig of strippedOriginals) {
        // Put back only the private keys the strip removed, onto the record as
        // it is now, so an edit that landed meanwhile is kept.
        try {
          await mutateDependantRecord(orig.id, encryptionKey, cur => cur && restoreDependantPrivateKeys(cur, orig));
        } catch { /* best-effort */ }
      }
      if (migrationRef.current) {
        const pending = migrationRef.current;
        migrationRef.current = null;
        try { await deleteBunkerSecret(); } catch { /* best-effort */ }
        pending.backend.destroy();
      }
      throw err;
    }

    // Durable deletion succeeded: clear existing objects before any further
    // await, including refs held by older render closures. Failed writes above
    // retain the originals for rollback. This is reference cleanup, not secure
    // erasure of immutable strings or historical storage copies.
    const removedKeys = clearMigratedKeyReferences(originalIdentity, [...originalDeps, ...strippedOriginals], verifiedTokens);
    originalPro = null;
    backendsIdentityId.current = null;
    for (const backend of [backends?.naturalPerson, backends?.persona, proBackend, extraBackend]) {
      if (backend?.type === 'local' && removedKeys.has(backend.activePublicKeyHex)) backend.destroy();
    }
    if (proBackend?.type === 'local' && removedKeys.has(proBackend.activePublicKeyHex)) setProBackend(null);
    if (extraBackend?.type === 'local' && removedKeys.has(extraBackend.activePublicKeyHex)) setExtraBackend(null);
    if (!originalIdentity.mnemonic) {
      for (const backend of railBackends.values()) backend.destroy();
      setRailBackends(new Map());
    }

    // Save preferences now that local keys are gone — switching signingMode
    // before the strip would open a crash window where the next unlock
    // finds bunker-mode preferences but still-present local keys (same
    // ordering rationale as handleConnectSigner). bunkerUri comes from the
    // pending migration connection; for an already-bunker entry prefs are
    // already committed, so this falls back to the existing value (no-op).
    //
    // Everything from here on runs AFTER the strip block has committed —
    // there is no rollback path left (keys are already gone from local
    // storage). Errors here are marked `postStrip` so the wizard can show
    // the "your keys already moved, just re-run migration" copy instead of
    // "nothing was committed" (which would be false).
    try {
      const prefs = await getPreferences(encryptionKey);
      const bunkerUri = migrationRef.current?.bunkerUri ?? prefs.bunkerUri;
      await savePreferences({ ...prefs, signingMode: 'bunker', bunkerUri }, encryptionKey);

      // Backend swap — fresh-pairing entry only (mirrors handleConnectSigner
      // steps 9-10 exactly). An already-bunker entry keeps its already-
      // committed `bunkerBackend`; migrationRef was never set in that case.
      if (migrationRef.current) {
        const { backend, clientSecret } = migrationRef.current;

        // Destroy local backends, switch to bunker. Destroy any stale bunker
        // first to avoid leaking a live WebSocket + client secret in memory.
        if (backends) {
          backends.naturalPerson.destroy();
          backends.persona.destroy();
          setBackends(null);
        }
        // Bump unconditionally — even if bunkerRouter is currently null, an
        // earlier create() probe may still be in flight and must not install
        // a router superseded by this connect.
        bunkerRouterGenRef.current++;
        signerAttemptGenRef.current++; // supersede any signer attempt still in flight
        if (bunkerRouter) {
          bunkerRouter.destroy();
          setBunkerRouter(null);
        }
        setRouterProbeState(null);
        if (bunkerBackend) bunkerBackend.destroy();
        setBunkerBackend(backend);
        setSignerStatus('connected');

        // Probe for Heartwood per-slot routing (auto-approved; generic
        // bunkers fail the probe and stay NP-only). Capture the generation
        // before the async probe so a stale/out-of-order resolution discards
        // its result instead of reviving a router superseded by a later
        // connect or a lock.
        startRouterProbe(backend, clientSecret);

        migrationRef.current = null;
      }

      // Replace identity/dependant state with the persisted keyless records.
      await reloadIdentity();
      await reloadDependants();
      // And preferences, so `signingMode === 'bunker'` is visible to the
      // React tree this session (operator-key row, petitions toggle,
      // "Connected to Heartwood signer" copy) rather than only after the
      // next reload. The prefs row was already committed above.
      await reloadPreferences(encryptionKey);
    } catch (err) {
      const normalized = err instanceof Error ? err : new Error(String(err));
      (normalized as Error & { postStrip?: boolean }).postStrip = true;
      throw normalized;
    }
    } finally {
      migrationFinalizeInFlightRef.current = false;
    }
  }, [encryptionKey, identity, dependants, backends, proBackend, extraBackend, railBackends, bunkerBackend, bunkerRouter, reloadIdentity, reloadDependants, reloadPreferences]);

  const handleMigrationAbort = useCallback(async () => {
    // finalize owns the pending backend's fate; an abort during finalize
    // would yank migrationRef mid-swap.
    if (migrationFinalizeInFlightRef.current) return;
    if (!migrationRef.current) return;
    const pending = migrationRef.current;
    migrationRef.current = null;
    await deleteBunkerSecret();
    pending.backend.destroy();
  }, []);

  const handleDisconnectSigner = useCallback(async () => {
    // Destroy per-slot router before the primary backend it routes over.
    // Bump the generation unconditionally — an earlier create() probe may
    // still be in flight (bunkerRouter still null) and must not install a
    // router after this explicit disconnect.
    bunkerRouterGenRef.current++;
    signerAttemptGenRef.current++; // supersede any signer attempt still in flight
    if (bunkerRouter) {
      bunkerRouter.destroy();
      setBunkerRouter(null);
    }
    setRouterProbeState(null);
    // Destroy bunker backend
    if (bunkerBackend) {
      bunkerBackend.destroy();
      setBunkerBackend(null);
    }

    // Clear preferences
    const prefs = await getPreferences();
    // The style on file belonged to the pairing we are leaving.
    await savePreferences({ ...prefs, signingMode: 'local', bunkerUri: undefined, heartwoodOwnerStyle: undefined, heartwoodOwnerActAs: undefined });

    // Delete bunker secret
    await deleteBunkerSecret();
    // Vault pubkeys resolved on the device we just walked away from.
    try { await deleteHeartwoodVaultPubkeys(); } catch { /* a stale row only ever misses under another master */ }

    // The operator key manages the device we just walked away from — drop
    // it too (stops the kind-24134 client and deletes the encrypted row).
    await forgetHeartwoodOperator();

    setSignerStatus(null);
  }, [bunkerBackend, bunkerRouter, forgetHeartwoodOperator]);

  const handleUpdateDependantName = useCallback(async (name: string) => {
    if (!activeDependant) return;
    await updateDependantName(activeDependant.id, name);
  }, [activeDependant, updateDependantName]);

  const handleUpdateAutonomyStage = useCallback(async (stage: import('./types').AutonomyStage) => {
    if (!activeDependant) return;
    await updateAutonomyStage(activeDependant.id, stage);
  }, [activeDependant, updateAutonomyStage]);

  const handleUpdateAuditVisibility = useCallback(async (
    override: import('./lib/audit-visibility').AuditVisibilityOverride,
  ) => {
    if (!activeDependant) return;
    await updateAuditVisibility(activeDependant.id, override);
  }, [activeDependant, updateAuditVisibility]);

  /**
   * §6.9-equivalent best-effort retract for every persona slot on a single
   * dependant. The dep is about to be removed — once `removeDependant`
   * runs, the signing keys are gone with the record and there is no
   * recovery path for any kind-0 still live on the relay. Same parallel +
   * 5s budget shape as `handleDeleteIdentity`; deletion proceeds
   * regardless of relay outcome.
   *
   * Defined here (not in useDependants) because retract uses
   * LocalSigningBackend + retractPublicProfile, both of which are
   * already imported into App.tsx.
   */
  const retractDepProfilesBeforePurge = useCallback(async (dep: import('./types').DependantIdentity) => {
    const relayUrl = preferences.relayUrl ?? DEFAULT_RELAY_URL;
    const retractions: Array<Promise<unknown>> = [];
    const tryOne = (slot: { publicKey?: string; privateKey?: string; publicProfile?: import('./types').PersonaPublicProfile }) => {
      const pp = slot.publicProfile;
      if (!pp?.enabled || !pp.lastEventId) return;
      // Same Task-8 router fallback as `tryRetract` in `handleDeleteIdentity`
      // above — in bunker mode dep slots have no local private key either, so
      // a local-key-only check would skip every retract and the dep's public
      // profile would stay live on the relay after the record is purged.
      const owned = !!slot.privateKey;
      const backend: DecryptingSigningBackend | null = owned
        ? (() => { try { return new LocalSigningBackend(slot.privateKey!); } catch { return null; } })()
        : (bunkerRouter?.backendFor(slot.publicKey) ?? null);
      if (!backend) return;
      const target = pp.lastPublishedRelay || relayUrl;
      retractions.push(
        retractPublicProfile(pp.lastEventId, backend, target, pp.lastPublishedAt)
          .finally(() => { if (owned) backend.destroy(); }),
      );
    };
    tryOne(dep.naturalPerson);
    tryOne(dep.persona);
    // If/when DependantIdentity gains a `professionalPersona` slot (mirroring
    // SignetIdentity), add `if (dep.professionalPersona) tryOne(dep.professionalPersona);`
    // here so the dep's Pro public profile gets retracted on removal too.
    // handleDeleteIdentity (line ~1738) already covers the user's own
    // professionalPersona; keeping the dep-side path symmetric on day one
    // of dep Pro-surface launch prevents an orphan kind-0 from going live
    // on the relay after the dep is removed.
    for (const ep of dep.extraPersonas ?? []) tryOne(ep);

    // B/I7: this dependant's own contacts-v2 grants are revoked AND
    // tombstoned before the record goes. Their rows survive the removal —
    // nothing else deletes them — so they are stamped `revokedAt` too, which
    // is what stops the publisher treating them as live against a directory
    // that no longer exists. The grant-set bump repaints the connected-apps
    // list and re-runs the rail so the revocations reach the owner's other
    // devices.
    const depDirectoryId = directoryIdForDependant(dep);
    retractions.push(...await tombstoneGrantsFor((g) => g.directoryId === depDirectoryId, true));
    bumpContactsGrantSet();

    // A60: its child rules are tombstoned, so the removal reaches the rules
    // self-rail (and nothing is left to feed the ceiling or the rail).
    if (encryptionKey) {
      try {
        const dead = tombstonesForRemovedDependant(await listChildRules(dep.id, encryptionKey), dep.id, Date.now());
        for (const r of dead) await saveChildRule(r, encryptionKey);
        if (dead.length > 0) void reloadChildRules();
      } catch { /* best effort — the rules of a removed dependant are inert */ }
    }

    // A9: the child's own phone loses its Heartwood slot with the dependant —
    // best effort, inside the same 5 s budget (§9.4 "The whole phone").
    // A24: a revoke that fails (or cannot be tried without the operator key) is
    // remembered and retried by the policy push; never swept by label.
    const operatorClient = heartwoodOperator.client;
    const cd = dep.childDevice;
    if (cd?.mode === 'heartwood-direct') {
      const key = encryptionKey;
      const remember = async () => {
        if (!key) return;
        try {
          await addPendingChildRevoke({ label: cd.slotLabel, slotIndex: cd.slotIndex, secretFingerprint: cd.secretFingerprint, dependantId: dep.id }, key);
        } catch { /* nothing more we can do on this device */ }
      };
      // §9.4: the unpaired notice goes out before the revoke (best effort).
      const railPriv = dep.bunkerEndpoint?.privateKey ?? '';
      const noticeRelay = cd.railRelay ?? preferences.relayUrl ?? DEFAULT_RELAY_URL;
      const notice = (async () => {
        try {
          if (/^[0-9a-f]{64}$/.test(railPriv) && /^[0-9a-f]{64}$/.test(cd.clientPubkey) && isValidRelayUrl(noticeRelay)) {
            await publishEvent(buildUnpairedNotice(railPriv, cd.clientPubkey), { relays: [noticeRelay] });
          }
        } catch { /* the Heartwood's "unauthorised" still tells the phone */ }
      })();
      // A31: the revoke is a slot mutation — it waits its turn on the operator lock.
      retractions.push(notice.then(() => (operatorClient ? withOperatorLock(operatorClient, () => revokeChildDeviceSlot(operatorClient, dep)).catch(remember) : remember())));
    }

    if (retractions.length === 0) return;
    await Promise.race([
      Promise.allSettled(retractions),
      new Promise(resolve => setTimeout(resolve, 5_000)),
    ]).catch(() => { /* non-fatal */ });
  }, [preferences.relayUrl, bunkerRouter, tombstoneGrantsFor, bumpContactsGrantSet, heartwoodOperator.client, encryptionKey, reloadChildRules]);

  /**
   * Phase 2F shared publish helper. Resolves the per-slot signing backend
   * (LocalSigningBackend over the slot's privateKey for user extras / Pro /
   * any dep slot today — design §5.4 Phase D divergence: guardian publishes
   * for the dep until multi-key NIP-46 lands), calls `publishPublicProfile`,
   * and — on success only — persists the new `PersonaPublicProfile` state to
   * the slot via the identity / dependants hooks. Atomicity contract §5.1.3.
   *
   * Returns `{ ok, message }` so callers can surface relay errors verbatim
   * without throwing.
   */
  // "This profile was changed in another app" (#194): publishPersonaProfile
  // awaits the choice; the modal resolves it.
  const [relayProfileAsk, setRelayProfileAsk] = useState<{ changedAt: number; resolve: (c: RelayProfileChoice) => void } | null>(null);
  const askRelayProfileChoice = useCallback((changedAt: number) => new Promise<RelayProfileChoice>(resolve => {
    setRelayProfileAsk(prev => { prev?.resolve('cancel'); return { changedAt, resolve }; });
  }), []);

  const publishPersonaProfile = useCallback(async (
    slotTarget: 'natural-person' | 'persona' | 'professional-persona' | string,
    depPubkey: string | undefined,
    opts?: { displayNameOverride?: string },
  ): Promise<{ ok: boolean; message?: string }> => {
    if (!identity) return { ok: false, message: 'No identity loaded.' };
    // A42: never from a direct child's phone.
    if (childDirect) return { ok: false, message: CHILD_SIDE_COPY.guardianManages };
    // A public profile is published only from the guardian's phone, never a child's.
    if (isPairedChild) return { ok: false, message: CHILD_SIDE_COPY.publicProfileGuardianOnly };
    const relayUrl = preferences.relayUrl ?? DEFAULT_RELAY_URL;

	    // Resolve the slot config + state + signing key.
	    let slot:
	      | {
	          publicKey: string;
          privateKey: string;
          displayName: string;
          about?: string;
          pictureUrl?: string;
          pictureBlossomHash?: string;
          bannerUrl?: string;
          bannerBlossomHash?: string;
          nip05?: string;
          lud16?: string;
          website?: string;
	          publicProfile?: import('./types').PersonaPublicProfile;
	          publicProfileBase?: import('./types').PublicProfileBase;
	        }
	      | undefined;
	    const resolveOwnerSlot = (source: SignetIdentity) => {
	      if (slotTarget === 'natural-person') return source.naturalPerson;
	      if (slotTarget === 'persona') return source.persona;
	      if (slotTarget === 'professional-persona') return source.professionalPersona;
	      return source.extraPersonas?.find(p => p.publicKey === slotTarget);
	    };
	    if (depPubkey) {
	      const dep = dependants.find(d => d.id === depPubkey);
	      if (!dep) return { ok: false, message: 'Dependant not found.' };
	      if (slotTarget === 'natural-person') slot = dep.naturalPerson;
	      else if (slotTarget === 'persona') slot = dep.persona;
	      else slot = dep.extraPersonas?.find(p => p.publicKey === slotTarget);
	    } else {
	      slot = resolveOwnerSlot(identity);
	    }
	    if (!slot) return { ok: false, message: 'Slot not found.' };
	    if (slot.privateKey && !isValidHexKey(slot.privateKey) && !depPubkey && encryptionKey) {
	      const fresh = await loadIdentityDecrypted(identity.id, encryptionKey);
	      const freshSlot = fresh ? resolveOwnerSlot(fresh) : undefined;
	      if (freshSlot) slot = freshSlot;
	    }
	    if (slot.privateKey && !isValidHexKey(slot.privateKey)) {
	      return {
	        ok: false,
	        message: 'Unlock Signet to publish this profile.',
	      };
	    }
	    // Bunker mode (NP key stripped) or stripped extras — Phase D divergence:
	    // publishing as non-NP personas needs multi-key NIP-46 (not wired), so
	    // fall back to the router's per-slot route when the local key is gone.
	    // `routedBackend` is a SHARED, CACHED route owned by `bunkerRouter` — it
	    // must never be destroy()'d here, only a locally-constructed backend may.
	    const routedBackend = slot.privateKey ? null : (bunkerRouter?.backendFor(slot.publicKey) ?? null);
	    if (!slot.privateKey && !routedBackend) {
	      // Locked: the router is torn down on lock by design, so this is not
	      // "no signer" — ask for the unlock that brings the pairing back.
	      if (!encryptionKey) void requestAuth({ purpose: 'mutate-persona', action: 'edit-profile' });
	      return {
	        ok: false,
	        message: routedSignerUnavailableMessage({
	          unlocked: !!encryptionKey,
	          signingMode: preferences.signingMode,
	          signerStatus,
	          routerProbeState,
	          refusal: signerRefusal,
	          refusalDevice,
	        }),
	      };
	    }

    // When the caller supplies a displayNameOverride (a freshly-typed name
    // that loadAll() has not yet propagated into this closure's `identity`),
    // use it for both the config displayName and the fallback. All other
    // slot fields (about,
    // picture, banner, etc.) are always sourced from the slot as normal.
    const effectiveName = (opts?.displayNameOverride && opts.displayNameOverride.trim())
      ? opts.displayNameOverride.trim()
      : slot.displayName;

    const config: import('./types').PublicProfileConfig = {
      displayName: effectiveName,
      about: slot.about,
      pictureUrl: slot.pictureUrl,
      pictureBlossomHash: slot.pictureBlossomHash,
      bannerUrl: slot.bannerUrl,
      bannerBlossomHash: slot.bannerBlossomHash,
      nip05: slot.nip05,
      lud16: slot.lud16,
      website: slot.website,
    };
    const fallbackDisplayName = effectiveName || '';

    // §5.3.3 content-hash short-circuit. Pass the hash of what was LAST
    // PUBLISHED (persisted on the slot state) — NOT the candidate config.
    // The publisher recomputes the candidate hash internally and compares.
    // A match means the kind-0 we'd emit is byte-for-byte identical to the
    // last one, so the relay round-trip is skipped. A mismatch falls
    // through to a real publish. (Earlier revision compared the candidate
    // to itself — the short-circuit always won, so every Republish silently
    // never reached the relay.)
    const priorHash = slot.publicProfile?.lastPublishedContentHash;

    const owned = !!slot.privateKey;
    const publishSlot = slot;
    const runPublish = async (unbasedRelayChange: 'ask' | 'replace') => {
      const backend: DecryptingSigningBackend = owned ? new LocalSigningBackend(publishSlot.privateKey) : routedBackend!;
      try {
        return await publishPublicProfile(
          config,
          publishSlot.publicProfile,
          fallbackDisplayName,
          backend,
          relayUrl,
          priorHash,
          // Lossless publish: with a stored base the publisher looks up the
          // relay's current kind-0 and three-way merges onto it; without one
          // the fetched kind-0 stands in, and a profile made elsewhere is
          // asked about first (#194).
          { storedBase: publishSlot.publicProfileBase, lookupRelays: syncRelays.read, unbasedRelayChange },
        );
      } finally {
        if (owned) backend.destroy();
      }
    };
    let result = await runPublish('ask');
    if (result.relayChange) {
      const choice = await askRelayProfileChoice(result.relayChange.event.created_at);
      if (choice === 'cancel') return { ok: false, message: 'Not published. Your card is unchanged.' };
      if (choice === 'adopt') {
        // A dependant's name is the guardian's to set, and a natural person's
        // legal name never comes from a relay.
        const adopted = adoptRelayProfile(result.relayChange, config, { adoptName: !depPubkey && slotTarget !== 'natural-person' });
        if (depPubkey) {
          await setDependantPersonaPublicProfile(depPubkey, slotTarget, adopted.config, adopted.state, adopted.base);
        } else {
          await setPersonaPublicProfile(slotTarget, adopted.config, adopted.state, adopted.base);
          if (adopted.name) await updateDisplayName(slotTarget, adopted.name);
        }
        return { ok: true, message: 'Your card now shows the profile from the other app.' };
      }
      result = await runPublish('replace');
    }
    if (!result.ok) return { ok: false, message: result.message };

    // The hash of what was ACTUALLY sent (after a merge it is not the plain
    // card build) so the next publish can short-circuit when nothing changed.
    // The §5.3.3 "no changes" short-circuit returns no content: the stored
    // hash and base are still the truth then.
    const publishedContentHash = result.contentHash ?? priorHash;

    const newState: import('./types').PersonaPublicProfile = {
      enabled: true,
      lastEventId: result.eventId,
      lastPublishedAt: result.createdAt,
      lastPublishedRelay: result.relayUrl,
      lastPublishedContentHash: publishedContentHash,
    };

    // The base the NEXT publish compares against is the event just published,
    // written in the same atomic save as the state. `null` clears a base that
    // is too big to store (the next publish is then the plain card build).
    // Absent (the "no changes" short-circuit) leaves the stored base alone.
    let newBase: import('./types').PublicProfileBase | null | undefined;
    if (result.content !== undefined) {
      newBase = toPublicProfileBase({
        id: result.eventId,
        created_at: result.createdAt,
        content: result.content,
        tags: result.tags ?? [],
      }) ?? null;
    }

    // After a three-way merge the published kind-0 can carry values the card
    // never had (an edit made on another client, kept because Signet did not
    // touch that field). Bring the card in line with what is now public, or
    // the next publish would read those fields as "edited in Signet" and
    // overwrite them with the stale card value.
    let configToSave = config;
    let nameFromRelay: string | undefined;
    if (result.merged && result.content !== undefined) {
      // Additive only (see `adoptPublishedIntoCard`): a key the relay content
      // lacks never clears a card field. The natural-person legal name is
      // never taken from the relay.
      const adopted = adoptPublishedIntoCard(config, result.content, { adoptName: slotTarget !== 'natural-person' });
      configToSave = adopted.config;
      nameFromRelay = adopted.name;
    }

    // Pass the full slot config so the persisted slot fields align with the
    // config we just emitted. Earlier revisions passed `config: undefined`,
    // which the hook interprets as "clear all 8 slot config fields" — that
    // wiped about/picture/banner/etc. on every publish.
    if (depPubkey) {
      await setDependantPersonaPublicProfile(depPubkey, slotTarget, configToSave, newState, newBase);
    } else {
      await setPersonaPublicProfile(slotTarget, configToSave, newState, newBase);
      // Same reasoning for the name: if the merge kept a name changed
      // elsewhere, the card follows it. Owner slots only — a dependant's
      // name is the guardian's to set.
      if (nameFromRelay) await updateDisplayName(slotTarget, nameFromRelay);
    }
    return { ok: true };
	  }, [identity, dependants, preferences.relayUrl, preferences.signingMode, setPersonaPublicProfile, setDependantPersonaPublicProfile, updateDisplayName, syncRelays, encryptionKey, bunkerRouter, requestAuth, signerStatus, signerRefusal, refusalDevice, routerProbeState, childDirect, isPairedChild, askRelayProfileChoice]);

  /**
   * Phase 2F shared retract helper. Mirror of `publishPersonaProfile`:
   * resolves the per-slot backend, fires kind-5 + tombstone-kind-0, and
   * clears the slot's `publicProfile` state on success.
   *
   * The retract publishes to `lastPublishedRelay` (where the kind-0 we're
   * deleting actually lives), falling back to the current default relay
   * only when no published-relay was recorded (legacy state). Best-effort
   * — relay outcome is surfaced via the resolved promise but the local
   * state is always cleared, mirroring the publisher's §6.7 "local can
   * always reduce" contract.
   */
  const retractPersonaProfile = useCallback(async (
    slotTarget: 'natural-person' | 'persona' | 'professional-persona' | string,
    depPubkey: string | undefined,
  ): Promise<void> => {
    if (!identity) return;
    if (childDirect) return; // A42
    if (isPairedChild) throw new Error(CHILD_SIDE_COPY.publicProfileGuardianOnly);
    let slot:
      | { publicKey: string; privateKey: string; publicProfile?: import('./types').PersonaPublicProfile }
      | undefined;
    if (depPubkey) {
      const dep = dependants.find(d => d.id === depPubkey);
      if (!dep) return;
      if (slotTarget === 'natural-person') slot = dep.naturalPerson;
      else if (slotTarget === 'persona') slot = dep.persona;
      else slot = dep.extraPersonas?.find(p => p.publicKey === slotTarget);
    } else {
      if (slotTarget === 'natural-person') slot = identity.naturalPerson;
      else if (slotTarget === 'persona') slot = identity.persona;
      else if (slotTarget === 'professional-persona') slot = identity.professionalPersona;
      else slot = identity.extraPersonas?.find(p => p.publicKey === slotTarget);
    }
    if (!slot) return;
    const pp = slot.publicProfile;
    if (!pp?.enabled || !pp.lastEventId) {
      // Nothing to retract on the relay; still clear local state for safety.
      // Use the dedicated clear helper — passing `config: undefined` to
      // setDependantPersonaPublicProfile would wipe all 8 slot config
      // fields (about/picture/banner/etc.), which we never want here.
      if (depPubkey) {
        await clearDependantPersonaPublicProfile(depPubkey, slotTarget);
      } else {
        await clearPersonaPublicProfile(slotTarget);
      }
      return;
    }
    const targetRelay = pp.lastPublishedRelay || preferences.relayUrl || DEFAULT_RELAY_URL;
    const ownedRetract = !!(slot.privateKey && isValidHexKey(slot.privateKey));
    // Router-sourced fallback is a SHARED, CACHED route — only a locally-
    // constructed backend (ownedRetract) may be destroy()'d below.
    const retractBackend: DecryptingSigningBackend | null = ownedRetract
      ? new LocalSigningBackend(slot.privateKey)
      : (bunkerRouter?.backendFor(slot.publicKey) ?? null);
    if (retractBackend) {
      try {
        await retractPublicProfile(pp.lastEventId, retractBackend, targetRelay, pp.lastPublishedAt);
      } catch { /* best-effort — clear local state regardless */ }
      finally { if (ownedRetract) retractBackend.destroy(); }
    }
    // State-only clear — slot config fields stay intact so the user can
    // re-enable + republish without losing their about/picture/etc.
    if (depPubkey) {
      await clearDependantPersonaPublicProfile(depPubkey, slotTarget);
    } else {
      await clearPersonaPublicProfile(slotTarget);
    }
  }, [identity, dependants, preferences.relayUrl, clearDependantPersonaPublicProfile, clearPersonaPublicProfile, bunkerRouter, childDirect, isPairedChild]);

  const handleRetryConnect = useCallback(async () => {
    if (!encryptionKey) return;
    // M1: pass the key so prefs.bunkerUri decrypts to a usable URI for the
    // reconnect calls below (bunker.reconnect(prefs.bunkerUri, ...)).
    // This retry is the current signer attempt from its first statement: the
    // unlock reconnect it replaces (or a lock) must not set a status over it,
    // even during the preferences decrypt below.
    const retryGen = ++signerAttemptGenRef.current;
    const prefs = await getPreferences(encryptionKey);
    if (signerAttemptGenRef.current !== retryGen) return;

    // Paired-child install — credentials live in PairedChildRecord, not
    // loadBunkerSecret + prefs.bunkerUri. Branch early before the
    // Heartwood path below.
    if (prefs.signingMode === 'paired-child') {
      setSignerStatus('connecting');
      // Active pairing is whichever the user is currently signed in as —
      // that's `preferences.activeAccountId`, seeded from `handlePairChild`
      // and flipped by the pairing switcher. Falls back to the identity id
      // for devices that never had multiple pairings.
      const dependantPubkey = prefs.activeAccountId ?? identity?.id ?? '';
      if (!dependantPubkey) {
        setSignerStatus(null);
        return;
      }
      const record = await loadPairedChild(dependantPubkey, encryptionKey);
      if (!record) {
        setSignerStatus(null);
        return;
      }
      const expectedSigner = pairedChildSignerPubkey(record);
      if (!expectedSigner) { setSignerStatus('unavailable'); return; }
      if (bunkerBackend) bunkerBackend.destroy();
      const bunker = new BunkerSigningBackend(record.clientKeypair.privateKey);
      setBunkerBackend(bunker);
      try {
        if (!record.hasPaired) {
          await bunker.connect(record.bunkerUri, 30_000);
          if (bunker.activePublicKeyHex.toLowerCase() !== expectedSigner.toLowerCase()) {
            bunker.destroy();
            setSignerStatus('unavailable');
            return;
          }
          await markPairedChildConnected(dependantPubkey, encryptionKey).catch(() => { /* retry next unlock */ });
          setSignerStatus('connected');
        } else {
          await bunker.reconnect(record.bunkerUri, 30_000, expectedSigner);
          setSignerStatus('connected');
        }
        // Direct mode needs the per-persona router (identity ceremony); the
        // legacy phone pairing keeps its existing retry behaviour.
        if (record.mode === 'heartwood-direct') startRouterProbe(bunker, record.clientKeypair.privateKey, true);
      } catch {
        setSignerStatus('unavailable');
      }
      return;
    }

    // Heartwood bunker path.
    if (!prefs.bunkerUri) return;
    setSignerStatus('connecting');
    const clientSecret = await loadBunkerSecret(encryptionKey);
    if (signerAttemptGenRef.current !== retryGen) return;
    if (!clientSecret || !prefs.bunkerUri) {
      setSignerStatus(null);
      return;
    }
    // Bump unconditionally — even if bunkerRouter is currently null, an
    // earlier create() probe may still be in flight and must not install
    // a router superseded by this retry.
    bunkerRouterGenRef.current++;
    if (bunkerRouter) {
      bunkerRouter.destroy();
      setBunkerRouter(null);
    }
    setRouterProbeState(null);
    if (bunkerBackend) bunkerBackend.destroy();
    const bunker = new BunkerSigningBackend(clientSecret);
    setBunkerBackend(bunker);
    try {
      // resendConnect: re-authorise this client into the Heartwood slot's
      // allowed-pubkey set on every reopen (see BunkerSigningBackend.reconnect).
      await bunker.reconnect(prefs.bunkerUri, 30_000, undefined, true);
      if (signerAttemptGenRef.current !== retryGen) return;
      setSignerStatus('connected');
      // Probe for Heartwood per-slot routing (auto-approved; generic
      // bunkers fail the probe and stay NP-only). Capture the generation
      // before the async probe so a stale/out-of-order resolution discards
      // its result instead of reviving a superseded router.
      startRouterProbe(bunker, clientSecret);
    } catch (err) {
      if (signerAttemptGenRef.current === retryGen) {
        setSignerRefusalRaw(signerRefusalReason(err));
        setSignerStatus('unavailable');
      }
    }
  }, [encryptionKey, bunkerBackend, bunkerRouter]);

  // Auto-retry the kid's bunker connect when status is 'unavailable'. The
  // The subscription only delivers persona inventory if the guardian
  // actually published it — and the publisher gates on
  // `authorizedClientPubkey`, which only gets set when the bind fires.
  // The bind fires only when the kid's `bunker.connect` is ACKed by the
  // guardian. So if the guardian's app was closed / locked / Bunker off /
  // network blip at pair time, the connect fails, bind never happens, the
  // publisher silently skips this dep, and the kid stays stuck.
  //
  // Auto-retrying the connect at 10s/30s/60s/60s/… intervals means the kid
  // recovers as soon as the guardian comes back online — without the user
  // having to spot the banner and tap "Retry". As soon as the connect
  // succeeds, bind fires, publisher publishes, subscription delivers
  // personas. Only runs on paired-child surface; guardian/Heartwood paths
  // use the same `handleRetryConnect` but their failure modes are different
  // and tapping Retry manually is appropriate there.
  //
  // `handleRetryConnect` is stashed in a ref so its identity churn (it
  // depends on `bunkerBackend`, which changes every reconnect) doesn't
  // reset the backoff timer mid-wait.
  const retryConnectRef = useRef(handleRetryConnect);
  retryConnectRef.current = handleRetryConnect;
  const retryAttemptRef = useRef(0);
  useEffect(() => {
    if (signerStatus === 'connected') {
      retryAttemptRef.current = 0;
      return;
    }
    if (signerStatus !== 'unavailable') return;
    if (preferences.signingMode !== 'paired-child') return;
    if (!encryptionKey) return;
    const attempt = retryAttemptRef.current;
    const delays = [10_000, 30_000];
    const delay = delays[attempt] ?? 60_000;
    const timer = setTimeout(() => {
      retryAttemptRef.current += 1;
      void retryConnectRef.current();
    }, delay);
    return () => clearTimeout(timer);
  }, [signerStatus, preferences.signingMode, encryptionKey]);

  // Owner-mode signer link gone deaf: once per unlock (and once more after a
  // manual Retry that ends 'unavailable' again) find the Heartwood on the
  // candidate relays and reconnect with no tap. All glue lives in the hook;
  // the logic in `signer-relay-recovery.ts`.
  const { searching: signerSearching, onManualRetry: handleManualRetryConnect } = useSignerLinkRecovery({
    signerStatus,
    signerRefused: signerRefusal !== null,
    signingMode: preferences.signingMode,
    encryptionKey,
    operator: heartwoodOperator,
    reloadPreferences,
    retryConnect: () => retryConnectRef.current(),
  });

  // "Pair this phone again": the signer dropped this phone's pairing, so take a
  // fresh code for the SAME signer and reconnect under the EXISTING client
  // secret (the operator key's policy push and the device slot both key off
  // that client pubkey). The live backend, state and stored URI stay exactly
  // as they were until the new pairing has answered. Throws on any failure.
  const handleRepairSigner = useCallback(async (newUri: string): Promise<void> => {
    if (!encryptionKey) throw new Error('Unlock Signet first.');
    if (isPairedChild || preferences.signingMode !== 'bunker') throw new Error("Couldn't pair this phone. Try again.");
    const key = encryptionKey;
    const stored = (await getPreferences(key)).bunkerUri;
    // nostr-tools reads only a lower-case signer key; a code typed or scanned
    // in upper case is the same key.
    newUri = newUri.trim().replace(/^bunker:\/\/([0-9a-fA-F]{64})/, (_m, hex: string) => `bunker://${hex.toLowerCase()}`);
    const check = checkRepairCode(newUri, stored ?? '');
    if (!check.ok) throw new RepairCodeError(check.reason);
    const clientSecret = await loadBunkerSecret(key);
    if (!clientSecret) throw new Error("Couldn't pair this phone. Try again.");

    // Read, don't bump: a failed repair must leave the live attempt untouched.
    // Any newer attempt (retry, lock) changes this and cancels the swap.
    const attemptGen = signerAttemptGenRef.current;
    const candidate = new BunkerSigningBackend(clientSecret);
    repairCandidateRef.current?.destroy();
    repairCandidateRef.current = candidate;
    try {
      await candidate.reconnect(newUri, CARD_REQUEST_TIMEOUT_MS, undefined, true);
      // Identity pin: the signer must answer as the key the stored pairing
      // already names (a Heartwood answers as its master, the code's own key)
      // or as this identity's own key (a generic signer such as nsec.app
      // signs as the user, not as its signer key). Anything else is refused.
      const answered = candidate.activePublicKeyHex.toLowerCase();
      const allowed = [check.signerPubkey, identity?.naturalPerson.publicKey?.toLowerCase()].filter(Boolean);
      if (!allowed.includes(answered)) throw new BunkerPubkeyMismatchError(check.signerPubkey, answered);
      if (signerAttemptGenRef.current !== attemptGen) throw new Error('Connection cancelled');
      // Same encrypted-at-rest path as pairing (savePreferences encrypts bunkerUri).
      await savePreferences({ ...(await getPreferences(key)), signingMode: 'bunker', bunkerUri: newUri }, key);
      await reloadPreferences(key);
      if (signerAttemptGenRef.current !== attemptGen) throw new Error('Connection cancelled');
    } catch (err) {
      candidate.destroy();
      if (repairCandidateRef.current === candidate) repairCandidateRef.current = null;
      throw err;
    }
    if (repairCandidateRef.current === candidate) repairCandidateRef.current = null;
    signerAttemptGenRef.current++;
    bunkerRouterGenRef.current++;
    if (bunkerRouter) {
      bunkerRouter.destroy();
      setBunkerRouter(null);
    }
    setRouterProbeState(null);
    if (bunkerBackend) bunkerBackend.destroy();
    setBunkerBackend(candidate);
    setSignerRefusalRaw(null);
    setSignerStatus('connected');
    startRouterProbe(candidate, clientSecret);
  }, [encryptionKey, isPairedChild, preferences.signingMode, bunkerRouter, bunkerBackend, reloadPreferences, startRouterProbe, identity]);

  const handleApproveVerification = useCallback(() => {
    if (!pendingVerifyRequest) return;
    const credToUse = pickCredential(credentials, pendingVerifyRequest, Math.floor(Date.now() / 1000));
    if (!credToUse) {
      setPendingVerifyRequest(null);
      navigateReplace('home');
      return;
    }
    let parsedEvent: VerifyResponse['credential'] | null = null;
    try {
      const raw: unknown = JSON.parse(credToUse.event);
      if (typeof raw === 'object' && raw !== null) {
        const e = raw as Record<string, unknown>;
        parsedEvent = {
          id: typeof e.id === 'string' ? e.id : credToUse.id,
          kind: typeof e.kind === 'number' ? e.kind : 30470,
          pubkey: typeof e.pubkey === 'string' ? e.pubkey : '',
          tags: Array.isArray(e.tags) ? (e.tags as string[][]) : [],
          content: typeof e.content === 'string' ? e.content : '',
          sig: typeof e.sig === 'string' ? e.sig : '',
          created_at: typeof e.created_at === 'number' ? e.created_at : credToUse.verifiedAt,
        };
      }
    } catch {
      // If event parsing fails, build a minimal object from stored fields
      parsedEvent = {
        id: credToUse.id,
        kind: 30470,
        pubkey: '',
        tags: [],
        content: credToUse.event,
        sig: '',
        created_at: credToUse.verifiedAt,
      };
    }
    if (parsedEvent) {
      const subjectPubkey = activePubkey ?? '';
      const response = buildVerifyResponse(pendingVerifyRequest.requestId, parsedEvent, subjectPubkey);
      sendResponseViaBroadcast(response);
      // Cross-device flow: also publish to relay if request came with a relayUrl
      // AND a sessionPubkey to gift-wrap to. Without a recipient key we'd be
      // putting a credential on the relay in cleartext, which is no longer
      // permitted (see relay-publish.ts).
      if (pendingVerifyRequest.relayUrl && activeBackend && pendingVerifyRequest.sessionPubkey) {
        publishVerifyResponseToRelay(response, pendingVerifyRequest.relayUrl, activeBackend, pendingVerifyRequest.sessionPubkey).catch(() => {
          // Relay publish is best-effort — the same-device broadcast above
          // already delivered the response.
        });
      }
    }
    const callback = pendingVerifyRequest.callbackUrl;
    const viaUrl = verifyArrivedViaUrl;
    setPendingVerifyRequest(null);
    setVerifyArrivedViaUrl(false);
    if (viaUrl && callback && parsedEvent) {
      const response = buildVerifyResponse(pendingVerifyRequest.requestId, parsedEvent, activePubkey ?? '');
      window.location.href = buildVerifyCallbackUrl(callback, response);
      return;
    }
    navigateReplace('home');
  }, [pendingVerifyRequest, credentials, activePubkey, activeBackend, navigateReplace, verifyArrivedViaUrl]);

  const handleDenyVerification = useCallback(() => {
    // Same gift-wrap requirement as the approval path — skip the publish
    // when no sessionPubkey is available to wrap to.
    if (pendingVerifyRequest?.relayUrl && activeBackend && pendingVerifyRequest.sessionPubkey) {
      publishVerifyRejectionToRelay(pendingVerifyRequest.requestId, pendingVerifyRequest.relayUrl, activeBackend, pendingVerifyRequest.sessionPubkey).catch(() => {});
    }
    const callback = pendingVerifyRequest?.callbackUrl;
    const viaUrl = verifyArrivedViaUrl;
    setPendingVerifyRequest(null);
    setVerifyArrivedViaUrl(false);
    if (viaUrl && callback) {
      window.location.href = buildVerifyDeniedUrl(callback);
      return;
    }
    navigateReplace('home');
  }, [pendingVerifyRequest, activeBackend, navigateReplace, verifyArrivedViaUrl]);

  const handleNostrConnect = useCallback((data: string): boolean => {
    const request = parseNostrConnectURI(data);
    if (!request) return false;
    connectCameByIntentRef.current = false;
    setPendingConnectRequest(request);
    navigateReplace('approve-connect');
    return true;
  }, [navigateReplace]);

  // After a Sign-in (or NIP-46 connect) approval, land the home carousel on
  // the card that matches the user's selection — visual confirmation of which
  // persona / dependant they just signed in with. Without this, the carousel
  // stays where it was at scan time, which can leave the user looking at a
  // dependant card after signing as guardian (or vice versa) and second-
  // guessing what they just authorized.
  //
  // Child mode is never left here: only the PIN exit leaves it. In child mode
  // the pickers offer only the child-mode dependant and any other selection is
  // refused before signing (`childModeSelectionRefused`), so the child's own
  // approval lands on their card in the child's ring and keeps the session;
  // anything else leaves the carousel as it is (`childModeAlignStep`).
  const alignCarouselToApprovedSelection = useCallback((selection: AuthSelection) => {
    if (!identity) return;
    const childStep = childModeAlignStep({ childMode: carousel.childMode, childModeDependantId: carousel.childDependant?.id, selection });
    if (childStep === 'stay-put') return;
    if (childStep === 'land-on-child' && selection.source === 'dependant') {
      const label = selection.keypairType === 'natural-person' ? null
        : selection.keypairType === 'persona' ? (carousel.childDependant?.persona.displayName || 'Persona')
          : carousel.childDependant?.extraPersonas?.find(e => e.publicKey === selection.keypairType)?.displayName || null;
      setRecentSignInAck(label ? { dependantId: selection.dependantId, label } : null);
      const childRow = childRingRowFor(carousel.rows, selection.keypairType);
      if (childRow >= 0) carousel.commitPosition(childRow, 0);
      return;
    }
    if (selection.source === 'guardian') {
      chooseDependantScope(null);
      // Guardian's persona/extras are separate rows in the parent ring, so
      // the landing card itself conveys the keypair — no ack chip needed.
      setRecentSignInAck(null);
      carousel.commitPosition(findRowForGuardianKeypair(identity, selection.keypairType, botInventory, childCarouselAllowed), 0);
      return;
    }
    chooseDependantScope(selection.dependantId);
    // Resolve the persona/extra display name when the dep selection is a
    // non-NP keypair. Drives the transient ack chip on the dep card so the
    // user can confirm which of Sara's personas they just signed in with —
    // the parent ring doesn't expose dep persona rows. Dep-NP signs need
    // no chip (the dep card itself is the right answer).
    let ackLabel: string | null = null;
    if (selection.keypairType !== 'natural-person') {
      const targetDep = dependants.find(d => d.id === selection.dependantId);
      if (targetDep) {
        if (selection.keypairType === 'persona' && targetDep.persona.publicKey) {
          ackLabel = targetDep.persona.displayName || 'Persona';
        } else {
          const ep = targetDep.extraPersonas?.find(e => e.publicKey === selection.keypairType);
          if (ep) ackLabel = ep.displayName || 'Persona';
        }
      }
    }
    setRecentSignInAck(ackLabel ? { dependantId: selection.dependantId, label: ackLabel } : null);
    const targetRow = findRowForDependant(identity, dependants, selection.dependantId, botInventory, childCarouselAllowed);
    if (targetRow !== null) carousel.commitPosition(targetRow, 0);
  }, [identity, dependants, botInventory, childCarouselAllowed, carousel.childMode, carousel.childDependant, carousel.rows, carousel.commitPosition, chooseDependantScope]);

  // Auto-clear the transient sign-in ack chip after a few seconds. Long enough
  // for the user to register the confirmation, short enough that it doesn't
  // linger when they swipe to do something else.
  const RECENT_SIGN_IN_ACK_TTL_MS = 5000;
  useEffect(() => {
    if (!recentSignInAck) return;
    const t = setTimeout(() => setRecentSignInAck(null), RECENT_SIGN_IN_ACK_TTL_MS);
    return () => clearTimeout(t);
  }, [recentSignInAck]);

  /**
   * Resolve an AuthSelection → SigningBackend, then publish the NIP-46
   * connect response. Mirrors handleApproveAuth's resolution (building a
   * temporary LocalSigningBackend from raw private-key material for
   * extra-personas and dependants) so the companion app receives a
   * response signed by the SELECTED keypair, not whatever activeBackend
   * happened to be. The previous naive fall-through to activeBackend
   * silently returned NP's pubkey whenever the user picked an extra
   * persona from the picker — matchpass-app and similar consumers
   * rejected those because the pubkey didn't match their whitelist.
   */
  // Honest copy for a device-held slot whose route is not (yet) there, read
  // from the LIVE signer state — an approval that waited sees the state the
  // wait ended in, not the one it started from.
  const routedApprovalUnavailableMessage = useCallback(() => routedSignerUnavailableMessage({
    unlocked: !!encryptionKeyRef.current,
    signingMode: preferences.signingMode,
    signerStatus: signerStatusRef.current,
    routerProbeState: routerProbeStateRef.current,
    refusal: signerRefusalRef.current,
    refusalDevice: refusalDeviceRef.current,
  }), [preferences.signingMode]);

  const assertApprovalStillPending = useCallback((request: AuthRequest | LoginRequest) => {
    if (pendingAuthRequestRef.current !== request) {
      throw new Error('This sign-in request is no longer pending.');
    }
  }, []);

  // Bounded wait for a device-held slot's route after an unlock / signer
  // reconnect. Gives up early when the signer says it cannot route personas,
  // the app locks again, or the request is withdrawn — never hangs.
  const waitForApprovalRoute = useCallback((slotPubkey: string, stillPending: () => boolean) => (
    awaitRoutedBackend<SigningBackend>({
      lookup: () => (signerStatusRef.current === 'connected'
        ? bunkerRouterRef.current?.backendFor(slotPubkey) ?? null
        : null),
      isHopeless: () => !encryptionKeyRef.current
        || routerProbeStateRef.current === 'unsupported'
        || !stillPending(),
      timeoutMs: ROUTED_APPROVAL_WAIT_MS,
    })
  ), []);

  // Guardian slots: the route, or an honest error (unavailable / withdrawn).
  const acquireApprovalRoute = useCallback((slotPubkey: string, stillPending: () => boolean, withdrawnMessage: string) => (
    acquireRoutedBackend<SigningBackend>({
      lookup: () => (signerStatusRef.current === 'connected'
        ? bunkerRouterRef.current?.backendFor(slotPubkey) ?? null
        : null),
      isHopeless: () => !encryptionKeyRef.current || routerProbeStateRef.current === 'unsupported',
      stillPending,
      unavailableMessage: routedApprovalUnavailableMessage,
      withdrawnMessage,
    })
  ), [routedApprovalUnavailableMessage]);

  const approveConnectUnguarded = useCallback(async (sel: AuthSelection, connectOptions: { askToSign: boolean; viaHeartwood?: boolean } = { askToSign: false }) => {
    if (!pendingConnectRequest || !identity) throw new Error('No pending connect request');
    const connectRequest = pendingConnectRequest;
    const connectKey = requestObjectKey(connectRequest);
    const connectStillPending = () => pendingConnectRequestRef.current === connectRequest;
    // Still this request AND its approval not taken over by a Cancel/Deny.
    const connectStillOpen = () => connectStillPending()
      && connectSettlementRef.current.isInFlight(connectKey);

    // Autonomy-stage gate. When we're acting as
    // a dependant (child mode), the guardian's chosen stage decides
    // whether this sign-off proceeds silently, needs a fresh PIN, or is
    // blocked entirely. No-op when the guardian themselves is signing.
    if (activeDependant) {
      const decision = checkAutonomy(activeDependant.autonomyStage);
      if (decision.kind === 'block') throw new Error(decision.message);
      if (decision.kind === 'require-pin') {
        const key = await requestFreshAuth({ purpose: 'guardian-approve-dep-action', depName: activeDependant.displayName, actionDescription: 'connect an app', siteName: connectRequest.appName });
        if (!key) throw new Error('Guardian approval cancelled');
      }
    }

    // A40: a direct-paired child answers from the persona's LOCAL transport
    // key; the app is then served by that persona's existing gated route.
    // Nothing here touches the Heartwood router, and no ungated route is
    // installed.
    if (childDirect) {
      const route = sel.source === 'guardian'
        ? childConnectRoute(childBunkerRoutesRef.current, resolveSelectedPubkey(sel, identity, dependants))
        : null;
      if (!route?.signingBackend) throw new Error(CHILD_SIDE_COPY.connectNotServed);
      const persona = route.signingBackend.activePublicKeyHex.toLowerCase();
      const relayCandidates = (connectRequest.relayUrls?.length ? connectRequest.relayUrls : [connectRequest.relayUrl])
        .filter((relay, idx, arr) => relay.length > 0 && arr.indexOf(relay) === idx);
      const delivery = await deliverChildNostrConnect({
        route,
        relayCandidates,
        stillOpen: connectStillOpen,
        claim: () => connectStillPending() && connectSettlementRef.current.claimDelivery(connectKey),
        unclaim: () => connectSettlementRef.current.unclaimDelivery(connectKey),
        finishDelivery: () => connectSettlementRef.current.finishDelivery(connectKey),
        arm: (routePubkey, relayUrl) => armNostrConnectServe(routePubkey, relayUrl,
          relayCandidates.length > 1 ? NOSTRCONNECT_MULTI_RELAY_OPEN_TIMEOUT_MS : NOSTRCONNECT_SINGLE_RELAY_OPEN_TIMEOUT_MS),
        send: (backend, relayUrl, beforePublish) => sendConnectResponse(connectRequest, backend, relayUrl, async () => {
          if (!beforePublish()) throw new ConnectWithdrawnError();
        }),
        onConnected: () => {
          const now = Math.floor(Date.now() / 1000);
          childGateRef.current.noteConnectedApp({
            appId: connectRequest.clientPubkey.toLowerCase(), kind: 'nip46',
            label: connectRequest.appName || `App ${connectRequest.clientPubkey.slice(0, 8)}`,
            ...(connectRequest.appUrl ? { url: connectRequest.appUrl } : {}), persona, firstSeen: now, lastUsed: now,
          });
        },
      });
      if (delivery.status === 'withdrawn' || delivery.status === 'cancelled') return;
      if (delivery.status === 'failed') {
        const attempts = delivery.failures.length > 0 ? delivery.failures.join(' | ') : 'no valid relay candidates';
        throw new Error(`Could not complete NostrConnect pairing. Tried ${delivery.failures.length} relay${delivery.failures.length === 1 ? '' : 's'}: ${attempts}`);
      }
      const callback = pendingConnectCallback;
      setTimeout(() => {
        if (pendingConnectRequestRef.current !== connectRequest) return;
        const cameByIntent = connectCameByIntentRef.current;
        connectCameByIntentRef.current = false;
        setPendingConnectRequest(null);
        setPendingConnectSelection(null);
        setPendingConnectCallback(null);
        alignCarouselToApprovedSelection(sel);
        if (cameByIntent) {
          navigateReplace('home');
          void SignetNative.returnToPreviousApp().catch(() => { /* nothing behind us */ });
          return;
        }
        if (callback) { window.location.href = buildCallbackRedirect(callback, 'approved'); return; }
        navigateReplace('home');
      }, 1500);
      return;
    }

    // Straight to my Heartwood: the device that holds this persona accepts the
    // app's invitation itself and answers it from now on; this phone sends no
    // connect reply and installs no route.
    if (connectOptions.viaHeartwood && sel.source === 'guardian' && !activeDependant) {
      const personaHex = (resolveSelectedPubkey(sel, identity, dependants) ?? '').toLowerCase();
      if (!personaHex) throw new Error('Choose who this app signs as.');
      const key = encryptionKey || await requestAuth({ purpose: 'review-request', request: 'connection', siteName: connectRequest.appName });
      if (!key) throw new Error('Authentication required');
      const clientHex = connectRequest.clientPubkey.toLowerCase();
      // One record per app: an earlier hand-off of this app (to any Heartwood)
      // is revoked first. If it can't be, nothing new is minted. Read from the
      // store: the in-memory list is empty until the unlock load lands. Every
      // check that changes nothing (the Heartwood, the relay, a Cancel) runs
      // before that revoke.
      // A slot kept from an earlier pairing is filed under the identity it serves.
      const recordFor = (slot: KeptHandoffSlot): HeartwoodHandoffRecord => ({
        clientPubkey: clientHex,
        appName: connectRequest.appName,
        persona: slot.persona ?? personaHex,
        deviceHex: slot.deviceHex,
        targetHex: slot.targetHex,
        slotIndex: slot.slotIndex,
        secretFingerprint: slot.secretFingerprint,
        relay: slot.relay,
        createdAt: Math.floor(Date.now() / 1000),
      });
      // From the moment the device holds it, this phone ignores the app.
      const track = (record: HeartwoodHandoffRecord) => {
        unsavedHandoffsRef.current = [...unsavedHandoffsRef.current, record];
        showHandoffs([...heartwoodHandoffsRef.current.filter(h => !sameHandoff(h, record)), record]);
      };
      const persist = async (record: HeartwoodHandoffRecord) => {
        const stored = await updateHeartwoodHandoffs(key, list => [...list.filter(h => !sameHandoff(h, record)), record]);
        unsavedHandoffsRef.current = unsavedHandoffsRef.current.filter(h => h !== record);
        showStoredHandoffs(stored);
      };
      // Its row in Where you're known is how it is disconnected later.
      const recordPlace = (record: HeartwoodHandoffRecord) => {
        let handoffOrigin: string | undefined;
        try {
          const u = new URL(connectRequest.appUrl ?? '');
          if (u.protocol === 'https:' || u.protocol === 'http:') handoffOrigin = u.origin;
        } catch { /* no usable app URL */ }
        void recordKnownPlace({
          placeKey: `nc:${record.clientPubkey}`,
          pubkey: record.persona,
          kind: 'nip46',
          name: connectRequest.appName,
          ...(handoffOrigin ? { origin: handoffOrigin } : {}),
          channel: 'nip46',
          signer: 'heartwood',
          shared: {},
        });
      };
      const priors = (await heldHandoffsFor(clientHex, async () => key)).records;
      // A Cancel after the claim found the request already answered, so it
      // only dismissed the screen. The revoke may end minutes later: by then
      // the user is elsewhere, so this takes them nowhere (no callback
      // redirect, no return to the calling app). The app simply gets no ACK.
      const endCancelled = () => {
        connectSettlementRef.current.finishDelivery(connectKey);
        if (pendingConnectRequestRef.current !== connectRequest) return;
        connectCameByIntentRef.current = false;
        setPendingConnectRequest(null);
        setPendingConnectSelection(null);
        setPendingConnectCallback(null);
      };
      let approval: Awaited<ReturnType<typeof runHandoffApproval>>;
      try {
        approval = await runHandoffApproval({
          priors,
          prepare: () => prepareHandoff({ request: connectRequest, personaHex, clients: handoffClientsRef.current }),
          claim: () => connectStillPending() && connectSettlementRef.current.claimDelivery(connectKey),
          unclaim: () => connectSettlementRef.current.unclaimDelivery(connectKey),
          cancelRequested: () => connectSettlementRef.current.isCancelRequested(connectKey),
          endCancelled,
          revokePrior: prior => revokeHeartwoodHandoff(prior, key),
          mint: plan => mintHandoff(plan, { request: connectRequest, withLock: withOperatorLock }),
        });
      } catch (e) {
        if (e instanceof HandoffKeptError) {
          // The device may hold a slot for the app and may already have told
          // it: the request stays answered, and a record is kept (saved when it
          // can be) so Disconnect can reach the slot.
          connectSettlementRef.current.finishDelivery(connectKey);
          const kept = recordFor(e.slot);
          track(kept);
          try { await persist(kept); } catch { /* held for this session */ }
          // As on success: an earlier "Through My Signet" pairing goes, so it
          // can't wake up (and sign) if this record is dropped later.
          try { await disconnectClient(clientHex); } catch { /* Disconnect clears it too */ }
          recordPlace(kept);
          // Its row shows only on one of this phone's identity cards; if it
          // has none, the copy points to Sapwood or a re-scan instead.
          const copy = keptHandoffCopy(e.message, kept.persona, placeCardPubkeysRef.current);
          if (copy !== e.message) throw new HandoffKeptError(e.slot, copy);
        }
        throw e;
      }
      if (approval.status === 'withdrawn') return;
      const handed = approval.handed;
      // True ⇒ the user cancelled while the device was minting (the screen has gone).
      const cancelled = connectSettlementRef.current.finishDelivery(connectKey);
      const record = recordFor(handed);
      const settled = await settleHandoff({
        cancelled,
        track: () => track(record),
        untrack: () => {
          unsavedHandoffsRef.current = unsavedHandoffsRef.current.filter(h => h !== record);
          showHandoffs(heartwoodHandoffsRef.current.filter(h => h !== record));
        },
        persist: () => persist(record),
        undo: () => revokeHandoffOnDevice(record),
      });
      if (settled === 'undone') return;
      // The device answers this app now: an earlier "Through My Signet" pairing
      // of it goes (inert meanwhile, since this phone ignores a handed-off app).
      try { await disconnectClient(clientHex); } catch { /* Disconnect clears it too */ }
      recordPlace(record);
      // Cancelled, but the device didn't confirm undoing it: it stays listed so Disconnect can reach it.
      if (settled === 'cancelled-kept') return;
      const callback = pendingConnectCallback;
      setTimeout(() => {
        if (pendingConnectRequestRef.current !== connectRequest) return;
        const cameByIntent = connectCameByIntentRef.current;
        connectCameByIntentRef.current = false;
        setPendingConnectRequest(null);
        setPendingConnectSelection(null);
        setPendingConnectCallback(null);
        alignCarouselToApprovedSelection(sel);
        if (cameByIntent) {
          navigateReplace('home');
          void SignetNative.returnToPreviousApp().catch(() => { /* nothing behind us */ });
          return;
        }
        if (callback) { window.location.href = buildCallbackRedirect(callback, 'approved'); return; }
        navigateReplace('home');
      }, 1500);
      return;
    }

    // Signing through this phone from now on: an earlier hand-off of this app
    // to a Heartwood is revoked before the connect reply, or this phone would
    // keep ignoring the app while the device kept answering it. If it can't
    // be, nothing is paired. Read from the store: the in-memory list is empty
    // until the unlock load lands.
    let authKey: string | null = encryptionKey;
    const priorHandoffs = await heldHandoffsFor(connectRequest.clientPubkey, async () => {
      authKey = authKey || await requestAuth({ purpose: 'review-request', request: 'connection', siteName: connectRequest.appName });
      return authKey;
    });

    let selectedBackend: SigningBackend;
    let tempBackend: LocalSigningBackend | null = null;
    let tempBackendRetainedForRoute = false;

    if (sel.source === 'dependant') {
      const dep = dependants.find(d => d.id === sel.dependantId);
      if (!dep) throw new Error('Dependant not found');
      if (dep.encrypted) throw new Error('Dependant keys are encrypted');
      let privKey: string;
      let depSlotPubkey: string;
      if (sel.keypairType === 'natural-person') {
        privKey = dep.naturalPerson.privateKey;
        depSlotPubkey = dep.naturalPerson.publicKey;
      } else if (sel.keypairType === 'persona') {
        privKey = dep.persona.privateKey;
        depSlotPubkey = dep.persona.publicKey;
      } else {
        const ep = (dep.extraPersonas ?? []).find(e => e.publicKey === sel.keypairType);
        if (!ep) throw new Error('Extra persona not found');
        privKey = ep.privateKey;
        depSlotPubkey = ep.publicKey;
      }
      if (privKey) {
        tempBackend = new LocalSigningBackend(privKey);
        selectedBackend = tempBackend;
      } else {
        // No local key material for this dep slot (post-strip §11.1.2, or
        // never stored locally) — fall back to the routed per-slot bunker
        // backend. NOT assigned to `tempBackend`: `BunkerBackendRouter`
        // caches routes internally and reuses them across approvals, so
        // destroying it in this handler's `finally` (as happens to
        // `tempBackend`) would poison every later signing over that route
        // for the lifetime of the router. Only genuinely-owned, one-shot
        // local backends go through `tempBackend`.
        const routed = bunkerRouter?.backendFor(depSlotPubkey)
          ?? (preferences.signingMode === 'bunker' ? await waitForApprovalRoute(depSlotPubkey, connectStillPending) : null);
        if (routed) {
          selectedBackend = routed;
        } else if (preferences.signingMode === 'bunker') {
          // Device-held dependant slot: no local key to fall back to.
          throw new Error(routedApprovalUnavailableMessage());
        } else {
          // Neither local key nor a routed bunker fallback — surface the
          // same error the pre-routing code produced for empty/missing key
          // material (LocalSigningBackend's constructor validates and throws).
          tempBackend = new LocalSigningBackend(privKey);
          selectedBackend = tempBackend;
        }
      }
    } else {
      const isNP = sel.keypairType === 'natural-person';
      const isBuiltInPersona = sel.keypairType === 'persona';
      const isExtraPersona = !isNP && !isBuiltInPersona;

      // A ready remote/local backend covers NP (bunker/nip07/local) or the
      // built-in persona (local) without needing raw key material here.
      const selectedSlotPubkey = isNP
        ? identity.naturalPerson.publicKey
        : isBuiltInPersona
          ? identity.persona.publicKey
          : sel.keypairType;
      const connectedBunker = signerStatus === 'connected'
        && !isImportedGuardianPersona(identity, selectedSlotPubkey)
        // NP is a derived persona on the family bunker — route it too, not the
        // master-bound primary (an earlier hardware finding). backendFor collapses
        // to the primary when NP==master (legacy NP-only bunker).
        ? (bunkerRouter?.backendFor(selectedSlotPubkey) ?? (isNP ? npBunkerBackend : null))
        : null;
      const ext = isNP ? nip07Backend : null;
      const readyBackend = connectedBunker ?? ext
        ?? (isBuiltInPersona ? backends?.persona : isNP ? backends?.naturalPerson : null)
        ?? null;

      // Same device-held rule as sign-in: local key material wins when
      // present, but its absence waits (bounded) for the signer's route.
      const deviceHeld = (preferences.signingMode === 'bunker' || preferences.signingMode === 'paired-child')
        && !isImportedGuardianPersona(identity, selectedSlotPubkey);

      if (readyBackend) {
        selectedBackend = readyBackend;
      } else {
        let guardianIdentity = identity;
        tempBackend = resolveGuardianBackend(sel.keypairType, guardianIdentity);
        if (!tempBackend) {
          // Same auto-lock recovery as handleApproveAuth: if the app locked
          // while this connect approval was open, `identity` may be public-only
          // or simply stale while the freshly-unlocked identity is still being
          // rebuilt. Re-acquire auth and fresh-decrypt before failing.
          const key = authKey || await requestAuth({ purpose: 'review-request', request: 'connection', siteName: connectRequest.appName });
          if (!key) {
            throw new Error(deviceHeld ? routedApprovalUnavailableMessage() : 'Authentication required');
          }
          if (!connectStillPending()) throw new Error('This connection request is no longer pending.');
          const fresh = await loadIdentityDecrypted(guardianIdentity.id, key);
          if (fresh) guardianIdentity = fresh;
          tempBackend = resolveGuardianBackend(sel.keypairType, guardianIdentity);
        }
        if (tempBackend) {
          selectedBackend = tempBackend;
        } else if (deviceHeld) {
          // Router-owned and cached — never assigned to tempBackend.
          selectedBackend = await acquireApprovalRoute(selectedSlotPubkey, connectStillPending, 'This connection request is no longer pending.');
        } else {
          throw new Error(isExtraPersona
            ? 'Extra persona key is not available — please unlock first'
            : 'Identity keys are not yet decrypted — please unlock first');
        }
      }
    }

    try {
      // The resolution above may have awaited an unlock or a reconnect.
      if (!connectStillPending()) throw new Error('This connection request is no longer pending.');
      assertSigningIdentity(selectedBackend, resolveSelectedPubkey(sel, identity, dependants));
      const routeBackend = requireNostrConnectRouteBackend(selectedBackend);
      const relayCandidates = (pendingConnectRequest.relayUrls?.length
        ? pendingConnectRequest.relayUrls
        : [pendingConnectRequest.relayUrl])
        .filter((relay, idx, arr) => relay.length > 0 && arr.indexOf(relay) === idx);
      const relayOpenTimeoutMs = relayCandidates.length > 1
        ? NOSTRCONNECT_MULTI_RELAY_OPEN_TIMEOUT_MS
        : NOSTRCONNECT_SINGLE_RELAY_OPEN_TIMEOUT_MS;

      // The earlier hand-off goes only once nothing above can still refuse
      // this pairing, and only while the request is still open. A revoke once
      // started runs to the end; if it fails, nothing is paired.
      if (priorHandoffs.records.length > 0) {
        if (relayCandidates.length === 0) throw new Error('Could not complete NostrConnect pairing. Tried 0 relays: no valid relay candidates');
        if (!connectStillOpen()) return;
        for (const prior of priorHandoffs.records) await revokeHeartwoodHandoff(prior, priorHandoffs.key ?? authKey ?? undefined);
      }
      // Past this point an earlier hand-off is gone: a pairing that fails now
      // leaves the app on neither signer, and the error says so.
      const priorsRemoved = priorHandoffs.records.length > 0;
      const failedPairing = (e: unknown) => (priorsRemoved ? new Error(priorRemovedMessage(e)) : e);

      // Every outward effect (route, listener, persisted pairing, connect
      // response) is gated on the one-answer guard; a Cancel during any of
      // it tears down what this approval set up and sends nothing. The
      // rollback is scoped to THIS approval: its route install token and the
      // nonce on the record it saved.
      const pairingNonce = bytesToHex(crypto.getRandomValues(new Uint8Array(16)));
      let installedRouteToken: number | null = null;
      const delivery = await deliverConnectApproval({
        relayCandidates,
        stillOpen: connectStillOpen,
        claim: () => connectStillPending() && connectSettlementRef.current.claimDelivery(connectKey),
        unclaim: () => connectSettlementRef.current.unclaimDelivery(connectKey),
        finishDelivery: () => connectSettlementRef.current.finishDelivery(connectKey),
        installRoute: () => {
          tempBackendRetainedForRoute = tempBackend === routeBackend;
          installedRouteToken = installNostrConnectTransientRoute(routeBackend, tempBackendRetainedForRoute);
          connectRouteTrackerRef.current.record(connectKey, installedRouteToken);
        },
        clearRoute: () => {
          if (installedRouteToken !== null) clearNostrConnectTransientRouteByToken(installedRouteToken);
        },
        arm: (relayUrl) => armNostrConnectServe(routeBackend.activePublicKeyHex, relayUrl, relayOpenTimeoutMs),
        loadExisting: () => getConnectedClient(connectRequest.clientPubkey),
        restoreClient: (previous) => saveConnectedClient(previous),
        saveClient: (relayUrl) => saveConnectedClient({
          ...buildConnectedClientFromNostrConnect({
            ...connectRequest,
            relayUrl,
            relayUrls: relayCandidates,
          }, undefined, { askToSign: connectOptions.askToSign }),
          pairingNonce,
          // The connect reply comes from this route's key, so that is the
          // persona the app will address from now on.
          boundPubkey: routeBackend.activePublicKeyHex.toLowerCase(),
        }),
        stillOurs: async () => (await getConnectedClient(connectRequest.clientPubkey))?.pairingNonce === pairingNonce,
        deleteClient: () => deleteConnectedClient(connectRequest.clientPubkey),
        // Encrypt + sign first (for a device-held key that opens the routed
        // connection and takes seconds); the claim guards only the publish.
        send: (relayUrl, beforePublish) => sendConnectResponse(connectRequest, selectedBackend, relayUrl, async () => {
          if (!beforePublish()) throw new ConnectWithdrawnError();
        }),
      }).catch((e: unknown) => { throw failedPairing(e); });

      if (delivery.status === 'withdrawn' || delivery.status === 'cancelled') return;
      if (delivery.status === 'failed') {
        const relayFailures = delivery.failures;
        const attempts = relayFailures.length > 0 ? relayFailures.join(' | ') : 'no valid relay candidates';
        throw failedPairing(new Error(`Could not complete NostrConnect pairing. Tried ${relayFailures.length} relay${relayFailures.length === 1 ? '' : 's'}: ${attempts}`));
      }

      // Connected: the route now serves the new pairing, so a later Cancel
      // on this request must leave it alone.
      connectRouteTrackerRef.current.forget(connectKey);

      // Remember the app as a known place for the identity it was bound to.
      // Display facts only; failure to record never affects the pairing.
      let connectOrigin: string | undefined;
      try {
        const u = new URL(connectRequest.appUrl ?? '');
        if (u.protocol === 'https:' || u.protocol === 'http:') connectOrigin = u.origin;
      } catch { /* no usable app URL */ }
      void recordKnownPlace({
        placeKey: `nc:${connectRequest.clientPubkey.toLowerCase()}`,
        pubkey: routeBackend.activePublicKeyHex,
        kind: 'nip46',
        name: connectRequest.appName,
        ...(connectOrigin ? { origin: connectOrigin } : {}),
        channel: 'nip46',
        signer: deriveSigner((selectedBackend as { type?: string }).type, bunkerRouterRef.current !== null),
        shared: {},
      });

      // Capture the callback before state is cleared — the setTimeout
      // below closes over the value at resolution time, not at queue time.
      const callback = pendingConnectCallback;
      // Delay so the user briefly sees the "Connected!" state before we close.
      setTimeout(() => {
        // A newer request that arrived meanwhile is not this one's to clear.
        if (pendingConnectRequestRef.current !== connectRequest) return;
        const cameByIntent = connectCameByIntentRef.current;
        connectCameByIntentRef.current = false;
        setPendingConnectRequest(null);
        setPendingConnectSelection(null);
        setPendingConnectCallback(null);
        alignCarouselToApprovedSelection(sel);
        if (cameByIntent) {
          // Another app opened us for this pairing: hand the screen back to it.
          navigateReplace('home');
          void SignetNative.returnToPreviousApp().catch(() => { /* nothing behind us */ });
          return;
        }
        if (callback) {
          // Bounce the user back to the companion app.
          window.location.href = buildCallbackRedirect(callback, 'approved');
          return;
        }
        navigateReplace('home');
      }, 1500);
    } finally {
      if (tempBackend && !tempBackendRetainedForRoute) tempBackend.destroy();
    }
  }, [childDirect, pendingConnectRequest, pendingConnectCallback, identity, dependants, activeDependant, backends, bunkerBackend, bunkerRouter, npBunkerBackend, nip07Backend, signerStatus, navigateReplace, requestFreshAuth, requestAuth, encryptionKey, alignCarouselToApprovedSelection, armNostrConnectServe, installNostrConnectTransientRoute, preferences.signingMode, waitForApprovalRoute, routedApprovalUnavailableMessage, acquireApprovalRoute, clearNostrConnectTransientRouteByToken, setPendingConnectRequest, revokeHeartwoodHandoff, revokeHandoffOnDevice, showHandoffs, showStoredHandoffs, heldHandoffsFor, disconnectClient]);

  // One answer per connect request, as for sign-in: starts the in-flight
  // approval synchronously, dismisses a request already answered, and reopens
  // it for retry/cancel if the approval failed without connecting.
  const handleApproveConnect = useCallback(async (sel: AuthSelection, connectOptions?: { askToSign: boolean; viaHeartwood?: boolean }) => {
    const request = pendingConnectRequestRef.current;
    if (!request) throw new Error('No pending connect request');
    // Child mode connects only as the child, and never for one who signs in on their own phone.
    if (childModeSelectionRefused({ ...signInChildModeRef.current, selection: sel })) throw new Error(CHILD_MODE_SIGN_IN_COPY.connectOnlyAsTheChild);
    const key = requestObjectKey(request);
    const began = connectSettlementRef.current.beginApproval(key);
    if (began === 'settled') {
      setPendingConnectRequest(null);
      setPendingConnectSelection(null);
      setPendingConnectCallback(null);
      navigateReplace('home');
      return;
    }
    if (began === 'in-flight') throw new Error('Already connecting this request.');
    try {
      await trackApproval({
        key,
        settlement: connectSettlementRef.current,
        isCurrent: () => pendingConnectRequestRef.current === request,
        record: setConnectOutcome,
        run: () => approveConnectUnguarded(sel, connectOptions),
      });
    } finally {
      connectSettlementRef.current.endApproval(key);
    }
  }, [approveConnectUnguarded, navigateReplace, setPendingConnectRequest]);

  const handleConnectDone = useCallback(() => {
    const request = pendingConnectRequestRef.current;
    if (request) {
      // Cancel/Deny/back chevron takes over an in-flight connect (its later
      // claim fails and it tears down what it armed). A request already
      // answered is dismissed without a second, contradictory callback.
      const key = requestObjectKey(request);
      const outcome = connectSettlementRef.current.deny(key);
      const cancelRecorded = outcome === 'already-answered'
        // A connect response already on its way: the approval undoes the
        // pairing once that send resolves (see connect-delivery).
        && connectSettlementRef.current.requestCancelDuringDelivery(key);
      // Stop serving an abandoned approval's route now, not when the approval
      // next reaches a checkpoint (a routed sign or relay arm can take seconds).
      const routeToken = connectRouteTrackerRef.current.takeOnCancel(key, outcome, cancelRecorded);
      if (routeToken !== null) clearNostrConnectTransientRouteByToken(routeToken);
      if (outcome === 'already-answered') {
        setPendingConnectRequest(null);
        setPendingConnectSelection(null);
        setPendingConnectCallback(null);
        navigateReplace('home');
        return;
      }
    }
    const callback = pendingConnectCallback;
    const cameByIntent = connectCameByIntentRef.current;
    connectCameByIntentRef.current = false;
    setPendingConnectRequest(null);
    setPendingConnectSelection(null);
    setPendingConnectCallback(null);
    if (cameByIntent) {
      navigateReplace('home');
      void SignetNative.returnToPreviousApp().catch(() => { /* nothing behind us */ });
      return;
    }
    if (callback) {
      // Deny path — also redirect back with a status indicator so the
      // companion app can show a "user cancelled" state.
      window.location.href = buildCallbackRedirect(callback, 'denied');
      return;
    }
    navigateReplace('home');
  }, [pendingConnectCallback, navigateReplace, setPendingConnectRequest, clearNostrConnectTransientRouteByToken]);

  const handleDenyCompanionGrant = useCallback(() => {
    setPendingPairingRequest(null);
    navigateReplace('companion-apps');
  }, [navigateReplace]);

  /**
   * Approve a companion-rail pairing request: derive the per-app rail key,
   * persist the grant, publish the ack back to the requesting app over the
   * rendezvous relay, and publish the first snapshot immediately (rather
   * than waiting for `useCompanionRail`'s debounced publish-on-change).
   */
  const handleApproveCompanionGrant = useCallback(async (scope: GrantScope) => {
    const req = pendingPairingRequest;
    const mnemonic = identity?.mnemonic;
    if (!req || !identity || !mnemonic || !encryptionKey) throw new Error('No pending pairing request');
    const snapshotRelay = preferences.relayUrl ?? DEFAULT_RELAY_URL;

    // 1) Derive the per-app rail key (deterministic — re-pairing the same
    // app after a phone loss re-derives the same key) and persist the grant.
    const rail = deriveRailKeypair(mnemonic, req.appPubkey);
    const railBackend = new LocalSigningBackend(rail.privateKey);
    try {
      await saveCompanionGrant({
        appPubkey: req.appPubkey,
        appName: req.appName,
        railPubkey: rail.publicKey,
        snapshotRelay,
        scope,
        createdAt: Math.floor(Date.now() / 1000),
      });

      // Register the new backend immediately (functional update — never drops
      // whatever the unlock-time rebuild effect already derived) so
      // useCompanionRail's publish-on-change hook covers this grant without
      // waiting for the next unlock. M2 — a re-pair of an already-paired app
      // re-derives the SAME rail key (deterministic), but destroy whatever
      // backend instance was already sitting at this appPubkey before
      // overwriting it, for the same key-hygiene reason every other
      // superseded backend in this file is destroyed rather than dropped.
      setRailBackends(prev => {
        prev.get(req.appPubkey)?.destroy();
        return new Map(prev).set(req.appPubkey, railBackend);
      });
      await reloadCompanionGrantCount();

      // 2) Publish the pairing ack to the rendezvous relay. Ephemeral author —
      // the companion app learns the derived rail pubkey (inside the
      // encrypted content) but never which of the user's real keys approved it.
      const ephemeral = new LocalSigningBackend(generateBunkerClientSecret());
      try {
        const ackContent = await buildPairingAckContent(
          { v: 1, railPubkey: rail.publicKey, dTag: SNAPSHOT_D_TAG, snapshotRelay, grantedScope: scope, challenge: req.challenge },
          ephemeral, req.appPubkey,
        );
        const ackEvent = await ephemeral.signEvent({
          kind: ACK_KIND,
          pubkey: ephemeral.activePublicKeyHex,
          created_at: Math.floor(Date.now() / 1000),
          tags: [['p', req.appPubkey]],
          content: ackContent,
        });
        const rendezvous = new RelayClient(req.rendezvousRelay);
        try {
          await rendezvous.connect();
          await rendezvous.publish(ackEvent);
        } catch {
          // Best-effort — the companion app retries pairing on its own timeout.
        } finally {
          rendezvous.disconnect();
        }
      } finally {
        // Scrub the ephemeral privkey — same key-hygiene convention as every
        // other transient LocalSigningBackend in this file (see e.g.
        // handleConnectSigner's `bunker.destroy()` above).
        ephemeral.destroy();
      }

      // 3) Publish the first snapshot right away so the companion app sees
      // data immediately, instead of waiting for the debounced publish-on-
      // change hook to pick up the newly-registered rail backend. Best-effort
      // (kenspeckle 0.2.0 companion-rail maintainer finding): the grant is
      // already saved and the ack already sent above, so a snapshot failure
      // here (e.g. buildGrantEnvelope rejecting one bad contact) must not
      // fail the whole approval — useCompanionRail's debounced publish-on-
      // change picks the grant up on the very next mutation/unlock anyway.
      try {
        const owners = identityKeypairs(identity);
        // No sanitising/dropping here — publishSnapshot -> filterByScope
        // (companion-rail.ts) sanitises addedAt and drops what it can't
        // make valid, for contacts AND kens alike.
        const contactEntries = (await Promise.all(owners.map(pk => getContacts(pk, encryptionKey)))).flat().map(contactToKindredEntry);
        const kenEntries = (await Promise.all(owners.map(pk => getKens(pk)))).flat();
        await publishSnapshot(scope, [...contactEntries, ...kenEntries], Math.floor(Date.now() / 1000), railBackend, req.appPubkey, snapshotRelay);
      } catch { /* non-fatal — the debounced publish-on-change hook retries */ }

      setPendingPairingRequest(null);
      navigateReplace('companion-apps');
    } catch (err) {
      // Any failure past this point (saveCompanionGrant or later) leaves
      // railBackend un-destroyed — it's a freshly-derived key that nothing
      // else references yet. Scrub it and drop it from railBackends (if the
      // failure happened after registration) rather than leaving a
      // zeroed-out backend live in state; the key is deterministically
      // re-derivable, so a retried approval re-creates it identically.
      railBackend.destroy();
      setRailBackends(prev => {
        if (prev.get(req.appPubkey) !== railBackend) return prev;
        const next = new Map(prev);
        next.delete(req.appPubkey);
        return next;
      });
      throw err;
    }
  }, [pendingPairingRequest, identity, encryptionKey, preferences.relayUrl, navigateReplace, reloadCompanionGrantCount]);

  /**
   * Revoke a companion-app grant from the CompanionApps list: derive the
   * same per-app rail key used to publish snapshots, publish the tombstone
   * + best-effort kind-5, and delete the local grant record
   * (`revokeCompanionGrant`, companion-rail.ts). Re-derives rather than
   * reusing `railBackends.get` — same deterministic-derivation convention
   * as `handleApproveCompanionGrant` — and scrubs the transient key
   * afterward (this backend isn't retained; the entry it might have
   * shadowed in `railBackends` is dropped below instead).
   */
  const handleRevoke = useCallback(async (grant: CompanionGrant) => {
    const mnemonic = identity?.mnemonic;
    if (!mnemonic) return;
    // I2 — drop (and destroy) the live rail backend from the map BEFORE
    // revoking, not after. useCompanionRail's debounced publish-on-change
    // effect reads this map; if it fires mid-revoke while the entry is
    // still live, it can publish a fresh (non-revoked) snapshot and write
    // back a new lastPayloadHash right after (or while) revokeCompanionGrant
    // tombstones/deletes the grant, resurrecting it. Removing the backend
    // first means that race can no longer find a live backend to publish
    // with (see also useCompanionRail's own revokedAt/gone re-check).
    setRailBackends(prev => {
      const next = new Map(prev);
      next.get(grant.appPubkey)?.destroy();
      next.delete(grant.appPubkey);
      return next;
    });
    const backend = new LocalSigningBackend(deriveRailKeypair(mnemonic, grant.appPubkey).privateKey);
    try {
      await revokeCompanionGrant(grant, backend, preferences.relayUrl ?? DEFAULT_RELAY_URL);
    } finally {
      backend.destroy();
    }
    await reloadCompanionGrantCount();
  }, [identity, preferences.relayUrl, reloadCompanionGrantCount]);


  // Clear every piece of per-request approval state (no answer is sent).
  const retireAuthRequestState = useCallback(() => {
    setPendingAuthRequest(null);
    setPendingAuthSelection(null);
    setOriginalAuthUrl(null);
    setUrlAuthSiteName('');
    setConsumerHint(null);
    setConsumerWarnings([]);
    setConsumerDisplayName(null);
    setPendingPostUrl(null);
  }, [setPendingAuthRequest]);

  // Delivery gates (see AuthRequestSettlement). `still open` is a check for
  // work that must not happen for a denied/withdrawn request; `claim` takes
  // the request's one delivery and must immediately precede it.
  const authDeliveryStillOpen = useCallback((request: AuthRequest | LoginRequest) => (
    pendingAuthRequestRef.current === request
      && authSettlementRef.current.isInFlight(authRequestKey(request))
  ), []);
  const claimAuthDelivery = useCallback((request: AuthRequest | LoginRequest) => (
    pendingAuthRequestRef.current === request
      && authSettlementRef.current.claimDelivery(authRequestKey(request))
  ), []);

  const approveAuthUnguarded = useCallback(async (selection: AuthSelection, shareHandle: boolean = false, includeOnlinePlay = false, signOnHeartwood = false) => {
    if (!pendingAuthRequest || !identity) throw new Error('No pending auth request');
    const request = pendingAuthRequest;
    const combinedPermission = signInAppPermissionsRef.current.get(request);

    // "Straight to my Heartwood" was the effective choice: if it can't be honoured
    // here, say so. It is never quietly turned into a sign-in with no link.
    let signInLinkIo: SignInLinkIo | null = null;
    // The link this approval minted, until its delivery is claimed: anything that
    // leaves the approval without delivering (Deny, withdrawn, a throw) revokes it.
    let mintedSignInLink: HeartwoodSignInLinkRecord | null = null;
    let signInLinkDelivered = false;
    if (signOnHeartwood) {
      const linkPubkey = resolveSelectedPubkey(selection, identity, dependants);
      // Never the real identity, never a request with nowhere to put a link (a callback-less,
      // same-device answer travels by BroadcastChannel): refused before anything is minted.
      if (!linkPubkey || !signInLinkOfferedFor(linkPubkey, selection.source, selection.keypairType, !!combinedPermission, request)) {
        throw new HeartwoodCopyError(signInRequestCanCarryLink(request) ? SIGN_IN_LINK_NOT_OFFERED_COPY : SIGN_IN_LINK_CANT_CARRY_COPY);
      }
      const linkKey = encryptionKeyRef.current;
      if (!linkKey) throw new Error('Unlock My Signet first.');
      const linkAppName = (urlAuthSiteName || request.name || '').slice(0, 64);
      // The route is fixed here, once, for both mint sites (relay and redirect) below.
      const linkRoute = signInLinkRouteFor(linkPubkey);
      signInLinkIo = buildSignInLinkIo(
        { origin: request.origin, appName: linkAppName, persona: linkPubkey.toLowerCase() },
        linkKey,
        linkRoute.kind === 'device' ? { requestTimestamp: (request as { timestamp?: number }).timestamp } : undefined,
      );
    }

    // Autonomy-stage gate. Block / PIN-gate /
    // allow based on the active dependant's autonomyStage. Fires only
    // when child-mode is active AND the selection targets the dependant
    // (a guardian signing as themselves goes through unchecked).
    if (activeDependant && selection.source === 'dependant' && selection.dependantId === activeDependant.id) {
      const decision = checkAutonomy(activeDependant.autonomyStage);
      if (decision.kind === 'block') throw new Error(decision.message);
      if (decision.kind === 'require-pin') {
        // Surface guardian-approval context so the second PIN prompt is
        // visually + verbally distinct from the initial app unlock.
        // Site name comes from URL-auth (urlAuthSiteName) or the request's
        // origin host. Action description is the operation type from the
        // pending request.
        let depActionSiteName = urlAuthSiteName;
        if (!depActionSiteName) {
          try { depActionSiteName = new URL(pendingAuthRequest.origin).hostname; }
          catch { depActionSiteName = pendingAuthRequest.origin.slice(0, 64); }
        }
        const depActionDescription = pendingAuthRequest.type === 'signet-login-request'
          ? 'sign in and present a credential'
          : 'sign in';
        const key = await requestFreshAuth({
          purpose: 'guardian-approve-dep-action',
          depName: activeDependant.displayName,
          actionDescription: depActionDescription,
          siteName: depActionSiteName,
        });
        if (!key) throw new Error('Guardian approval cancelled');
      }
    }

    let selectedBackend: SigningBackend;
    let tempBackend: LocalSigningBackend | null = null;
    let tempBackendRetainedForRoute = false;

    if (selection.source === 'dependant') {
      // Acquire a fresh-decrypted dependant record at the moment of signing.
      // The React-state `dependants` array can hold ciphertext records if
      // the auto-lock fired between scan and approve and the user has just
      // re-unlocked — `useDependants.loadDependants` is async, so for a
      // window after `encryptionKey` flips back to non-null the closure
      // still sees the pre-unlock ciphertext array and we'd throw
      // "Dependant keys are encrypted" with the silent catch bouncing the
      // user to the picker. `loadFreshDependants` is the hook's imperative
      // fresh-decrypt for exactly this case (see its doc in useDependants.ts).
      const key = encryptionKey || await requestAuth({ purpose: 'approve-sign-in', siteName: urlAuthSiteName || request.origin, identityName: resolveAuthSelectionIdentity(selection, identity, dependants)?.displayName || 'your dependant' });
      if (!key) throw new Error('Authentication required');
      const freshDeps = await loadFreshDependants(key);
      const dep = freshDeps.find(d => d.id === selection.dependantId);
      if (!dep) throw new Error('Dependant not found');
      if (dep.encrypted) throw new Error('Dependant keys are encrypted');

      // Resolve which private key to use from the selection's keypairType —
      // which `resolveSigningSelection` took from the shared acting-slot
      // resolver, so it is the slot the card showed the user.
      let privKey: string;
      let depSlotPubkey: string;
      if (selection.keypairType === 'natural-person') {
        privKey = dep.naturalPerson.privateKey;
        depSlotPubkey = dep.naturalPerson.publicKey;
      } else if (selection.keypairType === 'persona') {
        privKey = dep.persona.privateKey;
        depSlotPubkey = dep.persona.publicKey;
      } else {
        const ep = (dep.extraPersonas ?? []).find(e => e.publicKey === selection.keypairType);
        if (!ep) throw new Error('Extra persona not found');
        privKey = ep.privateKey;
        depSlotPubkey = ep.publicKey;
      }
      if (privKey) {
        tempBackend = new LocalSigningBackend(privKey);
        selectedBackend = tempBackend;
      } else {
        // No local key material for this dep slot — fall back to the routed
        // per-slot bunker backend. NOT assigned to `tempBackend`: the router
        // caches routes and reuses them across approvals, so destroying it
        // in this handler's unconditional `finally` (as happens to
        // `tempBackend`) would poison every later signing over that route.
        const routed = bunkerRouter?.backendFor(depSlotPubkey)
          ?? (preferences.signingMode === 'bunker' ? await waitForApprovalRoute(depSlotPubkey, () => pendingAuthRequestRef.current === request) : null);
        if (routed) {
          selectedBackend = routed;
        } else if (preferences.signingMode === 'bunker') {
          // Device-held dependant slot: no local key to fall back to.
          throw new Error(routedApprovalUnavailableMessage());
        } else {
          // Neither local key nor a routed bunker fallback — surface the
          // same error the pre-routing code produced for empty/missing key
          // material (LocalSigningBackend's constructor validates and throws).
          tempBackend = new LocalSigningBackend(privKey);
          selectedBackend = tempBackend;
        }
      }
    } else {
      // Guardian's own keypair.
      // keypairType is 'natural-person' | 'persona' | <extra-persona pubkey hex>
      const isNP = selection.keypairType === 'natural-person';
      const isBuiltInPersona = selection.keypairType === 'persona';
      const isExtraPersona = !isNP && !isBuiltInPersona;

      // A ready remote/external/local backend covers NP (bunker/nip07/local)
      // or the built-in persona (local) without needing raw key material here.
      // Extra personas are always local — they fall through to resolution below.
      const selectedSlotPubkey = isNP
        ? identity.naturalPerson.publicKey
        : isBuiltInPersona
          ? identity.persona.publicKey
          : selection.keypairType;
      const connectedBunker = signerStatus === 'connected'
        && !isImportedGuardianPersona(identity, selectedSlotPubkey)
        // NP is a derived persona on the family bunker — route it too, not the
        // master-bound primary (an earlier hardware finding). backendFor collapses
        // to the primary when NP==master (legacy NP-only bunker).
        ? (bunkerRouter?.backendFor(selectedSlotPubkey) ?? (isNP ? npBunkerBackend : null))
        : null;
      const ext = isNP ? nip07Backend : null;
      const readyBackend = connectedBunker ?? ext
        ?? (isBuiltInPersona ? backends?.persona : isNP ? backends?.naturalPerson : null)
        ?? null;

      // A slot whose key lives on the paired signer (stripped by the Heartwood
      // migration, or accepted keyless): local key material is used when it
      // happens to be present, but its absence is never a local-key dead end.
      const deviceHeld = (preferences.signingMode === 'bunker' || preferences.signingMode === 'paired-child')
        && !isImportedGuardianPersona(identity, selectedSlotPubkey);

      if (readyBackend) {
        selectedBackend = readyBackend;
      } else {
        let guardianIdentity = identity;
        tempBackend = resolveGuardianBackend(selection.keypairType, guardianIdentity);
        if (!tempBackend) {
          // No ready backend. If the app auto-locked while this approval screen
          // was open — or the user just unlocked and React state has not yet
          // caught up — fresh-decrypt the guardian identity from IDB at the
          // moment of signing instead of throwing a dead-end locked-keys error.
          // For a device-held slot the unlock is what brings the pairing (and
          // the per-persona router) back; the wait below picks the route up.
          const key = encryptionKey || await requestAuth({ purpose: 'approve-sign-in', siteName: urlAuthSiteName || request.origin, identityName: resolveAuthSelectionIdentity(selection, identity, dependants)?.displayName || 'your persona' });
          if (!key) {
            throw new Error(deviceHeld
              ? routedApprovalUnavailableMessage()
              : 'Authentication required');
          }
          assertApprovalStillPending(request);
          const fresh = await loadIdentityDecrypted(guardianIdentity.id, key);
          if (fresh) guardianIdentity = fresh;
          tempBackend = resolveGuardianBackend(selection.keypairType, guardianIdentity);
        }
        if (tempBackend) {
          selectedBackend = tempBackend;
        } else if (deviceHeld) {
          // Router-owned and cached — never assigned to tempBackend, so the
          // finally below cannot destroy a route later approvals reuse.
          selectedBackend = await acquireApprovalRoute(selectedSlotPubkey, () => pendingAuthRequestRef.current === request, 'This sign-in request is no longer pending.');
        } else {
          throw new Error(isExtraPersona
            ? 'Extra persona key is not available — please unlock first'
            : 'Identity keys are not yet decrypted — please unlock first');
        }
      }
    }

    // Which signer approves, read BEFORE any child-gate wrapper replaces the
    // backend (wrappers carry no `type`). Display fact for known places only.
    const knownPlaceSigner = deriveSigner((selectedBackend as { type?: string }).type, bunkerRouterRef.current !== null);

    // A direct-paired child: Sign in with Signet goes through the child's gate
    // (target site:<origin>, spec §8.1). The wait for a guardian answer shows
    // as the "Asking your guardian…" panel on the approval screen. Redirect
    // mode only here: relay mode wraps the backend below, once the handle
    // choice is known (Part B, the answer seal pass).
    const childDirectRelaySignIn = childDirect && selection.source === 'guardian' && !!(request.relay && request.sessionPubkey);
    if (childDirect && selection.source === 'guardian' && !childDirectRelaySignIn) {
      const inner = selectedBackend as DecryptingSigningBackend;
      const persona = inner.activePublicKeyHex;
      const origin = request.origin;
      let siteLabel = urlAuthSiteName;
      if (!siteLabel) { try { siteLabel = new URL(origin).hostname; } catch { siteLabel = origin.slice(0, 64); } }
      const label = siteLabel;
      selectedBackend = childSignInBackend({
        inner, origin, siteLabel: label,
        authorise: (req) => childGateRef.current.authorise(req),
        touch: (appId) => {
          const now = Math.floor(Date.now() / 1000);
          childGateRef.current.noteConnectedApp({ appId, kind: 'site', label, url: origin, persona, firstSeen: now, lastUsed: now });
        },
      });
    }

    try {
      // The resolution above may have awaited an unlock or a reconnect.
      assertApprovalStillPending(request);
      assertSigningIdentity(selectedBackend, resolveSelectedPubkey(selection, identity, dependants));
      const pubkey = selectedBackend.activePublicKeyHex;

      // Sign the challenge (empty string for nostr+connect flows that have no challenge)
      const challenge = pendingAuthRequest.challenge ?? '';
      if (!challenge) throw new Error('No challenge to sign');

      // Both modes use the same signing ceremony — a kind-21236 Signet-ephemeral event.
      // Redirect mode sends the signature + event ID via URL params; relay mode
      // publishes the full signed event via NIP-17 gift-wrap. One ceremony, two deliveries.
      const relayUrl = pendingAuthRequest.relay;
      const sessionPubkey = pendingAuthRequest.sessionPubkey;
      const isRelayMode = !!(relayUrl && sessionPubkey);
      // Every consumer relay, primary first (relayUrl === consumerRelays[0]).
      const consumerRelays = consumerRelaysOf(pendingAuthRequest);

      let appPermission: SignInAppPermissionResult | undefined;
      if (combinedPermission) {
        appPermission = { v: 1, permission: 'online-play', status: 'declined' };
        if (includeOnlinePlay) {
          let permissionBackend = selectedBackend;
          if (childDirect && selection.source === 'guardian') {
            permissionBackend = gatedSigningBackend(selectedBackend as DecryptingSigningBackend, req => childGateRef.current.authorise({
              persona: pubkey, appId: 'mysignet', appLabel: urlAuthSiteName || request.origin,
              siteOrigin: request.origin, method: req.method, template: req.template, peer: req.peer,
              appPermissionApproved: true,
              appPermission: { permission: 'online-play', origin: request.origin, name: urlAuthSiteName || request.origin, reason: combinedPermission.reason },
            }));
          } else if (selection.source === 'dependant') {
            const key = await requestFreshAuth({ purpose: 'guardian-approve-dep-action', depName: resolveAuthSelectionIdentity(selection, identity, dependants)?.displayName || 'your dependant', actionDescription: 'enable online play', siteName: urlAuthSiteName || request.origin });
            if (!key) throw new Error('Authentication required');
          }
          try {
            const template = permissionTemplate(combinedPermission, pubkey);
            if (combinedPermission.validUntil <= Math.floor(Date.now() / 1000) || !validateAppPermissionTemplate(template, { nowS: Math.floor(Date.now() / 1000), checkTime: true }).ok) throw new Error('The online-play request has expired. Start again in the app.');
            const event = await permissionBackend.signEvent({ ...template, created_at: Math.floor(Date.now() / 1000) });
            if (event.pubkey !== pubkey || event.kind !== template.kind || event.content !== template.content
              || JSON.stringify(event.tags) !== JSON.stringify(template.tags) || !verifyEvent(event)) throw new Error('The signer returned a different online-play statement.');
            assertApprovalStillPending(request);
            appPermission = { v: 1, permission: 'online-play', status: 'approved', event };
          } catch (error) {
            if (classifyAppPermissionFailure(error).kind !== 'guardian-denied') throw error;
          }
        }
      }

      // Resolve display name for site authorisation and ack screen
      // A scanned QR never passes the URL handler that sets urlAuthSiteName, but its request carries the name.
      let siteName = urlAuthSiteName || pendingAuthRequest.name || '';
      if (!siteName) {
        try { siteName = new URL(pendingAuthRequest.origin).hostname; }
        catch { siteName = pendingAuthRequest.origin.slice(0, 64); }
      }
      const keypairLabel = authSelectionLabel(selection);

      // Resolve the picked persona's local display-name + token so we can
      // honour the user's shareHandle choice in the redirect-back URL.
      const pickedToken: 'natural-person' | 'persona' | 'extra-persona' =
        selection.keypairType === 'natural-person' ? 'natural-person'
        : selection.keypairType === 'persona' ? 'persona'
        : 'extra-persona';

      let pickedDisplayName: string | undefined;
      // Phase 4 of per-persona avatars: at sign-in time, pull the avatar
      // metadata (encrypted Blossom blob + AES key) for the keypair the user
      // selected, so we can ship it to the consumer alongside the handle.
      // Consumers that care will decrypt and render the picture; those that
      // don't will ignore the extra fields. Same resolution shape as
      // pickedDisplayName — separate per-slot lookups for guardian vs dep.
      let pickedAvatar: { hash: string; blossomUrl: string; keyHex: string } | undefined;
      const pickAvatarFromSlot = (slot: { avatarHash?: string; avatarBlossomUrl?: string; avatarKey?: string } | undefined): typeof pickedAvatar => {
        if (!slot?.avatarHash || !slot.avatarBlossomUrl || !slot.avatarKey) return undefined;
        return { hash: slot.avatarHash, blossomUrl: slot.avatarBlossomUrl, keyHex: slot.avatarKey };
      };
      if (selection.source === 'guardian') {
        if (selection.keypairType === 'natural-person') {
          pickedDisplayName = identity?.naturalPerson.displayName || undefined;
          pickedAvatar = pickAvatarFromSlot(identity?.naturalPerson);
        } else if (selection.keypairType === 'persona') {
          pickedDisplayName = identity?.persona.displayName || undefined;
          pickedAvatar = pickAvatarFromSlot(identity?.persona);
        } else {
          const ep = identity?.extraPersonas?.find(p => p.publicKey === selection.keypairType);
          pickedDisplayName = ep?.displayName || undefined;
          pickedAvatar = pickAvatarFromSlot(ep);
        }
      } else {
        const dep = dependants.find(d => d.id === selection.dependantId);
        if (dep) {
          if (selection.keypairType === 'natural-person') {
            pickedDisplayName = dep.naturalPerson.displayName || undefined;
            pickedAvatar = pickAvatarFromSlot(dep.naturalPerson);
          } else if (selection.keypairType === 'persona') {
            pickedDisplayName = dep.persona.displayName || undefined;
            pickedAvatar = pickAvatarFromSlot(dep.persona);
          } else {
            const ep = dep.extraPersonas?.find(p => p.publicKey === selection.keypairType);
            pickedDisplayName = ep?.displayName || undefined;
            pickedAvatar = pickAvatarFromSlot(ep);
          }
        }
      }

      // NP never shares a handle — it's the real-name keypair and "your real name"
      // is already a separate row in the share preview.
      const handleToShare = (pickedToken !== 'natural-person' && shareHandle)
        ? pickedDisplayName
        : undefined;

      // The place this sign-in leaves behind (display facts only). Built once
      // here so both delivery paths record the same row, and so the relay
      // retry closure — which runs after the request is cleared — can't see
      // cleared state. The referrer package is untrusted: it labels the row
      // and may enable "Open", nothing else.
      const referrerPackage = signInReferrerRef.current.get(request);
      const knownPlaceInput = buildSignInKnownPlace({
        origin: request.origin,
        pubkey,
        siteName,
        consumerDisplayName: consumerDisplayName ?? undefined,
        nativePackage: referrerPackage,
        channel: deriveSignInChannel({
          isRelayMode,
          urlArrived: urlAuthRequestsRef.current.has(request),
          referrerPackage,
          native: isNativeApp(),
        }),
        signer: signInLinkIo ? 'heartwood' : knownPlaceSigner,
        handleShared: handleToShare,
        pictureShared: !!pickedAvatar,
      });

      // ── Relay delivery mode ───────────────────────────────────────────────────
      if (isRelayMode) {
        // Part B: a direct-paired child's own sign-in is one guardian card.
        // The ask is marked (and says whether the handle is shared); when the
        // guardian's Allow once also opened the seal, the answer seal pass
        // lets the encrypt and seal of THIS answer through without more
        // cards. Anything else takes the gate as before.
        if (childDirectRelaySignIn) {
          const inner = selectedBackend as DecryptingSigningBackend;
          const persona = inner.activePublicKeyHex.toLowerCase();
          const origin = request.origin;
          let label = urlAuthSiteName;
          if (!label) { try { label = new URL(origin).hostname; } catch { label = origin.slice(0, 64); } }
          const siteAppId = childSiteAppId(origin);
          const touch = () => {
            try {
              const now = Math.floor(Date.now() / 1000);
              childGateRef.current.noteConnectedApp({ appId: siteAppId, kind: 'site', label, url: origin, persona, firstSeen: now, lastUsed: now });
            } catch { /* bookkeeping only */ }
          };
          touch();
          const touched = (o: ChildGateOutcome) => { if (o.ok) touch(); return o; };
          selectedBackend = answerSealingBackend({
            inner,
            gate: {
              authorise: (r) => childGateRef.current.authorise(r).then(touched),
              forwardPassed: (r) => childGateRef.current.forwardPassed(r).then(touched),
            },
            persona,
            appLabel: label,
            siteOrigin: origin,
            sessionPubkey: sessionPubkey!,
            eligibleKind: 21236,
            responseField: 'authEvent',
            signIn: { sharesHandle: !!handleToShare },
          });
        }
        // Sign the kind-21236 event. Works with every backend (local, bunker, NIP-07).
        // pickedAvatar (if any) becomes avatar_hash / avatar_url / avatar_key tags
        // on the event — Phase 4 of per-persona-avatars.
        // The app tag comes from the request too, so a link scanned in-app binds
        // the name its consumer asked for, as an opened link does.
        const { authEvent } = await signAuthChallenge(selectedBackend, challenge, pendingAuthRequest.origin, pickedAvatar, relaySignInAppName(urlAuthSiteName, pendingAuthRequest));

        // Find credential for login+verify flows
        const credential = authResponseCredentialForSigner(pendingAuthRequest, authEvent.pubkey);

        // Hand the consumer a bunker URI so it can upgrade its auth-only
        // EphemeralSigner to a live signer that signs cross-device.
        let bunkerUri: string | undefined;
        // Pubkey of a transient serving route this approval installed, so a
        // delivery lost to a Deny can tear it down again.
        let installedRouteToken: number | null = null;
        // A44: a direct child hands no bunker (nothing would serve it).
        let remoteBunkerUri: string | undefined;
        if (signInLinkIo) {
          // Straight to my Heartwood: the device mints the link, after the challenge is signed
          // and only while the request is still open. Nothing else hands a link here.
          if (!authDeliveryStillOpen(request)) return;
          // Only the identity the link is for may have signed the challenge.
          assertSignedByLinkPersona(authEvent.pubkey, signInLinkIo.request.persona);
          const minted = await runSignInLinkApproval(signInLinkIo);
          mintedSignInLink = minted.record;
          remoteBunkerUri = minted.bunkerUri;
        } else {
          remoteBunkerUri = childDirect || selection.source === 'dependant' ? undefined : await resolveBunkerHandoffUri(selectedBackend, selection, authEvent.pubkey);
        }
        // Denied/withdrawn while signing: arm nothing, deliver nothing.
        if (!authDeliveryStillOpen(request)) return;
        const handoff = combinedPermission ? { kind: 'none' as const } : signInBunkerHandoff({ childDirect, dependantSelected: selection.source === 'dependant', remoteBunkerUri, inPageServer: bunkerServerEnabled });
        if (handoff.kind === 'remote') {
          // Bunker-backed persona (e.g. an ESP32 hardware signer): hand over the
          // REAL, persistent bunker URI so the consumer connects directly to the
          // signer — no dependence on this app (a phone) staying open, which is
          // what made the bunker-server passthrough flaky cross-device. The link
          // is an auto-approve slot (`signInLinkPolicy`): only the FIRST sign
          // needs a hold on the device, then the site signs without a press.
          // That is why Straight asks for a full-screen approval (never a quick
          // one) even though it is pre-selected, and why a slot nobody binds is
          // revoked by `reconcileSignInLinks`.
          bunkerUri = handoff.uri;
        } else if (handoff.kind === 'in-page') {
          // A handoff must point to a live listener for the approved persona.
          const routeBackend = requireNostrConnectRouteBackend(selectedBackend);
          tempBackendRetainedForRoute = tempBackend === routeBackend;
          installedRouteToken = installNostrConnectTransientRoute(routeBackend, tempBackendRetainedForRoute);
          // Try the consumer relays in order; the first that opens wins, so
          // one relay the phone cannot reach does not sink the sign-in.
          const relayOpenTimeoutMs = consumerRelays.length > 1
            ? NOSTRCONNECT_MULTI_RELAY_OPEN_TIMEOUT_MS
            : NOSTRCONNECT_SINGLE_RELAY_OPEN_TIMEOUT_MS;
          let armedRelay: string | null;
          try {
            armedRelay = await armFirstOpenRelay(
              consumerRelays,
              relay => armNostrConnectServe(routeBackend.activePublicKeyHex, relay, relayOpenTimeoutMs),
              () => authDeliveryStillOpen(request),
            );
          } catch (e) {
            // No relay opened: take down the route this approval installed
            // (which releases a retained temp backend) rather than leave it
            // serving until the 5-minute timer, then fail as before.
            clearNostrConnectTransientRouteByToken(installedRouteToken);
            throw e;
          }
          if (armedRelay === null) {
            // Denied or withdrawn between attempts: take the route down, deliver nothing.
            clearNostrConnectTransientRouteByToken(installedRouteToken);
            return;
          }
          // Local-key persona: no standalone bunker to hand over, so mint a
          // one-shot pairing URI to our own NIP-46 server (passthrough). Reliable
          // on same-device redirect; over cross-device QR it depends on this app
          // staying reachable. (Non-bunker cross-device signing is better served
          // by per-request QR back to Signet — a later piece.)
          try {
            const pairingSecret = generatePairingSecret();
            const relaysForBunker = authBunkerRelays(armedRelay, consumerRelays, [
              preferences.relayUrl ?? DEFAULT_RELAY_URL,
              ...(preferences.fallbackBunkerRelays ?? []),
              ...AUTH_FLOW_BUNKER_FALLBACK_RELAYS,
            ]);
            const candidate = buildAuthFlowBunkerUrl(authEvent.pubkey, relaysForBunker, pairingSecret);
            if (candidate) {
              const ttlMs = 5 * 60 * 1000;  // 5-minute pairing window
              pendingAuthPairingsRef.current.set(pairingSecret, {
                origin: pendingAuthRequest.origin,
                appName: siteName.slice(0, 64),
                signingPubkey: authEvent.pubkey.toLowerCase(),
                expiresAt: Date.now() + ttlMs,
              });
              const now = Date.now();
              for (const [k, v] of pendingAuthPairingsRef.current) {
                if (v.expiresAt < now) pendingAuthPairingsRef.current.delete(k);
              }
              bunkerUri = candidate;
            }
          } catch {
            // Drop bunker URI — auth still completes via the plain response.
          }
        }

        const response: AuthResponse = {
          type: 'signet-auth-response',
          requestId: pendingAuthRequest.requestId,
          authEvent,
          ...(credential ? { credential } : {}),
          ...(handleToShare ? { displayName: handleToShare } : {}),
          ...(bunkerUri ? { bunkerUri } : {}),
          ...(appPermission ? { appPermission } : {}),
        };

        // Capture values needed by the retry closure before clearing pendingAuthRequest
        const capturedRequest = pendingAuthRequest;
        const capturedResponse = response;
        const capturedBackend = selectedBackend;
        const capturedSiteName = siteName;
        const capturedKeypairLabel = keypairLabel;

        // Clear the auth request immediately so the approval screen doesn't
        // re-render while the publish is in flight.
        // Capture transient state BEFORE the `set*(null)` cleanup below — the
        // retry closure runs later and would see cleared values otherwise.
        const capturedAllow = consumerHint?.allow;
        const capturedPostUrl = pendingPostUrl;

        // Denied, withdrawn or replaced while signing: deliver nothing, and
        // take down any serving route armed for this approval.
        if (!claimAuthDelivery(request)) {
          if (installedRouteToken !== null) clearNostrConnectTransientRouteByToken(installedRouteToken);
          return;
        }
        signInLinkDelivered = true;

        setPendingAuthRequest(null);
        setPendingAuthSelection(null);
        setOriginalAuthUrl(null);
        setUrlAuthSiteName('');
        setConsumerHint(null);
        setConsumerWarnings([]);
        setConsumerDisplayName(null);
        setPendingPostUrl(null);

        // Targets for the response gift-wrap. The first `consumerCount`
        // entries are ALWAYS the consumer's chosen relays (up to three,
        // primary first) — those are the ones the consumer is subscribed to,
        // so success in the ack screen must reflect whether ANY of THOSE
        // publishes was accepted. The user's preferred relay is a best-effort
        // additional copy for consumers that happen to subscribe to it too
        // (they'll dedupe by inner event id); a publish there alone cannot
        // rescue a consumer whose relays all rejected, because the consumer
        // won't see events on a relay they aren't subscribed to.
        // Previously `ok = results.some(r => r)` meant a successful publish to
        // the user's relay masked a rejection on the consumer's — Signet
        // showed "approved" while the consumer's site stayed unauthenticated.
        const userRelay = preferences.relayUrl;
        const { targets: targetRelays, consumerCount } = planAuthDeliveryTargets(consumerRelays, userRelay);

        // The gift-wrap is built ONCE and the same event goes to every target
        // relay, and to every retry: the seal is a NIP-44 encrypt plus a
        // kind-13 sign, each a device round trip (and possibly a card) on a
        // Heartwood. Only a wrap that failed is attempted again on retry.
        let wrappedResponse: import('signet-protocol').NostrEvent | null = null;

        /** Publish (or re-publish on retry) and update ack state accordingly. */
        const doPublish = async () => {
          if (!wrappedResponse) {
            wrappedResponse = await wrapAuthResponse(capturedResponse, capturedBackend, sessionPubkey);
          }
          const results = wrappedResponse
            ? await publishWrappedToRelays(wrappedResponse, targetRelays)
            : targetRelays.map(() => false);
          // Consumer-relay acceptance is the only outcome that delivers the
          // response to the consumer's listener; see comment block above.
          const ok = deliveredToConsumer(results, consumerCount);
          if (ok) {
            // Record where this identity is now known (the card's Where you're known column)
            void recordKnownPlace(knownPlaceInput);

            // Record per-origin policy memory.
            recordOriginSignIn(capturedRequest.origin, capturedKeypairLabel, {
              allow: capturedAllow,
            }).catch(() => {});

            // Update the developer log entry with the final outcome.
            if (currentLogEntryRef.current) {
              updateAuthRequestOutcome(currentLogEntryRef.current, 'approved', capturedKeypairLabel);
              currentLogEntryRef.current = null;
            }


            setRelayAuthAckState({
              status: 'approved',
              siteName: capturedSiteName,
              ...(capturedPostUrl ? { postUrl: capturedPostUrl } : {}),
            });
            // Align home carousel before showing the ack — the user's next move
            // is dismissing the ack which lands them on home, and we want that
            // landing to match what they just signed as (not where the carousel
            // happened to be at scan time).
            alignCarouselToApprovedSelection(selection);
            navigateReplace('relay-auth-ack');
          } else {
            // Name only the relays that actually rejected — under the new
            // consumer-relay-required success rule, the user's preferred
            // relay may have accepted while the consumer's didn't, and
            // listing both as "failed" would be misleading.
            const hosts = targetRelays
              .map((url, i) => ({ url, ok: results[i] }))
              .filter(r => !r.ok)
              .map(r => {
                try { return new URL(r.url).host; }
                catch { return r.url.slice(0, 64); }
              });
            // A swallowed publish throw (e.g. gift-wrap signing) surfaces here as
            // a false result mislabeled as a relay failure — show the real reason
            // captured in relay-publish so the ack screen tells the truth.
            const realErr = getLastAuthPublishError();
            const relayHost = realErr
              ? `${realErr}${hosts.length ? ' [' + hosts.join(' / ') + ']' : ''}`
              : hosts.join(' / ');
            setRelayAuthAckState({
              status: 'failed',
              relayHost,
              requestedRelay: relayHostLabel(relayUrl),
              requestedRelays: consumerRelays.map(relayHostLabel),
              primaryRelay: userRelay ? relayHostLabel(userRelay) : undefined,
              failureReason: realErr || consumerRelays.map(r => getRelayDeliveryStatus(r)?.reason).find(Boolean),
              siteName: capturedSiteName,
              ...failedAckCarriesLink({ straightLink: !!signInLinkIo, bunkerUri: capturedResponse.bunkerUri }),
              retry: doPublish,
            });
            navigateReplace('relay-auth-ack');
          }
        };

        await doPublish();
        return;
      }

      // ── Redirect mode (no relay) ──────────────────────────────────────────────
      // pickedAvatar (if any) becomes tags on the kind-21236 event AND URL
      // params on the callback redirect — see buildAuthCallbackUrl below.
      // No app tag here, unlike relay mode: a redirect consumer rebuilds the
      // event from the callback URL as [challenge, origin, avatar_*] (signet-login
      // redirect.ts, vitark signin-proof.ts), so an extra tag fails its event-ID
      // check. Relay mode keeps it: the whole event travels and V4V checks it (#27).
      const { signature, eventId, authEvent } = await signAuthChallenge(selectedBackend, challenge, pendingAuthRequest.origin, pickedAvatar);

      // Find credential for login+verify flows
      const credential = authResponseCredentialForSigner(pendingAuthRequest, authEvent.pubkey);

      // URL redirect flow (Sign in with Signet)
      if (pendingAuthRequest.callbackUrl) {
        if (!isValidHexKey(pubkey)) throw new Error('Signing produced invalid public key');
        const npub = encodeNpub(hexToBytes(pubkey));

        // Annotate the response when the user took the NP fallback despite the
        // consumer asking for a persona. Lets the consumer decide server-side
        // whether to accept it (phone empty-state fallback).
        const pickedNp = selection.keypairType === 'natural-person';
        const npAllowed = !consumerHint
          || consumerHint.allow.length === 0
          || consumerHint.allow.includes('natural-person');
        const fromNP = pickedNp && !npAllowed;

        // Bunker handoff for the SAME-TAB redirect. Only a persistent bunker
        // (signingMode === 'bunker') can be handed over here — see the block
        // below for why the in-page-server auto-pair (valid on relay/QR) is not.
        // Absent that, the consumer gets the plain auth-only EphemeralSigner
        // callback, same as before redirect-bunker shipped.
        let bunkerUri: string | undefined;
        // A44: never on a direct child.
        let remoteBunkerUri: string | undefined;
        if (signInLinkIo) {
          // Straight to my Heartwood (see the relay path): minted only while the request is still open.
          if (!authDeliveryStillOpen(request)) return;
          assertSignedByLinkPersona(authEvent.pubkey, signInLinkIo.request.persona);
          const minted = await runSignInLinkApproval(signInLinkIo);
          mintedSignInLink = minted.record;
          remoteBunkerUri = minted.bunkerUri;
        } else {
          remoteBunkerUri = childDirect || selection.source === 'dependant' ? undefined : await resolveBunkerHandoffUri(selectedBackend, selection, authEvent.pubkey);
        }
        const sameTabHandoff = combinedPermission ? { kind: 'none' as const } : signInBunkerHandoff({ childDirect, dependantSelected: selection.source === 'dependant', remoteBunkerUri, inPageServer: false });
        if (sameTabHandoff.kind === 'remote') {
          // Bunker-backed persona (e.g. an ESP32 hardware signer): hand over the
          // REAL, persistent bunker URI so the consumer connects directly to the
          // signer instead of through this app's NIP-46 server. The slot is
          // auto-approve: only the first sign needs a hold on the device.
          // On this path the link also travels in the callback query string, so
          // an unbound slot is revoked by the reconcile. Mirror
          // of the relay/QR path — keep the two in lockstep. This URI outlives
          // the redirect, so it's the only bunker handoff valid on the same-tab
          // path.
          bunkerUri = remoteBunkerUri;
        }
        // Deliberately NOT minting an in-page-server pairing URI here (the
        // `bunkerServerEnabled` auto-pair used on the relay/QR path). This is the
        // SAME-TAB redirect: the `window.location.href = callbackUrl` below
        // unloads this app and tears down the in-page NIP-46 server
        // (`useBunkerServer`) before the consumer has even loaded to connect. The
        // consumer's `connect` request would then hang against a dead bunker —
        // nostr-tools' NIP-46 client has no per-request timeout — stranding it on
        // a blank screen (the internal issue tracker: pallasite empty-screen-on-signin).
        // The in-page auto-pair only works where this app stays alive across the
        // handoff (relay/QR, or a popup). On same-tab redirect the consumer gets
        // the plain auth-only EphemeralSigner session, as it did before
        // redirect-bunker shipped.

        const callbackUrl = buildAuthCallbackUrl(
          pendingAuthRequest.callbackUrl,
          pubkey,
          npub,
          signature,
          eventId,
          {
            // Forward the actual signed `created_at` so consumers (e.g.
            // signet-login redirect mode) can rebuild the event hash and
            // verify the signature without an extra round-trip. Must be
            // the value the signer used — not Date.now() — or the
            // reconstruction won't match.
            createdAt: authEvent.created_at,
            warnings: consumerWarnings.length > 0 ? consumerWarnings : undefined,
            fromNP: fromNP || undefined,
            displayName: handleToShare,
            bunker: bunkerUri,
            appPermission,
            // Phase 4 of per-persona-avatars: avatar fields ride in URL
            // params so consumers can decrypt the encrypted Blossom blob
            // without needing to fetch the kind-21236 event from a relay.
            // The same three values are also tags on the signed event, so
            // consumers that verify signature still see them in the
            // canonical event reconstruction.
            avatarHash: pickedAvatar?.hash,
            avatarUrl: pickedAvatar?.blossomUrl,
            avatarKey: pickedAvatar?.keyHex,
          },
        );

        // Denied, withdrawn or replaced while signing: record and deliver nothing.
        if (!authDeliveryStillOpen(request)) return;

        // Commit the connection before navigation can unload this page.
        await recordKnownPlace(knownPlaceInput);

        // Record per-origin policy memory.
        await recordOriginSignIn(pendingAuthRequest.origin, keypairLabel, {
          allow: consumerHint?.allow,
          userOverrode: fromNP,
        }).catch(() => {});

        // Update the developer log entry with the final outcome.
        if (currentLogEntryRef.current) {
          updateAuthRequestOutcome(currentLogEntryRef.current, 'approved', keypairLabel);
          currentLogEntryRef.current = null;
        }

        // Take the request's one answer (Deny is a no-op from here on).
        if (!claimAuthDelivery(request)) return;
        signInLinkDelivered = true;

        // Retire the request, leave the approval page, then redirect. On
        // native the WebView does not unload on this redirect (the browser
        // opens the callback), so without this the app would keep showing the
        // finished request on "Signing…" with a live Deny.
        handOffAuthCallback(callbackUrl, {
          retireRequest: () => {
            setPendingAuthRequest(null);
            setPendingAuthSelection(null);
            setOriginalAuthUrl(null);
            setUrlAuthSiteName('');
            setConsumerHint(null);
            setConsumerWarnings([]);
            setConsumerDisplayName(null);
            setPendingPostUrl(null);
          },
          leaveApprovalPage: () => {
            alignCarouselToApprovedSelection(selection);
            navigateReplace('home');
          },
          redirect: (url) => { window.location.href = url; },
        });
        return;
      }

      const response: AuthResponse = {
        type: 'signet-auth-response',
        requestId: pendingAuthRequest.requestId,
        authEvent,
        ...(credential ? { credential } : {}),
        ...(handleToShare ? { displayName: handleToShare } : {}),
      };

      if (!claimAuthDelivery(request)) return;

      // Same-device: BroadcastChannel
      if (pendingAuthRequest.requestId) {
        const channel = new BroadcastChannel('signet-auth-' + pendingAuthRequest.requestId);
        channel.postMessage(response);
        channel.close();
      }

      if (currentLogEntryRef.current) {
        const keypairLabel = authSelectionLabel(selection);
        updateAuthRequestOutcome(currentLogEntryRef.current, 'approved', keypairLabel);
        currentLogEntryRef.current = null;
      }

      setPendingAuthRequest(null);
      setPendingAuthSelection(null);
      setOriginalAuthUrl(null);
      setConsumerHint(null);
      setConsumerWarnings([]);
      setConsumerDisplayName(null);
      setPendingPostUrl(null);
      alignCarouselToApprovedSelection(selection);
      navigateReplace('home');
    } finally {
      // The temporary serving route owns its backend until expiry or lock.
      if (tempBackend && !tempBackendRetainedForRoute) tempBackend.destroy();
      // A link minted for a sign-in that was never delivered would sit live on the
      // Heartwood with nobody holding its secret: take it down (the record stays if it can't be).
      if (signInLinkIo && mintedSignInLink) {
        // Delivered ⇒ kept (and looked at again once the unbound window has passed, which also
        // cleans up a link whose publish then failed: nobody binds it). Else abandoned, never throwing.
        void settleSignInLink(signInLinkIo, { minted: mintedSignInLink, delivered: signInLinkDelivered }).then(fate => {
          if (fate === 'keep') armSignInLinkReconcile();
        });
      }
    }
  }, [signInLinkOfferedFor, signInLinkRouteFor, buildSignInLinkIo, armSignInLinkReconcile, pendingAuthRequest, identity, dependants, activeDependant, childDirect, recordOriginSignIn, urlAuthSiteName, signerStatus, bunkerBackend, bunkerRouter, npBunkerBackend, nip07Backend, backends, navigateReplace, consumerHint, consumerWarnings, consumerDisplayName, pendingPostUrl, requestFreshAuth, requestAuth, encryptionKey, loadFreshDependants, alignCarouselToApprovedSelection, resolveBunkerHandoffUri, authResponseCredentialForSigner, authSelectionLabel, bunkerServerEnabled, armNostrConnectServe, installNostrConnectTransientRoute, preferences.signingMode, waitForApprovalRoute, acquireApprovalRoute, routedApprovalUnavailableMessage, assertApprovalStillPending, authDeliveryStillOpen, claimAuthDelivery, clearNostrConnectTransientRouteByToken]);

  // One answer per request: starts the in-flight approval synchronously so a
  // Deny/Back tapped while signing is a no-op, refuses a request that has
  // already been answered, and reopens it if the approval failed undelivered.
  const handleApproveAuth = useCallback(async (selection: AuthSelection, shareHandle: boolean = false, includeOnlinePlay = false, signOnHeartwood = false) => {
    const request = pendingAuthRequestRef.current;
    if (!request) throw new Error('No pending auth request');
    // Child mode signs only as the child, and never for one who signs in on their own phone.
    if (childModeSelectionRefused({ ...signInChildModeRef.current, selection })) throw new Error(CHILD_MODE_SIGN_IN_COPY.onlyAsTheChild);
    const key = authRequestKey(request);
    const began = authSettlementRef.current.beginApproval(key);
    if (began === 'settled') {
      // Already answered (e.g. the same link opened again): nothing to send,
      // just dismiss it — never a page stuck on "already answered".
      retireAuthRequestState();
      navigateReplace('home');
      return;
    }
    if (began === 'in-flight') throw new Error('Already signing this request.');
    setAuthApprovalInFlightKey(key);
    try {
      await approveAuthUnguarded(selection, shareHandle, includeOnlinePlay, signOnHeartwood);
    } finally {
      authSettlementRef.current.endApproval(key);
      setAuthApprovalInFlightKey(current => (current === key ? null : current));
    }
  }, [approveAuthUnguarded, retireAuthRequestState, navigateReplace]);

  const handleApproveAuthGuarded = useCallback(async (selection: AuthSelection, shareHandle: boolean = false, includeOnlinePlay = false, signOnHeartwood = false) => {
    const request = pendingAuthRequestRef.current;
    setPickerInitialError(null);
    try {
      await handleApproveAuth(selection, shareHandle, includeOnlinePlay, signOnHeartwood);
    } catch (e) {
      // An approval that waited through a lock/unlock may finish after the
      // ApproveAuth instance that started it has been unmounted and remounted
      // (the lock clears identity state, which unmounts the page). Its own
      // catch is then gone, so hand the error to whichever instance is on
      // screen now — the page must end usable, never silently reset.
      if (request && pendingAuthRequestRef.current === request) {
        setPickerInitialError(e instanceof Error ? e.message : String(e));
      }
      throw e;
    }
  }, [handleApproveAuth]);

  const handleDenyAuth = useCallback(() => {
    const request = pendingAuthRequestRef.current;
    if (!request) {
      retireAuthRequestState();
      navigateReplace('home');
      return;
    }
    // One answer per request. An explicit Deny/Cancel/back chevron may take
    // over an in-flight approval (that approval then delivers nothing). A
    // request already answered is just dismissed — no second callback, and
    // never a page stuck on a request nothing can clear.
    const outcome = authSettlementRef.current.deny(authRequestKey(request));
    if (outcome === 'already-answered') {
      retireAuthRequestState();
      navigateReplace('home');
      return;
    }
    // Record deny outcome in the developer log.
    if (currentLogEntryRef.current) {
      updateAuthRequestOutcome(currentLogEntryRef.current, 'denied');
      currentLogEntryRef.current = null;
    }

    // Relay mode deny: publish a rejection event (gift-wrapped) rather than redirecting.
    const relayUrl = request.relay;
    const sessionPubkey = request.sessionPubkey;
    if (relayUrl && sessionPubkey) {
      const challenge = request.challenge ?? request.requestId;
      let siteName = urlAuthSiteName;
      if (!siteName) {
        try { siteName = new URL(request.origin).hostname; }
        catch { siteName = request.origin.slice(0, 64); }
      }

      // Fire-and-forget rejection publish — denial UX must not block on network.
      // The ack screen confirms the local intent; relay delivery is best-effort.
      // Refusing access must work while the owner's signer is locked or
      // reconnecting, and must not disclose an identity they declined to share.
      // Sent to every consumer relay in parallel: the app treats a refusal on
      // any of them as final, so one unreachable relay cannot hide the Deny.
      const refusalBackend = new LocalSigningBackend(generateBunkerClientSecret());
      publishToEveryRelay(
        consumerRelaysOf(request),
        relay => publishVerifyRejectionToRelay(challenge, relay, refusalBackend, sessionPubkey),
      )
        .catch(() => {})
        .finally(() => refusalBackend.destroy());

      retireAuthRequestState();
      setRelayAuthAckState({ status: 'denied', siteName });
      navigateReplace('relay-auth-ack');
      return;
    }

    // Redirect the denial to the callback only for a request that arrived as
    // a Sign in with Signet URL. QR-scanned / BroadcastChannel requests
    // originated while the user was already in the app — navigating them to a
    // foreign callback URL is disorienting and wasn't what they expected.
    if (request.callbackUrl && shouldRedirectDenial({
      fromUrlAuth: urlAuthRequestsRef.current.has(request),
      siteName: urlAuthSiteName,
      callbackUrl: request.callbackUrl,
    })) {
      // On native the callback opens in the browser and this WebView stays
      // put — leave the approval page, or it strands without its request.
      handOffAuthCallback(buildAuthDeniedUrl(request.callbackUrl), {
        retireRequest: retireAuthRequestState,
        leaveApprovalPage: () => navigateReplace('home'),
        redirect: (u) => { window.location.href = u; },
      });
      return;
    }
    retireAuthRequestState();
    navigateReplace('home');
  }, [urlAuthSiteName, navigateReplace, retireAuthRequestState]);

  // ── App permission (`?action=app-permission`) ───────────────────────
  //
  // An app asks to show other players that one of this phone's keys plays its
  // game: a kind-30420 statement signed by that key, answered over the app's
  // relay as a gift wrap. An adult signs it themselves; a child phone paired
  // straight to the Heartwood asks its guardian (the sign goes through the
  // child's gate, with the seal pass folding the answer's two extra
  // operations into the same decision). Nothing else is offered: see
  // `routeAppPermission`.

  const appPermissionRoute = useMemo(() => {
    const req = pendingAppPermissionRequest;
    if (!req || !identity) return null;
    return routeAppPermission({
      persona: req.template.pubkey,
      signingMode: preferences.signingMode,
      childDirect,
      ownerPersonas: [
        identity.persona.publicKey,
        ...(identity.extraPersonas ?? []).map(e => e.publicKey),
        ...(npActive ? [identity.naturalPerson.publicKey] : []),
      ].filter(Boolean),
      dependantPersonas: dependants.flatMap(dependantPersonaPubkeys),
      childPersonas: childBunkerPersonasCsv ? childBunkerPersonasCsv.split(',') : [],
      guardianActingAsChild: signInChildMode,
    });
  }, [pendingAppPermissionRequest, identity, preferences.signingMode, childDirect, npActive, dependants, childBunkerPersonasCsv, signInChildMode]);

  /** The display name of the key the permission is for. */
  const appPermissionPersonaName = useMemo(() => {
    const pk = pendingAppPermissionRequest?.template.pubkey;
    if (!pk || !identity) return '';
    const slots = [identity.persona, identity.naturalPerson, ...(identity.extraPersonas ?? [])];
    return slots.find(x => x.publicKey.toLowerCase() === pk)?.displayName ?? '';
  }, [pendingAppPermissionRequest, identity]);

  const retireAppPermission = useCallback(() => setPendingAppPermissionRequest(null), []);

  /**
   * Deliver one gift wrap and show how it went. `wrap` is built once by the
   * caller: a retry re-publishes this same event (a rebuilt wrap would cost
   * the device operations, and with the seal pass spent, extra cards again).
   */
  const publishAppPermissionAnswer = useCallback(async (
    req: AppPermissionRequest,
    wrap: import('signet-protocol').NostrEvent,
    byGuardian = false,
  ) => {
    const userRelay = preferences.relayUrl;
    const targetRelays = (userRelay && userRelay !== req.relay) ? [req.relay, userRelay] : [req.relay];
    const siteName = req.name;
    const attempt = async (): Promise<void> => {
      const results = await publishWrappedToRelays(wrap, targetRelays);
      // Only the app's own relay delivers it (as for a sign-in answer).
      if (results[0] === true) {
        setRelayAuthAckState({ status: 'approved', siteName, variant: 'app-permission', byGuardian });
        navigateReplace('relay-auth-ack');
        setPendingAppPermissionRequest(null);
        return;
      }
      const hosts = targetRelays.map((url, i) => ({ url, ok: results[i] })).filter(r => !r.ok).map(r => {
        try { return new URL(r.url).host; } catch { return r.url.slice(0, 64); }
      });
      setRelayAuthAckState({
        status: 'failed',
        relayHost: hosts.join(' / '),
        requestedRelay: relayHostLabel(req.relay),
        primaryRelay: userRelay ? relayHostLabel(userRelay) : undefined,
        failureReason: getRelayDeliveryStatus(req.relay)?.reason,
        siteName,
        variant: 'app-permission',
        retry: attempt,
      });
      navigateReplace('relay-auth-ack');
      setPendingAppPermissionRequest(null);
    };
    await attempt();
  }, [preferences.relayUrl, navigateReplace]);

  /**
   * Say no: the user's Cancel / Close, or a guardian's Deny. Wrapped with a
   * throwaway key so the app cannot attribute the refusal to a person (as a
   * sign-in refusal is). Fire-and-forget on the network, like a sign-in Deny.
   */
  const declineAppPermission = useCallback((req: AppPermissionRequest, byGuardian = false) => {
    appPermissionMarksRef.current.set(req, 'answered');
    const refusal = new LocalSigningBackend(generateBunkerClientSecret());
    // M11: a guardian's Deny can land while the person is elsewhere: the
    // "Declined" screen replaces only the app-permission page itself.
    if (pageRef.current === 'approve-app-permission') {
      setRelayAuthAckState({ status: 'denied', siteName: req.name, variant: 'app-permission', byGuardian });
      navigateReplace('relay-auth-ack');
    }
    setPendingAppPermissionRequest(null);
    // Declining must work offline and while locked: the screen above does not
    // wait for the network, and a lost answer is covered by the app's timeout.
    void (async () => {
      try {
        const rumor = buildAppPermissionDeniedRumor({ pubkey: refusal.activePublicKeyHex, challenge: req.challenge, permission: req.permission });
        const wrap = await giftWrap(rumor, req.sessionPubkey, refusal);
        const userRelay = preferences.relayUrl;
        await publishWrappedToRelays(wrap, (userRelay && userRelay !== req.relay) ? [req.relay, userRelay] : [req.relay]);
      } catch {
        // best effort
      } finally {
        refusal.destroy();
      }
    })();
  }, [preferences.relayUrl, navigateReplace]);

  const handleCancelAppPermission = useCallback(() => {
    const req = pendingAppPermissionRef.current;
    if (!req) { navigateReplace('home'); return; }
    // M2: a child's ask held for the guardian is withdrawn first, so an Allow
    // tapped on their card later never reaches the Heartwood.
    appPermissionWithdrawRef.current.get(req)?.abort();
    // Already answered: just leave. An approval in flight is taken over, and
    // then delivers nothing.
    if (appPermissionMarksRef.current.get(req) === 'answered') { retireAppPermission(); navigateReplace('home'); return; }
    declineAppPermission(req);
  }, [declineAppPermission, retireAppPermission, navigateReplace]);

  const handleApproveAppPermission = useCallback(async (opts?: { realIdentityConfirmed?: boolean }) => {
    const req = pendingAppPermissionRef.current;
    const route = appPermissionRoute;
    if (!req || !identity) throw new Error(APP_PERMISSION_COPY.noLongerPending);
    if (!route || route.mode === 'refused') throw new Error(APP_PERMISSION_COPY.noLongerPending);
    // M5: the real-name identity needs the sign-in guardrail's confirmation.
    if (appPermissionNeedsRealIdentityConfirm(route, identity, requireNpConfirmation) && opts?.realIdentityConfirmed !== true) {
      throw new Error(APP_PERMISSION_COPY.realIdentityUnconfirmed);
    }
    const marks = appPermissionMarksRef.current;
    if (marks.has(req)) throw new Error(APP_PERMISSION_COPY.noLongerPending);
    marks.set(req, 'approving');
    const stillOpen = () => pendingAppPermissionRef.current === req && marks.get(req) === 'approving';
    const persona = route.persona;
    let approvedByGuardian = false;
    let tempBackend: LocalSigningBackend | null = null;
    try {
      let inner: DecryptingSigningBackend;
      if (route.mode === 'child-direct') {
        // The persona's own Heartwood route. No fallback: a null is "not connected".
        const routed = resolveSlotBunkerBackend(bunkerBackend, bunkerRouter, persona, slotResolveOpts);
        if (!routed) throw new Error(APP_PERMISSION_COPY.keyUnavailable);
        inner = routed;
      } else {
        // The guardian-source resolution of `approveAuthUnguarded`, for the key the app named.
        const isNP = persona === identity.naturalPerson.publicKey.toLowerCase();
        const isBuiltIn = persona === identity.persona.publicKey.toLowerCase();
        const keypairType = isNP ? 'natural-person' : isBuiltIn ? 'persona' : persona;
        const connectedBunker = signerStatus === 'connected' && !isImportedGuardianPersona(identity, persona)
          ? (bunkerRouter?.backendFor(persona) ?? (isNP ? npBunkerBackend : null))
          : null;
        const ready = connectedBunker ?? (isNP ? nip07Backend : null)
          ?? (isBuiltIn ? backends?.persona : isNP ? backends?.naturalPerson : null) ?? null;
        const deviceHeld = (preferences.signingMode === 'bunker' || preferences.signingMode === 'paired-child')
          && !isImportedGuardianPersona(identity, persona);
        let resolved: SigningBackend | null = ready;
        if (!resolved) {
          let guardianIdentity = identity;
          tempBackend = resolveGuardianBackend(keypairType, guardianIdentity);
          if (!tempBackend) {
            const key = encryptionKey || await requestAuth({ purpose: 'review-request', request: 'app-permission', siteName: req.name });
            if (!key) throw new Error(deviceHeld ? routedApprovalUnavailableMessage() : 'Authentication required');
            const fresh = await loadIdentityDecrypted(guardianIdentity.id, key);
            if (fresh) guardianIdentity = fresh;
            tempBackend = resolveGuardianBackend(keypairType, guardianIdentity);
          }
          if (tempBackend) resolved = tempBackend;
          else if (deviceHeld) resolved = await acquireApprovalRoute(persona, stillOpen, APP_PERMISSION_COPY.noLongerPending);
          else throw new Error(APP_PERMISSION_COPY.keyUnavailable);
        }
        inner = resolved as DecryptingSigningBackend;
      }
      if (!stillOpen()) return;
      assertSigningIdentity(inner, persona);

      let backend: SigningBackend = inner;
      if (route.mode === 'child-direct') {
        const label = req.name;
        const nowS0 = Math.floor(Date.now() / 1000);
        childGateRef.current.noteConnectedApp({ appId: childSiteAppId(req.origin), kind: 'site', label, url: req.origin, persona, firstSeen: nowS0, lastUsed: nowS0 });
        const withdraw = new AbortController();
        appPermissionWithdrawRef.current.set(req, withdraw);
        backend = answerSealingBackend({
          inner,
          gate: {
            authorise: (r) => childGateRef.current.authorise({ ...r, abort: withdraw.signal, onGuardianAsk: () => { approvedByGuardian = true; } }),
            forwardPassed: (r) => childGateRef.current.forwardPassed({ ...r, abort: withdraw.signal }),
          },
          persona,
          appLabel: label,
          siteOrigin: req.origin,
          appPermissionApproved: true,
          appPermission: { permission: req.permission, name: req.name, origin: req.origin, reason: req.reason },
          sessionPubkey: req.sessionPubkey,
          eligibleKind: APP_PERMISSION_KIND,
          responseField: 'event',
        });
      }

      const signed = await backend.signEvent({ ...req.template, created_at: Math.floor(Date.now() / 1000) });
      if (!stillOpen()) return;
      // The app compares the four template fields; make sure the signer kept them.
      if (signed.pubkey !== persona || signed.kind !== req.template.kind || signed.content !== req.template.content
        || JSON.stringify(signed.tags) !== JSON.stringify(req.template.tags)) {
        throw new Error(APP_PERMISSION_COPY.keyUnavailable);
      }
      const rumor = buildAppPermissionApprovedRumor({ persona, challenge: req.challenge, permission: req.permission, event: signed });
      // Wrapped ONCE, through the same backend: with the seal pass this is
      // two device operations that need no further card, and a rebuilt wrap
      // would bring the cards back.
      const wrap = await giftWrap(rumor, req.sessionPubkey, backend);
      if (!stillOpen()) return;
      marks.set(req, 'answered');
      await publishAppPermissionAnswer(req, wrap, approvedByGuardian);
    } catch (e) {
      // I1: only the guardian's own No (their Deny, or a deny rule) is final
      // and answers the app. Any other failure sends nothing: the request
      // stays open and Try again runs the flow afresh.
      const failure = classifyAppPermissionFailure(e);
      if (failure.kind === 'guardian-denied' && stillOpen()) {
        declineAppPermission(req, true);
        return;
      }
      if (failure.kind === 'withdrawn') return; // the person's own Cancel already answered
      if (marks.get(req) === 'approving') marks.delete(req); // free to try again
      if (failure.kind === 'retry') throw new Error(failure.message);
      throw e;
    } finally {
      tempBackend?.destroy();
    }
  }, [appPermissionRoute, identity, requireNpConfirmation, bunkerBackend, bunkerRouter, slotResolveOpts, signerStatus, npBunkerBackend, nip07Backend, backends, preferences.signingMode, encryptionKey, requestAuth, routedApprovalUnavailableMessage, acquireApprovalRoute, publishAppPermissionAnswer, declineAppPermission]);

  // ── Third-party add-dependant approval ─────────────────────────────
  //
  // Mints a new dependant, signs a kind-21236 proof event tying it to the
  // consumer's challenge, optionally provisions a one-shot bunker pairing
  // for the new dependant's appBunkerEndpoint slot, and redirects
  // back via the consumer's callback URL.

  const handleApproveAddDependant = useCallback(async (
    params: { childName: string; dateOfBirth?: string; autoPair: boolean },
  ): Promise<void> => {
    const req = pendingAddDependantRequest;
    if (!req) throw new Error('No pending add-dependant request');
    if (!addDependantRequestAllowed(preferences.signingMode)) throw new Error(CHILD_SIDE_COPY.addDependantRefused);
    // Encryption-key absence means the app got into an inconsistent state
    // (the page should only render when a key is present). Surface as an
    // in-app error rather than redirect — leaking state via a `create_failed`
    // redirect on a locked app is the wrong signal to the consumer.
    if (!encryptionKey) throw new Error('App is locked — please unlock first');

    // Choose the guardian backend that signs the proof event.
    // Bunker > NIP-07 > local NP. NP-only here because this is a guardian
    // act, not a persona act, so persona backends don't apply.
    const npBackend = npBunkerBackend ?? nip07Backend ?? backends?.naturalPerson ?? null;
    if (!npBackend) {
      throw new Error('Guardian signing key is not available — please unlock first');
    }

    let dependantPubkey: string;
    try {
      // 1. Mint the dependant (NP under the guardian's identity).
      const newDep = await addDependant(params.childName, params.dateOfBirth, { deviceDerive: dependantDeviceDerive });
      dependantPubkey = newDep.id;
      void noteDependantAdded({ clearSnooze: identity?.backedUp !== true });
    } catch {
      // Per the issue's error matrix, dependant-creation failures redirect
      // with `?error=create_failed` so the consumer can show its own retry UX.
      // The error builder returns null for non-http(s) callbacks (defence in
      // depth — the dispatcher pre-validates, so this should always succeed
      // for requests that reach this handler); on null we drop silently to
      // home rather than coercing into a malformed `window.location.href`.
      setPendingAddDependantRequest(null);
      const errUrl = buildAddDependantErrorUrl(req.callback, 'create_failed');
      if (errUrl) window.location.href = errUrl;
      else navigateReplace('home');
      return;
    }

    try {
      // 2. Sign the kind-21236 proof event. Tag triplet ties consumer
      //    challenge + origin + the *new* dependant pubkey together so the
      //    consumer can verify all three with a single Schnorr check against
      //    the guardian pubkey on the event.
      const guardianPubkey = npBackend.activePublicKeyHex;
      const authEvent = await npBackend.signEvent(
        buildAddDependantProofTemplate(req, dependantPubkey, guardianPubkey),
      );

      // 3. Optional: provision a fresh one-shot pairing into the new
      //    dependant's appBunkerEndpoint slot. Best-effort — if any
      //    step fails we still complete the redirect-back (the consumer can
      //    fall back to a manual pairing flow).
      let bunkerUri: string | undefined;
      if (params.autoPair && bunkerServerEnabled) {
        try {
          const endpoint = await dbEnsureAppBunkerEndpoint(dependantPubkey, encryptionKey);
          const pairingSecret = generatePairingSecret();
          await dbSetAppBunkerPairingSecret(dependantPubkey, pairingSecret, encryptionKey);
          const relayUrl = preferences.relayUrl ?? DEFAULT_RELAY_URL;
          bunkerUri = buildPairingURI({
            endpointPubkey: endpoint.publicKey,
            relays: [relayUrl],
            secret: pairingSecret,
            dependantPubkey,
            dependantName: params.childName,
          });
          // Refresh the React `dependants` state so `useBunkerServer` picks
          // up the new dependant's appBunkerEndpoint as a route. Without
          // this the consumer's `connect` request — fired moments after
          // the redirect below — has no listener on this device. Even with
          // it, completion is best-effort: once we redirect, this tab's
          // websocket subscription tears down. The relay's 60s replay
          // window (see `useBunkerServer.openSocket`) plus the 5-min secret
          // TTL keep the pairing reachable on the user's next visit.
          await reloadDependants();
        } catch {
          // Bunker provisioning is opportunistic — drop the URI on any failure.
          bunkerUri = undefined;
        }
      }

      // 4. Build callback URL and redirect back to the consumer.
      //
      // Param layout: `dependantPubkey` (hex) + `npub` (bech32 of the SAME
      // dependant pubkey) identify the new subject; `guardianPubkey` is the
      // signer the consumer verifies the proof against. Mirrors the
      // `buildAddDependantCallbackUrl` doc-comment — keep these aligned.
      const dependantNpub = encodeNpub(hexToBytes(dependantPubkey));
      const callbackUrl = buildAddDependantCallbackUrl(
        req.callback,
        dependantPubkey,
        dependantNpub,
        guardianPubkey,
        authEvent.sig,
        authEvent.id,
        bunkerUri ? { bunker: bunkerUri } : undefined,
      );

      setPendingAddDependantRequest(null);
      if (callbackUrl) window.location.href = callbackUrl;
      else navigateReplace('home');
    } catch {
      // Dependant was created but the post-mint flow blew up (signing,
      // npub encoding, etc.). Roll the dependant back so the user
      // doesn't end up with a phantom entry in their family screen
      // that they don't recognise. removeDependant clears the grants
      // table too, so we don't leak guardian-policy state for a
      // dependant the consumer never received. Best-effort — even if
      // rollback fails, we still report create_failed.
      try { await removeDependant(dependantPubkey); } catch { /* best-effort */ }
      setPendingAddDependantRequest(null);
      const errUrl = buildAddDependantErrorUrl(req.callback, 'create_failed');
      if (errUrl) window.location.href = errUrl;
      else navigateReplace('home');
    }
  }, [
    pendingAddDependantRequest,
    preferences.signingMode,
    encryptionKey,
    addDependant,
    dependantDeviceDerive,
    npBunkerBackend,
    nip07Backend,
    backends,
    bunkerServerEnabled,
    preferences.relayUrl,
    preferences.dependantRoleConfirmedAt,
    preferences.backupNudgeSnoozedUntil,
    noteDependantAdded,
    reloadDependants,
    removeDependant,
    identity,
  ]);

  const handleDenyAddDependant = useCallback(() => {
    const req = pendingAddDependantRequest;
    if (!req) {
      navigateReplace('home');
      return;
    }
    setPendingAddDependantRequest(null);
    const errUrl = buildAddDependantErrorUrl(req.callback, 'denied');
    if (errUrl) window.location.href = errUrl;
    else navigateReplace('home');
  }, [pendingAddDependantRequest, navigateReplace]);

  // Whatever a navigation to a refused page staged is dropped: foci, selections,
  // scanned links and invites, and requests that need no answer. Nothing is left
  // to be picked up after the guardian exits. Run by Decline and by any other way
  // the child leaves a refused page (`useOnLeaveRefusedPage`).
  const clearChildModeStagedRequests = () => {
    setPendingPublicProfileTarget(null);
    setPendingPersonaFocus(null);
    setPendingSecurityFocus(null);
    setSelectedContactId(null);
    setSelectedKenPubkey(null);
    setSelectedCredential(null);
    setPendingOperatorImportText(null); // the scanned link must not wait for the guardian
    setPendingOwnerChoice(null);
    setPendingBotContacts(undefined);
    setPendingContactInvite(undefined);
    setPendingInviteSender(undefined);
    setFamilyContactsUnlocked(false);
    setPendingPairingRequest(null);
    setPendingContactsGrantV2(null);
    setHeldContactsGrantV2(null);
    setPendingVerifyRequest(null); // answered by nothing: Decline alone redirects a URL-arrived one
    setVerifyArrivedViaUrl(false);
  };
  const clearChildModeStagedRequestsRef = useRef(clearChildModeStagedRequests);
  clearChildModeStagedRequestsRef.current = clearChildModeStagedRequests;
  // The decision as of the latest render, read after the PIN (an async step) in handleExitChildMode.
  const childModePageRef = useRef(childModePage);
  childModePageRef.current = childModePage;
  useOnLeaveRefusedPage({
    page, decision: childModePage, locked: !encryptionKey,
    onLeave: () => clearChildModeStagedRequestsRef.current(),
  });

  // Decline on the child-mode refusal of a guardian-only page. Signs and
  // publishes nothing (no verify rejection either): it only clears the request and leaves the page. Home,
  // never `companion-apps` (the normal deny's target), which is a guardian page.
  const declineChildModeGuardianPage = useCallback(() => {
    clearChildModeStagedRequestsRef.current();
    if (page === 'approve-add-dependant') {
      handleDenyAddDependant(); // only redirects to the consumer's error callback
      return;
    }
    if (page === 'approve-app-permission') {
      handleCancelAppPermission(); // answers with a throwaway key, never a person's
      return;
    }
    if (page === 'approve-verification') {
      // Like Deny, minus the relay rejection: in local child mode that would
      // be signed with the child's key.
      const callback = pendingVerifyRequest?.callbackUrl;
      const viaUrl = verifyArrivedViaUrl;
      setPendingVerifyRequest(null);
      setVerifyArrivedViaUrl(false);
      if (viaUrl && callback) {
        window.location.href = buildVerifyDeniedUrl(callback);
        return;
      }
    }
    navigateReplace('home');
  }, [page, handleDenyAddDependant, handleCancelAppPermission, navigateReplace, pendingVerifyRequest, verifyArrivedViaUrl]);

  // Carousel helpers — child mode, QR routing, and inline approval from current row

  const handleEnterChildMode = useCallback((dependantId: string) => {
    carousel.enterChildMode(dependantId);
    chooseDependantScope(dependantId);
    // Persist so the boundary survives reload / process-kill — without this,
    // the child can escape child-mode by closing and reopening the app.
    // Exit remains PIN-gated via handleExitChildMode. See spec §3.
    saveChildModeSession(dependantId).catch(() => {});
    // Mark the auto-restore effect as already-handled. Otherwise, when
    // `dependants` later changes (e.g. `useDependantsSync` reloads after a
    // remote merge), that effect re-fires, sees a session on disk, and
    // calls `enterChildMode` again — which resets `row` to 0 mid-flow,
    // bouncing a user who'd swiped to a persona row back to the dependant
    // NP row.
    childModeRestoredRef.current = true;
  }, [carousel.enterChildMode, chooseDependantScope]);

  // The scope a card's page opens under: in child mode always the child's (the
  // child's persona rows are not `isDependant`, and the guardian's scope is null),
  // by the lock-proof id so a tap in the lock-reload window is not scoped to null.
  const cardPageScopeId = (resolved: { isDependant: boolean; dependantId?: string | null }): string | null =>
    childModeNow !== 'off' ? stableChildId : resolved.isDependant ? resolved.dependantId ?? null : null;

  const handleExitChildMode = useCallback(async () => {
    // Load-bearing safety boundary: exit requires the guardian's PIN/biometric.
    // Without this, "child-mode" is just a UI state the child can flip. See spec §2.
    const key = await requestFreshAuth({ purpose: 'exit-child-mode', depName: activeDependant?.displayName || carousel.childDependant?.displayName || 'your dependant' });
    if (!key) return; // Cancelled or failed — stay in child-mode.
    // A page the child was refused on (a scanned verify request, a pairing) must not
    // become the guardian's own with the child's request staged on it: clear it, go home.
    leaveRefusedPageOnExit(childModePageRef.current, {
      clear: () => clearChildModeStagedRequestsRef.current(),
      goHome: () => navigateReplace('home'),
    });
    setChildModeInviteDropped(false);
    carousel.exitChildMode();
    chooseDependantScope(null);
    clearChildModeSession().catch(() => {});
    // Also lifts a session that was only saved (or whose read failed), which
    // nothing else clears while still locked out of the restore.
    childModeRestoredRef.current = true;
    setSavedChildMode(null);
  }, [carousel.exitChildMode, carousel.childDependant, activeDependant, chooseDependantScope, requestFreshAuth, navigateReplace]);

  // Publish current child-mode state + exit handler to useNavigation's refs so
  // hardware back / browser back can trigger the same gated exit while inside
  // child-mode. These are ref-assignments, not setState — no extra renders.
  childModeActiveRef.current = carousel.childMode;
  attemptExitChildModeRef.current = () => { handleExitChildMode(); };

  // Restore child-mode from persistence on mount. If the guardian closed the app
  // (or the child tried to escape via reload), we re-enter the same child-mode
  // session. The PIN gate still applies on the next exit attempt.
  //
  // `useChildModeSessionRestore` waits for unlock and only marks the session
  // handled after the async lookup resolves, and never clears on "not found"
  // until the dependants have been read with the key: before that, "not found"
  // proves nothing (a reload used to escape back to the guardian account).
  // After it, a session whose dependant is absent (another guardian's, or not
  // stored encrypted, or missing at start-up) is cleared and marked handled, so
  // every restriction it held lifts and a later sync merge cannot switch child
  // mode on mid-session.
  useChildModeSessionRestore({
    ready: !identityLoading && !prefsLoading,
    unlocked: !!encryptionKey,
    dependantIds: dependants.map(d => d.id),
    dependantsLoadedWithKey,
    childModeLive: carousel.childMode,
    restoredRef: childModeRestoredRef,
    onRestore: (id) => {
      carousel.enterChildMode(id);
      chooseDependantScope(id);
    },
    onDrop: () => setSavedChildMode(null),
  });

  const resolveSigningSelection = useCallback((row: CarouselRow): AuthSelection | null => {
    switch (row.type) {
      case 'natural-person':
        return { source: 'guardian', keypairType: 'natural-person' };
      case 'persona':
        return { source: 'guardian', keypairType: 'persona' };
      case 'extra-persona': {
        const ep = row.identity.extraPersonas?.[row.personaIndex];
        if (!ep) return null;
        return { source: 'guardian', keypairType: ep.publicKey };
      }
      case 'dependant':
        // Same resolver the card itself uses — what is SHOWN is what SIGNS.
        // Reading `primaryKeypair` raw would offer a dormant real identity for
        // signing on a dep whose card shows the persona (spec §7.6).
        return {
          source: 'dependant',
          dependantId: row.dependant.id,
          keypairType: resolveDependantCardSlot(row.dependant).slotTarget,
        };
      case 'dependant-persona':
        return {
          source: 'dependant',
          dependantId: row.dependant.id,
          keypairType: 'persona',
        };
      case 'dependant-extra-persona': {
        const ep = row.dependant.extraPersonas?.[row.personaIndex];
        if (!ep) return null;
        return {
          source: 'dependant',
          dependantId: row.dependant.id,
          keypairType: ep.publicKey,
        };
      }
      case 'bot': return null;
      case 'add':
        // Empty-state affordance row — not a signing context. Callers fall
        // through to the full approve-auth picker.
        return null;
    }
  }, []);

  // A bare Nostr key scanned on a persona card joins THAT persona's contact
  // list (a new contact, or the existing one linked to this list), then opens
  // the contact so it can be renamed, confirmed or given a note.
  const addScannedContact = useCallback(async (pubkey: string, ownerIdentityPubkey: string): Promise<string | void> => {
    try {
      const contactId = await contactsV2.recogniseContact(pubkey, shortNpub(pubkey), ownerIdentityPubkey, 'qr');
      setContactsIdentityChoice(ownerIdentityPubkey);
      setSelectedContactId(contactId);
      navigateTo('contact-detail');
    } catch {
      return SCAN_CONTACT_SAVE_FAILED_COPY;
    }
  }, [contactsV2.recogniseContact, navigateTo]);

  const handleCarouselQRScanned = useCallback((data: string): string | void | Promise<string | void> => {
    if (carousel.rows[carousel.row]?.type === 'bot') return;
    const scannedContact = planScannedContact(data, {
      ownerIdentityPubkey: carousel.activeIdentity.publicKey,
      ownerLists: contactsIdentityLists.map(l => l.ownerIdentityPubkey),
      ownPubkeys: [...contactsIdentityLists.map(l => l.ownerIdentityPubkey),
        ...(identity ? [identity.naturalPerson?.publicKey, identity.persona?.publicKey,
          ...(identity.extraPersonas ?? []).map(p => p.publicKey), identity.professionalPersona?.publicKey] : []),
        ...dependants.flatMap(d => [d.naturalPerson?.publicKey, d.persona?.publicKey,
          ...(d.extraPersonas ?? []).map(p => p.publicKey)]),
      ].filter((k): k is string => !!k),
    });
    if (scannedContact) {
      if (!scannedContact.ok) return scannedContact.error;
      return addScannedContact(scannedContact.pubkey, scannedContact.ownerIdentityPubkey);
    }
    const action = routeQR(data);
    switch (action.type) {
      case 'contact-invite':
        // Child mode: the invite would wait and open for the guardian after the PIN exit.
        // Refused here, with nothing parked (the child never starts the guardian's contact flow).
        if (childModeNow !== 'off') return CHILD_MODE_SCAN_INVITE_COPY;
        // D6: a paired-child install offers "Ask {guardian} to connect"
        // instead of connecting directly — see the navigation effect below.
        setPendingContactInvite(JSON.stringify(action.invite));
        {
          const scanRow = carousel.rows[carousel.row];
          setPendingInviteSender(scanRow && (scanRow.type === 'persona' || scanRow.type === 'extra-persona' || scanRow.type === 'natural-person')
            ? carousel.activeIdentity.publicKey : undefined);
        }
        break;
      case 'verify':
        setPendingVerifyRequest(action.request);
        navigateTo('approve-verification');
        break;
      case 'auth':
      case 'login': {
        // Stay on home. ApprovalOverlay (rendered inside the Carousel) will show
        // "Signing as: <carousel row identity>" and approve/deny buttons — the
        // row the user swiped to IS the identity selection. No picker UI.
        // Capture the row-at-scan-time so a later state update that rebuilds
        // `carousel.rows` (e.g. `useDependantsSync`'s post-merge reload) can't
        // shift the user onto a different row before they tap Approve.
        const currentRow = carousel.rows[carousel.row];
        const selection = currentRow ? resolveSigningSelection(currentRow) : null;
        setPendingAuthSelection(selection);
        setPendingAuthRequest(action.request);
        break;
      }
      case 'nostr-connect': {
        // Capture the carousel row the user was on so ApproveConnect can sign
        // with that specific keypair — not whatever primaryKeypair says.
        const currentRow = carousel.rows[carousel.row];
        const selection = currentRow ? resolveSigningSelection(currentRow) : null;
        setPendingConnectSelection(selection);
        // The router unwraps My Signet HTTPS carriers. Parse the invitation
        // it returned, rather than the outer URL from the camera.
        if (!handleNostrConnect(action.uri)) return 'Invalid NostrConnect request.';
        break;
      }
      case 'companion-pair':
        setPendingPairingRequest(action.request);
        navigateTo('approve-companion-grant');
        break;
      case 'contacts-pair-v2':
        // R-8: a paired-child install has no v2 grant surface at all — it
        // publishes no projections and accepts no proposals, so approving one
        // would mint a grant that can never do anything. M7: fail closed WITH
        // a reason rather than silently doing nothing.
        if (isPairedChild) { setContactsGrantPairedChildRequest(action.request); break; }
        setPendingContactsGrantV2(action.request);
        navigateTo('contacts-grant-approve');
        break;
      case 'heartwood-operator-import':
        // Sapwood "Manage from your phone" QR — hand the raw link to the
        // Advanced-settings import card. Never on the paired-child surface
        // (the operator key manages the family device, not the kid's).
        if (preferences.signingMode !== 'paired-child') {
          setPendingOperatorImportText(action.raw);
          navigateTo('settings-advanced');
        }
        break;
      default:
        // contact/unknown — fall back to the dedicated scan flow
        navigateTo('web-verify');
        break;
    }
  }, [navigateTo, handleNostrConnect, carousel.rows, carousel.row, carousel.activeIdentity.publicKey, resolveSigningSelection, preferences.signingMode, isPairedChild, contactsIdentityLists, identity, dependants, addScannedContact, childModeNow]);

  const handleApproveFromCarousel = useCallback(() => {
    if (!pendingAuthRequest) return;

    // Mirror ApproveAuth's credential guard: login-requests with required age-range
    // must attach a persona credential. If none exists, bounce to the full page
    // which shows the "Get Verified" warning screen.
    const VALID_AGE_RANGES = ['0-3', '4-7', '8-12', '13-17', '18+'];
    const isLogin = pendingAuthRequest.type === 'signet-login-request';
    const needsCredential = isLogin
      && typeof pendingAuthRequest.requiredAgeRange === 'string'
      && VALID_AGE_RANGES.includes(pendingAuthRequest.requiredAgeRange);

    // Use the selection captured at scan time. Re-reading from the
    // carousel here would race with `useDependantsSync`'s post-merge reload —
    // if it rebuilt `carousel.rows` after the scan, the user could end up
    // signing as a different row's identity (typically falling back to NP).
    const selection = pendingAuthSelection;
    if (!selection) {
      navigateTo('approve-auth');
      return;
    }

    const signingPubkey = identity ? resolveSelectedPubkey(selection, identity, dependants) : null;
    const hasCredential = isLogin
      && !!signingPubkey
      && !!pickCredentialForSubject(credentials, pendingAuthRequest, signingPubkey, Math.floor(Date.now() / 1000));
    if (needsCredential && !hasCredential) {
      navigateTo('approve-auth');
      return;
    }

    handleApproveAuth(selection, true).catch((e) => {
      setPickerInitialError(e instanceof Error ? e.message : String(e));
      navigateTo('approve-auth');
    });
  }, [pendingAuthRequest, identity, dependants, credentials, pendingAuthSelection, handleApproveAuth, navigateTo]);

  // Listen for same-device verification requests via BroadcastChannel
  useEffect(() => {
    const channel = new BroadcastChannel('signet-verify-request');
    const handleMessage = (event: MessageEvent) => {
      const request = parseVerifyRequest(JSON.stringify(event.data));
      if (!request) return;
      setPendingVerifyRequest(request);
      navigateReplace('approve-verification');
    };
    channel.addEventListener('message', handleMessage);
    return () => {
      channel.removeEventListener('message', handleMessage);
      channel.close();
    };
  }, [navigateReplace]);

  useEffect(() => {
    cleanupUnencryptedIdentities().catch(() => {});
  }, []);

  const consumeUrlAuthRequest = useCallback((targetHref?: string, opts?: { referrerPackage?: string }) => {
    let url: URL;
    try {
      url = targetHref ? new URL(targetHref, window.location.href) : new URL(window.location.href);
    } catch {
      return false;
    }
    const search = url.search;
    if (!search) return false;
    const parsed = parseSignInRequest(search);
    if (!parsed) return false;

    // Store site name before clearing URL
    setUrlAuthSiteName(getUrlAuthSiteName(search));

    // Capture the consumer hint (accept/prefer/accept_reason) and parser warnings.
    // Warnings are surfaced back to the consumer via the redirect-back URL
    // (§7 — structured diagnostics instead of console.warn).
    setConsumerHint(parsed.hint);
    setConsumerWarnings(parsed.warnings);
    setConsumerDisplayName(parsed.consumerDisplayName ?? null);
    setPendingPostUrl(parsed.postUrl ?? null);

    // Record in the developer auth-request log (power-mode diagnostics).
    currentLogEntryRef.current = logAuthRequest({
      origin: parsed.request.origin,
      hint: parsed.hint,
      warnings: parsed.warnings,
    });

    // Capture the full URL before we strip query params — the desktop
    // phone-pairing QR rebuilds from it.
    setOriginalAuthUrl(url.toString());

    // Clear URL params to prevent re-triggering on refresh
    window.history.replaceState({ page: 'home' }, '', url.pathname || window.location.pathname);

    // Set as pending auth request and route immediately. The old post-unlock
    // effect only routed when `page === 'home'`, so a QR-opened auth URL could
    // be staged invisibly if MySignet was backgrounded on Settings/Bunker.
    setPendingAuthSelection(null);
    urlAuthRequestsRef.current.add(parsed.request);
    if (opts?.referrerPackage) signInReferrerRef.current.set(parsed.request, opts.referrerPackage);
    if (parsed.appPermission) signInAppPermissionsRef.current.set(parsed.request, parsed.appPermission);
    setPendingAuthRequest(parsed.request);
    navigateReplace('approve-auth');
    return true;
  }, [navigateReplace]);

  // Read URL auth params on mount (Sign in with Signet redirect flow).
  useEffect(() => {
    consumeUrlAuthRequest();
  }, [consumeUrlAuthRequest]);

  // Installed PWAs may be reused instead of navigated on a fresh QR/open-link
  // launch. Chromium exposes that target URL via Web Launch Handler; consume it
  // directly so the first scan opens the approval screen instead of only
  // focusing the existing app window.
  useEffect(() => {
    type LaunchParams = { targetURL?: string };
    type LaunchQueue = { setConsumer: (consumer: (params: LaunchParams) => void) => void };
    const launchQueue = (window as Window & { launchQueue?: LaunchQueue }).launchQueue;
    if (!launchQueue) return;
    launchQueue.setConsumer((params) => {
      if (typeof params.targetURL === 'string') {
        consumeUrlAuthRequest(params.targetURL);
      }
    });
  }, [consumeUrlAuthRequest]);

  // Installed/mobile app launches can reuse an already-running client. In that
  // case React does not remount, so consume a newly focused URL too.
  useEffect(() => {
    const consumeVisibleUrl = () => {
      if (document.visibilityState === 'visible') consumeUrlAuthRequest();
    };
    const consumeFocusedUrl = () => {
      consumeUrlAuthRequest();
    };
    window.addEventListener('focus', consumeFocusedUrl);
    window.addEventListener('pageshow', consumeFocusedUrl);
    document.addEventListener('visibilitychange', consumeVisibleUrl);
    return () => {
      window.removeEventListener('focus', consumeFocusedUrl);
      window.removeEventListener('pageshow', consumeFocusedUrl);
      document.removeEventListener('visibilitychange', consumeVisibleUrl);
    };
  }, [consumeUrlAuthRequest]);

  // Read URL verify params on mount (external-site redirect flow for age verification).
  // Mirrors the ?auth=1 handler above. Parser delegates validation (timestamp,
  // hex requestId, age-range allowlist, callbackUrl scheme) to
  // protocol-level parseVerifyRequest — no additional checks here.
  //
  // Extracted to a callback (rather than inlined in the effect below) so the
  // native `root-carrier` App Link path (see `handleNativeUrl` further down)
  // can feed it a query string that never touches `window.location` — the
  // APK's WebView location is always `https://localhost/`. Returns whether it
  // found and consumed a verify request.
  const consumeVerifyUrl = useCallback((search: string): boolean => {
    if (!search) return false;
    const request = parseVerifyRequestFromUrl(search);
    if (!request) return false;
    // Clear URL params to prevent re-triggering on refresh.
    window.history.replaceState({ page: 'home' }, '', window.location.pathname);
    setPendingVerifyRequest(request);
    setVerifyArrivedViaUrl(true);
    return true;
  }, []);

  useEffect(() => {
    consumeVerifyUrl(window.location.search);
  }, [consumeVerifyUrl]);

  /**
   * Read URL params on mount for the third-party add-dependant flow
   * (`?action=add-dependant&...`). Mirrors the ?auth=1 handler.
   *
   * The parser is signet-app-local — see §"Implementation
   * scope: app-only". The URL contract is the public surface, not the parser.
   *
   * Coarse pre-check before parsing so we can route stale-timestamp failures
   * to a distinct `?error=stale_request` callback instead of the catch-all
   * `invalid_request`. Both `t` validation paths (parser + pre-check) use
   * the same 5-minute window, so the only path into the stale-redirect branch
   * is when timestamp parsing/window checks fail.
   *
   * Extracted to a callback for the same reason as `consumeVerifyUrl` above —
   * the native `root-carrier` App Link path feeds it a query string directly,
   * bypassing `window.location`. Returns whether it found and consumed an
   * add-dependant request (true once `action=add-dependant` matches, even if
   * the request itself turns out stale/malformed and gets error-redirected —
   * that's still "consumed", just consumed into a failure path).
   */
  const consumeAddDependantUrl = useCallback((search: string): boolean => {
    if (!search) return false;
    const params = new URLSearchParams(search);
    if (params.get('action') !== 'add-dependant') return false;

    // Extract a callback we'd be safe to redirect-back to on parse failure.
    // Same-origin enforcement: callback origin must match the declared origin
    // AND both schemes must validate. We only redirect on parse failure when
    // these basic checks pass — otherwise we surface the error in-app rather
    // than risk bouncing the user to an attacker-controlled URL.
    const safeCallback: string | null = (() => {
      const rawOrigin = params.get('origin');
      const rawCallback = params.get('callback');
      if (!rawOrigin || !rawCallback) return null;
      try {
        const o = new URL(rawOrigin);
        const cb = new URL(rawCallback);
        const okScheme = (u: URL) =>
          u.protocol === 'https:'
          || (u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1'));
        if (!okScheme(o) || !okScheme(cb)) return null;
        if (cb.origin !== o.origin) return null;
        return cb.toString();
      } catch {
        return null;
      }
    })();

    // Pre-check the timestamp so we can distinguish stale_request from invalid_request.
    const isStale = (() => {
      const rawT = params.get('t');
      if (!rawT) return false;
      const t = Number(rawT);
      if (!Number.isInteger(t)) return false;
      return Math.abs(Math.floor(Date.now() / 1000) - t) > 5 * 60;
    })();

    const parsed = parseAddDependantRequest(search);

    // Always clear the URL params — refresh shouldn't re-trigger the flow.
    window.history.replaceState({ page: 'home' }, '', window.location.pathname);

    if (!parsed) {
      if (safeCallback) {
        const errUrl = buildAddDependantErrorUrl(
          safeCallback,
          isStale ? 'stale_request' : 'invalid_request',
        );
        // safeCallback already passed the same scheme check the builder
        // re-applies, so errUrl is non-null in the steady state. Guard
        // anyway — no redirect on null is the safe failure mode.
        if (errUrl) window.location.href = errUrl;
      }
      // No safe callback to redirect to → drop silently rather than
      // surface a half-state UI. The user is back on home as if the
      // bad URL never arrived.
      return true;
    }

    // Just stash; the post-unlock effect (above, near pendingAuthRequest's
    // unlock handler) navigates once identity + encryption key are ready.
    setPendingAddDependantRequest(parsed);
    return true;
  }, []);

  useEffect(() => {
    consumeAddDependantUrl(window.location.search);
  }, [consumeAddDependantUrl]);

  /**
   * `?action=app-permission&…` — an app asks to show other players that a key
   * plays its game. Consumed like add-dependant: the URL is always cleared
   * (a refresh must not re-ask), then the request is only STASHED. Whether
   * this is a child's phone or an adult's is decided after unlock, once
   * preferences have loaded, never here (the native cold start calls this
   * before they do). An unusable link is dropped with a notice: the request's
   * callback is unused in relay mode, so there is nowhere safe to answer it.
   * The native `root-carrier` path feeds it a query string directly.
   */
  const consumeAppPermissionUrl = useCallback((search: string): boolean => {
    const url = classifyAppPermissionSearch(search);
    if (url.kind === 'not-ours') return false;
    // Removing the carrier does not change the visible page. The deferred
    // route below updates React and history together after unlock/loading.
    window.history.replaceState(window.history.state, '', window.location.pathname);
    if (url.kind === 'refused') {
      setAppPermissionNotice(APP_PERMISSION_COPY.invalidLink);
      return true;
    }
    // M4: one request at a time. While one is pending or in flight, another
    // app's link is refused: it is sent nothing, and the first stays on
    // screen untouched (a swap under the person's finger would sign the
    // wrong app's statement).
    if (pendingAppPermissionRef.current) {
      setAppPermissionNotice(APP_PERMISSION_COPY.anotherOpen);
      return true;
    }
    pendingAppPermissionRef.current = url.request;
    setPendingAppPermissionRequest(url.request);
    return true;
  }, []);

  useEffect(() => {
    consumeAppPermissionUrl(window.location.search);
  }, [consumeAppPermissionUrl]);

  /**
   * Web-redirect entry point for NIP-46 pairing (desktop fallback).
   *
   * Companion apps that can't rely on native `nostrconnect://` scheme
   * handlers (e.g. desktop browsers on Linux, where the scheme just
   * drops users into a "pick an app" prompt) redirect to
   *   https://mysignet.app/?nostrconnect=<encodeURIComponent(URI)>
   * instead. We percent-decode the param, feed it to the existing
   * parse + approve pipeline, and clear the URL.
   *
   * Precedence: the auth useEffect above runs first and clears the URL
   * if it matched. If the incoming URL had both `?auth=1` and
   * `?nostrconnect=`, auth wins. Realistic URLs won't combine them —
   * they're distinct protocols.
   *
   * Validation stays inside `parseNostrConnectURI` (hex-64 pubkey,
   * `wss://` or `ws://localhost` relay, metadata sanitisation). The
   * companion app is expected to wrap the inner URI with a single
   * `encodeURIComponent`; `URLSearchParams.get` decodes once on our
   * side. No further `decodeURIComponent` — doing so would double-
   * decode and mangle any pre-escaped `%XX` inside the inner URI
   * (e.g. the metadata JSON's quote characters).
   *
   * Extracted to a callback for the same reason as `consumeVerifyUrl` above
   * — the native `root-carrier` App Link path feeds it a query string
   * directly, bypassing `window.location`. Returns whether it found and
   * consumed a nostrconnect request.
   */
  /**
   * The one place a nostrconnect invitation (from `?nostrconnect=`, or a raw
   * `nostrconnect://` link the OS hands the APK) becomes a pending connect
   * request and the approve-connect screen. Validation stays in
   * `parseNostrConnectURI`. `callbackParam` is only ever present for the web
   * carrier. Returns false when the invitation does not parse.
   */
  const openNostrConnectRequest = useCallback((uri: string, callbackParam: string | null, cameByIntent: boolean): boolean => {
    const request = parseNostrConnectURI(uri);
    if (!request) return false;

    // Optional callback= URL. The helper enforces
    // scheme (https or http-loopback) and anti-phishing origin match
    // against the inner nostrconnect metadata's appUrl. A rejected
    // callback drops silently — pairing still succeeds; the user just
    // lands on home instead of being bounced.
    const callback = parseCallback(callbackParam, request.appUrl);

    connectCameByIntentRef.current = cameByIntent;
    setPendingConnectRequest(request);
    setPendingConnectCallback(callback);
    navigateReplace('approve-connect');
    return true;
  }, [navigateReplace]);

  const consumeNostrConnectUrl = useCallback((search: string, cameByIntent = false): boolean => {
    const params = new URLSearchParams(search);
    const uri = params.get('nostrconnect');
    if (!uri) return false;
    if (!openNostrConnectRequest(uri, params.get('callback'), cameByIntent)) return false;
    // Clear the URL so a page refresh doesn't re-trigger.
    window.history.replaceState({ page: 'home' }, '', window.location.pathname);
    return true;
  }, [openNostrConnectRequest]);

  useEffect(() => {
    consumeNostrConnectUrl(window.location.search);
  }, [consumeNostrConnectUrl]);

  // Native (APK): URLs that open the app — the `signet-grant://` scheme and
  // verified https://mysignet.app App Links (`/pair` and the root path, see
  // AndroidManifest.xml). Two delivery paths, one handler:
  //   - `appUrlOpen` fires on warm reopen (singleTask → onNewIntent) AND on
  //     cold start (BridgeActivity.onCreate replays the launch intent through
  //     onNewIntent; the plugin retains the event until JS subscribes);
  //   - `getLaunchUrl()` is read once on mount as belt-and-braces for cold
  //     start. Both can deliver the same URL, so exact-string dedupe.
  // A Sign-in-with-Signet URL goes through `consumeUrlAuthRequest`, the same
  // entry point the web `?auth=1` load uses — same parser, same approval
  // screen. Consumers using relay delivery (the SDK default) get their result
  // over the relay, so no browser window is involved; redirect-mode callbacks
  // navigate to a foreign host, which Capacitor hands to the system browser.
  // A `root-carrier` action is a root-path URL that isn't sign-in — its query
  // string is handed to the same `consumeVerifyUrl` / `consumeAddDependantUrl`
  // / `consumeAppPermissionUrl` / `consumeNostrConnectUrl` callbacks the web mount effects above use, in
  // that order, so those carriers keep working when claiming the root path
  // as an App Link makes the web page's own mount-time
  // `window.location.search` effects inert inside the APK's WebView.
  const lastNativeUrlRef = useRef<string | null>(null);
  // A `keep-invite` link from another app: held until the app is open and unlocked, checked against the Keeps saved on this
  // phone (no network), then the owner is asked. Only their press opens My Keep (see useKeepInviteLink).
  // The pages another app can open to ask for an answer (connect, pairing, contacts grant, app permission, add dependant,
  // verification): while one has a pending request the Keep question waits, so it can neither cover the page nor let
  // "Open Keep" walk away from the request.
  const approvalPageOpen = (page === 'approve-auth' && !!pendingAuthRequest)
    || (page === 'approve-connect' && !!pendingConnectRequest)
    || (page === 'approve-companion-grant' && !!pendingPairingRequest)
    || (page === 'contacts-grant-approve' && !!pendingContactsGrantV2)
    || (page === 'approve-app-permission' && !!pendingAppPermissionRequest)
    || (page === 'approve-add-dependant' && !!pendingAddDependantRequest)
    || (page === 'approve-verification' && !!pendingVerifyRequest);
  const keepInviteOtherPrompt = approvalPageOpen || showAuthPrompt || !!relayProfileAsk || !!bunkerPendingApproval || sheetChildAsks.length > 0 || !!nip55.pending || !!pendingAuthRequest;
  const keepInviteLink = useKeepInviteLink({
    // Child mode still being read at start-up ('unknown') waits, as a contact invite does; once on, the link is dropped.
    loading: identityLoading || prefsLoading || dependantsLoading || childModeNow === 'unknown',
    hasIdentity: !!identity,
    pairedChild: isPairedChild,
    dependantActive: !!activeDependant || childDirect || childModeNow === 'on',
    unlocked: !!encryptionKey && !!identity && !identity.encrypted,
    // A PIN prompt, a sign-in or signing approval, or a phone app's request comes first; the question waits for them to go.
    otherPromptOpen: keepInviteOtherPrompt,
    encryptionKey,
    identityId: identity?.id,
    onRefused: () => setNativeLinkNothingToOpen(true),
    onOpen: () => navigateReplace('my-keep'),
    // The exact-URL dedupe must not stop the owner trying the same link again: only that link's own entry is cleared.
    onSettled: (url) => { lastNativeUrlRef.current = dedupeAfterSettled(lastNativeUrlRef.current, url); },
  });
  const holdKeepInvite = keepInviteLink.hold;
  // A `keep-invite` link that arrived while the app was locked: ask for the unlock once, as opening My Keep does. The
  // owner is asked about the Keep only after that.
  const keepInviteUnlockAskedRef = useRef(false);
  useEffect(() => {
    if (!keepInviteLink.waitingForUnlock || encryptionKey) { keepInviteUnlockAskedRef.current = false; return; }
    if (!shouldPromptUnlockForMyKeep({
      onMyKeep: true, loading: identityLoading || prefsLoading, hasIdentity: !!identity, pairedChild: isPairedChild,
      authSetUp: isAuthSetUp(), unlocked: !!pendingEncryptionKey, promptOpen: showAuthPrompt,
      alreadyAsked: keepInviteUnlockAskedRef.current,
    })) return;
    keepInviteUnlockAskedRef.current = true;
    void requestAuth({ purpose: 'unlock-app' });
  }, [keepInviteLink.waitingForUnlock, identityLoading, prefsLoading, identity, isPairedChild, encryptionKey, pendingEncryptionKey, showAuthPrompt, requestAuth]);
  const lastNativeAppPermissionUrlRef = useRef<string | null>(null);
  const lastNativeConnectUrlRef = useRef<string | null>(null);
  const launchUrlReadRef = useRef(false);
  const handleNativeUrl = useCallback((url: string) => {
    if (!url || lastNativeUrlRef.current === url) return;
    lastNativeUrlRef.current = url;
    const contactInvite = contactInviteFromNativeUrl(url);
    if (contactInvite) { setPendingContactInvite(contactInvite); setPendingInviteSender(undefined); return; }
    const action = routeNativeUrl(url);
    switch (action.type) {
      case 'companion-pair':
        setPendingPairingRequest(action.request);
        navigateReplace('approve-companion-grant');
        return;
      case 'contacts-pair-v2':
        // R-33: HELD, never routed from here. This callback is fed by
        // `getLaunchUrl()` on mount, which runs above the
        // `identityLoading || prefsLoading` early return — so `isPairedChild`
        // and the dependant roster are both still at their defaults. The
        // held-request effect below applies the paired-child gate (with the
        // notice, R-8/M7) and navigates, once real state has loaded.
        setHeldContactsGrantV2(action.request);
        return;
      case 'sign-in': {
        // The launching package is read from the shell and carried beside the
        // request object only. It is a display hint (untrusted), so a missing
        // or failed read just means no hint — the sign-in proceeds regardless.
        const href = action.href;
        void referrerPackageFor(url, () => SignetNative.getLaunchReferrer()).then((referrerPackage) => {
          consumeUrlAuthRequest(href, referrerPackage ? { referrerPackage } : undefined);
        });
        return;
      }
      case 'keep-invite':
        // Held, never routed from here, for the same reason as `contacts-pair-v2` above: this callback can run on the
        // first commit, before the account and its preferences have loaded. `useKeepInviteLink` carries on.
        holdKeepInvite(action.invite, url);
        return;
      case 'keep-invite-invalid':
        // A malformed Keep invite link is refused like any other mysignet.app link that holds nothing to open.
        setNativeLinkNothingToOpen(true);
        return;
      case 'nostrconnect':
        // A raw `nostrconnect://` link from another app on this phone: the same pipeline as the web carrier, and the
        // calling app is returned to once the request is answered. A link that does not parse is refused aloud.
        // No URL to clear: there is no query on the WebView location for this carrier.
        if (openNostrConnectRequest(action.uri, null, true)) lastNativeConnectUrlRef.current = url;
        else setNativeLinkNothingToOpen(true);
        return;
      case 'root-carrier': {
        let search = '';
        try { search = new URL(action.href).search; } catch { return; }
        if (consumeVerifyUrl(search)) return;
        if (consumeAddDependantUrl(search)) return;
        if (consumeAppPermissionUrl(search)) {
          lastNativeAppPermissionUrlRef.current = url;
          return;
        }
        // An App Link means another app launched us for this pairing.
        if (consumeNostrConnectUrl(search, true)) lastNativeConnectUrlRef.current = url;
        return;
      }
      case 'none':
        // An App Link that carries nothing actionable says so, rather than
        // opening the app as if nothing had happened. Reached only for a URL
        // the OS (or `getLaunchUrl`) actually delivered, and only after the
        // exact-string dedupe above, so the replayed cold-start event cannot
        // double-fire it; a plain launcher start never calls this at all.
        if (isUnactionableMysignetLink(url, action)) setNativeLinkNothingToOpen(true);
        return;
    }
  }, [consumeUrlAuthRequest, navigateReplace, consumeVerifyUrl, consumeAddDependantUrl, consumeAppPermissionUrl, consumeNostrConnectUrl, openNostrConnectRequest, holdKeepInvite]);

  // Deduplicate the launch/event copies while reviewing a request, but allow
  // the app to reopen its same still-valid link after an unlock was cancelled.
  useEffect(() => {
    if (!pendingAppPermissionRequest && lastNativeUrlRef.current === lastNativeAppPermissionUrlRef.current) {
      lastNativeUrlRef.current = null;
      lastNativeAppPermissionUrlRef.current = null;
    }
  }, [pendingAppPermissionRequest]);

  // The same for a nostrconnect link: once its request has been answered, or the
  // approve screen was left (a cancelled unlock goes home with the request still
  // set), the calling app may send the identical link again and must be heard.
  useEffect(() => {
    if ((!pendingConnectRequest || page !== 'approve-connect')
      && lastNativeConnectUrlRef.current !== null
      && lastNativeUrlRef.current === lastNativeConnectUrlRef.current) {
      lastNativeUrlRef.current = null;
      lastNativeConnectUrlRef.current = null;
    }
  }, [pendingConnectRequest, page]);

  useEffect(() => {
    if (!isNativeApp()) return;
    const sub = CapacitorApp.addListener('appUrlOpen', (event) => { handleNativeUrl(event.url); });
    if (!launchUrlReadRef.current) {
      launchUrlReadRef.current = true;
      void CapacitorApp.getLaunchUrl().then((launch) => {
        if (launch?.url) handleNativeUrl(launch.url);
      }).catch(() => { /* no launch URL — normal launcher start */ });
    }
    return () => { void sub.then(s => s.remove()); };
  }, [handleNativeUrl]);

  /**
   * Same-device web carrier for companion-rail pairing (desktop/laptop
   * companion app redirects the browser to
   *   https://mysignet.app/?pair=1&app=...&relay=...&t=...&challenge=...
   * so a phone that already has MySignet open — or is nudged to open it —
   * lands straight on the approve screen). Mirrors the ?auth=1 handler
   * above: parse from the query string, clear the URL so a refresh doesn't
   * re-trigger, then stage the request and navigate.
   */
  useEffect(() => {
    const search = window.location.search;
    if (!search) return;
    const params = new URLSearchParams(search);
    if (params.get('pair') !== '1') return;
    // v2 first, by its explicit `v=2` marker rather than by "did the other
    // parser fail" — the same order and the same reason as `qr-router`, so
    // neither version can ever be silently read as the other.
    const v2Request = parseContactsPairingRequestV2(search).request;
    const v1Request = v2Request ? null : parsePairingRequest(search).request;

    // Clear the URL before routing so a page refresh doesn't re-trigger.
    window.history.replaceState({ page: 'home' }, '', window.location.pathname);

    if (v2Request) {
      // R-33: HELD until preferences and the dependant roster have loaded —
      // this effect is registered above the `identityLoading || prefsLoading`
      // early return, so it runs on the first commit, when `isPairedChild` is
      // still the bare default and `dependants` is still empty. Routing from
      // here refused itself at the render guard one commit later (leaving a
      // paired-child user on a fallthrough with no explanation and no
      // `?pair=1` left to retry), and pre-selected the OWNER's directory for
      // an app that asked for a child's — the larger disclosure of the two.
      setHeldContactsGrantV2(v2Request);
      return;
    }
    if (!v1Request) return;
    setPendingPairingRequest(v1Request);
    navigateReplace('approve-companion-grant');
  }, [navigateReplace]);

  /**
   * R-33: apply a held v2 pairing request once real state exists.
   *
   * Both mount carriers park their parsed request rather than routing it. The
   * URL has already been cleared by then, so this is the only thing that can
   * still act on it — which is also what makes the paired-child branch here
   * the one place that has to say so out loud (M7): a silent `return` would
   * leave the request in limbo with nothing left to retry.
   */
  useEffect(() => {
    if (!heldContactsGrantV2) return;
    if (prefsLoading || dependantsLoading) return;
    setHeldContactsGrantV2(null);
    if (isPairedChild) { setContactsGrantPairedChildRequest(heldContactsGrantV2); return; }
    setPendingContactsGrantV2(heldContactsGrantV2);
    navigateReplace('contacts-grant-approve');
  }, [heldContactsGrantV2, prefsLoading, dependantsLoading, isPairedChild, navigateReplace]);

  /**
   * B/M4: a staged request the approve page's own guard would refuse is
   * cleared rather than left set for the rest of the session with no surface
   * that can consume it. R-33 means this should now be unreachable for the
   * carriers; the QR route can still stage one and then have preferences
   * change underneath it.
   */
  useEffect(() => {
    if (!pendingContactsGrantV2 || prefsLoading || !isPairedChild) return;
    setPendingContactsGrantV2(null);
    setContactsGrantPairedChildRequest(pendingContactsGrantV2);
  }, [pendingContactsGrantV2, prefsLoading, isPairedChild]);

  // Loading
  if (identityLoading || prefsLoading) {
    return <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '100vh', color: 'var(--text-secondary)' }}>Loading...</div>;
  }

  // Pending auth setup (new account or bunker onboarding) — must check before !identity
  // because bunker onboarding saves identity to IndexedDB but useIdentity hasn't reloaded yet
  if (pendingEncryptionKey) {
    return <SetupAuth encryptionKey={pendingEncryptionKey} onComplete={handleSetupComplete} />;
  }

  // Auth gate removed from app entry — identity public data loads without auth.
  // PIN/biometric is now prompted on-demand when a signing operation is needed.
  // The AuthScreen is shown as a modal overlay via showAuthPrompt state.

  // No identity — show onboarding.
  if (!identity) {
    if (pendingAuthRequest) {
      let originHost: string;
      try { originHost = new URL(pendingAuthRequest.origin).hostname; }
      catch { originHost = pendingAuthRequest.origin.slice(0, 64); }
      return (
        <Onboarding
          siteName={urlAuthSiteName}
          originHost={originHost}
          onCreate={(displayName, primary, isChild) => handleCreate(displayName, primary, isChild, undefined)}
          onImport={(mnemonic, displayName, primary, isChild) => handleImport(mnemonic, displayName, primary, isChild, undefined)}
          onImportNsec={(nsec, displayName) => handleImportNsec(nsec, displayName, 'persona')}
          onCancel={handleDenyAuth}
          mode="auth"
        />
      );
    }
    if (pendingConnectRequest) {
      // Pairing-context onboarding. Surfaces the companion app's
      // name in the consumer bar so the user knows why they're being
      // asked to set up a Signet. After onboarding completes the
      // pendingConnectRequest survives and ApproveConnect renders via
      // the page='approve-connect' state my URL handler set on mount.
      const appName = pendingConnectRequest.appName;
      let originHost = appName;
      if (pendingConnectRequest.appUrl) {
        try { originHost = new URL(pendingConnectRequest.appUrl).hostname; }
        catch { /* keep appName */ }
      }
      return (
        <Onboarding
          siteName={appName}
          originHost={originHost}
          onCreate={(displayName, primary, isChild) => handleCreate(displayName, primary, isChild, undefined)}
          onImport={(mnemonic, displayName, primary, isChild) => handleImport(mnemonic, displayName, primary, isChild, undefined)}
          onImportNsec={(nsec, displayName) => handleImportNsec(nsec, displayName, 'persona')}
          onCancel={handleConnectDone}
          mode="connect"
        />
      );
    }
    if (pairChildFlow) {
      return (
        <PairChildOnboarding
          onConfirm={async (parsed, rawUri) => {
            await handlePairChild(parsed, rawUri);
            setPairChildFlow(false);
          }}
          onStartDirect={async (offer, ctl) => {
            await handlePairChildDirect(offer, ctl, false);
            setPairChildFlow(false);
          }}
          onCancel={() => setPairChildFlow(false)}
        />
      );
    }
    return <OnboardingApp onCreate={handleCreateSignet} onImport={handleImport} onImportLiteMnemonic={handleImportLiteMnemonic} onImportWithProfile={handleImportWithProfile} onImportNsec={handleImportNsec} onConnectHeartwood={handleConnectHeartwood} onCancelHeartwood={handleCancelHeartwood} onConnectNip07={handleConnectNip07} onStartChildPair={() => setPairChildFlow(true)} />;
  }

  // Past the !identity guard — both identity and displayIdentity are non-null
  // When acting as a dependant, build a synthetic identity for display
  const currentIdentity: import('./types').SignetIdentity = activeDependant
    ? {
        id: activeDependant.primaryKeypair === 'natural-person'
          ? activeDependant.naturalPerson.publicKey
          : activeDependant.primaryKeypair === 'persona'
            ? activeDependant.persona.publicKey
            : activeDependant.primaryKeypair,
        mnemonic: '',
        naturalPerson: activeDependant.naturalPerson,
        persona: activeDependant.persona,
        extraPersonas: activeDependant.extraPersonas,
        primaryKeypair: (activeDependant.primaryKeypair === 'natural-person' || activeDependant.primaryKeypair === 'persona')
          ? activeDependant.primaryKeypair
          : 'persona',
        naturalPersonActive: isDependantNaturalPersonActive(activeDependant),
        isChild: true,
        guardianPubkey: activeDependant.guardianPubkey,
        createdAt: activeDependant.createdAt,
        encrypted: false,
        photoHash: activeDependant.photoHash,
        blossomUrl: activeDependant.blossomUrl,
        photoKey: activeDependant.photoKey,
        photoUpdatedAt: activeDependant.photoUpdatedAt,
      }
    : displayIdentity!;

  const guardianLayoutProps = activeDependant ? {
    guardianMode: true,
    guardianDependantName: activeDependant.displayName,
    guardianActingAs: carousel.childMode,
    // Route the banner "Back to me" through the PIN-gated exit only when in
    // true child-mode (guardian handed device to kid). When the guardian is
    // just deep-paged to a dep-scoped page (carousel col-2 → Phone & Pairing
    // etc.), they're still in guardian context — exiting is just collapsing
    // the dep scope, no PIN required. Without this split, banner copy says
    // "Managing X" but the exit still demands the PIN, which is confusing.
    onExitGuardianMode: carousel.childMode
      ? () => { handleExitChildMode(); }
      : () => { chooseDependantScope(null); navigateTo('home'); },
    // Only offer the hand-off picker if there's actually someone to switch to.
    onOpenHandoffPicker: dependants.length > 1 ? () => setShowHandoffPicker(true) : undefined,
  } : {};


  // PWA update banner — fires when a new service worker is installed and
  // waiting to activate. The existing auto-update at lines 1291-1303 only
  // triggers on lock transitions, which is the right call for casual users
  // (the app naturally cycles in/out of lock as they background it). But a
  // user testing actively in the foreground never locks — so `needRefresh`
  // ticks true and the new SW sits waiting indefinitely, and the user keeps
  // seeing the old VersionBadge build hash. This banner gives unlocked-
  // continuous-use a visible "tap to apply" affordance. `updateServiceWorker`
  // calls SW.skipWaiting() and reloads the page; on next paint the new SW
  // serves the new build. Hidden once `needRefresh` flips false (which
  // happens during the reload), so the banner self-clears.
  const updateBanner = needRefresh ? (
    <div style={{ background: 'var(--accent-light)', padding: '10px 16px', fontSize: 13, color: 'var(--accent-text)', display: 'flex', alignItems: 'center', gap: 8 }}>
      <span style={{ flex: 1 }}>A new version of MySignet is ready.</span>
      <button
        onClick={() => updateServiceWorker(true)}
        className="btn btn-primary"
        style={{ fontSize: 13, padding: '4px 12px' }}
      >
        Update
      </button>
    </div>
  ) : null;

  // Signer status banner. The 'unavailable' copy branches on signing
  // mode — paired-child installs get the actionable failure UX
  // (check network, ask the guardian to add a fallback relay) instead
  // of the generic bunker-mode line, because the child typically
  // doesn't know what "signer" means and the remedy is different.
  const signerBanner = signerStatus === 'connecting' ? (
    <div style={{ background: 'var(--bg-secondary)', padding: '8px 16px', textAlign: 'center', fontSize: 14, color: 'var(--text-secondary)' }}>
      {isPairedChild ? 'Reaching your guardian…' : 'Connecting to signer...'}
    </div>
  ) : signerStatus === 'unavailable' ? (
    isPairedChild ? (
      <div style={{ background: 'var(--danger-light)', padding: '10px 16px', fontSize: 13, color: 'var(--danger)', display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div style={{ fontWeight: 600 }}>Can't reach your guardian's bunker.</div>
        <div style={{ color: 'var(--text-secondary)', lineHeight: 1.4 }}>
          Check your internet. If you still can't connect, ask them to add a fallback relay in their app.
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button onClick={handleRetryConnect} className="btn btn-primary" style={{ flex: 1, fontSize: 13, padding: '4px 10px' }}>
            Retry
          </button>
        </div>
      </div>
    ) : (
      <div style={{ background: 'var(--danger-light)', padding: '8px 16px', textAlign: 'center', fontSize: 14, color: 'var(--danger)' }}>
        {signerRefusal ? signerRefusalCopy(signerRefusal, refusalDevice) : signerSearching ? 'Looking for your Heartwood on your other relays…' : 'Signer unavailable'}
        <button onClick={handleManualRetryConnect} disabled={signerSearching} className="btn btn-ghost" style={{ marginLeft: 8, fontSize: 14, padding: '2px 8px' }}>
          Retry
        </button>
        {signerRefusal === 'unpaired' && (
          <button onClick={() => setRepairSheetOpen(true)} className="btn btn-primary" style={{ marginLeft: 8, fontSize: 14, padding: '2px 8px' }}>
            Pair again
          </button>
        )}
      </div>
    )
  ) : null;

  // Sync-rail backup-missing banner (see usePersonasSync/useDependantsSync/
  // useContactsSync/useCredentialsSync/useGrantsSync above). Fires whenever
  // ANY rail reports 'missing-after-seen' — a relay record this device
  // previously saw is now gone. Gated per rail on "there's something to
  // lose/recover": personas/dependants/grants have a local list in scope to
  // check against; contacts/credentials don't have an ungated accurate
  // count at this call site (`members` is scoped to the active persona,
  // not the full cross-keypair contacts set the rail actually publishes),
  // so those two rails go ungated — except on a paired-child install, where
  // the kid's device has no owner contacts/credentials rail of its own and
  // an empty relay there is normal, not a lost backup.
  //
  // Contacts has two rails (legacy read-only + v2) sharing one entry — see
  // missingBackupRailsFor in src/lib/sync-banner.ts.
  const missingBackupRails = missingBackupRailsFor({
    personas: personasRemoteState,
    dependants: dependantsRemoteState,
    contacts: contactsRemoteState,
    contactsV2: contactsV2RemoteState,
    credentials: credentialsRemoteState,
    grants: grantsRemoteState,
    extraPersonaCount: identity?.extraPersonas?.length ?? 0,
    dependantCount: dependants?.length ?? 0,
    grantCount: grantsForSync?.length ?? 0,
    isPairedChild,
  });
  // Plain-English join: "a", "a and b", "a, b and c".
  const missingBackupList = missingBackupRails.length <= 1
    ? (missingBackupRails[0] ?? '')
    : `${missingBackupRails.slice(0, -1).join(', ')} and ${missingBackupRails[missingBackupRails.length - 1]}`;
  const syncBackupBanner = missingBackupRails.length > 0 ? (
    <div style={{ background: 'var(--danger-light)', padding: '10px 16px', fontSize: 13, color: 'var(--danger)' }}>
      {/* No unconditional "this device still has it": the rail may be
          missing precisely because this device is the one that can't
          represent it (a restored device with no Pro slot, a persona it
          couldn't reconstitute). */}
      {missingBackupRails.length === 1
        ? `Your ${missingBackupList} backup is missing from your relay. If this device holds it it will be republished; check the relay if this keeps happening.`
        : `Your ${missingBackupList} backups are missing from your relay. If this device holds them they will be republished; check the relay if this keeps happening.`}
    </div>
  ) : null;

  // Neither banner shows in child mode: their buttons re-run the guardian's
  // backup jobs or open the guardian's Advanced settings, and the child has no
  // use for either.
  // The device refused a private-backup request (denied, card timed out or
  // busy), so the vault jobs stopped retrying for this unlock rather than put
  // the same cards back up. One quiet line; the button runs them once more.
  const privateVaultApprovalBanner = (!isPairedChild && !signInChildMode && privateVaultSupported
    && privateVaultHealth.needsApproval && !privateVaultApprovalDismissed
    // The "approve again" banner below says the same words; one at a time.
    && !ownerAgainOffer) ? (
    <PrivateVaultApprovalBanner
      onApprove={() => setPrivateVaultApproveToken(t => t + 1)}
      onDismiss={() => setPrivateVaultApprovalDismissed(true)}
    />
  ) : null;

  // A8: this phone had full access and the Heartwood no longer shows it (the
  // pairing was edited, restored or had its approvals forgotten), or a private
  // backup request was refused. One quiet line; the button opens the choice
  // screen in Settings, where the owner checks the five words first.
  const ownerAgainBanner = (!isPairedChild && !signInChildMode && ownerAgainOffer) ? (
    <div className="vault-approval-banner">
      <span className="vault-approval-banner-text">{ownerLost ? 'This phone no longer has full access on your Heartwood.' : PRIVATE_VAULT_NEEDS_APPROVAL_COPY}</span>
      <span className="vault-approval-banner-actions">
        <button type="button" className="btn btn-ghost" style={{ fontSize: 13, padding: '2px 8px' }}
          onClick={() => { setPendingOwnerChoice('again'); navigateTo('settings-advanced'); }}>
          {FULL_ACCESS_COPY.approveAgain}
        </button>
        <button type="button" className="btn btn-ghost" style={{ fontSize: 13, padding: '2px 8px' }} onClick={declineOwnerAgain}>
          Not now
        </button>
      </span>
    </div>
  ) : null;

  // R6: the v2 contacts log has either outgrown what the rail can carry
  // ('too-large') or has a relay round trip stuck with no leg left that
  // could succeed ('stalled', Task 6 review ruling). Distinct from a missing
  // backup — nothing was lost, the copy to the relay stopped.
  //
  // F2: one banner, one copy ternary — was two near-identical divs sharing
  // every prop but the text.
  const contactsBackupTooLargeBanner = contactsV2BackupState === 'ok' ? null : (
    <div style={{ background: 'var(--danger-light)', padding: '10px 16px', fontSize: 13, color: 'var(--danger)' }}>
      {contactsV2BackupState === 'too-large' ? CONTACTS_BACKUP_TOO_LARGE_COPY : CONTACTS_BACKUP_STALLED_COPY}
    </div>
  );

  // The grant registry's own rail, beside the contacts one rather than folded
  // into the five-rail missing-backup aggregate: a registry that will not fit
  // is a different fact from a backup that has gone missing, and the remedy
  // (disconnect an app) is different too.
  const contactsGrantsBackupBanner = contactsGrantsBackupState === 'ok' ? null : (
    <div style={{ background: 'var(--danger-light)', padding: '10px 16px', fontSize: 13, color: 'var(--danger)' }}>
      {GRANTS_BACKUP_TOO_LARGE_COPY}
    </div>
  );

  // R-26: apps connected on ANOTHER device that this one could not adopt,
  // because it is already at `CONTACT_GRANT_V2_CAP` active grants. Said out
  // loud — an app that quietly never arrives is indistinguishable from one
  // that was never connected.
  const contactsGrantsSkippedBanner = contactsGrantsSkippedRemote > 0 ? (
    <div style={{ background: 'var(--bg-secondary)', padding: '8px 16px', fontSize: 13, color: 'var(--text-secondary)' }}>
      {GRANTS_SKIPPED_REMOTE_COPY(contactsGrantsSkippedRemote)}
    </div>
  ) : null;

  /**
   * The contacts v2 half of the connected-apps page (fix round 1 / I3: the
   * markup and every string it renders now live in
   * `components/ContactsGrantList.tsx`, so the contacts-v2 vocabulary guard's
   * `src/components/Contact*.tsx` glob binds them). State and actions stay
   * here; the component is presentational.
   */
  const contactsGrantsSection = !contactsV2GrantSurfaceEnabled ? null : (
    <ContactsGrantList
      grants={contactsGrantRows}
      directories={contactsGrantDirectoryOptions}
      error={contactsGrantActionError}
      confirmingGrantId={contactsGrantConfirmId}
      busyGrantId={contactsGrantBusyId}
      onConfirmDisconnect={(grantId) => { setContactsGrantActionError(null); setContactsGrantConfirmId(grantId); }}
      onCancelDisconnect={() => setContactsGrantConfirmId(null)}
      onDisconnect={(grantId) => { void runContactsGrantAction(grantId, handleRevokeContactsGrantV2); }}
      onAutoAcceptChange={(grantId, enabled) => { void runContactsGrantAction(grantId, async id => {
        if (!encryptionKey) return;
        await updateContactGrantV2(id, encryptionKey, current => current.revokedAt ? null
          : { ...current, autoAcceptInvites: enabled, updatedAt: Math.max(Date.now(), current.updatedAt + 1) });
        bumpContactsGrantSet();
      }); }}
      onForget={(grantId) => { void runContactsGrantAction(grantId, handleForgetContactsGrantV2); }}
    />
  );

  /**
   * M7: a pairing code scanned on a paired-child install. R-8 means there is
   * no v2 grant surface there at all, so the scan fails closed — but WITH a
   * reason: a scan that silently does nothing reads as a broken camera, and
   * the person holding the phone has no way to learn that the guardian device
   * is the one that can do this.
   */
  const addDependantRefusedBanner = addDependantRefused ? (
    <div role="alert" style={{ background: 'var(--bg-secondary)', padding: '8px 16px', fontSize: 13, color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: 8 }}>
      <span style={{ flex: 1 }}>{CHILD_SIDE_COPY.addDependantRefused}</span>
      <button
        onClick={() => {
          const req = addDependantRefused;
          setAddDependantRefused(null);
          const errUrl = buildAddDependantErrorUrl(req.callback, 'denied');
          if (errUrl) window.location.href = errUrl;
        }}
        className="btn btn-ghost" style={{ fontSize: 13, padding: '2px 8px' }}
      >
        OK
      </button>
    </div>
  ) : null;
  const appPermissionNoticeBanner = appPermissionNotice ? (
    <div role="alert" style={{ background: 'var(--bg-secondary)', padding: '8px 16px', fontSize: 13, color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: 8 }}>
      <span style={{ flex: 1 }}>{appPermissionNotice}</span>
      <button onClick={() => setAppPermissionNotice(null)} className="btn btn-ghost" style={{ fontSize: 13, padding: '2px 8px' }}>OK</button>
    </div>
  ) : null;
  const contactsGrantPairedChildBanner = contactsGrantPairedChildRequest ? (
    <ContactsGrantChildCode
      request={contactsGrantPairedChildRequest}
      onDismiss={() => setContactsGrantPairedChildRequest(null)}
    />
  ) : null;
  const childModeInviteDroppedBanner = childModeInviteDropped && childModeNow !== 'off' ? (
    <div role="status" style={{ width: '100%', boxSizing: 'border-box', background: 'var(--bg-secondary)', padding: '12px 16px', fontSize: 13, color: 'var(--text-secondary)', display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 8 }}>
      <span>{CHILD_MODE_LINK_INVITE_COPY}</span>
      <button onClick={() => setChildModeInviteDropped(false)} className="btn btn-ghost" style={{ fontSize: 13, padding: '4px 12px' }}>
        {CONTACTS_GRANT_DISMISS_LABEL}
      </button>
    </div>
  ) : null;
  const keepInviteNoticeBanner = keepInviteLink.notice ? (
    <div role="status" data-testid="keep-invite-app-notice" style={{ width: '100%', boxSizing: 'border-box', background: 'var(--bg-secondary)', padding: '12px 16px', fontSize: 13, color: 'var(--text-secondary)', display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 8 }}>
      <span>{keepInviteLink.notice}</span>
      <button onClick={keepInviteLink.dismissNotice} className="btn btn-ghost" style={{ fontSize: 13, padding: '4px 12px' }}>
        {CONTACTS_GRANT_DISMISS_LABEL}
      </button>
    </div>
  ) : null;
  const nativeLinkNothingToOpenBanner = nativeLinkNothingToOpen ? (
    <div role="status" style={{ width: '100%', boxSizing: 'border-box', background: 'var(--bg-secondary)', padding: '12px 16px', fontSize: 13, color: 'var(--text-secondary)', display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 8 }}>
      <span>{NATIVE_LINK_NOTHING_TO_OPEN_COPY}</span>
      <button onClick={() => setNativeLinkNothingToOpen(false)} className="btn btn-ghost" style={{ fontSize: 13, padding: '4px 12px' }}>
        {CONTACTS_GRANT_DISMISS_LABEL}
      </button>
    </div>
  ) : null;

  // `skipped` means "arrived on the wire but could not be reconstituted on
  // this device" — never "imported": imported extras aren't on the wire at
  // all (toWire drops them), so they can't be skipped.
  const personasSkippedBanner = (personasSkipped.length > 0 && !personasSkippedDismissed) ? (
    <div style={{ background: 'var(--bg-secondary)', padding: '8px 16px', fontSize: 13, color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: 8 }}>
      <span style={{ flex: 1 }}>
        {personasSkipped.length} {personasSkipped.length === 1 ? 'persona' : 'personas'} from another device could not be added on this device.
      </span>
      <button onClick={() => setPersonasSkippedDismissed(true)} className="btn btn-ghost" style={{ fontSize: 13, padding: '2px 8px' }}>
        Dismiss
      </button>
    </div>
  ) : null;

  // Scenario (e): a seed-phrase restore this session found NO persona record
  // on the relay. On a genuine first run that's simply the normal state and
  // gets no banner at all; after a restore it's worth a soft, non-alarming
  // word, because adding new personas before fixing a wrong relay setting is
  // how a user ends up with two divergent persona-N sequences.
  const restoreNoBackupBanner = (
    personasRemoteState === 'never-seen' && restoredThisSessionRef.current && !restoreNoBackupDismissed
  ) ? (
    <div style={{ background: 'var(--bg-secondary)', padding: '8px 16px', fontSize: 13, color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: 8 }}>
      <span style={{ flex: 1 }}>
        No persona backup found on your relay. If you had extra personas, check your relay setting before adding new ones.
      </span>
      <button onClick={() => setRestoreNoBackupDismissed(true)} className="btn btn-ghost" style={{ fontSize: 13, padding: '2px 8px' }}>
        Dismiss
      </button>
    </div>
  ) : null;

  // Composed banner — update sits ABOVE signer status because it's more
  // actionable (a tap actually completes the flow, vs. signer-status which
  // is often informational). Threaded through every existing signerBanner
  // render site below, so the user sees it regardless of which page they're
  // on when the new SW lands. Sync banners are informational, so they sit
  // below signer status.
  // Same edit as the "Enabled" checkbox in Advanced settings: the relay stays in the list.
  const disableVaultRelay = (url: string) => {
    const next = relayListWithDisabled(preferences, url);
    if (next) void setRelays(next);
  };
  // Never in child mode: it names the guardian's backup rails and edits the guardian's relay list.
  const privateVaultBanner = !isPairedChild && childModeNow === 'off' && encryptionKey ? <PrivateVaultStatus key={privateVaultSession}
    onRotate={privateVaultSupported && !activeDependant && supportsPrivateVaultRotationLock() ? rotatePrivateBackup : undefined}
    canRotate={purpose => purpose !== vaultPurpose('credentials') || credentialsUseLegacy}
    onDisableRelay={disableVaultRelay}
    canDisableRelay={url => relayListWithDisabled(preferences, url) !== null}
    health={privateVaultSupported ? privateVaultStatusHealth : { phase: 'unsupported', datasets: {} }}
    importedDependants={dependants.filter(d => !/^dependant-(0|[1-9][0-9]*)$/.test(d.derivationPath)).length}
  /> : null;
  // A backup that has quietly stopped working must not depend on someone
  // opening Security & Backup, so problems also show at the top of Settings.
  const settingsBackupWarning = privateVaultBanner && privateVaultWarning
    ? <div className="app-notices">{privateVaultBanner}</div> : null;
  // Child-direct ready check: "Not ready away from home" while any Heartwood
  // press is owed (the checklist opens on its own while a first probe runs),
  // "Ready to use away from home" once this session's presses cleared it.
  const childReadySummary = childDeviceLink.summary.kind;
  const childReadyVisible = childDirect && !childDeviceLink.unpaired && childDeviceLink.rows.length > 0
    && (childReadySummary === 'owed' || childReadySummary === 'full' || childReadySummary === 'paused'
      || (childReadySummary === 'ready' && !childHeartwoodLost && childDeviceLink.readyThisSession));
  const childReadyNotice = childReadyVisible ? (
    <ChildReadyNotice
      rows={childDeviceLink.rows}
      summary={childDeviceLink.summary}
      viewer="child"
      name={pairedChildRecord?.dependantName || identity?.persona?.displayName || ''}
      showReady={childDeviceLink.readyThisSession}
      {...(childDeviceLink.readyUnconfirmed ? { readyLine: CHILD_READY_COPY.childLooksReady(cachedGuardianName) } : {})}
      open={childDeviceLink.personas.some(p => p.approval === 'waiting')}
      onFinishNow={() => { void childDeviceLink.finishNow(); }}
      onRetry={(pk) => { void childDeviceLink.retryApproval(pk); }}
      onDefer={(pk) => childDeviceLink.deferApproval(pk)}
    />
  ) : null;
  // Guardian's phone: the same check per direct dependant, on its settings
  // page and its home card. Only what needs saying: never a bare "Ready" there.
  const guardianReadyNotice = (dep: DependantIdentity, compact = false) => {
    const r = guardianReady.forDependant(dep.id);
    if (!r || r.summary.kind === 'empty' || r.summary.kind === 'ready') return null;
    return (
      <ChildReadyNotice
        rows={r.rows}
        summary={r.summary}
        name={dep.displayName}
        showReady={false}
        compact={compact}
        onFinishNow={() => { void r.finishNow(); }}
        onRetry={() => { void r.finishNow(); }}
        {...(r.rows.some(x => x.who === 'child' && (x.state === 'waiting' || x.state === 'skipped')) ? { hint: CHILD_READY_COPY.childPressHint(dep.displayName) } : {})}
      />
    );
  };
  const childApprovalsBanner = (childUnpaired || childReadyVisible || (childDirect && childTransportKeysUnreadable)) ? (
    <>
      {childUnpaired ? (
        <div role="alert" style={{ background: 'var(--bg-secondary)', padding: '8px 16px', fontSize: 13, color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <span>{CHILD_SIDE_COPY.unpaired}</span>
          <button className="btn btn-secondary btn-sm" style={{ flexShrink: 0 }} onClick={() => navigateTo('paired-child-repair')}>{CHILD_SIDE_COPY.pairAgain}</button>
        </div>
      ) : null}
      {childDirect && childTransportKeysUnreadable ? (
        <div role="alert" style={{ background: 'var(--bg-secondary)', padding: '8px 16px', fontSize: 13, color: 'var(--text-secondary)' }}>{CHILD_SIDE_COPY.transportKeysUnreadable}</div>
      ) : null}
      {childReadyNotice}
    </>
  ) : null;
  const topBannersFor = (signer: React.ReactNode) => (updateBanner || signer || syncBackupBanner || privateVaultApprovalBanner || ownerAgainBanner
    || contactsBackupTooLargeBanner
    || contactsGrantsBackupBanner || contactsGrantsSkippedBanner || contactsGrantPairedChildBanner || nativeLinkNothingToOpenBanner || childModeInviteDroppedBanner || keepInviteNoticeBanner || addDependantRefusedBanner || appPermissionNoticeBanner
    || personasSkippedBanner || restoreNoBackupBanner || childApprovalsBanner) ? (
    <div className="app-notices">{updateBanner}{signer}{syncBackupBanner}{privateVaultApprovalBanner}{ownerAgainBanner}{contactsBackupTooLargeBanner}
      {contactsGrantsBackupBanner}{contactsGrantsSkippedBanner}{contactsGrantPairedChildBanner}{nativeLinkNothingToOpenBanner}{childModeInviteDroppedBanner}{keepInviteNoticeBanner}{addDependantRefusedBanner}{appPermissionNoticeBanner}
      {personasSkippedBanner}{restoreNoBackupBanner}{childApprovalsBanner}</div>
  ) : null;
  const topBanners = topBannersFor(signerBanner);
  // The child's Settings: never the banner that retries the guardian's signer.
  const topBannersWithoutSigner = topBannersFor(null);

  // "Changed in another app" (#194) rides on the auth overlay, which every
  // page renders, so it shows wherever a publish was started.
  const relayProfileOverlay = relayProfileAsk ? (
    <RelayProfileChangedModal
      changedAt={relayProfileAsk.changedAt}
      onChoose={(choice) => { relayProfileAsk.resolve(choice); setRelayProfileAsk(null); }}
    />
  ) : null;

  // On-demand auth prompt overlay — rendered on any page that triggers requestAuth
  // Lowest of the prompts: never over, and never in place of, a PIN prompt or an approval.
  const keepInviteOverlay = keepInviteLink.confirm && !keepInviteOtherPrompt ? (
    <KeepInviteConfirm
      keepName={keepInviteLink.confirm.keepName}
      gameName={keepInviteLink.confirm.gameName}
      onOpen={keepInviteLink.accept}
      onLater={keepInviteLink.decline}
    />
  ) : null;
  const authOverlayBase = relayProfileOverlay ?? (showAuthPrompt ? (
    <div
      style={{ position: 'fixed', inset: 0, zIndex: Z.overlay, background: 'var(--scrim)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
      onClick={(e) => { if (e.target === e.currentTarget) handleContextualAuthDeclined(); }}
    >
      <div style={{ width: '100%', maxWidth: 400 }}>
        <AuthScreen
          onUnlock={handleAuthPromptUnlock}
          onCancel={handleContextualAuthDeclined}
          purposeContext={authPromptContext}
        />
      </div>
    </div>
  ) : keepInviteOverlay);

  // "Pair this phone again" sheet — owner bunker mode only, opened from the
  // signer banner. Rides with authOverlay so it shows on every page.
  const authOverlay = (
    <>
      {authOverlayBase}
      <RepairSignerSheet
        open={repairSheetOpen && signerRefusal === 'unpaired' && !!encryptionKey && !isPairedChild && preferences.signingMode === 'bunker'}
        onClose={() => setRepairSheetOpen(false)}
        onRepair={handleRepairSigner}
        device={refusalDevice}
      />
    </>
  );

  // NIP-46 bunker server approval UI (Phase 2).
  // Rendered alongside authOverlay on every page so inbound sign_event
  // requests surface immediately regardless of where the user is.
  //
  // Single-modal serial flow (holodeck OQ8). Exposed as one variable so
  // per-page renders don't need to branch — they just drop it in.
  // Never in child mode, on any page: the child holds the phone. The guardian's
  // relay requests stay queued and show after the PIN exit.
  const bunkerApprovalOverlay = bunkerPanelOpen || childModeNow !== 'off' ? null : (bunkerPendingApproval ? (
        <BunkerApprovalModal
          approval={bunkerPendingApproval}
          dependantName={bunkerPendingApproval.route.dependantId ? dependants.find((d) => d.id === bunkerPendingApproval.route.dependantId)?.displayName : undefined}
          ownerLabel={bunkerPendingApproval.route.dependantId ? undefined : bunkerOwnerLabelFor(bunkerPendingApproval.route.pubkey)}
          connectedClients={connectedClients}
          onApproveOnce={bunkerApproveOnce}
          onApproveAlways={bunkerApproveAlways}
          onDeny={bunkerDeny}
        />
      ) : sheetChildAsks.length > 0 && !showAuthPrompt && !carousel.childMode ? (
        // A dependant's own phone asking (child-direct, spec §7). The guardian's
        // decision, never shown in child mode: the Settings tab stays in the bar
        // there, and Settings renders this overlay too.
        <ChildAskApprovalModal
          asks={sheetChildAsks}
          alwaysAvailableFor={childAskAlwaysAvailable}
          appPermissionStandingFor={childAskStandingAvailable}
          onDecide={childAsks.decide}
          onLater={putOffChildAsks}
        />
      ) : null);

  // A request from an app on this phone. Rendered wherever the auth overlay
  // is, which is every page including the guest home: the request may have
  // arrived on any of them, and the person was brought here to answer it.
  // Waits its turn behind a relay request, and never shows over the PIN.
  // Never in child mode (the hook refuses those requests and shows none).
  const nip55Overlay = nip55.pending && nip55ChildMode === 'off' && !showAuthPrompt && !bunkerPendingApproval ? (
        <Nip55ApprovalModal
          approval={nip55.pending}
          identities={nip55Identities}
          onApproveOnce={nip55.approveOnce}
          onApproveAlways={nip55.approveAlways}
          onDeny={nip55.deny}
          onDenyAlways={nip55.denyAlways}
        />
      ) : null;

  // Home, where a guardian spends most of their time: without this a child's
  // ask reached the Bunker panel's "Family asks" and nothing else, so the child
  // waited on "Asking your guardian…" until the guardian happened to open it
  // (and the native notification is skipped in the foreground). Home is also
  // where a child sits in child mode, holding the guardian's phone: the approve
  // UI never shows there, nor under any dependant scope. The guardian's own
  // sign-in (ApprovalOverlay in the carousel) goes first; a phone app's request
  // (nip55Overlay) goes before a child's ask, a relay request before both.
  const homeApprovalOverlay = carousel.childMode || activeDependant || pendingAuthRequest ? null
    : bunkerPendingApproval || !nip55.pending ? bunkerApprovalOverlay : null;

  // Hand-off picker overlay — shown when the guardian taps the banner while in
  // child-mode to hand the phone to a different dependant. No PIN required
  // (guardian is already holding the device). Rendered alongside authOverlay
  // on every page so it works inside deep pages too. Spec §2.
  const handoffPickerOverlay = showHandoffPicker && activeDependant ? (
    <DependantSwitchPicker
      dependants={dependants}
      activeDependantId={activeDependant.id}
      // Home, not the page underneath: that page belongs to the dependant
      // being switched away from, and would stay live under the new banner.
      onSwitch={(depId) => { handleEnterChildMode(depId); setShowHandoffPicker(false); navigateTo('home'); }}
      onClose={() => setShowHandoffPicker(false)}
    />
  ) : null;

  // Spec §9 — the legacy no-lock migration takes precedence over every other
  // screen: an identity with no lock has no way back in until it has one.
  if (legacyMigration === 'setup' && legacyMigrationKey) {
    return <SetupAuth encryptionKey={legacyMigrationKey} mode="legacy-guest" onComplete={handleLegacyGuestComplete} />;
  }

  if (legacyMigration === 'notice') {
    return (
      <>
        {legacyMigrationError && (
          <div style={{ padding: 12, background: 'var(--danger-light)', color: 'var(--danger)', fontSize: '0.9rem' }}>
            {legacyMigrationError}
          </div>
        )}
        <LegacyGuestNotice onSecure={handleLegacyGuestSecure} />
      </>
    );
  }

  // Authenticated page routing, wrapped by <AppShell> (persistent nav) below.
  const renderPage = (): React.ReactNode => {

  // A guardian-only page in child mode: a refusal with no PIN, even while
  // locked. Held blank until saved child mode is read, so nothing of the
  // guardian shows first. Placed before every page branch it covers.
  if (childModePage !== 'allow') {
    return (
      <>
        <Layout title={childModePage === 'refuse' ? 'Child mode is on' : ''} showBack={childModePage === 'refuse'} onBack={declineChildModeGuardianPage}>
          {childModePage === 'refuse' && (
            <ChildModeGuardianRefusal child={signInChildDependant?.displayName ?? ''} onDecline={declineChildModeGuardianPage} />
          )}
        </Layout>
        {authOverlay}{nip55Overlay}
      </>
    );
  }

  if (page === 'venue-entry' && identity && !activeDependant && !npActive) {
    return renderRealIdentityGate(
      'A venue reads your legal name at the door, so venue entry needs your real identity.',
      'venue-entry',
    );
  }

  if (page === 'venue-entry' && identity && activeDependant && !isDependantNaturalPersonActive(activeDependant)) {
    return renderDependantRealIdentityGate(
      dependantGateReason('venue-entry', activeDependant.displayName),
      'venue-entry',
      activeDependant.id,
    );
  }

  // Venue Entry — full-screen, no Layout wrapper
  if (page === 'venue-entry') {
    if (!npBackend) {
      return (
        <>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '100vh', color: 'var(--text-secondary)' }}>
            Unlocking...
          </div>
          {authOverlay}{nip55Overlay}
          {bunkerApprovalOverlay}
          {handoffPickerOverlay}
        </>
      );
    }
    return (
      <VenueEntry
        identity={currentIdentity}
        backend={npBackend}
        onBack={() => navigateBack()}
        onNavigatePhoto={() => navigateTo('photo-capture')}
      />
    );
  }

  // Photo Capture — Blossom upload
  if (page === 'photo-capture') {
    // The page needs the unlock key (it holds the Blossom uploader secret), not a signer.
    if (!encryptionKey) {
      return (
        <>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '100vh', color: 'var(--text-secondary)' }}>
            Unlocking...
          </div>
          {authOverlay}{nip55Overlay}
          {bunkerApprovalOverlay}
          {handoffPickerOverlay}
        </>
      );
    }
    return (
      <Layout title="Add Photo" showBack onBack={() => navigateBack()} {...guardianLayoutProps}>
        <PhotoCapture
          identity={currentIdentity}
          encryptionKey={encryptionKey}
          blossomConsent={blossomConsent}
          onSetBlossomConsent={setBlossomConsent}
          onUpdatePhoto={activeDependant
            ? (photoHash, blossomUrl, photoKey) =>
                updateDependantPhoto(activeDependant.id, photoHash, blossomUrl, photoKey)
            : updatePhoto}
          onDeleteOldPhoto={(hash, server) => deleteOwnBlob(VENUE_PHOTO_UPLOADER_DOMAIN, hash, server)}
          onBack={() => navigateBack()}
          defaultBlossomUrl={preferences.defaultBlossomUrl ?? DEFAULT_BLOSSOM_URL}
        />
      </Layout>
    );
  }

  // Badge Embed — embed code generator
  if (page === 'badge-embed') {
    const activePubkeyForBadge = activePubkey ?? '';
    const npubForBadge = isValidHexKey(activePubkeyForBadge) ? encodeNpub(hexToBytes(activePubkeyForBadge)) : '';
    return (
      <Layout title="Embed Codes" showBack onBack={() => navigateBack()} {...guardianLayoutProps}>
        <BadgeEmbed npub={npubForBadge} badge={ownBadge} />
      </Layout>
    );
  }

  /**
   * Render the "activate your real identity" interstitial for a gated feature
   * (spec §7.3). `returnTo` is where activation drops the user afterwards, so
   * the feature they were reaching for opens by itself.
   */
  function renderRealIdentityGate(reason: string, returnTo: Page) {
    return (
      <Layout title="Your real identity" showBack onBack={() => navigateBack()} {...guardianLayoutProps}>
        <RequireRealIdentity
          reason={reason}
          onActivate={() => navigateTo('activate-real-identity', { returnTo })}
          onCancel={() => navigateBack()}
        />
      </Layout>
    );
  }

  /**
   * Dependant flavour of the §7.3 gate. Guardian-device only by construction,
   * not by a branch: `activeDependant` resolves out of `dependants`, which on a
   * paired-child install is always empty (that install is created by
   * `handlePairChild` from the no-identity onboarding door, writes no dependant
   * records, and its dependants rail is addressed to the child's own pubkey).
   * So this gate is only ever rendered on a guardian device, and the button
   * always leads to the real ceremony. The previous paired-child branch offered
   * a `btn-primary` "Activate my real identity" that only navigated back.
   *
   * The card title names the subject rather than saying "your" — the person
   * reading it is the guardian, and the identity being activated is the child's.
   */
  function renderDependantRealIdentityGate(reason: string, returnTo: Page, depId: string) {
    const dep = dependants.find(d => d.id === depId);
    const who = dep?.displayName || 'This dependant';
    return (
      <Layout title="Real identity" showBack onBack={() => navigateBack()} {...guardianLayoutProps}>
        <RequireRealIdentity
          title={`${who}'s real identity`}
          activateLabel="Activate their real identity"
          reason={reason}
          onActivate={() => openDependantPage('activate-real-identity', depId, { returnTo, dependantId: depId })}
          onCancel={() => navigateBack()}
        />
      </Layout>
    );
  }

  const renderSettingsPage = (_activePage: Page, title: string, content: React.ReactNode, extras?: React.ReactNode) => {
    return (
      <Layout title={title} showBack onBack={() => navigateBack()} {...guardianLayoutProps}>
        {authOverlay}{nip55Overlay}
          {handoffPickerOverlay}
        {extras}
        {content}
      </Layout>
    );
  };

  if (page === 'connections') {
    return renderSettingsPage('connections', 'Connected apps', (
      <Connections
        connectedClients={connectedClients}
        onDisconnectClient={disconnectClient}
        phoneApps={phoneApps}
        onForgetPhoneApp={nip55.forget}
        onBack={() => navigateBack()}
      />
    ));
  }

  if (page === 'companion-apps') {
    return renderSettingsPage('companion-apps', 'Companion apps', (
      <>
        {contactsGrantsSection}
        <CompanionApps
          atCap={companionGrantCount >= COMPANION_GRANT_CAP}
          bunkerMode={!identity?.mnemonic}
          onRevoke={handleRevoke}
          onBack={() => navigateBack()}
        />
      </>
    ));
  }

  if (page === 'my-keep' && !isPairedChild) {
    return renderSettingsPage('my-keep', 'My Keep', <MyKeep
      scope={identity.id}
      onBack={() => navigateBack()}
      lock={activeDependant || childDirect ? undefined
        : !encryptionKey ? { state: 'locked', onUnlock: () => { void requestAuth({ purpose: 'unlock-app' }); } }
        : identity.encrypted ? { state: 'unlocking' } : undefined}
      keepHost={encryptionKey && !activeDependant && !childDirect ? {
        deps: keepDepsFor(identity, encryptionKey),
        canSign: persona => holdsKeyFor(identity, persona),
        personas: accountPersonas(identity),
        // Play here hands <game>://keep/<K>/<secret> to Android through the WebView: Capacitor's
        // bridge sends a link to another host to ACTION_VIEW (Bridge.launchIntent). Same call as the other
        // external links in this app. Not offered on the web.
        // Only an allowlisted game's own link is ever passed on (see keep-games.ts).
        openApp: isNativeApp() ? (link: string) => { openKeepGameLink(link, l => { window.open(l, '_blank', 'noopener'); }); } : undefined,
        activePersona: carousel.activeIdentity.publicKey
          ? { pubkey: carousel.activeIdentity.publicKey.toLowerCase(), name: personaNameMap(identity)[carousel.activeIdentity.publicKey.toLowerCase()] || 'this persona' }
          : null,
        personaNames: personaNameMap(identity),
        contacts: contactsScope.directoryId === 'owner' && !contactsV2.loading ? contactsV2.effective : null,
        confirmClaim: async (keepName, personaName) =>
          (await requestFreshAuth({ purpose: 'manage-keep', keepName, personaName })) !== null,
        confirmOwnerChange: async (keepName, personaName, linking) =>
          (await requestFreshAuth({ purpose: 'manage-keep', keepName, personaName, action: linking ? 'link' : 'unlink' })) !== null,
      } : undefined}
      heartwoodKey={heartwoodLookupKey({
        signingMode: preferences.signingMode,
        bunkerUri: preferences.bunkerUri,
        liveSignerPubkey: bunkerBackend?.activePublicKeyHex,
      })}
      onKeepsFound={() => { void setShowMyKeep(true); }}
      invitePrefill={keepInviteLink.pending}
      onInvitePrefillDone={keepInviteLink.clearPending}
    />);
  }

  if (page === 'roster') {
    if (!npBackend) {
      return (
        <>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '100vh', color: 'var(--text-secondary)' }}>
            Unlocking...
          </div>
          {authOverlay}{nip55Overlay}
          {bunkerApprovalOverlay}
          {handoffPickerOverlay}
        </>
      );
    }
    return (
      <Layout title="Manage Roster" showBack onBack={() => navigateBack()} {...guardianLayoutProps}>
        <Roster
          backend={activeBackend ?? npBackend}
          signerDisplayName={identity ? getActiveDisplayName(identity) : undefined}
          onBack={() => navigateBack()}
        />
      </Layout>
    );
  }

  // Settings page — guardian mode vs owner menu
  if (page === 'settings') {
    // Child mode never shows the guardian's menu: with no child record in hand
    // (the list is empty for a read after a lock) it is held blank.
    if (!activeDependant && childModeNow !== 'off') {
      return <><Layout title="">{null}</Layout>{authOverlay}{nip55Overlay}</>;
    }
    if (activeDependant) {
      return (
        <Layout title="Settings" showBack onBack={() => navigateBack()} {...guardianLayoutProps}>
          {authOverlay}{nip55Overlay}
          {bunkerApprovalOverlay}
          {handoffPickerOverlay}
          {settingsBackupWarning}
          {carousel.childMode ? topBannersWithoutSigner : topBanners}
          <GuardianSettings
            activeDependant={activeDependant}
            onUpdateDependantName={handleUpdateDependantName}
            onUpdateAutonomyStage={handleUpdateAutonomyStage}
            auditVisibility={activeDependant.auditVisibility ?? 'default'}
            onChangeAuditVisibility={handleUpdateAuditVisibility}
            onBeginCeremony={() => navigateTo('transition-ceremony')}
            onPairDevice={() => navigateTo('pair-dependant-device')}
            readyNotice={isPairedChild ? null : guardianReadyNotice(activeDependant)}
            pairReadiness={resolveSettingsViewer(preferences.signingMode, carousel.childMode) === 'guardian' ? {
              signingMode: preferences.signingMode,
              signerStatus,
              operator: heartwoodOperator.client,
              operatorLoading: heartwoodOperator.loading,
              operatorStatus: heartwoodOperator.status,
              operatorStatusError: heartwoodOperator.statusError,
              onOpenOperatorImport: () => navigateTo('settings-advanced'),
            } : undefined}
            onPairApp={() => navigateTo('pair-dependant-app')}
            onViewActivity={() => navigateTo('activity')}
            onOpenPermissions={() => navigateTo('child-permissions')}
            appPairings={activeDependant.appBunkerEndpoint?.pairings ?? []}
            onRevokeAppPairing={async (clientPubkey) => {
              const key = encryptionKey || await requestAuth({ purpose: 'manage-dependant', depName: activeDependant.displayName, action: 'remove-app' });
              if (!key) throw new Error('Authentication required');
              await dbRemoveAppBunkerPairing(activeDependant.id, clientPubkey, key);
              await reloadDependants();
            }}
            onSwitchDependantPrimary={async (kp) => {
              const key = encryptionKey || await requestAuth({ purpose: 'mutate-persona', depName: activeDependant.displayName, action: 'switch' });
              if (!key) throw new Error('Authentication required');
              await switchDependantPrimary(activeDependant.id, kp, key);
            }}
            onUpdateDependantPersonaName={async (target, name) => {
              const key = encryptionKey || await requestAuth({ purpose: 'mutate-persona', depName: activeDependant.displayName, action: 'rename', personaName: name });
              if (!key) throw new Error('Authentication required');
              await updateDependantPersonaName(activeDependant.id, target, name, key);
            }}
            onAddDependantPersona={async (displayName) => {
              const key = encryptionKey || await requestAuth({ purpose: 'mutate-persona', depName: activeDependant.displayName, action: 'create', personaName: displayName });
              if (!key) throw new Error('Authentication required');
              await addDependantPersona(activeDependant.id, displayName, key, { deviceDerive: extraPersonaDeviceDeriveTracked });
            }}
            addPersonaHeartwoodHold={heartwoodHoldCount > 0}
            onUpdatePersonaVisibility={async (pubkey, visible) => {
              if (!activeDependant) return;
              await updatePersonaVisibility(activeDependant.id, pubkey, visible);
            }}
            guardianHasMnemonic={!!identity?.mnemonic || !!heartwoodRequestFn}
            requestAuth={requestAuth}
            ownerTier={securityTier}
            onUpdatePhoto={carousel.childMode ? undefined : () => navigateTo('photo-capture')}
            currentContactPolicy={childSettingsMap.get(activeDependant.id)?.contactPolicy ?? 'kin-only'}
            contactPolicyConflicted={childSettingsMap.get(activeDependant.id)?.contactPolicyConflicted}
            onUpdateContactPolicy={async (policy) => {
              const key = await requestAuth({ purpose: 'manage-dependant', depName: activeDependant.displayName, action: 'contact-policy' });
              if (!key) return;
              const guardian = identity?.naturalPerson.publicKey;
              const current = () => encryptionKeyRef.current === key && identityRef.current?.naturalPerson.publicKey === guardian;
              if (!guardian || !current()) throw new Error('Unlock the guardian identity first.');
              const dep = (await loadFreshDependants(key)).find(dep => dep.id === activeDependant.id && dep.guardianPubkey === guardian);
              if (!dep || !current()) throw new Error('This dependant is no longer managed here.');
              const next = await updateChildContactSettings(
                dep.id,
                guardian,
                { contactPolicy: policy },
                identity ? [identity.id, identity.persona.publicKey] : [],
              );
              if (current()) setChildSettingsMap(prev => new Map(prev).set(dep.id, next));
            }}
            currentDefaultChildCeiling={childSettingsMap.get(activeDependant.id)?.defaultChildCeiling ?? DEFAULT_CHILD_CEILING}
            onUpdateDefaultChildCeiling={async (ceiling) => {
              const key = await requestAuth({ purpose: 'manage-dependant', depName: activeDependant.displayName, action: 'permissions' });
              if (!key) return;
              const guardian = identity?.naturalPerson.publicKey;
              const current = () => encryptionKeyRef.current === key && identityRef.current?.naturalPerson.publicKey === guardian;
              if (!guardian || !current()) throw new Error('Unlock the guardian identity first.');
              const dep = (await loadFreshDependants(key)).find(dep => dep.id === activeDependant.id && dep.guardianPubkey === guardian);
              if (!dep || !current()) throw new Error('This dependant is no longer managed here.');
              const next = await updateChildContactSettings(
                dep.id,
                guardian,
                { defaultChildCeiling: ceiling },
                identity ? [identity.id, identity.persona.publicKey] : [],
              );
              if (current()) setChildSettingsMap(prev => new Map(prev).set(dep.id, next));
            }}
            viewer={resolveSettingsViewer(preferences.signingMode, carousel.childMode)}
            onActivateDependantRealIdentity={
              resolveSettingsViewer(preferences.signingMode, carousel.childMode) === 'guardian'
                ? () => openDependantPage('activate-real-identity', activeDependant.id,
                    { returnTo: 'settings', dependantId: activeDependant.id })
                : undefined
            }
            startEditPersona={pendingPersonaFocus}
            onConsumeFocus={() => setPendingPersonaFocus(null)}
          />
        </Layout>
      );
    }
    return renderSettingsPage('settings', 'Settings', (
      <SettingsMenu
        identity={identity}
        preferences={preferences}
        onSetTheme={setTheme}
        onDeleteIdentity={handleDeleteIdentity}
        deviceWipe={deviceWipeInventory}
        onRequestDeleteAuth={async () => {
          // PIN-gate Delete My Signet.
          // A fresh PIN/biometric prompt must succeed before the user
          // even sees the "Remove from this phone" confirm card — proof of
          // presence for the most destructive action the app offers.
          const key = await requestFreshAuth({ purpose: 'delete-my-signet' });
          return key !== null;
        }}
        powerMode={powerMode}
        onSetPowerMode={setPowerMode}
        onNavigate={async target => {
          if (target === 'bots') {
            setPendingBotContacts(undefined);
            if (!encryptionKey && !await requestAuth({ purpose: 'access-feature', feature: 'bots' })) return;
          }
          navigateTo(target);
        }}
        showPairedChildSwitcher={preferences.signingMode === 'paired-child' && pairedChildMetas.length > 1}
        showChildPermissions={childDirect}
        knownPlaceCount={knownPlaceCountActive}
        connectedAppsCount={connectedClients.length + phoneApps.length}
        onOpenKnownPlaces={openKnownPlaces}
        dependantsCount={dependants.length}
        companionGrantCount={companionGrantCount}
        webUpdateReady={needRefresh}
        onApplyWebUpdate={() => updateServiceWorker(true)}
      />
    ), <>{settingsBackupWarning}{topBanners}</>);
  }

  if (page === 'bots' && !isPairedChild && !activeDependant && encryptionKey) {
    const root = identity.naturalPerson.publicKey;
    const personas = [identity.persona, ...(identity.professionalPersona ? [identity.professionalPersona] : []), ...(identity.extraPersonas ?? [])];
    return renderSettingsPage('bots', 'Bots', <Bots key={root} root={root} encryptionKey={encryptionKey}
      appConnections={{
        connect: async (botPubkey, request, eventKinds, duration, valid) => {
          const mode = preferences.signingMode;
          const key = await requestFreshAuth({ purpose: 'manage-bot', action: 'connect', botName: botInventory.find(b => b.publicKey === botPubkey)?.label, siteName: request.appName });
          const current = () => valid() && !!key && botSession.current.key === key && botSession.current.owner === root && botSession.current.mode === mode;
          if (!key || !current()) throw new Error('Bot app approval cancelled.');
          const signer = await makeBotAppSigner(botPubkey, current);
          const now = Math.floor(Date.now() / 1000), grantId = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
          let saved = false;
          try {
            const existing = await loadBotAppGrants(root, key);
            if (!current()) throw new Error('Bot session changed');
            const relays = new Set(existing.filter(g => g.revokedAt === undefined && g.expiresAt > now).map(g => g.relayUrl));
            relays.add(request.relayUrl);
            if (relays.size > 16) throw new Error('Revoke an unused bot app connection before adding another relay.');
            await approveBotAppGrant({ root, encryptionKey: key, isCurrent: current,
              grant: { id: grantId, botPubkey, clientPubkey: request.clientPubkey, appName: request.appName, relayUrl: request.relayUrl,
                eventKinds, createdAt: now, expiresAt: now + duration } });
            saved = true; setBotsVersion(v => v + 1);
            await botAppServer.waitForReady(botPubkey, request.relayUrl, grantId, current);
            const assertGrantCurrent = async () => {
              const fresh = (await loadBotAppGrants(root, key)).find(g => g.id === grantId);
              if (!current() || !fresh || fresh.revokedAt !== undefined || fresh.expiresAt <= Date.now() / 1000) throw new Error('Bot app permission changed');
            };
            await assertGrantCurrent();
            if (!await sendConnectResponse(request, signer, request.relayUrl, assertGrantCurrent)) throw new Error('Bot app did not confirm the connection. Try again.');
            if (!current()) throw new Error('Bot session changed');
          } catch (error) {
            if (saved && current()) {
              await revokeBotAppGrant({ root, encryptionKey: key, isCurrent: current, grantId });
              setBotsVersion(v => v + 1);
            }
            throw error;
          } finally { signer.destroy(); }
        },
        revoke: async (grantId, valid) => {
          const key = encryptionKey;
          const current = () => valid() && botSession.current.key === key && botSession.current.owner === root;
          await revokeBotAppGrant({ root, encryptionKey: key, isCurrent: current, grantId });
          setBotsVersion(v => v + 1);
        },
      }}
      initialContactsBot={pendingBotContacts} personas={personas} identity={identity} deviceId={preferences.contactsDeviceId ?? ''} relayUrl={preferences.relayUrl ?? DEFAULT_RELAY_URL} version={botsVersion} onChanged={() => { setBotsVersion(v => v + 1); setBotsChangeVersion(v => v + 1); }}
      onCreate={async input => {
        const key = await requestFreshAuth({ purpose: 'manage-bot', action: 'create', botName: input.label });
        const current = () => encryptionKeyRef.current === key && identityRef.current?.naturalPerson.publicKey === root;
        if (!key || !current()) throw new Error('Unlock to create a bot.');
        const fresh = await loadIdentityDecrypted(identity.id, key);
        if (!fresh || fresh.naturalPerson.publicKey !== root || !current()) throw new Error('Bot session changed');
        let importedKey = input.importedKey?.trim();
        if (importedKey?.startsWith('nsec1')) {
          const secret = decodeNsec(importedKey);
          try { importedKey = bytesToHex(secret); } finally { secret.fill(0); }
        }
        await createBot({ ...input, importedKey, root, encryptionKey: key, now: Math.floor(Date.now() / 1000),
          ownedPersonas: [fresh.persona.publicKey, ...(fresh.professionalPersona ? [fresh.professionalPersona.publicKey] : []), ...(fresh.extraPersonas ?? []).map(p => p.publicKey)],
          occupiedKeys: dependants.flatMap(dep => [dep.naturalPerson.publicKey, dep.persona.publicKey, ...(dep.extraPersonas ?? []).map(p => p.publicKey)]),
          isCurrent: current, deriveRegistered: async name => {
            if (!current()) throw new Error('Bot session changed');
            if (preferences.signingMode !== 'bunker') {
              if (!fresh.mnemonic) throw new Error('This identity has no recovery tree.');
              return deriveExtraPersonaPubkey(fresh.mnemonic, name);
            }
            if (!heartwoodRequestFn) throw new Error('Connect your Heartwood signer first.');
            return (await deriveExtraPersonaOnDevice(heartwoodRequestFn, name)).publicKey;
          } });
      }}
      onOwnership={async (pubkey, action, days) => {
        const key = await requestFreshAuth({ purpose: 'manage-bot', action: action === 'create' ? 'ownership' : action, botName: botInventory.find(b => b.publicKey === pubkey)?.label });
        if (!key || encryptionKeyRef.current !== key || identityRef.current?.naturalPerson.publicKey !== root) throw new Error('Unlock to manage bot ownership.');
        const service = makeBotOwnershipService(() => true), now = Math.floor(Date.now() / 1000);
        if (action === 'create') await service.create(pubkey, now, days);
        else if (action === 'revoke') await service.revoke(pubkey, now);
        else await service.requestPublication(pubkey, now);
        await service.flush(now);
      }}
      onExport={async pubkey => {
        const key = await requestFreshAuth({ purpose: 'manage-bot', action: 'reveal-key', botName: botInventory.find(b => b.publicKey === pubkey)?.label });
        if (!key || encryptionKeyRef.current !== key || identityRef.current?.naturalPerson.publicKey !== root) throw new Error('Unlock to copy the bot recovery key.');
        const bot = (await loadBotRegistry(root, key)).bots.find(b => b.publicKey === pubkey && b.removedAt === undefined);
        if (!bot?.privateKey || encryptionKeyRef.current !== key || identityRef.current?.naturalPerson.publicKey !== root) throw new Error('Bot key unavailable');
        const secret = hexToBytes(bot.privateKey);
        try { await navigator.clipboard.writeText(nip19.nsecEncode(secret)); } finally { secret.fill(0); }
      }} />, topBanners);
  }

  // Bunker URL for "Pair my phone": the key the owner route listens on. A
  // dependant pairs through PairDependantDevice instead.
  // Not when the empty real-name slot aliases the persona key (an nsec persona
  // import): that key is the persona, and the only one this install can serve.
  const dormantRealPubkey = identity && !isNaturalPersonActive(identity) && identity.naturalPerson.publicKey !== identity.persona.publicKey
    ? identity.naturalPerson.publicKey : null;
  const bunkerUrl = buildServerPairingUrl({
    transport: bunkerBackendForServer,
    unlocked: !!encryptionKey,
    ownerContext: !activeDependant && !isPairedChild,
    relayUrl: preferences.relayUrl ?? DEFAULT_RELAY_URL,
    dormantRealPubkey,
  });
  if (page === 'settings-security') {
    return renderSettingsPage('settings-security', 'Security & Backup', (
      <><SecuritySettings
        identity={identity}
        securityTier={securityTier}
        onSetSecurityTier={setSecurityTier}
        onRequestAuth={requestAuth}
        onRequestFreshAuth={requestFreshAuth}
        blurIdentityNames={blurIdentityNames}
        onSetBlurIdentityNames={setBlurIdentityNames}
        requireNpConfirmation={requireNpConfirmation}
        onSetRequireNpConfirmation={setRequireNpConfirmation}
        preferPersonaForSignIns={preferPersonaForSignIns}
        onSetPreferPersonaForSignIns={setPreferPersonaForSignIns}
        preferredPersonaPubkey={preferredPersonaPubkey}
        onSetPreferredPersonaPubkey={setPreferredPersonaPubkey}
        onNavigateShamir={() => navigateTo('shamir')}
        // §11.1.7 — after the Heartwood migration this device holds no
        // mnemonic, so both the reveal and the Shamir split have nothing
        // to work with. signingMode is the persistent fact (identity.mnemonic
        // is stale for the rest of the migrating session).
        mnemonicOnSigner={preferences.signingMode === 'bunker'}
        focusSection={pendingSecurityFocus}
        onConsumeFocus={() => setPendingSecurityFocus(null)}
        onMarkBackedUp={handleMarkBackedUp}
      />
      {!isPairedChild && !activeDependant && childModeNow === 'off' && encryptionKey && <CredentialBackupSettings key={privateVaultSession}
        mode={credentialBackupMode}
        canCreate={privateVaultSupported && (preferences.signingMode !== 'bunker' || bunkerRouter !== null)}
        canRestore={privateVaultSupported}
        canRotate={privateVaultSupported && supportsPrivateVaultRotationLock()}
        usesHeartwood={preferences.signingMode === 'bunker'}
        sourceReady={credentialBackupSourceReady}
        onCreateWords={async () => await credentialBackupSession() ? generateCredentialBackupWords() : null}
        onEnrol={configureCredentialBackup}
        onChangeWords={changeCredentialBackupWords}
        onUseLegacy={enableLegacyCredentialBackup}
      />}</>
    ), privateVaultBanner);
  }

  if (page === 'settings-signing') {
    const servesBunker = preferences.signingMode !== 'paired-child';
    return renderSettingsPage('settings-signing', servesBunker ? 'Bunker & Scanning' : 'Scanning', (
      <SigningSettings
        showBunker={servesBunker}
        scannerAutoStart={scannerAutoStart}
        onSetScannerAutoStart={setScannerAutoStart}
        scannerIdleSeconds={scannerIdleSeconds}
        onSetScannerIdleSeconds={setScannerIdleSeconds}
        bunkerServerEnabled={bunkerServerEnabled}
        onSetBunkerServerEnabled={setBunkerServerEnabled}
        bunkerUrl={bunkerUrl}
        showPairingUrl={!activeDependant}
        pairingKeyAvailable={!!encryptionKey && !!bunkerBackendForServer?.activePublicKeyHex}
        pairingKeyDormant={!!dormantRealPubkey && bunkerBackendForServer?.activePublicKeyHex === dormantRealPubkey}
        focusSection={pendingSecurityFocus}
        onConsumeFocus={() => setPendingSecurityFocus(null)}
      />
    ));
  }


  if (page === 'settings-profile') {
    return (
      <Layout title="Profile" showBack onBack={() => navigateBack()} {...guardianLayoutProps}>
        <Profile
          identity={identity!}
          onUpdateName={async (name) => { await updateDisplayName('natural-person', name); }}
          nameManagedNote={isPairedChild ? CHILD_SIDE_COPY.namesGuardianManaged : undefined}
          onUpdatePhoto={() => navigateTo('photo-capture')}
          ownBadge={ownBadge}
          knownPlaceCount={knownPlaceCountActive}
          onNavigateKnownPlaces={openKnownPlaces}
          onNavigateBadgeEmbed={() => navigateTo('badge-embed')}
          onGoToProfessional={() => navigateTo('settings-professional')}
          onSaveProName={async (name) => {
            if (!identity || !encryptionKey || !effectiveProBackend) return;
            const publishedThroughSignet = identity.professionalPersona?.publicProfile?.enabled === true;
            if (proPersonaPubkey && !publishedThroughSignet) {
              // Not published through Signet: name only, no card fields, and
              // neither the stored base nor the publication state is touched.
              // Done BEFORE the saved name changes: when the current profile
              // cannot be checked it refuses, and nothing has been changed.
              await publishProNameOnly(proPersonaPubkey, name, effectiveProBackend, syncRelays.read, preferences.relayUrl ?? DEFAULT_RELAY_URL);
            }
            await updateDisplayName('professional-persona', name);
            if (proPersonaPubkey && publishedThroughSignet) {
              // Published through Signet: the lossless path (three-way merge,
              // base updated). The name override is needed because `identity`
              // in this closure predates the save.
              const r = await publishPersonaProfile('professional-persona', undefined, { displayNameOverride: name });
              if (!r.ok) throw new Error(r.message || 'Could not publish the name.');
            }
          }}
        />
      </Layout>
    );
  }

  if (page === 'settings-personas') {
    return (
      <>
      <Layout title="Personas" showBack onBack={() => navigateBack()} {...guardianLayoutProps}>
        {/* A paired-child install must not be able to name and activate a real
            identity on the kid's own record, so both real-identity props are
            withheld there — same withholding as the ApproveAuth wiring below.
            Absent props leave the Personas row inert. */}
        <Personas
          identity={identity!}
          pairedChildView={isPairedChild}
          onActivateRealIdentity={isPairedChild ? undefined : () => navigateTo('activate-real-identity', { returnTo: 'settings-personas' })}
          onOpenRealIdentityAdvanced={isPairedChild ? undefined : () => openPersonaAdvanced({ slotTarget: 'natural-person' })}
          signingMode={preferences.signingMode}
          onManagePersona={isPairedChild ? undefined : (slotTarget) => openPersonaAdvanced({ slotTarget })}
          onOpenPersona={isPairedChild ? undefined : (target) => {
            carousel.exitChildMode();
            carousel.commitPosition(findRowForGuardianKeypair(identity!, target, botInventory, childCarouselAllowed), 0);
            navigateTo('home');
          }}
          onSwitchPrimary={async (target) => {
            const key = encryptionKey || await requestAuth({ purpose: 'mutate-persona', action: 'switch' });
            if (!key) return;
            await switchPrimary(target, key);
          }}
          onAddPersona={async (displayName) => {
            const key = encryptionKey || await requestAuth({ purpose: 'mutate-persona', action: 'create', personaName: displayName });
            if (!key) throw new Error('Authentication required');
            // §11.1.8 D4: in bunker mode the phone has no mnemonic — the
            // device derives `persona-N` from its own tree instead (tracked:
            // the "press and hold" hint shows while it is with the device).
            await addPersona(displayName, key, { deviceDerive: extraPersonaDeviceDeriveTracked });
          }}
          addPersonaHeartwoodHold={heartwoodHoldCount > 0}
          onUpdateName={async (target, name) => {
            const key = encryptionKey || await requestAuth({ purpose: 'mutate-persona', action: 'rename', personaName: name });
            if (!key) throw new Error('Authentication required');
            await updateDisplayName(target, name, undefined, key);
          }}
          onImportNostrAccount={isPairedChild ? undefined : async (nsec, displayName, match) => {
            const key = encryptionKey || await requestAuth({ purpose: 'mutate-persona', action: 'import', personaName: displayName });
            if (!key) throw new Error('Authentication required');
            // "Match it in My Signet": the card, the state of the kind-0 that is
            // ALREADY on the relay (nothing is published) and the device-local
            // base the lossless publish merges against.
            const seed = match ? buildMatchSeed(match, displayName) : undefined;
            return addImportedPersona(nsec, displayName, key, seed ? {
              publicProfileSeed: { config: seed.config, state: seed.state, base: seed.base },
            } : undefined);
          }}
          collectionBackup={!isPairedChild && (preferences.signingMode ?? 'local') === 'local' && identity?.mnemonic ? {
            accounts: (identity.extraPersonas ?? []).filter(p => p.imported && !p.heartwoodKey && p.privateKey)
              .map(p => ({publicKey: p.publicKey, name: p.displayName})),
            existingNpubs: [identity.naturalPerson, identity.persona, identity.professionalPersona, ...(identity.extraPersonas ?? [])]
              .flatMap(p => p ? [encodeNpub(hexToBytes(p.publicKey))] : []),
            onCreate: async publicKeys => {
              const session = await authenticateWrappedBackup();
              if (!publicKeys.length || new Set(publicKeys).size !== publicKeys.length) throw new Error('Choose the accounts to back up.');
              const slots = publicKeys.map(pk => {
                const slot = session.owner.extraPersonas?.find(p => p.publicKey === pk && p.imported && !p.heartwoodKey);
                if (!slot) throw new Error('A selected imported account is no longer available.');
                return slot;
              });
              const file = await createAccountCollection(session.owner, slots);
              session.checkCurrent(); return file;
            },
            onInspect: async file => {
              const session = await authenticateWrappedBackup();
              const inventory = await inspectAccountCollection(session.owner, file);
              session.checkCurrent(); return inventory;
            },
            onRestore: async (file, npubs, expectedHash) => {
              const session = await authenticateWrappedBackup();
              const inventory = await inspectAccountCollection(session.owner, file);
              if (inventory.sha256 !== expectedHash) throw new Error('The collection changed. Open it again before restoring.');
              const restored = await restoreAccountCollection(session.owner, file, npubs);
              try {
                session.checkCurrent();
                await addImportedPersonas(restored, session.key, session.checkCurrent);
              } finally { restored.forEach(a => a.privateKey.fill(0)); }
            },
          } : undefined}
          wrappedRestore={!isPairedChild && (preferences.signingMode ?? 'local') === 'local' && identity?.mnemonic ? {
            onInspect: async record => {
              const session = await authenticateWrappedBackup();
              const restored = await restoreWrappedPersonaBackup(session.owner, record);
              try { session.checkCurrent(); return restored.npub; }
              finally { restored.privateKey.fill(0); }
            },
            onRestore: async (record, displayName, expectedNpub) => {
              const session = await authenticateWrappedBackup();
              const restored = await restoreWrappedPersonaBackup(session.owner, record, expectedNpub);
              try {
                session.checkCurrent();
                return await addImportedPersona(restored.privateKey, displayName, session.key, {assertAuthorised: session.checkCurrent});
              } finally { restored.privateKey.fill(0); }
            },
          } : undefined}
          onLookupExistingProfile={isPairedChild ? undefined : (pubkey) => fetchExistingProfile(pubkey, syncRelays.read)}
          onAddHeartwoodKey={!isPairedChild && preferences.signingMode === 'bunker' && bunkerRouter ? async (uri, displayName) => {
            const router = bunkerRouter;
            const parsed = parseHeartwoodKeyUri(uri);
            if (!parsed) throw new Error("That isn't a bunker:// code with a relay and a pairing secret.");
            if (parsed.pubkey === router.primary.activePublicKeyHex.toLowerCase()) {
              throw new Error('That code is for the Heartwood identity this phone is already paired to. Choose the other identity under "It will sign as" in Sapwood.');
            }
            const dup = identity && [identity.naturalPerson, identity.persona, identity.professionalPersona, ...(identity.extraPersonas ?? [])]
              .find(p => p?.publicKey.toLowerCase() === parsed.pubkey);
            if (dup) throw new Error(`That key is already here as ${dup.displayName}.`);
            const key = encryptionKey || await requestAuth({ purpose: 'mutate-persona', action: 'import', personaName: displayName });
            if (!key) throw new Error('Authentication required');
            const clientSecret = await loadBunkerSecret(key);
            if (!clientSecret) throw new Error("This phone's Heartwood pairing couldn't be read. Reconnect your Heartwood, then try again.");
            const pubkey = await bindHeartwoodKey(uri, {
              makeBinder: () => new BunkerSigningBackend(clientSecret),
              routeFor: (pk) => { router.setRelayOverride(pk, parsed.relays); return router.backendFor(pk); },
              timeoutMs: CARD_REQUEST_TIMEOUT_MS,
            });
            const result = await addHeartwoodKeyPersona(pubkey, displayName, key, parsed.relays);
            if (!result.added) throw new Error(`That key is already here as ${result.collisionDisplayName}.`);
          } : undefined}
          followsHandlersFor={(pubkey, name) => followsHandlersFor(pubkey, pubkey, name)}
          startEditPersona={pendingPersonaFocus}
          onConsumeFocus={() => setPendingPersonaFocus(null)}
        />
      </Layout>
      {/* Add / rename / import all call requestAuth() — with no overlay
          mounted here the prompt had nowhere to render, so the action hung
          forever on a locked app. Same reasoning as approve-auth. */}
      {authOverlay}{nip55Overlay}
      </>
    );
  }

  if (page === 'settings-advanced') {
    return renderSettingsPage('settings-advanced', 'Advanced', (
      <AdvancedSettings
        identity={identity}
        preferences={preferences}
        relays={preferences.relays ?? []}
        onSetRelays={setRelays}
        onSetFallbackBunkerRelays={setFallbackBunkerRelays}
        onConnectSigner={handleConnectSigner}
        onDisconnectSigner={handleDisconnectSigner}
        signingMode={preferences.signingMode}
        bunkerUri={preferences.bunkerUri}
        onNavigateBridge={() => navigateTo('identity-bridge')}
        onNavigateRoster={() => navigateTo('roster')}
        onNavigateDeveloper={() => navigateTo('settings-developer')}
        onOpenMigration={() => navigateTo('migrate-heartwood')}
        onSetShowMyKeep={preferences.signingMode !== 'paired-child' ? (show => { void setShowMyKeep(show); }) : undefined}
        handshakeSeamGapMm={preferences.handshakeSeamGapMm}
        onSetHandshakeSeamGapMm={isPairedChild ? undefined : mm => { void setHandshakeSeamGapMm(mm); }}
        otherHeartwoods={operatorEnabled ? {
          devices: extraOperators.credentials.map(c => ({ deviceHex: c.deviceHex, relays: c.relays })),
          importLink: extraOperators.importLink,
          importPhrase: extraOperators.importPhrase,
          forget: extraOperators.forget,
        } : undefined}
        heartwoodOwner={heartwoodOwner.supported ? {
          supported: true,
          status: heartwoodOwner.status,
          checking: heartwoodOwner.checking,
          everHadFullAccess: heartwoodOwner.everHadFullAccess,
          markLost: ownerLost,
          label: heartwoodOwner.label,
          hasOperatorKey: heartwoodOwner.hasOperatorKey,
          canNarrow: heartwoodOwner.canNarrow,
          narrow: heartwoodOwner.narrow,
          turnOff: heartwoodOwner.turnOff,
          words: heartwoodOwner.words,
          includeRealName: heartwoodOwner.includeRealName,
          realNameForLegacyBackups: !!identity && !isNaturalPersonActive(identity) && legacyRailsMaySignAsRealName,
          storedStyle: preferences.heartwoodOwnerStyle,
          run: heartwoodOwner.run,
        } : undefined}
        openOwnerChoice={pendingOwnerChoice}
        onOwnerAgainDeclined={declineOwnerAgain}
        onOwnerChoiceHandled={() => setPendingOwnerChoice(null)}
        heartwoodOperator={preferences.signingMode !== 'paired-child' ? {
          credential: heartwoodOperator.credential
            ? { deviceHex: heartwoodOperator.credential.deviceHex, relays: heartwoodOperator.credential.relays, importedAt: heartwoodOperator.credential.importedAt }
            : null,
          status: heartwoodOperator.status,
          statusError: heartwoodOperator.statusError,
          canPush: heartwoodOperator.canPush,
          canVerdict: heartwoodOperator.canVerdict,
          importLink: async (text, pin) => {
            const r = await heartwoodOperator.importLink(text, pin);
            if ('imported' in r) setPendingOperatorImportText(null);
            return r;
          },
          importPhrase: heartwoodOperator.importPhrase,
          forget: heartwoodOperator.forget,
          push: {
            lastPushAt: policyPush.lastPushAt,
            lastResult: policyPush.lastResult,
            pushing: policyPush.pushing,
            // usePolicyPush is paused while a full-access hold waits on the Heartwood.
            waiting: heartwoodOwner.busy,
            pushNow: policyPush.pushNow,
          },
          initialImportText: pendingOperatorImportText ?? undefined,
          awayApproval,
        } : undefined}
        onSetDefaultBlossomUrl={async (url) => { await setDefaultBlossomUrl(url); }}
        onResetDefaultBlossomUrl={async () => { await resetDefaultBlossomUrl(); }}
        onSetBlossomConsent={async (consent) => { await setBlossomConsent(consent); }}
      />
    ), topBanners);
  }

  if (page === 'settings-developer') {
    return renderSettingsPage('settings-developer', 'Developer', <DeveloperDiagnostics />);
  }

  if (page === 'edit-public-profile' && identity && pendingPublicProfileTarget) {
    const { target, viewer, depPubkey } = pendingPublicProfileTarget;

    // Phase 2 T28 — EditPublicProfile is now narrowed to:
    //   - 'paired-child': kid's read-only view (§6.6.11)
    //   - 'race-recover': Load-latest / Keep-mine dialog (§5.3)
    // 'self' and 'guardian-of-dep' field editing live on the persona card
    // (SlotProfileFields, T21) and the Publish flow lives on PersonaAdvanced
    // (PublishBlock, T23). The race-recover entry point is rewired in Phase
    // 2F; for now this route is reachable only via paired-child today.

    // Resolve slot config + publication state for the read-only display.
    // For paired-child, the slot is on the kid's own identity (sync rail
    // §5.4 populates it). For race-recover, the caller passes the right
    // depPubkey if applicable (Phase 2F).
    let initialConfig: import('./types').PublicProfileConfig | undefined;
    let initialState: import('./types').PersonaPublicProfile | undefined;
    let fallbackDisplayName = '';
    let dependantDisplayName: string | undefined;

    const configFromSlot = (slot: {
      displayName?: string;
      about?: string;
      pictureUrl?: string;
      pictureBlossomHash?: string;
      bannerUrl?: string;
      bannerBlossomHash?: string;
      nip05?: string;
      lud16?: string;
      website?: string;
    }): import('./types').PublicProfileConfig => ({
      displayName: slot.displayName || '',
      about: slot.about,
      pictureUrl: slot.pictureUrl,
      pictureBlossomHash: slot.pictureBlossomHash,
      bannerUrl: slot.bannerUrl,
      bannerBlossomHash: slot.bannerBlossomHash,
      nip05: slot.nip05,
      lud16: slot.lud16,
      website: slot.website,
    });

    if (depPubkey) {
      const dep = dependants.find(d => d.id === depPubkey);
      if (!dep) {
        // Stale routing state — dep was removed.
        setPendingPublicProfileTarget(null);
        navigateBack();
        return null;
      }
      dependantDisplayName = dep.displayName;
      if (target === 'natural-person') {
        initialConfig = configFromSlot(dep.naturalPerson);
        initialState = dep.naturalPerson.publicProfile;
        fallbackDisplayName = dep.naturalPerson.displayName || dep.displayName;
      } else if (target === 'persona') {
        initialConfig = configFromSlot(dep.persona);
        initialState = dep.persona.publicProfile;
        fallbackDisplayName = dep.persona.displayName || dep.displayName;
      } else {
        const ep = dep.extraPersonas?.find(p => p.publicKey === target);
        initialConfig = ep ? configFromSlot(ep) : undefined;
        initialState = ep?.publicProfile;
        fallbackDisplayName = ep?.displayName || dep.displayName;
      }
    } else {
      if (target === 'natural-person') {
        initialConfig = configFromSlot(identity.naturalPerson);
        initialState = identity.naturalPerson.publicProfile;
        fallbackDisplayName = identity.naturalPerson.displayName || '';
      } else if (target === 'persona') {
        initialConfig = configFromSlot(identity.persona);
        initialState = identity.persona.publicProfile;
        fallbackDisplayName = identity.persona.displayName || '';
      } else if (target === 'professional-persona') {
        initialConfig = identity.professionalPersona ? configFromSlot(identity.professionalPersona) : undefined;
        initialState = identity.professionalPersona?.publicProfile;
        fallbackDisplayName = identity.professionalPersona?.displayName || '';
      } else {
        const ep = identity.extraPersonas?.find(p => p.publicKey === target);
        initialConfig = ep ? configFromSlot(ep) : undefined;
        initialState = ep?.publicProfile;
        fallbackDisplayName = ep?.displayName || '';
      }
    }

    return renderSettingsPage('edit-public-profile', 'Public profile', (
      <EditPublicProfile
        config={initialConfig ?? { displayName: fallbackDisplayName }}
        state={initialState}
        fallbackDisplayName={fallbackDisplayName}
        viewerMode={viewer}
        dependantDisplayName={dependantDisplayName}
        onCancel={() => {
          setPendingPublicProfileTarget(null);
          navigateBack();
        }}
        // TODO race-recover entry point: when PersonaAdvanced's
        // PublishBlock detects a §5.3 race (remote kind-0.created_at >
        // local.lastPublishedAt), it should route here with
        // `viewer: 'race-recover'` and wire onLoadLatest + onKeepMine.
        // Not in scope for T29/T31 — PublishBlock currently surfaces
        // race conflicts as an error string without the explicit dialog.
      />
    ));
  }

  // ─── Contact-share avatar: ENABLE + always-current republish (Task 13) ───
  // Distinct from the encrypted in-app avatar above. The contact avatar is
  // encrypted with a STABLE per-slot key (`contactAvatarKey`) so the pointer
  // can be reshared/refetched across devices; the pointer is a kind-0-shaped
  // event signed by the persona's OWN key (not the guardian's), and the blob
  // re-uploads on every avatar change to stay current. `requireExisting`
  // gates the change-time path so a plain avatar edit never auto-enables
  // sharing — only the explicit carousel "share" action does.
  const pushContactAvatar = async (opts: {
    target: string;
    depPubkey?: string;
    plaintext?: Uint8Array;
    requireExisting: boolean;
    /** Sending the key inside a contact card: a pointer that did not publish is a failure to throw, not a stale flag to record. */
    strict?: boolean;
  }): Promise<string | null> => {
    // A42: a direct child publishes no avatar pointer (guardian-managed).
    if (childDirect) return null;
    const key = encryptionKey || await requestAuth({ purpose: 'mutate-persona', action: 'share-photo', depName: opts.depPubkey ? dependants.find(d => d.id === opts.depPubkey)?.displayName : undefined });
    if (!key) throw new Error('Authentication required');

    // Resolve the decrypted slot (privateKey + private-avatar fields).
    let slot: { publicKey: string; privateKey: string; avatarHash?: string; avatarBlossomUrl?: string; avatarKey?: string; contactAvatarKey?: string; contactAvatarHash?: string; contactAvatarBlossomUrl?: string; contactAvatarUpdatedAt?: number } | undefined;
    if (opts.depPubkey) {
      // Read the dep FRESH from IDB — the in-memory `dependants` array is the
      // pre-change snapshot when this runs right after a same-handler avatar
      // change (e.g. onSetDepPersonaAvatar → setDependantPersonaAvatar →
      // pushContactAvatar). Using the stale slot here would re-share the old
      // avatar bytes. loadFreshDependants re-decrypts via getDependants and
      // mirrors the user-side loadIdentityDecrypted path below. See C1.
      const all = await loadFreshDependants(key);
      const dep = all.find(d => d.id === opts.depPubkey);
      if (!dep) return null;
      slot = opts.target === 'natural-person' ? dep.naturalPerson
        : opts.target === 'persona' ? dep.persona
        : dep.extraPersonas?.find(e => e.publicKey === opts.target);
    } else {
      if (!identity) return null;
      const decrypted = await loadIdentityDecrypted(identity.id, key);
      if (!decrypted) return null;
      slot = opts.target === 'natural-person' ? decrypted.naturalPerson
        : opts.target === 'persona' ? decrypted.persona
        : decrypted.extraPersonas?.find(e => e.publicKey === opts.target);
    }
    if (!slot) return null;
    // Need a PRIVATE avatar to share.
    if (!(slot.avatarHash && slot.avatarBlossomUrl && slot.avatarKey)) return null;
    const ownedPublish = !!slot.privateKey;
    // Router-sourced fallback is a SHARED, CACHED route — only a locally-
    // constructed backend (ownedPublish) may be destroy()'d below.
    const routedPublish = ownedPublish ? null : (bunkerRouter?.backendFor(slot.publicKey) ?? null);
    if (!ownedPublish && !routedPublish) return null;

    let contactKey = slot.contactAvatarKey;
    if (!contactKey) {
      if (opts.requireExisting) return null; // change-time: don't auto-enable
      contactKey = generateContactAvatarKey();
    }

    const blossomUrl = preferences.defaultBlossomUrl ?? DEFAULT_BLOSSOM_URL;
    if (!blossomUrl) throw new Error('Set a Blossom server in Advanced Settings first.');
    if (!blossomConsent) throw new Error('Enable Blossom uploads in Advanced Settings first.');

    // Plaintext: supplied on avatar change, else fetch + decrypt the current avatar.
    let plaintext = opts.plaintext;
    if (!plaintext) {
      const blob = await fetchAvatar({ hash: slot.avatarHash, blossomUrl: slot.avatarBlossomUrl, keyHex: slot.avatarKey });
      plaintext = new Uint8Array(await blob.arrayBuffer());
    }

    // M3: surface re-publish failures instead of swallowing them. An upload OR
    // publish failure at CHANGE-time (requireExisting) leaves contacts seeing
    // the OLD avatar, so we flag the slot stale; a successful (re-)share clears
    // it. At ENABLE-time nothing was shared yet, so an upload throw propagates
    // untouched (QRCard surfaces it) without persisting a stale flag.
    let meta;
    try {
      meta = await uploadContactAvatar(plaintext, contactKey, blossomUrl, blossomConsent, key);
    } catch (err) {
      if (opts.requireExisting) {
        // Re-publish of an already-shared avatar failed to upload. Keep the
        // last-known-good pointer in place but mark it stale so the card nudges
        // a re-share; the change-time caller's catch then no-ops gracefully.
        const staleFields = {
          contactAvatarKey: contactKey,
          contactAvatarHash: slot.contactAvatarHash ?? '',
          contactAvatarBlossomUrl: slot.contactAvatarBlossomUrl ?? '',
          contactAvatarUpdatedAt: slot.contactAvatarUpdatedAt ?? 0,
          contactAvatarStale: true,
        };
        if (opts.depPubkey) await setDependantPersonaContactAvatar(opts.depPubkey, opts.target, staleFields);
        else await setPersonaContactAvatar(opts.target, staleFields);
      }
      throw err;
    }

    // Publish the pointer signed by the persona's own key. A `false` return is
    // a relay reject — record it as stale rather than discarding it.
    const slotBackend: DecryptingSigningBackend = ownedPublish ? new LocalSigningBackend(slot.privateKey) : routedPublish!;
    let publishOk: boolean;
    try {
      publishOk = await publishContactAvatarPointer({ hash: meta.hash, blossomUrl: meta.blossomUrl }, slotBackend, preferences.relayUrl ?? DEFAULT_RELAY_URL);
    } finally {
      if (ownedPublish) slotBackend.destroy();
    }

    const fields = {
      contactAvatarKey: contactKey,
      contactAvatarHash: meta.hash,
      contactAvatarBlossomUrl: meta.blossomUrl,
      contactAvatarUpdatedAt: meta.updatedAt,
      contactAvatarStale: !publishOk,
    };
    if (opts.depPubkey) await setDependantPersonaContactAvatar(opts.depPubkey, opts.target, fields);
    else await setPersonaContactAvatar(opts.target, fields);
    if (opts.strict && !publishOk) throw new Error('The photo pointer could not be published.');

    return contactKey;
  };

  // The share copy a contact card points at (design 2026-10-07 §1): mint the
  // key if missing, upload, publish the pointer. An unchanged, published copy
  // is reused rather than re-uploaded. Runs only from a Send/Accept press.
  // Any failure throws, and the caller sends nothing.
  const shareContactPhoto = async (persona: string): Promise<{ key: string; server: string; hash: string }> => {
    if (!identity || isPairedChild) throw new Error('Photo sharing is not available here.');
    const key = encryptionKey || await requestAuth({ purpose: 'mutate-persona', action: 'share-photo' });
    if (!key) throw new Error('Authentication required');
    const want = persona.toLowerCase();
    const target = identity.persona?.publicKey?.toLowerCase() === want ? 'persona'
      : identity.naturalPerson?.publicKey?.toLowerCase() === want ? 'natural-person'
      : identity.extraPersonas?.find(e => e.publicKey.toLowerCase() === want)?.publicKey;
    if (!target) throw new Error('That persona has no photo to share.');
    const read = async () => {
      const fresh = await loadIdentityDecrypted(identity.id, key);
      return target === 'natural-person' ? fresh?.naturalPerson : target === 'persona' ? fresh?.persona
        : fresh?.extraPersonas?.find(e => e.publicKey === target);
    };
    // M5: a copy older than the in-app picture is not ready, so it is made again.
    const ready = (slot: Awaited<ReturnType<typeof read>>) => shareCopyReady(slot);
    const existing = ready(await read());
    if (existing) return existing;
    if (!await pushContactAvatar({ target, requireExisting: false, strict: true })) throw new Error('The photo could not be shared.');
    const made = ready(await read());
    if (!made) throw new Error('The photo could not be shared.');
    return made;
  };
  const contactCardFor = (persona: string, choice: { name: boolean; photo: boolean }) => {
    const info = contactCardInfoFor(identity, persona, { pairedChild: isPairedChild });
    return info ? buildContactCard(choice, info, () => shareContactPhoto(persona)) : Promise.resolve(undefined);
  };

  // ─── Contact-share avatar: STOP sharing (G1 coarse revocation) ───
  // Clears the stable per-slot key + pointer metadata LOCALLY first (so the
  // revocation can't be blocked by an unreachable relay), then best-effort
  // retracts the published pointer via kind-5 + tombstone. Re-enabling later
  // mints a fresh key (generateContactAvatarKey in pushContactAvatar), so a
  // recipient who cached the old key can't follow the new pointer. Recipients
  // who already fetched the blob keep it — no clawback, by design.
  const handleStopContactAvatarShare = async (target: string, depPubkey?: string): Promise<string | void> => {
    const key = encryptionKey || await requestAuth({ purpose: 'mutate-persona', action: 'stop-sharing-photo', depName: depPubkey ? dependants.find(d => d.id === depPubkey)?.displayName : undefined });
    if (!key) throw new Error('Authentication required');

    // Resolve the slot's privateKey the same fresh-read way pushContactAvatar
    // does (dep: loadFreshDependants; user: loadIdentityDecrypted).
    let slot: { publicKey: string; privateKey: string } | undefined;
    // The share copy named by the slot BEFORE it is cleared (R5).
    let shareCopy: { hash: string; server: string } | undefined;
    if (depPubkey) {
      const all = await loadFreshDependants(key);
      const dep = all.find(d => d.id === depPubkey);
      if (!dep) return;
      slot = target === 'natural-person' ? dep.naturalPerson
        : target === 'persona' ? dep.persona
        : dep.extraPersonas?.find(e => e.publicKey === target);
      shareCopy = findSlotBlobs(dep, target).share;
    } else {
      if (!identity) return;
      const decrypted = await loadIdentityDecrypted(identity.id, key);
      if (!decrypted) return;
      slot = target === 'natural-person' ? decrypted.naturalPerson
        : target === 'persona' ? decrypted.persona
        : decrypted.extraPersonas?.find(e => e.publicKey === target);
      shareCopy = findSlotBlobs(decrypted, target).share;
    }
    if (!slot) return;

    // Clear FIRST — local revocation must not be blockable by relay state
    // (or by the absence of a local/routed signing key).
    if (depPubkey) await clearDependantPersonaContactAvatar(depPubkey, target);
    else await clearPersonaContactAvatar(target);

    // Best-effort retract of the published pointer. Router-sourced fallback
    // is a SHARED, CACHED route — only a locally-constructed backend
    // (ownedStop) may be destroy()'d below.
    const ownedStop = !!slot.privateKey;
    const stopBackend: DecryptingSigningBackend | null = ownedStop
      ? new LocalSigningBackend(slot.privateKey)
      // A42: never an ungated router route on a direct child.
      : (childDirect ? null : bunkerRouter?.backendFor(slot.publicKey) ?? null);
    if (stopBackend) {
      try {
        await retractContactAvatarPointer(stopBackend, preferences.relayUrl ?? DEFAULT_RELAY_URL);
      } finally {
        if (ownedStop) stopBackend.destroy();
      }
    }

    // R5: with the pointer retracted, the share blob itself goes. (A NEW share
    // copy after a picture change never deletes the previous one: Kinterest
    // child consent fetches it by hash.)
    return deleteStoppedShareCopy(shareCopy, (domain, hash, server) => deleteOwnBlob(domain, hash, server, key));
  };

  // The slot comes from the history entry on screen, as the scope (and so the
  // banner) does: back/forward never shows one slot under another's banner.
  if (page === 'persona-advanced' && identity && personaAdvancedRoute) {
    const { slotTarget, depPubkey } = personaAdvancedRoute;
    return renderSettingsPage('persona-advanced', 'Advanced', (
      <PersonaAdvanced
        slotTarget={slotTarget}
        depPubkey={depPubkey}
        identity={identity}
        dependants={dependants}
        onBack={() => navigateBack()}
        onPublishProfile={async (_slotKind: PersonaAdvancedSlotKind, _typedNameValue) => {
          // typedNameValue arrives from PersonaAdvanced's §6.5 NP first-time
          // confirm modal — PersonaAdvanced has already gated the publish on
          // its match, so the value's correctness is the modal's invariant,
          // not ours. We treat it as a presence flag (the modal won't call
          // back without it) and forward straight to the shared publisher.
          return await publishPersonaProfile(slotTarget, depPubkey);
        }}
        onDisablePublicProfile={async () => {
          await retractPersonaProfile(slotTarget, depPubkey);
        }}
        publicProfileGuardianOnly={isPairedChild}
        onRepublish={async () => {
          // Republish is the already-enabled path: same publisher, no
          // confirm modal (PersonaAdvanced fires this directly). The
          // §5.3.3 content-hash short-circuit means a no-op republish
          // returns ok=true without a relay round-trip.
          return await publishPersonaProfile(slotTarget, depPubkey);
        }}
        // "Check Nostr for an existing profile": the owner's own slots only —
        // never a dependant's, never a paired-child install (A42 sibling), and
        // never the natural-person slot (its legal name is never taken from a
        // relay profile).
        onCheckExistingProfile={depPubkey || slotTarget === 'natural-person' || isPairedChild || childDirect || !identity ? undefined : async () => {
          const ownSlot = slotTarget === 'natural-person' ? identity.naturalPerson
            : slotTarget === 'persona' ? identity.persona
            : slotTarget === 'professional-persona' ? identity.professionalPersona
            : identity.extraPersonas?.find(p => p.publicKey === slotTarget);
          if (!ownSlot) return null;
          return fetchExistingProfile(ownSlot.publicKey, syncRelays.read);
        }}
        {...(() => {
          if (depPubkey) return {};
          const ownSlot = slotTarget === 'natural-person' ? identity.naturalPerson
            : slotTarget === 'persona' ? identity.persona
            : slotTarget === 'professional-persona' ? identity.professionalPersona
            : identity.extraPersonas?.find(p => p.publicKey === slotTarget);
          if (!ownSlot) return {};
          const handlers = followsHandlersFor(slotTarget, ownSlot.publicKey, ownSlot.displayName || 'this persona');
          if (handlers) return { onImportFollows: handlers.onImportFollows, onUnlinkFollows: handlers.onUnlinkFollows, followsPicturesAvailable: handlers.picturesAvailable };
          const pending = followsPendingFor(slotTarget);
          return pending ? { followsPending: pending } : {};
        })()}
        onMatchExistingProfile={depPubkey || slotTarget === 'natural-person' || isPairedChild || childDirect || !identity ? undefined : async (found) => {
          // Writes card + state + base in one save and publishes nothing: the
          // event is already on the relay. The profile's values replace the
          // card's (the panel says so). The page is reachable while locked,
          // so unlock on demand and hand the key through: this render's
          // hooks still close over the null key.
          const key = encryptionKey || await requestAuth({ purpose: 'mutate-persona', action: 'edit-profile', personaName: found.profile.displayName || undefined });
          if (!key) throw new Error('Authentication required');
          const seed = buildMatchSeed(found, found.profile.displayName || '');
          await setPersonaPublicProfile(slotTarget, seed.config, seed.state, seed.base ?? null, key);
          if (seed.config.displayName) {
            const current = slotTarget === 'natural-person' ? identity.naturalPerson.displayName
              : slotTarget === 'persona' ? identity.persona.displayName
              : slotTarget === 'professional-persona' ? identity.professionalPersona?.displayName
              : identity.extraPersonas?.find(p => p.publicKey === slotTarget)?.displayName;
            if (current !== seed.config.displayName) await updateDisplayName(slotTarget, seed.config.displayName, undefined, key);
          }
        }}
        onSwitchPrimary={async (target) => {
          const key = encryptionKey || await requestAuth({ purpose: 'mutate-persona', action: 'switch', depName: depPubkey ? dependants.find(d => d.id === depPubkey)?.displayName : undefined });
          if (!key) throw new Error('Authentication required');
          if (depPubkey) {
            await switchDependantPrimary(depPubkey, target, key);
          } else {
            await switchPrimary(target, key);
          }
        }}
        // `signingMode` is the persistent fact (identity.mnemonic goes stale for
        // the rest of a migrating session): on a bunker install the words live on
        // the signer, and a dep slot never offers the guardian's words at all.
        onShowMnemonic={depPubkey || preferences.signingMode === 'bunker' ? undefined : () => navigateTo('settings-security')}
        mnemonicOnSigner={!depPubkey && preferences.signingMode === 'bunker'}
        onStopContactAvatarShare={isPairedChild ? undefined : handleStopContactAvatarShare}
        onHidePersona={async (pubkey) => {
          // Soft-delete (preserves derivation slot). Distinct from delete.
          // Both branches set `ExtraPersona.hidden = true` — that's the
          // flag `carousel-utils.ts` filters on for the GUARDIAN-side
          // carousel view. Distinct from `hiddenOnPairedDeviceKeys` on the
          // dep record (which filters the PAIRED-CHILD device's view) —
          // the two filters are intentionally separate, see
          // `setDepExtraPersonaHidden` doc.
          if (depPubkey) {
            await setDepExtraPersonaHidden(depPubkey, pubkey, true);
          } else {
            const key = encryptionKey || await requestAuth({ purpose: 'mutate-persona', action: 'hide' });
            if (!key) throw new Error('Authentication required');
            await setExtraPersonaHidden(pubkey, true, key);
          }
        }}
        onShowPersona={depPubkey ? undefined : async (pubkey) => {
          const key = encryptionKey || await requestAuth({ purpose: 'mutate-persona', action: 'show' });
          if (!key) throw new Error('Authentication required');
          await setExtraPersonaHidden(pubkey, false, key);
        }}
        onRetractExtraPersonaProfile={async (pubkey) => {
          // Best-effort retract used by HideBlock's §6.10 retract-on-hide
          // checkbox. Swallows errors — caller proceeds with hide either
          // way.
          try {
            await retractPersonaProfile(pubkey, depPubkey);
          } catch { /* §6.10 best-effort */ }
        }}
        onDeletePersona={isPairedChild ? undefined : async (pubkey) => {
          // A42: a child's personas are the guardian's to remove.
          if (childDirect || isPairedChild) throw new Error(CHILD_SIDE_COPY.guardianManages);
          // §9 Q8: 5s race budget for retract-before-purge, then hard-delete.
          // Resolve the extra to check for a published profile we should
          // try to retract first.
          let ep: import('./types').ExtraPersona | undefined;
          if (depPubkey) {
            const dep = dependants.find(d => d.id === depPubkey);
            ep = dep?.extraPersonas?.find(p => p.publicKey === pubkey);
          } else {
            ep = identity.extraPersonas?.find(p => p.publicKey === pubkey);
          }
          if (ep?.publicProfile?.enabled && ep.publicProfile.lastEventId) {
            const targetRelay = ep.publicProfile.lastPublishedRelay || preferences.relayUrl || DEFAULT_RELAY_URL;
            const ownedDelete = !!ep.privateKey;
            // Router-sourced fallback is a SHARED, CACHED route — only a
            // locally-constructed backend (ownedDelete) may be destroy()'d.
            const deleteBackend: DecryptingSigningBackend | null = ownedDelete
              ? new LocalSigningBackend(ep.privateKey)
              : (bunkerRouter?.backendFor(ep.publicKey) ?? null);
            if (deleteBackend) {
              try {
                await Promise.race([
                  retractPublicProfile(ep.publicProfile.lastEventId, deleteBackend, targetRelay, ep.publicProfile.lastPublishedAt),
                  new Promise(resolve => setTimeout(resolve, 5_000)),
                ]);
              } catch { /* best-effort; proceed with delete */ }
              finally { if (ownedDelete) deleteBackend.destroy(); }
            }
          }
          // Any link a site holds on a Heartwood for it comes off first, best effort: it never blocks the delete.
          await releaseSignInLinksOfPersona(pubkey);
          if (depPubkey) {
            await removeDependantExtraPersona(depPubkey, pubkey);
          } else {
            // Its avatar and backdrop blobs go once the slot is gone (best
            // effort, never awaited here: it cannot hold or fail the delete).
            void (await removeExtraPersona(pubkey)).deletion;
          }
          // Its device-local card backdrop goes with it.
          await forgetCardBackdrop(pubkey);
          // Routing target is gone — pop back to the carousel.
          navigateBack();
        }}
        onShowImportedNsec={undefined /* no in-app reveal UI today; tracked for follow-up */}
        onCreateWrappedBackup={!isPairedChild && !depPubkey && (preferences.signingMode ?? 'local') === 'local' && identity?.mnemonic ? async pubkey => {
          const session = await authenticateWrappedBackup();
          const slot = session.owner.extraPersonas?.find(p => p.publicKey === pubkey && p.imported);
          if (!slot) throw new Error('Imported account not found.');
          const record = await createWrappedPersonaBackup(session.owner, slot);
          session.checkCurrent();
          return record;
        } : undefined}
        onVerifyWrappedBackup={!isPairedChild && !depPubkey && (preferences.signingMode ?? 'local') === 'local' && identity?.mnemonic ? async (pubkey, record) => {
          const session = await authenticateWrappedBackup();
          const npub = await verifyWrappedPersonaBackup(session.owner, pubkey, record);
          session.checkCurrent();
          return npub;
        } : undefined}
        // An imported extra persona's own raw-nsec recovery words (§W1). Fresh
        // auth first; the words are derived only after it, from the key held
        // on this device, and never on a paired-child install.
        onRevealImportedKeyWords={isPairedChild ? undefined : async (pubkey, depId) => {
          const owner = depId ? dependants.find(d => d.id === depId) : identityRef.current;
          const extra = owner?.extraPersonas?.find(p => p.publicKey === pubkey && p.imported);
          const key = await requestFreshAuth({ purpose: 'reveal-recovery-words', scope: 'key', personaName: extra?.displayName });
          if (!key || encryptionKeyRef.current !== key) return null;
          const fresh = depId ? dependants.find(d => d.id === depId) : identityRef.current;
          const privateKey = fresh?.extraPersonas?.find(p => p.publicKey === pubkey && p.imported)?.privateKey ?? '';
          if (!privateKey) return null;
          try {
            return toNsecRecoveryWords(privateKey);
          } catch {
            return null;
          }
        }}
        onChangeAutonomyStage={depPubkey ? async (stage) => {
          await updateAutonomyStage(depPubkey, stage);
        } : undefined}
        onChangeActivityVisibility={depPubkey ? async (override) => {
          await updateAuditVisibility(depPubkey, override);
        } : undefined}
        // Petitions only mean something once a Heartwood enforces the
        // compiled ceiling — keyed on the persistent bunker fact (or an
        // operator key already on file, for the stale-prefs window right
        // after the migration wizard commits).
        onChangePetitionOnDeny={depPubkey && (preferences.signingMode === 'bunker' || !!heartwoodOperator.credential) ? async (on) => {
          await updatePetitionOnDeny(depPubkey, on);
        } : undefined}
        onRemoveDependant={depPubkey ? async (contactsChoice) => {
          // Best-effort retract every dep persona's kind-0, then purge the
          // dep record. Pop the routing state since the dep we were
          // viewing is gone.
          const dep = dependants.find(d => d.id === depPubkey);
          if (!dep) return;
          // Contacts first: capture the directory id before the dependant
          // record is purged — `dep.id` is not readable after that. Plan
          // against a FRESH reload, not the `directories` memo — the memo
          // can be `[]` while still loading, or a stale closure even right
          // after an `await reload()` (it's a memo over state, one render
          // behind).
          const directoryId = directoryIdForDependant(dep);
          const reloadResult = await familyContacts.reload();
          // Fail closed: a reload that could not read the log, or one that
          // came back without THIS dependant's directory at all (every ref
          // this hook is given resolves to an entry, so absence means
          // something is wrong, not "nothing there"), must never read as
          // "nothing to strand" — throw so PersonaAdvanced's error banner
          // shows it, and do NOT proceed to `removeDependant`.
          if (!reloadResult.ok) throw new Error(CONTACTS_LOG_UNAVAILABLE_COPY);
          const directory = reloadResult.directories.find(d => d.directoryId === directoryId);
          if (!directory) throw new Error(CONTACTS_LOG_UNAVAILABLE_COPY);
          const plan = planDependantContactRemoval(directoryId, directory.contacts, contactsChoice);
          if (plan.contactIds.length > 0) {
            await familyContacts.applyOps(plan.contactIds.map(contactId => ({
              directoryId, contactId, action: plan.action, value: {},
            })));
            await contactsV2.reload();
          }
          await retractDepProfilesBeforePurge(dep);
          // A legacy phone-paired child is told once the record is gone (never
          // before: see `clearThenPublishLegacyUnpair`). The endpoint is read
          // from the record as stored now, and captured before the delete.
          let unpairTarget: LegacyUnpairTarget | null = null;
          try {
            const stored = encryptionKey ? (await loadFreshDependants(encryptionKey)).find(d => d.id === depPubkey) : undefined;
            unpairTarget = legacyUnpairTarget(stored ?? dep, [preferences.relayUrl ?? DEFAULT_RELAY_URL]);
          } catch { /* best effort */ }
          await clearThenPublishLegacyUnpair(unpairTarget, () => removeDependant(depPubkey));
          navigateBack();
        } : undefined}
        contactsLoading={familyContacts.loading}
      />
    ));
  }

  if (page === 'activate-real-identity' && identity && isPairedChild) {
    // Defence in depth. Every entry point already withholds this route on a
    // paired-child install (the real identity belongs to the guardian, and this
    // device holds none of the material to activate it), but the route itself
    // must refuse too — a stale `page` across a signing-mode change would
    // otherwise land the kid in an activation flow that cannot complete.
    return renderSettingsPage('activate-real-identity', 'Your real identity', (
      <div className="fade-in" role="main">
        <div className="card section">
          <div className="section-title">Your real identity</div>
          <p style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', lineHeight: 1.5, marginBottom: 16 }}>
            This is set up on the phone that looks after your account, not on this one.
          </p>
          <button className="btn btn-ghost" onClick={() => navigateBack()}>Back</button>
        </div>
      </div>
    ));
  }

  // Whose real identity this ceremony activates, and where it returns to,
  // come from the history entry on screen (src/lib/page-params.ts), so back
  // and forward never activate one dependant under another's banner.
  if (page === 'activate-real-identity' && identity && activationRoute?.dependantId && !isPairedChild) {
    const dep = dependants.find(d => d.id === activationRoute.dependantId);
    if (dep) {
      return renderSettingsPage('activate-real-identity', 'Real identity', (
        <ActivateRealIdentity
          target={{ kind: 'dependant', depPubkey: dep.id, dependantName: dep.displayName }}
          backupStep="none"
          recoveryWords={[]}
          onActivate={async (legalName) => {
            const key = encryptionKey || await requestAuth({ purpose: 'mutate-persona', action: 'activate', depName: dep.displayName, personaName: legalName });
            if (!key) throw new Error('Authentication required');
            await activateDependantNaturalPerson(dep.id, legalName, key);
          }}
          onMarkBackedUp={async () => { /* dependants have no separate backup — spec §7.7 */ }}
          onDone={() => navigateReplace(activationRoute.returnTo ?? 'settings')}
          onCancel={() => navigateBack()}
        />
      ));
    }
  }

  // The owner's ceremony. An entry naming a dependant never falls through to it.
  if (page === 'activate-real-identity' && identity && !activationRoute?.dependantId) {
    const backupStep = resolveActivationBackupStep({
      hasMnemonic: !!identity.mnemonic,
      backedUp: identity.backedUp === true,
      liteImported: identity.liteImported === true,
    });
    let words: string[] = [];
    if (backupStep !== 'none' && identity.mnemonic) {
      try {
        words = toRecoveryWords(identity.mnemonic).split(' ');
      } catch {
        words = [];
      }
    }
    return renderSettingsPage('activate-real-identity', 'Your real identity', (
      <ActivateRealIdentity
        target={{ kind: 'owner' }}
        heartwoodFirstUse={realNameCardExpected}
        backupStep={words.length === 0 ? 'none' : backupStep}
        recoveryWords={words}
        onActivate={activateNaturalPerson}
        onMarkBackedUp={handleMarkBackedUp}
        onDone={() => navigateReplace(activationRoute?.returnTo ?? 'home')}
        onCancel={() => navigateBack()}
      />
    ));
  }

  if (page === 'manage-carousel' && identity) {
    return renderSettingsPage('manage-carousel', 'Manage Carousel', (
      <ManageCarousel
        identity={identity}
        dependants={dependants}
        onSetExtraPersonaHidden={setExtraPersonaHidden}
        onReorderExtras={reorderExtraPersonas}
        onReorderDependants={reorderDependants}
      />
    ));
  }

  if ((page === 'settings-professional' || page === 'pro-onboarding') && identity && !npActive) {
    return renderRealIdentityGate(
      'A professional anchor is tied to a verified real name, so the Professional surface needs your real identity.',
      page,
    );
  }

  // Heartwood guard — Pro mode requires local mnemonic (§4.5.10)
  if ((page === 'settings-professional' || page === 'pro-onboarding') && isProModeBlocked) {
    return renderSettingsPage(page, 'Professional mode',
      <div className="p-4 space-y-4">
        <p className="text-base text-zinc-700 dark:text-zinc-300">{isProModeBlocked}</p>
      </div>
    );
  }

  if (page === 'settings-professional' && identity) {
    return (
      <Layout title="Professional role" showBack onBack={() => navigateBack()} {...guardianLayoutProps}>
        <Professional
          anchor={proAnchor}
          isLoading={proAnchorLoading}
          hasPendingSelfCert={hasPendingSelfCert && !!proPersonaPubkey}
          onSetupPro={async () => {
            if (identity && encryptionKey) {
              const pp = await deriveAndStoreProPersona(identity, encryptionKey);
              setProPersonaPubkey(pp.publicKey);
              setProBackend(new LocalSigningBackend(pp.privateKey));
            }
            navigateTo('pro-onboarding');
          }}
          onGoToDashboard={() => navigateReplace('pro-dashboard')}
          onGoToSubRoleDashboard={() => navigateReplace('sub-role-pro-dashboard')}
          onBack={() => navigateBack()}
        />
      </Layout>
    );
  }

  if (page === 'sub-role-pro-dashboard' && proPersonaPubkey) {
    return (
      <Layout title="Professional role" showBack onBack={() => navigateBack()} {...guardianLayoutProps}>
        <SubRoleProDashboard
          claimedFirm={selfCertClaimedFirm}
          claimedFirmKind={selfCertClaimedFirmKind}
          claimedRole={selfCertClaimedRole}
          professionKind={selfCertProfessionKind}
          pendingCredentialCount={pendingSelfCertCredentials.length}
          proPersonaPubkey={proPersonaPubkey}
          isChainConfirmed={isChainConfirmedSubRole}
          onIssueSelfCert={() => navigateTo('self-cert-issue')}
          onAttest={() => navigateTo('pro-attest')}
          onBack={() => navigateBack()}
        />
      </Layout>
    );
  }

  if (page === 'self-cert-issue' && effectiveProBackend && proPersonaPubkey) {
    return (
      <Layout title="Issue credential" showBack onBack={() => navigateBack()} {...guardianLayoutProps}>
        <SelfCertIssue
          professionKind={selfCertProfessionKind}
          prefilledFirm={selfCertClaimedFirm || undefined}
          prefilledFirmKind={selfCertClaimedFirmKind || undefined}
          prefilledRole={selfCertClaimedRole || undefined}
          proBackend={effectiveProBackend}
          proPersonaPubkey={proPersonaPubkey}
          requestAuth={requestAuth}
          onComplete={() => navigateReplace('sub-role-pro-dashboard')}
          onSave={addCredential}
          onBack={() => navigateBack()}
        />
      </Layout>
    );
  }

  // Confirmed-path pro attest (Phase 7, Task 16)
  if (page === 'pro-attest' && effectiveProBackend && proPersonaPubkey) {
    const professionKind =
      confirmedSelfCertClaimedFirmKind === 'URN' ? 'school' :
      confirmedSelfCertClaimedFirmKind === 'CQC-ProviderID' ? 'gp-practice' :
      confirmedSelfCertClaimedFirmKind === 'SRA-FirmNumber' ? 'solicitor-firm' :
      selfCertProfessionKind;
    return (
      <ProAttest
        professionKind={professionKind}
        prefilledFirm={confirmedSelfCertClaimedFirm || undefined}
        prefilledFirmKind={confirmedSelfCertClaimedFirmKind || undefined}
        prefilledRole={confirmedSelfCertClaimedRole || undefined}
        proBackend={effectiveProBackend}
        proPersonaPubkey={proPersonaPubkey}
        requestFreshAuth={requestFreshAuth}
        onComplete={() => navigateReplace('sub-role-pro-dashboard')}
        onSave={addCredential}
        onBack={() => navigateBack()}
      />
    );
  }

  if (page === 'pro-onboarding' && identity && (effectiveProBackend ?? activeBackend)) {
    return (
      <Layout title="Set up Professional role" showBack onBack={() => navigateBack()} {...guardianLayoutProps}>
        <ProOnboarding
          leadPubkeyHex={proPersonaPubkey ?? ''}
          backend={effectiveProBackend ?? activeBackend!}
          proAnchorHook={{ publish: proAnchorPublish }}
          onComplete={() => navigateReplace('pro-dashboard')}
          onBack={() => navigateBack()}
        />
      </Layout>
    );
  }

  if (page === 'pro-dashboard' && proAnchor) {
    return (
      <Layout title="Professional dashboard" showBack onBack={() => navigateBack()} {...guardianLayoutProps}>
        <ProDashboard
          anchor={proAnchor}
          backend={effectiveProBackend ?? activeBackend}
          requestAuth={requestAuth}
          requestFreshAuth={requestFreshAuth}
          onAddStaff={() => navigateTo('lead-add-staff')}
          onManageDelegates={() => navigateTo('lead-manage-delegates')}
          onBack={() => navigateBack()}
          onRoleAnchorRemoved={() => navigateReplace('settings-professional')}
        />
      </Layout>
    );
  }

  // Lead Add Staff page (Phase 7, Task 17)
  // Fix: fetch the current kind-30202 roster from relay before rendering so that
  // buildRosterAppendEvent receives the existing members — otherwise the append
  // would publish a fresh event with only the new pubkey, silently dropping prior staff.
  if (page === 'lead-add-staff' && proAnchor && effectiveProBackend) {
    const anchorContext = {
      registry: proAnchor.registry,
      identifier: proAnchor.identifier,
      professionKind: proAnchor.professionKind,
      entityName: proAnchor.entityName,
      canonicalDomain: proAnchor.canonicalDomain,
      jurisdiction: proAnchor.jurisdiction,
      leadPubkey: proPersonaPubkey ?? proAnchor.pubkey,
    };
    const dTagValue = `${proAnchor.registry}:${proAnchor.identifier}`;
    // Fetch current roster from relay if not yet loaded for this session.
    // null = not yet fetched; [] = fetched (empty); populated array = existing members.
    // This ensures buildRosterAppendEvent receives the full existing roster so the
    // new kind-30202 event preserves all previously-added staff.
    if (leadAddStaffRoster === null && !leadAddStaffRosterLoading && proPersonaPubkey) {
      void (async () => {
        setLeadAddStaffRosterLoading(true);
        try {
          const events = await fetchEvents([{
            kinds: [PRO_ROSTER],
            authors: [proPersonaPubkey],
            '#d': [dTagValue],
            limit: 1,
          }]);
          // Verify the roster was actually signed by the lead — a hostile relay
          // could substitute member/delegate tags, causing the lead to re-publish
          // an attacker-shaped roster under their own sig. Audit-3 catch.
          const raw = events[0] as unknown as { pubkey: string; sig: string; id: string } | undefined;
          const rosterEvent = verifiedAuthoredEvent(raw, proPersonaPubkey);
          if (rosterEvent) {
            const tags = (rosterEvent as unknown as { tags: string[][] }).tags;
            const members: RosterMember[] = tags
              .filter(t => t[0] === 'p' && typeof t[1] === 'string')
              .map(t => ({ pubkey: t[1], role: t[2] ?? '', scope: t[3] }));
            setLeadAddStaffRoster(members);
          } else {
            // No prior roster event — first-time add, empty is correct.
            setLeadAddStaffRoster([]);
          }
        } catch {
          // Relay unavailable — proceed with empty roster (first-time add is safe;
          // subsequent adds may lose prior members but this is better than a crash).
          setLeadAddStaffRoster([]);
        } finally {
          setLeadAddStaffRosterLoading(false);
        }
      })();
    }
    if (leadAddStaffRoster === null || leadAddStaffRosterLoading) {
      return (
        <Layout title="Add staff" showBack onBack={() => navigateBack()} {...guardianLayoutProps}>
          <div style={{ padding: 24, textAlign: 'center' }}>
            <p style={{ color: 'var(--text-secondary)', marginTop: 48 }}>Loading current roster…</p>
          </div>
        </Layout>
      );
    }
    return (
      <Layout title="Add staff" showBack onBack={() => { setLeadAddStaffRoster(null); navigateBack(); }} {...guardianLayoutProps}>
        <LeadAddStaff
          anchorContext={anchorContext}
          currentRosterMembers={leadAddStaffRoster}
          proBackend={effectiveProBackend}
          requestAuth={requestAuth}
          requestFreshAuth={requestFreshAuth}
          onComplete={() => {
            setLeadAddStaffRoster(null);
            navigateReplace('pro-dashboard');
          }}
          onBack={() => {
            setLeadAddStaffRoster(null);
            navigateBack();
          }}
        />
      </Layout>
    );
  }
  // Lead Manage Delegates page (Phase 5 — multi-lead + delegates)
  // Fetch current roster from relay before rendering so that buildRosterUpdate
  // receives the full existing members + delegates — prevents destructive replace.
  if (page === 'lead-manage-delegates' && proAnchor && effectiveProBackend) {
    const anchorContext = {
      registry: proAnchor.registry,
      identifier: proAnchor.identifier,
      professionKind: proAnchor.professionKind,
      entityName: proAnchor.entityName,
      canonicalDomain: proAnchor.canonicalDomain,
      jurisdiction: proAnchor.jurisdiction,
      leadPubkey: proPersonaPubkey ?? proAnchor.pubkey,
    };
    const dTagValue = `${proAnchor.registry}:${proAnchor.identifier}`;
    // Fetch current roster if not yet loaded for this page visit.
    if (manageDelegatesRoster === null && !manageDelegatesLoading && proPersonaPubkey) {
      void (async () => {
        setManageDelegatesLoading(true);
        try {
          const events = await fetchEvents([{
            kinds: [PRO_ROSTER],
            authors: [proPersonaPubkey],
            '#d': [dTagValue],
            limit: 1,
          }]);
          // Verify the roster was actually signed by the lead — audit-3 sibling
          // to the staff-add fetch above.
          const raw = events[0] as unknown as { pubkey: string; sig: string; id: string } | undefined;
          const rosterEvent = verifiedAuthoredEvent(raw, proPersonaPubkey);
          if (rosterEvent) {
            const tags = (rosterEvent as unknown as { tags: string[][] }).tags;
            const members: RosterMember[] = tags
              .filter(t => t[0] === 'p' && typeof t[1] === 'string')
              .map(t => ({ pubkey: t[1], role: t[2] ?? '', scope: t[3] }));
            const delegates: string[] = tags
              .filter(t => t[0] === 'delegate' && typeof t[1] === 'string')
              .map(t => t[1]);
            setManageDelegatesRoster({ members, delegates });
          } else {
            setManageDelegatesRoster({ members: [], delegates: [] });
          }
        } catch {
          setManageDelegatesRoster({ members: [], delegates: [] });
        } finally {
          setManageDelegatesLoading(false);
        }
      })();
    }
    if (manageDelegatesRoster === null || manageDelegatesLoading) {
      return (
        <Layout title="Manage delegates" showBack onBack={() => navigateBack()} {...guardianLayoutProps}>
          <div style={{ padding: 24, textAlign: 'center' }}>
            <p style={{ color: 'var(--text-secondary)', marginTop: 48 }}>Loading current roster…</p>
          </div>
        </Layout>
      );
    }
    return (
      <Layout title="Manage delegates" showBack onBack={() => { setManageDelegatesRoster(null); navigateBack(); }} {...guardianLayoutProps}>
        <LeadManageDelegates
          currentDelegates={manageDelegatesRoster.delegates}
          currentMembers={manageDelegatesRoster.members}
          anchorCtx={anchorContext}
          proBackend={effectiveProBackend}
          onComplete={() => {
            setManageDelegatesRoster(null);
            navigateReplace('pro-dashboard');
          }}
          onBack={() => {
            setManageDelegatesRoster(null);
            navigateBack();
          }}
          requestAuth={requestAuth}
          requestFreshAuth={requestFreshAuth}
        />
      </Layout>
    );
  }

  if (page === 'pro-dashboard' && !proAnchor && !proAnchorLoading) {
    // Anchor gone (revoked or relay miss) — fall back to gateway
    return (
      <Layout title="Professional role" showBack onBack={() => navigateBack()} {...guardianLayoutProps}>
        <Professional
          anchor={null}
          isLoading={false}
          onSetupPro={() => navigateReplace('pro-onboarding')}
          onGoToDashboard={() => {}}
          onBack={() => navigateBack()}
        />
      </Layout>
    );
  }

  // Contact detail (v2). Every record — including one with a matching legacy
  // `contacts`/`ken` row — routes through this one page; `detailSections`
  // decides what renders, and a legacy `ken` match adds a `Key control` row
  // that opens the untouched `KenDetail` page.
  if (page === 'contact-detail' && selectedContactId) {
    const record = contactsV2.effective.find(c => c.contactId === selectedContactId);
    if (!record) { navigateReplace('contacts'); return null; }
    const rights = resolveActorRights(record, {
      actorRole: contactsScope.actorRole,
      actorPubkey: contactsScopeActor,
    }, contactsActiveGuardianPubkeys);
    const recordPubkeys = new Set(record.identities.map(i => i.pubkey.toLowerCase()));
    // The legacy `members`/`kens` stores are the GUARDIAN's (keyed by their primary
    // pubkey): in child mode a matching row would show the guardian's SignetWords
    // and offer to edit the guardian's kens, so nothing matches there.
    const legacyContact = childContactsMode ? undefined : members.find(m => recordPubkeys.has(m.pubkey.toLowerCase()));
    const legacyMatch = {
      hasSharedSecret: !!legacyContact?.sharedSecret,
      hasKenEntry: !childContactsMode && kens.some(k => recordPubkeys.has(k.pubkey.toLowerCase())),
    };
    // Own-picture backup: the pointer comes from the hook's `records` (EffectiveContact carries none).
    const pictureRecord = contactsV2.records.find(r => r.directoryId === record.directoryId && r.contactId === record.contactId);
    const pictureRef = pictureRecord ? backupRefOf(pictureRecord) : undefined;
    const pictureKey = `${record.directoryId}/${record.contactId}`;
    // Child mode is a dependant acting: the reducer refuses `set-picture` from a
    // dependant, so the own-picture controls are not offered (no env, no handlers).
    const pictureBackupEnv = encryptionKey && !childContactsMode
      ? { encryptionKey, pairedChild: isPairedChild, server: contactPictureServer, pref: preferences.contactPictureBackup }
      : null;
    // `contactsV2.setPicture` is bound to the hook's directory: refuse to write if the scope moved on mid-upload
    // (the row stays pending and the next unlock's sweep uploads it).
    const writePicturePointer = async (directoryId: string, contactId: string, p: Parameters<typeof contactsV2.setPicture>[1]) => {
      if (pictureHostRef.current.directoryId !== directoryId) throw new Error('contacts scope changed');
      await pictureHostRef.current.setPicture(contactId, p);
    };
    const enablePictureBackup = async () => {
      if (!pictureBackupEnv) return;
      await turnBackupOn({ env: pictureBackupEnv, directoryId: record.directoryId, contactId: record.contactId, record: pictureRef, setPref: setContactPictureBackup, writePointer: writePicturePointer, clearPointer: pictureRunner.clearPointer });
    };
    return (
      <Layout title={record.displayName} showBack onBack={() => navigateBack()} {...guardianLayoutProps}>
        <ContactDetail
          contact={record}
          encryptionKey={encryptionKey}
          relayUrl={preferences.relayUrl ?? DEFAULT_RELAY_URL}
          // Own pictures are device-local and allowed on every install, paired-child too.
          onSetOwnPicture={pictureBackupEnv ? async (file, crop) => {
            const saved = await saveOwnPicture({ env: pictureBackupEnv, directoryId: record.directoryId, contactId: record.contactId, file, crop, record: pictureRef, writePointer: writePicturePointer, clearPointer: pictureRunner.clearPointer });
            if (saved.askConsent) setPictureAskKey(pictureKey);
            return saved.outcome;
          } : undefined}
          onRemoveOwnPicture={pictureBackupEnv ? async () => {
            await removeOwnPicture({ encryptionKey: pictureBackupEnv.encryptionKey, directoryId: record.directoryId, contactId: record.contactId, record: pictureRef, clearPointer: (cid) => contactsV2.clearPicture(cid) });
            setPictureAskKey(null);
          } : undefined}
          pictureBackup={pictureBackupEnv ? {
            availability: isPairedChild ? 'paired-child' : contactPictureServer === null ? 'uploads-off' : 'possible',
            serverHost: contactPictureServer ? (() => { try { return new URL(contactPictureServer).host; } catch { return contactPictureServer; } })() : '',
            ask: pictureAskKey === pictureKey && preferences.contactPictureBackup === undefined,
            onAnswer: async (backUp) => {
              setPictureAskKey(null);
              if (backUp) await enablePictureBackup(); else await declineBackup(setContactPictureBackup);
            },
            // Never asked: the link opens the ask so its wording is seen first; after "Only on this phone" it just turns on.
            onBackItUp: async () => {
              if (preferences.contactPictureBackup === undefined) { setPictureAskKey(pictureKey); return; }
              await enablePictureBackup();
            },
          } : undefined}
          lists={contactsIdentityLists}
          onReviewAppList={(grantId, accept) => contactsV2.reviewAppList(record.contactId, grantId, accept)}
          onLinkList={(key) => contactsV2.linkList(record.contactId, key)}
          onUnlinkList={async (key) => {
            // Unlinking the last list removes the contact (the reducer's own
            // rule, run ahead), so the user's own picture goes with it, as on Remove.
            const removes = unlinkContactList(record, key, Date.now()).lifecycle === 'removed';
            await contactsV2.unlinkList(record.contactId, key);
            if (removes && encryptionKey) { try { await removeOwnContactPicture(encryptionKey, record.directoryId, record.contactId); } catch { /* best effort */ } }
            navigateReplace('contacts');
          }}
          identity={identity}
          rights={rights}
          sections={detailSections(record, rights, legacyMatch)}
          legacy={legacyMatch}
          legacyContact={legacyContact}
          actorPubkey={contactsScopeActor}
          guardianName={activeDependant && !childContactsMode ? (identity?.naturalPerson.displayName || null) : null}
          wordCount={wordCount}
          onRename={(displayName) => contactsV2.renameContact(record.contactId, displayName)}
          onSetTier={(tier) => contactsV2.setTier(record.contactId, tier)}
          onAddRole={(roles) => contactsV2.setRoles(record.contactId, roles)}
          onRemoveRole={(roles) => contactsV2.setRoles(record.contactId, roles)}
          onAddMethod={async (value) => { await contactsV2.addContactMethod(record.contactId, value); }}
          onMethodSharingChange={(itemId, grantable) => contactsV2.updateContactMethod(record.contactId, { itemId, sharingPolicy: grantable ? 'grantable' : 'private' })}
          onRemoveItem={(itemId) => contactsV2.removeItem(record.contactId, itemId)}
          checkOwnerIdentityPubkey={contactsListIdentity === 'all' ? undefined : contactsWriteIdentity}
          onRecordOrigin={contactsListIdentity === 'all' ? undefined : origin => contactsV2.recordOrigin(record.contactId, origin)}
          onRemoveOrigin={id => contactsV2.removeOrigin(record.contactId, id)}
          onUpdateCheck={contactsListIdentity === 'all' ? undefined : check => contactsV2.updateCheck(record.contactId, check)}
          onRecordCheck={contactsListIdentity === 'all' ? undefined : check => contactsV2.recordCheck(record.contactId, check)}
          onApplyConfirmation={contactsListIdentity === 'all' || isPairedChild ? undefined : steps => applyConfirmSteps(steps, record.contactId, contactsV2)}
          confirmContacts={contactsV2.effective}
          confirmKeyHolderIds={contactsV2.keyHolderIds}
          ownPubkeys={[...new Set([...contactsIdentityLists.map(l => l.ownerIdentityPubkey),
            ...(!childContactsMode && identity?.naturalPerson?.publicKey ? [identity.naturalPerson.publicKey.toLowerCase()] : [])])]}
          onStartExchange={contactsScope.directoryId && !isPairedChild ? () => navigateTo('contact-invites') : undefined}
          onRemoveCheck={id => contactsV2.removeCheck(record.contactId, id)}
          onSetNote={(note) => contactsV2.setNote(record.contactId, note)}
          onBlock={async (reason) => {
            // Block and unblock bump the SAFETY token as well as the ordinary
            // change token: `useContactProjections` publishes a safety change
            // at once, skipping both the jitter and the hash-dedupe. Bumped
            // only after the mutation has actually landed.
            await contactsV2.block(record.contactId, { scope: { kind: 'contact' }, ...(reason ? { reason } : {}) });
            bumpContactsSafety(`block:${record.contactId}`);
          }}
          onUnblock={async () => {
            // M5: only a block this actor actually lifted is a safety change.
            // With nothing to lift, an immediate dedupe-bypassing publish
            // would go out for a directory that did not change.
            const lifted = ownBlocks(record, contactsScopeActor);
            for (const b of lifted) {
              await contactsV2.unblock(record.contactId, b.operationId);
            }
            if (lifted.length > 0) bumpContactsSafety(`unblock:${record.contactId}`);
          }}
          onRemove={async () => {
            await contactsV2.removeContact(record.contactId);
            // The user's own picture for a removed contact goes with it (device-local, best effort).
            if (encryptionKey) { try { await removeOwnContactPicture(encryptionKey, record.directoryId, record.contactId); } catch { /* best effort */ } }
            navigateReplace('contacts');
          }}
          onOpenKenDetail={(pubkey) => { handleSelectKen(pubkey); }}
        />
      </Layout>
    );
  }

  // Add member
  if (page === 'add') {
    return (
      <Layout title="Add Family Member" showBack onBack={() => navigateBack()} {...guardianLayoutProps}>
        <AddMember identity={identity} onAddMember={addMember} onDone={handleAddDone} wordCount={wordCount} onNostrConnect={handleNostrConnect} signingMode={preferences.signingMode} />
      </Layout>
    );
  }

  if (page === 'contact-handshake' && handshakeRoute && encryptionKey) {
    // Child mode with no resolved child idles (directoryId null): never fall back to the owner's invites.
    if (childContactsMode && !contactsScope.directoryId) { navigateReplace('home'); return null; }
    const route = handshakeRoute;
    return <Layout title={HANDSHAKE_COPY.title} showBack onBack={navigateBack} {...guardianLayoutProps}>
      <ContactHandshake key={encryptionKey + route.persona} persona={route.persona}
        info={route.info} choose={route.choose} encryptionKey={encryptionKey}
        version={contactsV2Version} relays={syncRelays.write.filter(url => url.startsWith('wss:'))}
        service={valid => makeInviteService(contactsScope.directoryId ?? 'owner', valid, undefined, scopeActsAsChild)}
        warm={() => { void contactPeerAllowed(contactsScope.directoryId ?? 'owner', encryptionKey, route.persona).catch(() => {}); }}
        buildCard={choice => contactCardFor(route.persona, choice)} pairedChild={isPairedChild}
        onChildInvite={raw => { setPendingContactInvite(raw); setPendingInviteSender(route.persona); }}
        onOpenContact={async contactId => {
          await contactsV2.reload();
          setContactsIdentityChoice(route.persona);
          setSelectedContactId(contactId); navigateTo('contact-detail');
        }}
        relayUrl={preferences.relayUrl ?? DEFAULT_RELAY_URL} directoryId={contactsScope.directoryId ?? 'owner'}
        blurArrival={blurIdentityNames} seamGapMm={preferences.handshakeSeamGapMm} />
    </Layout>;
  }

  // D6: paired-child branch of the contact-invite intake — ask the
  // guardian to connect instead of connecting directly.
  if (page === 'child-contact-ask' && isPairedChild && pendingContactInvite) {
    const invite = parseContactInviteLink(pendingContactInvite, Math.floor(Date.now() / 1000));
    const done = () => { setPendingContactInvite(undefined); navigateReplace('contacts'); };
    return (
      <Layout title="Ask to connect" showBack onBack={done} {...guardianLayoutProps}>
        {invite
          ? <ChildContactAsk invite={invite}
              personaLabel={childAskPersona?.label ?? null}
              guardianName={cachedGuardianName ?? null}
              onAsk={() => askGuardianToConnect(invite)}
              onBack={done} />
          : <p role="alert">This invite is invalid or has expired.</p>}
      </Layout>
    );
  }

  // Scanned invite: choose the sending persona and send the request.
  if (page === 'contact-invite-send' && pendingContactInvite && !isPairedChild) {
    const invite = parseContactInviteLink(pendingContactInvite, Math.floor(Date.now() / 1000));
    const finish = () => { setPendingContactInvite(undefined); setPendingInviteSender(undefined); navigateReplace('home'); };
    const sendPersonas = contactsIdentityLists.map(l => ({ pubkey: l.ownerIdentityPubkey, label: l.label }));
    const ownPubkeys = [...new Set([...sendPersonas.map(p => p.pubkey),
      ...(identity?.naturalPerson?.publicKey ? [identity.naturalPerson.publicKey.toLowerCase()] : [])])];
    return <Layout title="Send a contact request" showBack onBack={finish} {...guardianLayoutProps}>
      {invite
        ? <ContactInviteSend key={pendingContactInvite} invite={invite} personas={sendPersonas}
          defaultPersona={pendingInviteSender && sendPersonas.some(p => p.pubkey === pendingInviteSender) ? pendingInviteSender : contactsWriteIdentity}
          ownPubkeys={ownPubkeys}
          cardInfoFor={persona => contactCardInfoFor(identity, persona, { pairedChild: isPairedChild })}
          onSend={async (persona, choice) => {
            // The card (and so any upload and pointer publish) is built on the
            // Send press, by the service once its pre-checks (policy, pending
            // limit) have passed, so a refused request shares nothing. A photo
            // that cannot be shared rejects, sending nothing.
            setContactsIdentityChoice(persona);
            const sentAt = Math.floor(Date.now() / 1000);
            await ownerInviteService.request(persona, invite, sentAt, undefined, choice ? () => contactCardFor(persona, choice) : undefined);
            await ownerInviteService.flush(sentAt);
          }}
          onDone={finish} onCancel={finish} />
        : <div style={{ padding: 16 }}>
          <p role="alert">This invite is invalid or has expired.</p>
          <button className="btn btn-secondary" onClick={finish}>Back</button>
        </div>}
    </Layout>;
  }

  // Contacts list
  if (page === 'contact-invites' && contactsScope.directoryId && !isPairedChild) {
    return <Layout title="Contact invites" showBack onBack={() => navigateBack()} {...guardianLayoutProps}>
      <ContactInvites service={inviteService} identityPubkey={contactsWriteIdentity}
        identityName={contactsIdentityLists.find(i => i.ownerIdentityPubkey === contactsWriteIdentity)?.label ?? 'this identity'}
        relays={syncRelays.write.filter(url => url.startsWith('wss:'))} version={contactsV2Version}
        initialInvite={pendingContactInvite}
        cards={isPairedChild ? undefined : {
          infoFor: persona => contactCardInfoFor(identity, persona, { pairedChild: isPairedChild }),
          build: contactCardFor,
        }}
        // The guardian's approval is never offered in child mode (live, saved or not yet known).
        guardianApproves={childModeNow !== 'off' && !!activeDependant && childSettingsMap.get(activeDependant.id)?.contactPolicy === 'approved'}
        onApproveContact={childModeNow === 'off' && activeDependant && childSettingsMap.get(activeDependant.id)?.contactPolicy === 'approved' ? async peer => {
          if (!encryptionKey || !identity || isPairedChild) throw new Error('Unlock the guardian identity first.');
          const guardian = identity.naturalPerson.publicKey;
          const dep = (await loadFreshDependants(encryptionKey)).find(dep => dep.id === activeDependant.id && dep.guardianPubkey === guardian);
          if (!dep) throw new Error('This dependant is no longer managed here.');
          if (!await contactPeerAllowed(`dependant:${dep.id}`, encryptionKey, peer)) throw new Error('This contact is blocked.');
          if (inviteSession.current.key !== encryptionKey || inviteSession.current.owner !== guardian) throw new Error('Unlock the guardian identity first.');
          const settings = await approveChildContact(dep.id, guardian, peer);
          setChildSettingsMap(old => new Map(old).set(dep.id, settings));
        } : undefined}
        onBack={() => { setPendingContactInvite(undefined); navigateReplace('contacts'); }}
        onAddContact={async exchange => {
          const own = exchange.role === 'requester' ? exchange.request.from : exchange.request.to;
          if (own !== contactsWriteIdentity) throw new Error('Select the identity used for this exchange.');
          const id = await inviteService.materialiseContact(contactExchangeKey(exchange.request));
          await contactsV2.reload();
          setSelectedContactId(id); navigateTo('contact-detail');
        }} />
    </Layout>;
  }

  if (page === 'contacts' && !encryptionKey) {
    return <>
      <Layout title="Contacts" {...guardianLayoutProps}>
        <p>Unlock to view your contacts.</p>
        <button className="btn btn-primary" onClick={() => { void requestAuth({ purpose: 'access-feature', feature: 'contacts' }); }}>Unlock contacts</button>
      </Layout>
      {authOverlay}
    </>;
  }

  if (page === 'contacts') {
    return (
      <Layout title="Contacts" {...guardianLayoutProps}>
        {isPairedChild && <p role="status" className="field-hint">
          {!pairedContactPolicy ? 'Waiting for your guardian’s current contact policy.'
            : pairedContactPolicy.conflicted ? 'Your guardian needs to resolve a contact policy conflict.'
            : pairedContactPolicy.policy === 'kin-only' ? 'Your guardian allows contacts in your close circle.'
            : pairedContactPolicy.policy === 'approved' ? 'New contacts need your guardian’s approval.'
            : 'Your guardian allows contact requests. Blocked contacts are still excluded.'}
        </p>}
        {!isPairedChild && childModeNow === 'off' && pendingGuardianChildRequests.pendingCount > 0 && <p role="status" className="field-hint">
          {pendingGuardianChildRequests.pendingCount} paired-child contact request{pendingGuardianChildRequests.pendingCount === 1 ? '' : 's'} waiting for review.
        </p>}
        {!isPairedChild && childModeNow === 'off' && <PairedChildRequestReview requests={pendingGuardianChildRequests.pending} stuck={pendingGuardianChildRequests.stuck}
          history={pendingGuardianChildRequests.history}
          keyMaterial={encryptionKey!} now={() => Math.floor(Date.now() / 1000)} current={guardianChildReviewCurrent} mayConnect={guardianChildMayConnect}
          childName={child => dependants.find(dep => dep.id === child)?.displayName ?? 'your child'}
          onExecute={guardianChildExecute} onAbandon={guardianChildAbandon} onReply={guardianChildReply} onCancel={item => guardianChildCancel(item)}
          onChanged={() => { bumpContactsV2(); pendingGuardianChildRequests.reload(); }} />}
        {isPairedChild && <ChildContactDirectory view={pairedContactDirectory}
          lists={contactsIdentityLists} selectedList={contactsListIdentity} onSelectList={setContactsIdentityChoice} />}
        {/* D4: replaces the old single "your guardian replied" line — each
            of the 20 most recent requests shows its own distinct status. */}
        {isPairedChild && childContactHistory.length > 0 && <section aria-label="Your contact requests" className="stack">
          <h2>Your requests</h2>
          <ul style={{ listStyle: 'none', padding: 0 }}>
            {childContactHistory.map(item => <li key={item.requestId} className="row field-hint">
              {item.caption ? sanitizeDisplayName(item.caption, 100) : 'Contact exchange request'} — {CHILD_ASK_HISTORY_LABEL[item.status]}
            </li>)}
          </ul>
        </section>}
        {isPairedChild && <h2>Contacts saved on this device</h2>}
        <ContactsRolodex
          {...(() => {
            // Owner scope only; never a dependant scope or a paired-child install.
            if (!identity || isPairedChild || childDirect || contactsScope.directoryId !== 'owner' || !contactsWriteIdentity) return {};
            const pk = contactsWriteIdentity;
            const slot = pk === identity.naturalPerson.publicKey ? { target: 'natural-person', s: identity.naturalPerson }
              : pk === identity.persona.publicKey ? { target: 'persona', s: identity.persona }
              : pk === identity.professionalPersona?.publicKey ? { target: 'professional-persona', s: identity.professionalPersona }
              : (() => { const x = identity.extraPersonas?.find(e => e.publicKey === pk); return x ? { target: pk, s: x } : undefined; })();
            if (!slot) return {};
            const name = slot.s.displayName || 'this persona';
            const handlers = followsHandlersFor(slot.target, pk, name);
            // Only the loading wait is shown; "open from your own card" never is.
            const pending = followsPendingFor(slot.target);
            const loadingReason = pending && contactsV2.loading ? pending : undefined;
            if (!handlers && !loadingReason) return {};
            return {
              onImportFollows: handlers?.onImportFollows,
              onUnlinkFollows: handlers?.onUnlinkFollows,
              followsPicturesAvailable: handlers?.picturesAvailable,
              followsPersonaName: name,
              followsLast: slot.s.followsImport,
              followsDisabledReason: loadingReason,
            };
          })()}
          initialSearch={contactCardSearch}
          initialFollowsOpen={contactsOpenFollows}
          contacts={contactsListIdentity === 'all' ? contactsV2.effective : contactsV2.effective.filter(c => contactBelongsToList(c, contactsListIdentity))}
          lists={contactsIdentityLists}
          pendingLinks={contactsV2.records.reduce((n, r) => n + (r.appIntroductions?.filter(i => i.status === 'pending').length ?? 0), 0)}
          selectedList={contactsListIdentity}
          onSelectList={setContactsIdentityChoice}
          loading={contactsV2.loading}
          // Explicit, consented downloads only — and never on a paired-child install.
          onRefreshPictures={!isPairedChild && !childContactsMode && encryptionKey
            ? () => refreshContactPictures(encryptionKey, { fetchProfiles: (pubkeys) => fetchKind0Profiles(pubkeys, syncRelays.read) })
            : undefined}
          actorPubkey={contactsScopeActor}
          guardianName={activeDependant && !childContactsMode ? (identity?.naturalPerson.displayName || null) : null}
          subjectName={contactsScope.subjectName}
          relayUrl={preferences.relayUrl ?? DEFAULT_RELAY_URL}
          encryptionKey={encryptionKey}
          onSelectContact={(contactId) => { setSelectedContactId(contactId); navigateTo('contact-detail'); }}
          onNewContact={() => navigateTo('contact-new')}
          onInvites={contactsScope.directoryId && !isPairedChild ? () => navigateTo('contact-invites') : undefined}
          onAddKen={() => navigateTo('ken-add')}
          onManageFamily={contactsScope.canManageFamily ? handleOpenFamilyContacts : undefined}
        />
      </Layout>
    );
  }

  if (page === 'contact-new') {
    return (
      <Layout title="New contact" showBack onBack={() => navigateBack()} {...guardianLayoutProps}>
        <ContactNew
          subjectName={contactsIdentityLists.find(l => l.ownerIdentityPubkey === contactsWriteIdentity)?.label ?? contactsScope.subjectName}
          ownerPubkeyHex={contactsWriteIdentity || undefined}
          ownKeys={contactsIdentityLists.map(l => l.ownerIdentityPubkey)}
          profileRelays={syncRelays.read}
          findExistingContact={(pubkey) => findContactHoldingKey(contactsV2.records, pubkey)}
          onOpenContact={(contactId) => { setSelectedContactId(contactId); navigateReplace('contact-detail'); }}
          onCreate={async (contact, methods, key) => {
            if (!contactsWriteIdentity) throw new Error('Choose an identity for this contact.');
            await saveNewContact(contactsV2, contactsWriteIdentity, contact, methods, key);
          }}
          onDone={() => navigateReplace('contacts')}
        />
      </Layout>
    );
  }

  if (page === 'get-verified' && identity && !activeDependant && !npActive) {
    return renderRealIdentityGate(
      'Getting verified attaches your legal name to this Signet, so it needs your real identity.',
      'get-verified',
    );
  }

  if (page === 'get-verified' && identity && activeDependant && !isDependantNaturalPersonActive(activeDependant)) {
    return renderDependantRealIdentityGate(
      dependantGateReason('get-verified', activeDependant.displayName),
      'get-verified',
      activeDependant.id,
    );
  }

  // Get Verified
  if (page === 'get-verified') {
    return (
      <Layout title="Get Verified" showBack onBack={() => navigateBack()} {...guardianLayoutProps}>
        <GetVerified
          identity={identity}
          onMarkBackedUp={handleMarkBackedUp}
          relayUrl={preferences.relayUrl}
          encryptionKey={encryptionKey}
          // Hide the optional public-relay publish button in dependant
          // (child) context — a child's pubkey → tier mapping must not
          // be placed on a public relay (UK GDPR / AADC).
          allowPublish={!activeDependant}
          // Child mode: `identity` is the guardian's, and so would be its recovery words.
          skipBackup={childModeNow !== 'off'}
          onRegisterSavedInjector={
            (import.meta as any).env?.DEV
              ? (fn: (eventJsons: string[]) => void) => { getVerifiedSavedInjectorRef.current = fn; }
              : undefined
          }
        />
      </Layout>
    );
  }

  if (page === 'my-documents' && identity && !npActive) {
    return renderRealIdentityGate(
      'Your identity documents belong to your real identity, so it needs to be set up first.',
      'my-documents',
    );
  }

  // My Documents
  if (page === 'my-documents') {
    return (
      <Layout title="My Documents" showBack onBack={() => navigateBack()} {...guardianLayoutProps}>
        <MyDocuments documents={documents} onAddDocument={() => {}} onSelectDocument={() => {}} />
      </Layout>
    );
  }

  // Verify Someone
  if (page === 'verify-someone') {
    return (
      <Layout title="Verify Someone" showBack onBack={() => navigateBack()} {...guardianLayoutProps}>
        <VerifySomeone identity={identity} signingMode={preferences.signingMode} />
      </Layout>
    );
  }

  // Shamir Backup
  if (page === 'shamir') {
    return (
      <>
        <Layout title="Shamir Backup" showBack onBack={() => navigateBack()} {...guardianLayoutProps}>
          <ShamirBackup identity={identity} onBack={() => navigateBack()} onRequestFreshAuth={requestFreshAuth} />
        </Layout>
        {/* The fresh-unlock prompt for "Split my backup" renders here; without it the split waits forever. */}
        {authOverlay}{nip55Overlay}
      </>
    );
  }

  if (page === 'identity-bridge' && identity && !npActive) {
    return renderRealIdentityGate(
      'The identity bridge links your real-world identity to this Signet, so it needs your real identity.',
      'identity-bridge',
    );
  }

  // Identity Bridge
  if (page === 'identity-bridge') {
    return (
      <Layout title="Identity Bridge" showBack onBack={() => navigateBack()} {...guardianLayoutProps}>
        <IdentityBridge identity={identity} onBack={() => navigateBack()} />
      </Layout>
    );
  }

  // Web Verify — scan or pick a QR from a website
  if (page === 'web-verify') {
    return (
      <Layout title="Scan QR Code" showBack onBack={() => navigateBack()} {...guardianLayoutProps}>
        <WebVerify
          onContactInvite={!isPairedChild && !activeDependantId ? invite => setPendingContactInvite(JSON.stringify(invite)) : undefined}
          onVerifyRequest={(request) => {
            setPendingVerifyRequest(request);
            navigateReplace('approve-verification');
          }}
          onAuthRequest={(request) => {
            // No carousel-row scan-time context here — the user is on the
            // dedicated WebVerify page. Clear any stale snapshot so the full
            // ApproveAuth page falls through to the policy default.
            setPendingAuthSelection(null);
            setPendingAuthRequest(request);
            navigateReplace('approve-auth');
          }}
          onLoginRequest={(request) => {
            setPendingAuthSelection(null);
            setPendingAuthRequest(request);
            navigateReplace('approve-auth');
          }}
          onNostrConnect={handleNostrConnect}
          onBack={() => navigateBack()}
        />
      </Layout>
    );
  }

  // Approve Verification
  if (page === 'approve-verification' && pendingVerifyRequest) {
    const personaCred = pickCredential(credentials, pendingVerifyRequest, Math.floor(Date.now() / 1000));
    return (
      <>
        <Layout title="Verify Age" showBack onBack={handleDenyVerification} {...guardianLayoutProps}>
          <ApproveVerification
            request={pendingVerifyRequest}
            credential={personaCred}
            onApprove={handleApproveVerification}
            onDeny={handleDenyVerification}
            onNavigateGetVerified={() => { setPendingVerifyRequest(null); navigateReplace('get-verified'); }}
          />
        </Layout>
        {/* See approve-auth: the re-unlock prompt must be mountable after an auto-lock. */}
        {authOverlay}{nip55Overlay}
      </>
    );
  }

  // Relay Auth Acknowledgement — shown after relay-mode approve or deny
  if (page === 'relay-auth-ack' && relayAuthAckState) {
    const clearAck = () => {
      setRelayAuthAckState(null);
      navigateReplace('home');
    };

    if (relayAuthAckState.status === 'failed') {
      return (
        <>
          <Layout title={relayAuthAckState.variant === 'app-permission' ? APP_PERMISSION_COPY.layoutTitle : 'Sign In'} {...guardianLayoutProps}>
            <RelayAuthAck
              variant={relayAuthAckState.variant}
              state="failed"
              relayHost={relayAuthAckState.relayHost}
              requestedRelay={relayAuthAckState.requestedRelay}
              requestedRelays={relayAuthAckState.requestedRelays}
              primaryRelay={relayAuthAckState.primaryRelay}
              failureReason={relayAuthAckState.failureReason}
              siteName={relayAuthAckState.siteName}
              onRetry={async () => { await relayAuthAckState.retry(); }}
              onCancel={clearAck}
            />
          </Layout>
          {authOverlay}{nip55Overlay}
        </>
      );
    }

    return (
      <>
        <Layout title={relayAuthAckState.variant === 'app-permission' ? APP_PERMISSION_COPY.layoutTitle : 'Sign In'} {...guardianLayoutProps}>
          <RelayAuthAck
            variant={relayAuthAckState.variant}
            state={relayAuthAckState.status}
            siteName={relayAuthAckState.siteName}
            postUrl={relayAuthAckState.status === 'approved' ? relayAuthAckState.postUrl : undefined}
            byGuardian={relayAuthAckState.byGuardian}
            onClose={clearAck}
          />
        </Layout>
        {authOverlay}{nip55Overlay}
      </>
    );
  }

  // Child mode for a child who signs in on their own phone: a refusal, never
  // the picker, and no PIN (F12). Blank for the moment before saved child mode
  // is read, so no guardian identity is shown first.
  if (page === 'approve-auth' && pendingAuthRequest && childSignInHold) {
    return (
      <>
        <Layout title={approveAuthTitle(pendingAuthRequest)}>
          {childSignIn && (
            <ChildSignInRefusal key={authRequestKey(pendingAuthRequest)} child={childSignIn.child} onDecline={handleDenyAuth} />
          )}
        </Layout>
        {authOverlay}{nip55Overlay}
      </>
    );
  }

  // Approve Auth (signet-auth-request or signet-login-request)
  if (page === 'approve-auth' && pendingAuthRequest && identity) {
    // Look up any per-origin policy for this request's origin.
    const originPolicyForRequest = (() => {
      try {
        const key = new URL(pendingAuthRequest.origin).origin;
        return originPolicies.find(p => p.origin === key) ?? null;
      } catch {
        return null;
      }
    })();
    // Offer identities with a local unlock path or an available external route.
    // Device-held slots (bunker mode) stay LISTED while the per-persona router
    // is down — it is torn down on lock and only returns once the unlock,
    // reconnect and capabilities probe have run — and are marked waiting
    // instead. Only a signer that has answered "cannot route personas" drops
    // them (a generic bunker is NP-only).
    const { listed: availableGuardianPubkeys, waiting: waitingGuardianPubkeys } = approvalGuardianPubkeys(identity, {
      signingMode: preferences.signingMode,
      unlocked: !!encryptionKey,
      routerReady: !!bunkerRouter && signerStatus === 'connected',
      routerUnsupported: routerProbeState === 'unsupported',
      routeWaitLapsed,
      externalPubkey: npBunkerBackend?.activePublicKeyHex ?? nip07Backend?.activePublicKeyHex,
    });
    const canSwitchGuardianPersona = availableGuardianPubkeys.length > 0;
    // Gate on the ACTING slot's key, not the NP's: a persona-first dependant
    // signs as their persona, so an NP-keyed test would drop them from the
    // picker after a key strip that left the persona signable (and vice versa).
    // A dependant whose key lives on the guardian's Heartwood (bunker mode, no
    // local key) is offered too: the approval signs through the device route.
    // In child mode only the child-mode dependant signs: never the guardian, never a sibling.
    const availableDependants = dependants.filter(d =>
      approvalDependantSignable(d, {
        signingMode: preferences.signingMode,
        routerUnsupported: routerProbeState === 'unsupported',
      })
      && childModeOffer.offersDependant(d.id));
    const approveAuthRequestKey = authRequestKey(pendingAuthRequest);
    // Default selection comes from the row the user was viewing when the
    // request arrived. For QR scans we use the snapshot taken in
    // `handleCarouselQRScanned` so a later rows-rebuild can't drift it.
    // For URL-auth (?auth=1 handler) there is no carousel context and the
    // helper falls back to identity.primaryKeypair inside ApproveAuth.
    const currentRow = carousel.rows[carousel.row];
    const carouselSelection = pendingAuthSelection
      ?? (currentRow ? resolveSigningSelection(currentRow) : null);
    const approveAuthProps = {
      request: pendingAuthRequest,
      hasCredentialForSelection: (selection: AuthSelection | null) => {
        if (pendingAuthRequest.type !== 'signet-login-request') return false;
        const signingPubkey = resolveSelectedPubkey(selection, identity, dependants);
        if (!signingPubkey) return false;
        return !!pickCredentialForSubject(
          credentials,
          pendingAuthRequest,
          signingPubkey,
          Math.floor(Date.now() / 1000),
        );
      },
      identity,
      canSwitchGuardianPersona,
      availableGuardianPubkeys,
      dependants: availableDependants.length > 0 ? availableDependants : undefined,
      defaultSelection: carouselSelection ?? undefined,
      consumerHint,
      requireNpConfirmation,
      preferPersonaForSignIns,
      preferredPersonaPubkey,
      originMemory: originPolicyForRequest,
      // A child's phone cannot add personas (the guardian does), so the picker must not offer the button.
      onAddPersona: isPairedChild ? undefined : async (displayName: string) => {
        const key = encryptionKey || await requestAuth({ purpose: 'mutate-persona', action: 'create', personaName: displayName });
        if (!key) throw new Error('Authentication required');
        return addPersona(displayName, key, { deviceDerive: extraPersonaDeviceDeriveTracked });
      },
      addPersonaHeartwoodHold: heartwoodHoldCount > 0,
      onApprove: handleApproveAuthGuarded,
      // Straight to my Heartwood: offered, and pre-selected, where the owner's own identity is held by a
      // Heartwood this phone manages. The combined online-play sign-in keeps its own answer.
      canSignOnHeartwood: (pk: string, keypairType: string) => signInLinkOfferedFor(pk, 'guardian', keypairType, false, pendingAuthRequest),
      heartwoodUnavailable: (pk: string, keypairType: string) => signInLinkUnavailableFor(pk, 'guardian', keypairType, false, pendingAuthRequest),
      heartwoodByDefault: signInLinkDefault,
      // Over the phone's own pairing the hold comes when Approve is tapped, not at the site's first signature.
      heartwoodHoldOnApprove: (pk: string) => signInLinkRouteFor(pk).kind === 'device',
      // Shown at once while the device waits for the hold, in place of the generic hint.
      heartwoodHoldHost: signInLinkHoldHost,
      bunkerServerOn: bunkerServerEnabled,
      onDeny: handleDenyAuth,
      initialError: pickerInitialError ?? undefined,
      realNameNeedsHeartwood: realNameCardExpected,
      isPairedChild,
      childDirect,
      childModeOnly: !childModeOffer.guardian,
      // A paired-child install cannot activate the owner's real identity, nor can child mode.
      onActivateRealIdentity: preferences.signingMode === 'paired-child' || signInChildMode ? undefined
        : () => navigateTo('activate-real-identity', { returnTo: 'approve-auth' }),
    };

    return (
      <>
        <Layout title={approveAuthTitle(pendingAuthRequest)} showBack onBack={handleDenyAuth}>
          {childModeNow !== 'off' ? null : signerBanner}
          {/* Keyed by request: a new sign-in arriving while this page is up
              must get a fresh screen, never inherit the last one's
              "Signing…" state or error. */}
          <ApproveAuth
            key={approveAuthRequestKey}
            appPermission={signInAppPermissionsRef.current.get(pendingAuthRequest)}
            appPermissionName={urlAuthSiteName || pendingAuthRequest.origin}
            {...approveAuthProps}
            heartwoodSigner={preferences.signingMode === 'bunker'}
            externallyApproving={authApprovalInFlightKey === approveAuthRequestKey}
            userChoice={authPickerChoice?.key === approveAuthRequestKey ? { selection: authPickerChoice.selection } : undefined}
            onUserChoice={(selection) => setAuthPickerChoice({ key: approveAuthRequestKey, selection })}
            signChoice={authSignChoice?.key === approveAuthRequestKey ? authSignChoice.choice : null}
            onSignChoice={(choice) => setAuthSignChoice({ key: approveAuthRequestKey, choice })}
            waitingGuardianPubkeys={waitingGuardianPubkeys}
          />
        </Layout>
        {/* authOverlay must render here too — when the app auto-locks while this
            screen is open, the re-unlock prompt (requestAuth → showAuthPrompt)
            has to mount somewhere, or the lock strands the user (the internal issue tracker). */}
        {authOverlay}{nip55Overlay}
      </>
    );
  }

  // Approve an app's permission request (`?action=app-permission`)
  if (page === 'approve-app-permission' && pendingAppPermissionRequest && identity && appPermissionRoute) {
    const req = pendingAppPermissionRequest;
    const now = Date.now();
    const selfApproval = appPermissionRoute.mode === 'child-direct' && decideChildRequest({
      rules: childDeviceLink.rules, persona: req.template.pubkey, template: { ...req.template, created_at: Math.floor(now / 1000) },
      appId: 'mysignet', siteOrigin: req.origin, nowMs: now, rateState: { count: 0, windowStart: now },
      appPermission: req, appPermissionApproved: true,
    }).verdict === 'sign';
    return (
      <>
        <Layout title={APP_PERMISSION_COPY.layoutTitle} showBack onBack={handleCancelAppPermission} {...guardianLayoutProps}>
          {appPermissionNoticeBanner}
          <ApproveAppPermission
            key={appPermissionRequestKey(pendingAppPermissionRequest)}
            request={pendingAppPermissionRequest}
            route={appPermissionRoute}
            personaName={appPermissionPersonaName}
            selfApproval={selfApproval}
            onApprove={handleApproveAppPermission}
            onCancel={handleCancelAppPermission}
            confirmRealIdentity={appPermissionNeedsRealIdentityConfirm(appPermissionRoute, identity, requireNpConfirmation)}
          />
        </Layout>
        {/* See approve-auth: the re-unlock prompt must be mountable after an auto-lock. */}
        {authOverlay}{nip55Overlay}
      </>
    );
  }

  // Approve third-party Add Dependant
  if (page === 'approve-add-dependant' && pendingAddDependantRequest && identity && addDependantRequestAllowed(preferences.signingMode)) {
    const props = {
      request: pendingAddDependantRequest,
      canAutoPair: bunkerServerEnabled,
      onApprove: handleApproveAddDependant,
      onCancel: handleDenyAddDependant,
      showRoleConfirm: !preferences.dependantRoleConfirmedAt,
    };
    return (
      <>
        <Layout title="Add Dependant" showBack onBack={handleDenyAddDependant} {...guardianLayoutProps}>
          <ApproveAddDependant {...props} />
        </Layout>
        {/* See approve-auth: the re-unlock prompt must be mountable after an auto-lock. */}
        {authOverlay}{nip55Overlay}
      </>
    );
  }

  // A connect in child mode for a child who signs in on their own phone: the
  // same refusal as a sign-in, declined through the connect Deny, no PIN, and
  // child mode stays on. Blank before saved child mode is read.
  if (page === 'approve-connect' && pendingConnectRequest && childSignInHold) {
    return (
      <>
        <Layout title="Connect">
          {childSignIn && (
            <ChildSignInRefusal key={requestObjectKey(pendingConnectRequest)} child={childSignIn.child} onDecline={handleConnectDone} />
          )}
        </Layout>
        {authOverlay}{nip55Overlay}
      </>
    );
  }

  // Approve Connect (NIP-46)
  if (page === 'approve-connect' && pendingConnectRequest && identity) {
    // Same listing as the sign-in picker: device-held slots stay listed (and
    // waiting) while the per-persona router is down after a lock.
    const { listed: availableGuardianPubkeys, waiting: waitingGuardianPubkeys } = approvalGuardianPubkeys(identity, {
      signingMode: preferences.signingMode,
      unlocked: !!encryptionKey,
      routerReady: !!bunkerRouter && signerStatus === 'connected',
      routerUnsupported: routerProbeState === 'unsupported',
      routeWaitLapsed,
      externalPubkey: npBunkerBackend?.activePublicKeyHex ?? nip07Backend?.activePublicKeyHex,
    });
    const connectRequestKey = requestObjectKey(pendingConnectRequest);
    const canSwitchGuardianPersona = availableGuardianPubkeys.length > 0;
    // Gate on the ACTING slot's key, not the NP's: a persona-first dependant
    // signs as their persona, so an NP-keyed test would drop them from the
    // picker after a key strip that left the persona signable (and vice versa).
    // In child mode only the child-mode dependant connects: never the guardian, never a sibling.
    // Stays local-key-only: a connect for a device-held dependant would need this
    // phone's NIP-46 server to sign as them; chaining that to the Heartwood is deferred.
    const availableDependants = dependants.filter(d =>
      !d.encrypted && isValidHexKey(resolveDependantCardSlot(d).slot.privateKey)
      && childModeOffer.offersDependant(d.id));
    return (
      <>
      <Layout title="Connect" showBack onBack={handleConnectDone}>
        {childModeNow !== 'off' ? null : signerBanner}
        <ApproveConnect
          key={connectRequestKey}
          request={pendingConnectRequest}
          outcome={connectOutcome?.key === connectRequestKey ? connectOutcome : undefined}
          signChoice={connectSignChoice?.key === connectRequestKey ? connectSignChoice.mode : undefined}
          onSignChoice={(mode) => setConnectSignChoice({ key: connectRequestKey, mode })}
          heartwoodLinkPending={preferences.signingMode === 'bunker' && !activeDependant && handoffClients.length === 0 && heartwoodOperator.loading}
          identity={identity}
          canSwitchGuardianPersona={canSwitchGuardianPersona}
          availableGuardianPubkeys={availableGuardianPubkeys}
          dependants={availableDependants.length > 0 ? availableDependants : undefined}
          defaultSelection={pendingConnectSelection ?? undefined}
          requireNpConfirmation={requireNpConfirmation}
          preferPersonaForSignIns={preferPersonaForSignIns}
          preferredPersonaPubkey={preferredPersonaPubkey}
          onApprove={handleApproveConnect}
          heartwoodSigner={preferences.signingMode === 'bunker'}
          onDeny={handleConnectDone}
          userChoice={connectPickerChoice?.key === connectRequestKey ? { selection: connectPickerChoice.selection } : undefined}
          onUserChoice={(selection) => setConnectPickerChoice({ key: connectRequestKey, selection })}
          waitingGuardianPubkeys={waitingGuardianPubkeys}
          canHandOffToHeartwood={preferences.signingMode === 'bunker' && handoffClients.length > 0 && !activeDependant
            ? (pk) => !isImportedGuardianPersona(identity, pk)
            : undefined}
          heartwoodNeedsUpdate={preferences.signingMode === 'bunker' && handoffClients.length === 0 && !activeDependant && bunkerRouter !== null
            ? (pk) => !isImportedGuardianPersona(identity, pk)
            : undefined}
          childModeOnly={!childModeOffer.guardian}
        />
      </Layout>
      {authOverlay}{nip55Overlay}
      {bunkerApprovalOverlay}
      {handoffPickerOverlay}
      </>
    );
  }

  // Approve Companion Grant (companion data rail pairing — see
  // companion-data-rail-plan Task 10). `pendingPairingRequest` is set by the
  // scan (handleCarouselQRScanned), the ?pair=1 web-carrier URL, and the
  // native signet-grant:// scheme (appUrlOpen) — see Task 12.
  if (page === 'approve-companion-grant' && pendingPairingRequest && identity) {
    const bunkerMode = !identity.mnemonic;
    const personas = companionGrantPersonas(identity);
    return (
      <>
        <Layout title="Connect companion app" showBack onBack={handleDenyCompanionGrant}>
          <ApproveCompanionGrant
            request={pendingPairingRequest}
            personas={personas}
            bunkerMode={bunkerMode}
            onApprove={handleApproveCompanionGrant}
            onDeny={handleDenyCompanionGrant}
          />
        </Layout>
        {/* See approve-auth: the re-unlock prompt must be mountable after an auto-lock. */}
        {authOverlay}{nip55Overlay}
      </>
    );
  }

  // Approve a contacts v2 grant (Phase E). `pendingContactsGrantV2` is only
  // ever set from the SDK parser — the QR route and the `?pair=1` carrier —
  // and never on a paired-child install (R-8).
  // Locked (a cancelled PIN prompt, or an arrival the prompt has not reached
  // yet): Approve would only throw "not ready", so offer Unlock instead.
  if (page === 'contacts-grant-approve' && pendingContactsGrantV2 && identity && !encryptionKey && !isPairedChild) {
    return (
      <>
        <Layout title={CONTACTS_GRANT_APPROVE_TITLE} showBack onBack={handleDenyContactsGrantV2}>
          <p>{CONTACTS_GRANT_APPROVE_LOCKED_COPY}</p>
          <button className="btn btn-primary" onClick={() => { void requestAuth({ purpose: 'review-request', request: 'contact-access' }); }}>{CONTACTS_GRANT_CODE_UNLOCK_LABEL}</button>
        </Layout>
        {authOverlay}{nip55Overlay}
      </>
    );
  }
  if (page === 'contacts-grant-approve' && pendingContactsGrantV2 && identity && !isPairedChild) {
    return (
      <>
        <Layout title={CONTACTS_GRANT_APPROVE_TITLE} showBack onBack={handleDenyContactsGrantV2}>
          <ContactsGrantApprove
            request={pendingContactsGrantV2}
            directories={contactsGrantDirectoryOptions}
            replacesOptionKeys={contactsGrantReplacesDirectoryIds}
            onApprove={handleApproveContactsGrantV2}
            onDeny={handleDenyContactsGrantV2}
          />
        </Layout>
        {/* See approve-auth: the re-unlock prompt must be mountable after an auto-lock. */}
        {authOverlay}{nip55Overlay}
      </>
    );
  }

  // Pairing verification-code check (SDK B1/F1). Set only by
  // `handleApproveContactsGrantV2` once the ack has landed — never on a
  // paired-child install (R-8), matching the approve screen above.
  // Back/leave is wired the same as "Keep it": the grant stands, nothing is
  // revoked silently.
  // Finding 2: the page itself needs an unlocked app (the disconnect action
  // does), so while locked it shows an Unlock step instead — `PAGE_AUTH_CONTEXTS`
  // prompts on arrival, and a cancelled prompt stays here rather than
  // falling through to Home, where the exit effect would clear the check on
  // the next unlock. `page` is untouched by locking, and the mismatch count
  // survives regardless (finding 1).
  if (page === 'contacts-grant-code' && contactsGrantCodeCheck && identity && !encryptionKey && !isPairedChild) {
    return (
      <>
        <Layout title={CONTACTS_GRANT_CODE_TITLE} showBack onBack={handleContactsGrantCodeDone}>
          <p>{CONTACTS_GRANT_CODE_LOCKED_COPY}</p>
          <button className="btn btn-primary" onClick={() => { void requestAuth({ purpose: 'access-feature', feature: 'contact-code' }); }}>{CONTACTS_GRANT_CODE_UNLOCK_LABEL}</button>
        </Layout>
        {authOverlay}{nip55Overlay}
      </>
    );
  }
  if (page === 'contacts-grant-code' && contactsGrantCodeCheck && identity && encryptionKey && !isPairedChild) {
    return (
      <>
        <Layout title={CONTACTS_GRANT_CODE_TITLE} showBack onBack={handleContactsGrantCodeDone}>
          <ContactsGrantCode
            check={contactsGrantCodeCheck}
            onMismatch={handleContactsGrantCodeMismatch}
            onMatch={handleContactsGrantCodeMatch}
            onRevoke={revokeContactsGrantForCodeCheck}
            onDone={handleContactsGrantCodeDone}
          />
        </Layout>
        {authOverlay}{nip55Overlay}
      </>
    );
  }

  // Credential Detail
  if (page === 'credential-detail' && selectedCredential) {
    return (
      <Layout title="Credential" showBack onBack={() => { setSelectedCredential(null); navigateBack(); }} {...guardianLayoutProps}>
        <CredentialDetail credential={selectedCredential} userPubkey={activePubkey} tier={ownBadge?.tier ?? null} onBack={() => { setSelectedCredential(null); navigateBack(); }} />
      </Layout>
    );
  }

  // Vouch Someone
  if (page === 'vouch-someone' && activeBackend) {
    return (
      <Layout title="Vouch for Someone" showBack onBack={() => navigateBack()} {...guardianLayoutProps}>
        <VouchSomeone activeBackend={activeBackend} onBack={() => navigateBack()} />
      </Layout>
    );
  }

  if (page === 'add-dependant') {
    return (
      <>
      <Layout title="Add Dependant" showBack onBack={() => navigateBack()} {...guardianLayoutProps}>
        <AddDependant
          onCreateDependant={async (name, dob) => {
            const dep = await addDependant(name, dob, { deviceDerive: dependantDeviceDerive });
            void noteDependantAdded({ clearSnooze: identity?.backedUp !== true });
            return dep.id;
          }}
          onSwitchToDependant={(depId) => { chooseDependantScope(depId); navigateReplace('home'); }}
          onPairDevice={(depId) => {
            // The pair page takes this entry's place, so leaving it (Done, back, hardware
            // back) returns to wherever Add Dependant was opened from, never a blank form.
            // From home that is the carousel, left on the new dependant's card.
            const row = identity ? findRowForDependant(identity, dependants, depId, botInventory, childCarouselAllowed) : null;
            if (row !== null) carousel.commitPosition(row, 0);
            borrowActiveDependantId(depId);
            navigateReplace('pair-dependant-device');
          }}
          onTurnOnBunker={() => { setPendingSecurityFocus('bunker'); navigateTo('settings-signing'); }}
          bunkerServerEnabled={bunkerServerEnabled}
          pairsDirect={(depId) => { const d = dependants.find(x => x.id === depId); return !!identity && !!d && usesChildDirectPairing(d, preferences.signingMode); }}
          onBack={() => navigateBack()}
          showRoleConfirm={!preferences.dependantRoleConfirmedAt}
          heartwoodDeriveCards={addChildRaisesCards({ deviceDerive: !!dependantDeviceDerive && !!bunkerRouter, ownSlotMethods: heartwoodOwner.ownSlotMethods })}
          heartwoodFullAccess={heartwoodOwner.status?.owner === true}
          recoveryWords={addDependantRecoveryWords}
          onMarkBackedUp={markBackedUp}
        />
      </Layout>
      {authOverlay}{nip55Overlay}
          {handoffPickerOverlay}
      </>
    );
  }

  if (page === 'family-contacts') {
    if (!contactsScope.canManageFamily || !familyContactsUnlocked) { navigateReplace('family-list'); return null; }
    return (
      // M2: no guardianLayoutProps — like family-list, this is an owner-scope
      // cross-family surface (canManageFamily implies no activeDependant), so
      // spreading it would risk a stale "Viewing as {dep}" banner.
      <Layout title={FAMILY_CONTACTS_PAGE_TITLE} showBack onBack={() => { setFamilyContactsUnlocked(false); navigateBack(); }}>
        <FamilyContacts
          identityListsByDirectory={Object.fromEntries(familyDirectoryRefs.map(ref => [ref.directoryId,
            contactIdentityLists(identity, ref.isOwner ? null : dependants.find(dep => directoryIdForDependant(dep) === ref.directoryId) ?? null),
          ]))}
          rows={familyManagerRows}
          directories={familyContacts.directories}
          actorPubkey={contactsActorPubkey}
          guardianPubkey={contactsActorPubkey}
          guardianName={identity?.naturalPerson.displayName || null}
          loading={familyContacts.loading}
          error={familyContacts.error}
          onApply={async (reqs) => {
            await familyContacts.applyOps(reqs);
            await contactsV2.reload();
            // B/I5: the family manager is precisely where a guardian blocks
            // someone in a CHILD's directory, which is the case the immediate
            // publish path exists for (spec §7.9) — but only `ContactDetail`
            // was bumping the safety token, so a block applied here waited out
            // the 6–91 s jitter and could be absorbed by the hash dedupe.
            if (reqs.some((r) => r.action === 'block' || r.action === 'unblock')) {
              bumpContactsSafety(`family-block:${Date.now()}`);
            }
          }}
          onBack={() => { setFamilyContactsUnlocked(false); navigateBack(); }}
        />
      </Layout>
    );
  }

  if (page === 'family-list') {
    // family-list is an owner-scope list of ALL dependants — don't spread
    // guardianLayoutProps because it would render the "Viewing as {dep}"
    // banner when activeDependant is non-null (e.g. user back-navigates
    // here from a dep's settings page). The page itself is unrelated to
    // any one dep; banner scope would be misleading.
    return (
      <>
      <Layout title="Family" showBack onBack={() => navigateBack()}>
        <FamilyList
          dependants={dependants}
          independenceArchives={independenceArchives}
          onSelect={(depId) => openDependantPage('settings', depId)}
          onAddDependant={() => navigateTo('add-dependant')}
          onAddKen={() => navigateTo('ken-add')}
          onManageContacts={contactsScope.canManageFamily ? handleOpenFamilyContacts : undefined}
          backupPending={!!identity?.mnemonic && identity?.backedUp !== true && preferences.signingMode !== 'paired-child'}
          onBackup={() => navigateTo('settings-security')}
        />
      </Layout>
      {authOverlay}{nip55Overlay}
          {handoffPickerOverlay}
      </>
    );
  }

  if (page === 'ken-add' && identity) {
    // ownerPubkey for ken-add follows the primary keypair — same key that
    // useKens and the Rolodex use, so persona-primary users' kens show up.
    const kenOwner = contactsWriteIdentity || getActivePubkey(identity);
    return (
      <>
      <Layout title="Add a Contact" showBack onBack={() => navigateBack()} {...guardianLayoutProps}>
        <KenAdd
          ownerPubkeyHex={kenOwner}
          onAddKen={async (entry) => {
            await contactsV2.recogniseContact(entry.pubkey, entry.displayName || 'Unnamed', contactsWriteIdentity,
              entry.provenance.locator === 'qr' ? 'qr' : entry.provenance.source === 'nip05' ? 'nip05' : 'npub');
          }}
          onDone={() => navigateBack()}
          onBack={() => navigateBack()}
          relayUrl={preferences.relayUrl ?? DEFAULT_RELAY_URL}
          encryptionKey={encryptionKey}
          onSaveContactAvatar={async (pubkey, shareKey) => {
            if (!encryptionKey) return;
            await saveContactAvatar({ pubkey, shareKey, addedAt: Math.floor(Date.now() / 1000) }, encryptionKey);
          }}
        />
      </Layout>
      {authOverlay}{nip55Overlay}
      {handoffPickerOverlay}
      </>
    );
  }

  if (page === 'ken-detail' && identity && selectedKenPubkey) {
    // Lowercase both sides — `legacy.hasKenEntry` (contacts-v2-detail.ts, via
    // the contact-detail branch above) lowercases before comparing, so a
    // mixed-case legacy `ken` row must resolve here the same way or the
    // "Key control" row it offered would bounce back to `family-list`.
    const selectedKenPubkeyLower = selectedKenPubkey.toLowerCase();
    const kenEntry = kens.find(k => k.pubkey.toLowerCase() === selectedKenPubkeyLower);
    if (!kenEntry) { navigateReplace('family-list'); return null; }
    return (
      <>
      <Layout title={kenEntry.displayName ?? 'Ken detail'} showBack onBack={() => navigateBack()} {...guardianLayoutProps}>
        <KenDetail
          entry={kenEntry}
          onAddKen={addKenEntry}
          onRemoveKen={removeKenEntry}
          onBack={() => navigateBack()}
          relayUrl={preferences.relayUrl ?? DEFAULT_RELAY_URL}
          encryptionKey={encryptionKey}
        />
      </Layout>
      {authOverlay}{nip55Overlay}
      {handoffPickerOverlay}
      </>
    );
  }

  if (page === 'import-dependant') {
    return (
      <>
      <Layout title="Import Identity" showBack onBack={() => navigateBack()} {...guardianLayoutProps}>
        <ImportDependant
          onImportDependant={async ({ displayName, dateOfBirth, publicKey, mnemonic }) => {
            const dep = await importDependant(publicKey, displayName, dateOfBirth, mnemonic);
            // Borrowed: "Stay as me" just backs out, and must not leave the
            // guardian scoped to the new dependant. "Switch to" keeps it.
            borrowActiveDependantId(dep.id);
          }}
          onSwitchToDependant={() => { keepActiveDependantId(); navigateReplace('home'); }}
          onBack={() => navigateBack()}
        />
      </Layout>
      {authOverlay}{nip55Overlay}
          {handoffPickerOverlay}
      </>
    );
  }

  // Transition Ceremony — independence ceremony for a dependant
  if (page === 'transition-ceremony' && ceremonyDependant) {
    const dep = ceremonyDependant;
    const guardian = identity?.naturalPerson.publicKey;
    const current = (key: string) => () => encryptionKeyRef.current === key
      && identityRef.current?.naturalPerson.publicKey === guardian && pageRef.current === 'transition-ceremony'
      && ceremonyDependantRef.current?.id === dep.id;
    const syncSource = async (key: string) => {
      if (!guardian || !identity || !current(key)()) throw new Error('Unlock to transfer this identity');
      const fresh = await loadIdentityDecrypted(identity.id, key);
      if (!fresh || !current(key)()) throw new Error('Identity locked');
      const jobs = await privateVaultJobs({ identity: fresh, encryptionKey: key,
        deviceHeldKeys: preferences.signingMode === 'bunker', bunker: bunkerBackend,
        // A closure merged from another device's handover ends that dependant here too.
        onDependantClosed: endDependantScope, isCurrent: current(key) });
      const match = /^dependant-(0|[1-9][0-9]*)$/.exec(dep.derivationPath);
      const job = match && jobs.find(j => typeof j.adapter.dataset === 'object' && j.adapter.dataset.dependant === Number(match[1]));
      if (!job) throw new Error('This identity has no recovery-backed contacts vault. Its handover is unavailable.');
      const synced = await syncPrivateVaultDataset({ ...job, ownerPubkey: guardian, encryptionKey: key,
        relays: syncRelays, isCurrent: current(key), now: Math.floor(Date.now() / 1000),
        allowInitialPublish: contactsImport.status === 'done' && [contactsRemoteState, contactsV2RemoteState,
          contactsGrantsRemoteState, dependantsRemoteState].every(state => state === 'present' || state === 'never-seen') });
      if (synced.state !== 'verified') throw new Error('The family contacts backup could not be synchronised. Retry when connected.');
      return readIndependenceSource(guardian, dep.id, key);
    };
    return (
      <Layout title="Independence Ceremony" showBack onBack={() => navigateBack()} {...guardianLayoutProps}>
        {authOverlay}{nip55Overlay}{bunkerApprovalOverlay}
        <TransitionCeremony
          dependant={dep}
          transferProblem={independenceTransferProblem(dep)}
          recoveryRelays={syncRelays.write}
          onCreateIndependentWords={async () => {
            const key = await requestFreshAuth({ purpose: 'transfer-independence', depName: dep.displayName, phase: 'prepare' });
            if (!key) throw new Error('Recovery words preparation cancelled');
            return independenceDraftWords(dep.id, key, current(key));
          }}
          onLoadTransferContacts={async () => {
            const key = encryptionKeyRef.current;
            if (!key) throw new Error('Unlock to review contacts');
            const source = await syncSource(key);
            return { contacts: [...applyIndependenceOperations(source.operations).values()],
              revision: independenceSourceRevision(source.dependant, source.operations) };
          }}
          onTransfer={async opts => {
            if (!opts.removeGuardian || !opts.rotateKeys || !opts.newMnemonic || !opts.guardianCopy || !opts.review || !guardian) throw new Error('Incomplete handover');
            const key = await requestFreshAuth({ purpose: 'transfer-independence', depName: dep.displayName, phase: 'complete' });
            if (!key) throw new Error('Handover cancelled');
            const finishClosure = async () => {
              const owner = identityRef.current;
              if (!owner || !current(key)()) throw new Error('Unlock to finish handover');
              const fresh = await loadIdentityDecrypted(owner.id, key);
              if (!fresh) throw new Error('Identity unavailable');
              const jobs = await privateVaultJobs({ identity: fresh, encryptionKey: key,
                deviceHeldKeys: preferences.signingMode === 'bunker', bunker: bunkerBackend,
                // A closure merged from another device's handover ends that dependant here too.
                onDependantClosed: endDependantScope, isCurrent: current(key) });
              const profiles = jobs.find(j => j.adapter.dataset === 'profiles');
              if (!profiles) throw new Error('Family backup unavailable');
              const synced = await syncPrivateVaultDataset({ ...profiles, ownerPubkey: guardian, encryptionKey: key,
                relays: syncRelays, isCurrent: current(key), now: Math.floor(Date.now() / 1000) });
              if (synced.state !== 'verified') throw new Error('Their new backup is verified and this device has stopped managing their old identity. The family handover backup is still pending. Unlock and retry to finish syncing it.');
              // The handed-over child's own install still points at the avatars
              // this phone uploaded for it: keep every blob.
              await removeDependant(dep.id, { keepBlobs: true });
              bumpContactsV2();
            };
            // A crash/offline failure after local cutover resumes the durable
            // family closure; it never needs the deleted old identity again.
            if ((await listIndependenceArchives(guardian, key)).some(c => c.dependantId === dep.id)) {
              await finishClosure(); return;
            }
            const source = await syncSource(key);
            if (independenceSourceRevision(source.dependant, source.operations) !== opts.reviewRevision) throw new Error('Family data changed. Go back and reload the contacts to review them again.');
            const draft = await independenceDraftWords(dep.id, key, current(key));
            if (draft !== opts.newMnemonic) throw new Error('Recovery words changed. Go back and confirm the saved words.');
            const plan = buildIndependenceTransfer({ dependant: source.dependant, operations: source.operations,
              mnemonic: draft, review: opts.review, deviceId: newIndependenceDeviceId(), now: Date.now() });
            await publishIndependenceMirror({ ...plan, encryptionKey: key, relays: syncRelays.write,
              now: Math.floor(Date.now() / 1000), isCurrent: current(key) });
            // Tell granted apps to stop using the old directory. New grants
            // are deliberately not carried into the independent backup.
            await Promise.allSettled(await tombstoneGrantsFor(g => g.directoryId === directoryIdForDependant(dep), true));
            const beforeCutover = await readIndependenceSource(guardian, dep.id, key);
            if (independenceSourceRevision(beforeCutover.dependant, beforeCutover.operations) !== opts.reviewRevision) throw new Error('Family data changed. Go back and review the contacts again.');
            await closeIndependenceSource({ key, expectedFingerprint: beforeCutover.fingerprint, isCurrent: current(key), closure: {
              directoryId: directoryIdForDependant(dep), guardianPubkey: guardian, dependantId: dep.id,
              derivationPath: dep.derivationPath, displayName: dep.displayName, completedAt: Date.now(), choice: opts.guardianCopy,
              slotPubkeys: [...new Set([source.dependant.id, source.dependant.naturalPerson.publicKey, source.dependant.persona.publicKey,
                ...(source.dependant.extraPersonas ?? []).map(p => p.publicKey)].filter(Boolean))] } });
            // The durable closure already removed identity and contact grants.
            // That removed the dependant record, so end it as a scope now: the
            // sweep below can fail and be resumed later.
            endDependantScope(dep.id);
            // Sweep the existing signing/approval state before returning.
            await finishClosure();
          }}
          contactsGate={resolveIndependenceGate({
            dependantName: activeDependant?.displayName ?? 'them',
            contacts: dep
              ? (familyContacts.directories.find(d => d.directoryId === directoryIdForDependant(dep))?.contacts ?? [])
              : [],
          })}
          contactsLoading={familyContacts.loading}
          onResolveGate={async () => {
            // Fresh re-check at the moment of confirm — the ceremony is a
            // one-way door, so `contactsGate` above (a render-time memo,
            // possibly stale right after page entry) is not enough on its
            // own. `reload()` returns the freshly-loaded directories
            // synchronously rather than the one-render-behind `directories`
            // memo — same pattern as `onRemoveDependant` below.
            //
            // Fail closed: a reload that could not read the log, or one
            // that came back without THIS dependant's directory at all
            // (every ref this hook is given resolves to an entry, so
            // absence means something is wrong, not "nothing there"), must
            // never read as "nothing to strand" — block the ceremony
            // instead of silently allowing it.
            const reloadResult = await familyContacts.reload();
            const directory = reloadResult.ok
              ? reloadResult.directories.find(d => d.directoryId === directoryIdForDependant(dep))
              : undefined;
            if (!reloadResult.ok || !directory) {
              return { allowed: false, reason: CONTACTS_LOG_UNAVAILABLE_COPY };
            }
            return resolveIndependenceGate({
              dependantName: dep.displayName,
              contacts: directory.contacts,
            });
          }}
          onComplete={async (opts) => {
            // Record decisions — actual credential supersession happens at a verifier's office.
            // Key rotation (migration event) is published inside TransitionCeremony before calling here.
            //
            // When the guardian relinquishes, purge all bunker material
            // for this dependant:
            //   - derived signing keypair (on guardian phone)
            //   - per-dependant endpoint keypair (lives on the identity row)
            //   - RememberedGrant records
            // All three are bundled in `removeDependant` which calls
            // deleteGrantsForDependant + deleteDependant in order.
            //
            // Emit the final ceremony-complete audit record BEFORE purging
            // so the last log-of-record is safely on the wire before we
            // tear down the grants table. A failed audit does not block
            // the purge — the purge is the user-requested action.
            if (!opts.removeGuardian) return;
            const depId = dep.id;
            const relayUrl = preferences.relayUrl ?? DEFAULT_RELAY_URL;
            const guardianPubkey = naturalPersonServingBackend?.activePublicKeyHex;
            if (naturalPersonServingBackend && guardianPubkey) {
              await publishAuditEvent(
                { dependantPubkey: depId, outcome: 'ceremony-complete' },
                guardianPubkey,
                naturalPersonServingBackend,
                relayUrl,
              ).catch(() => { /* non-fatal */ });
            }
            try {
              // Retract any active dep kind-0s BEFORE the record is
              // purged — same one-way-door reasoning as handleRemove-
              // Dependant: once removeDependant runs the signing keys
              // are gone with the record. Best-effort, fire-and-forget
              // semantics inside retractDepProfilesBeforePurge.
              await retractDepProfilesBeforePurge(dep);
              // Same as the independence handover: the dependant's own install keeps its pictures.
              await removeDependant(depId, { keepBlobs: true });
            } catch {
              // Surface via the ceremony's error state — the onComplete
              // caller in TransitionCeremony catches and displays.
              throw new Error('Could not complete cleanup. Some dependant data may remain on this device.');
            }
          }}
          onBack={() => { void reloadDependants(); navigateBack(); }}
        />
      </Layout>
    );
  }

  // The child-direct pairing hook's options (spec §4, §9.4): the pairing page
  // and the Permissions page (Unpair) share them.
  const childDirectPairingOpts = (): (Omit<UseChildDevicePairingOpts, 'dependant'> & { onOpenOperatorImport?: () => void }) | undefined => (identity ? {
    operator: heartwoodOperator.client,
    operatorStatus: heartwoodOperator.status,
    operatorStatusError: heartwoodOperator.statusError,
    guardianNpPubkey: identity.naturalPerson.publicKey,
    railRelay: preferences.relayUrl ?? DEFAULT_RELAY_URL,
    hwRelays: heartwoodOperator.credential?.relays ?? [],
    encryptionKey,
    grants: grantsForSync,
    // Merge ONLY the pairing fields onto a fresh read, so a concurrent
    // edit to the dependant is never overwritten by this snapshot.
    onDependantUpdated: async (dep) => {
      const key = encryptionKey || await requestAuth({ purpose: 'manage-dependant', action: 'pair-device', depName: dep.displayName });
      if (!key) throw new Error('Authentication required');
      await mutateDependantRecord(dep.id, key, fresh => {
        if (!fresh) throw new Error('Dependant not found');
        return { ...fresh, bunkerEndpoint: dep.bunkerEndpoint, childDevice: dep.childDevice };
      });
      await reloadDependants();
    },
    onRulesChanged: () => { void reloadChildRules(); },
    readDependant: async (id) => {
      const key = encryptionKey || await requestAuth({ purpose: 'manage-dependant', action: 'pair-device', depName: dependants.find(d => d.id === id)?.displayName || 'your dependant' });
      if (!key) return null;
      return (await loadFreshDependants(key)).find(d => d.id === id) ?? null;
    },
    clearChildDevice: async (id) => {
      await clearChildDevice(id);
      // The phone is unpaired: stop sending it card backdrops and delete what it held. Best effort.
      await clearDependantBackdrops(id).catch(() => undefined);
      await reloadDependants();
    },
    onOpenOperatorImport: () => navigateTo('settings-advanced'),
  } : undefined);

  // Pair a device — guardian-side QR for phone-as-family-bunker
  if (page === 'pair-dependant-device' && activeDependant) {
    return (
      <Layout title={`Pair ${activeDependant.displayName}'s device`} showBack onBack={() => navigateBack()} {...guardianLayoutProps}>
        {/* authOverlay must render here — the page's mount effect calls
         requestAuth(), which sets showAuthPrompt when the app is locked.
         Without the overlay the prompt is invisible and the awaited promise
         never resolves, freezing the page on "Setting up…". */}
        {authOverlay}{nip55Overlay}
        <PairDependantDevice
          dependant={activeDependant}
          relayUrl={preferences.relayUrl ?? DEFAULT_RELAY_URL}
          fallbackRelayUrls={preferences.fallbackBunkerRelays}
          // Reflect ONLY the user's configured intent. Don't conjoin with
          // `!!encryptionKey` — that conflates "Bunker is off" (a settings
          // state) with "app is locked" (an auth state), making the guard
          // falsely read "Bunker is off" right after a successful toggle if
          // the key is transiently null. The page's mount effect already
          // calls requestAuth() and bails via onBack if no key.
          bunkerServerEnabled={bunkerServerEnabled}
          ensureDependantBunkerEndpoint={async (pubkey) => {
            const key = encryptionKey || await requestAuth({ purpose: 'manage-dependant', action: 'pair-device', depName: activeDependant.displayName });
            if (!key) throw new Error('Authentication required');
            return ensureDependantBunkerEndpoint(pubkey, key);
          }}
          clearDependantBunkerEndpoint={async (pubkey) => {
            const key = encryptionKey || await requestAuth({ purpose: 'manage-dependant', action: 'pair-device', depName: activeDependant.displayName });
            if (!key) throw new Error('Authentication required');
            // Once the endpoint has gone, tell the child's phone it was revoked:
            // the unpaired notice, signed by the endpoint key, addressed to the
            // phone's client key, on the inventory's relays. What it needs is
            // captured here, BEFORE the clear, and it is published only after
            // the clear has saved: a notice for an endpoint that survived
            // would undo a re-pair onto it. Best effort and capped at 5 s;
            // offline or refused, the revoke still completes.
            let target: LegacyUnpairTarget | null = null;
            try {
              const fresh = (await loadFreshDependants(key)).find(d => d.id === pubkey);
              // Legacy pairings only: a direct (Heartwood) one has its own notice.
              target = legacyUnpairTarget(fresh, [preferences.relayUrl ?? DEFAULT_RELAY_URL]);
            } catch { /* best effort */ }
            return clearThenPublishLegacyUnpair(target, () => clearDependantBunkerEndpoint(pubkey, key));
          }}
          saveDependantPairingSecret={async (pubkey, secret) => {
            const key = encryptionKey || await requestAuth({ purpose: 'manage-dependant', action: 'pair-device', depName: activeDependant.displayName });
            if (!key) throw new Error('Authentication required');
            return saveDependantPairingSecret(pubkey, secret, key);
          }}
          onOpenSecuritySettings={() => { setPendingSecurityFocus('bunker'); navigateTo('settings-signing'); }}
          requestAuth={requestAuth}
          onBack={() => navigateBack()}
          signingMode={preferences.signingMode}
          direct={(() => {
            const d = childDirectPairingOpts();
            return d ? { ...d, readiness: guardianReady.forDependant(activeDependant.id), onWatchReadiness: () => guardianReady.watch(activeDependant.id) } : undefined;
          })()}
        />
      </Layout>
    );
  }

  // Permissions for a child's own phone paired straight to the Heartwood
  // (spec §9.3, §9.4). Guardian: manage; the child: the same page, read-only.
  if (page === 'child-permissions' && activeDependant && !isPairedChild && activeDependant.childDevice?.mode === 'heartwood-direct') {
    const dep = activeDependant;
    const pairingOpts = childDirectPairingOpts();
    return (
      <Layout title={CHILD_PERMISSIONS_COPY.title(dep.displayName)} showBack onBack={() => navigateBack()} {...guardianLayoutProps}>
        {authOverlay}{nip55Overlay}
        {bunkerApprovalOverlay}
        {topBanners}
        {pairingOpts && (
          <ChildPermissionsGuardianRoute
            dependant={dep}
            childRules={childRules}
            approvedOnce={Object.entries(approvedOnceKinds ?? {}).filter(([k]) => k.toLowerCase() === dep.id.toLowerCase()).flatMap(([, v]) => v)}
            relays={[preferences.relayUrl ?? DEFAULT_RELAY_URL]}
            encryptionKey={encryptionKey}
            pairing={pairingOpts}
            history={childAsks.history}
            onRevokeRule={async (rule) => {
              const key = encryptionKey || await requestAuth({ purpose: 'manage-dependant', action: 'permissions', depName: dep.displayName });
              if (!key) throw new Error('Authentication required');
              // Tombstone → rules self-rail, rules publisher and policy push (ceiling recompile).
              await tombstoneChildRule(rule.id, key, Date.now());
              await reloadChildRules();
            }}
            onSetAppPermissionSelfApproval={async enabled => {
              const key = await requestFreshAuth({ purpose: 'manage-dependant', action: 'permissions', depName: dep.displayName });
              if (!key) throw new Error('Authentication required');
              const fresh = (await loadFreshDependants(key)).find(d => d.id === dep.id);
              if (!fresh || fresh.autonomyStage !== 'full-autonomy') throw new Error('This needs the “Fully independent” level');
              const id = childRuleId(dep.id, '*', 'app-permission-self', '*');
              const existing = (await listChildRules(dep.id, key)).find(r => r.id === id);
              const now = Date.now();
              if (enabled) {
                await saveChildRule({ id, dependantId: dep.id, persona: '*', scope: 'app-permission-self', target: '*', decision: 'allow', label: 'Approve online play yourself', createdAt: existing?.createdAt ?? now, updatedAt: Math.max(now, (existing?.updatedAt ?? 0) + 1) }, key);
              } else if (existing) await tombstoneChildRule(id, key, now);
              await reloadChildRules();
            }}
            onBlockApp={async (app) => {
              const key = encryptionKey || await requestAuth({ purpose: 'manage-dependant', action: 'permissions', depName: dep.displayName });
              if (!key) throw new Error('Authentication required');
              // A7/A11: a `*`-scope deny rule for the app; `disconnectedApps` derives from it.
              const out = blockAppRules(dep.id, app, await listChildRules(dep.id, key), Date.now());
              if (!out) throw new Error('Cannot block this app');
              for (const r of out) await saveChildRule(r, key);
              await reloadChildRules();
            }}
            onRemovePersona={async (persona) => {
              const c = heartwoodOperator.client;
              const cd = dep.childDevice;
              if (!c || !c.isOpen || !cd) throw new Error('Heartwood unreachable');
              if (persona.toLowerCase() === cd.boundPersona.toLowerCase()) throw new Error('Unpair to remove this persona');
              await withOperatorLock(c, () => mgmtRevokeClientIdentity(c, { slotIndex: cd.slotIndex, secretFingerprint: cd.secretFingerprint }, persona));
              // A51: the phone stops offering it too — the rules payload's `personas` drops it.
              const key = encryptionKey || await requestAuth({ purpose: 'manage-dependant', action: 'permissions', depName: dep.displayName });
              if (!key) throw new Error('Authentication required');
              // The backdrop sent for it is cleared and its blob deleted; the card keeps it.
              if (await removeChildDevicePersona(dep.id, persona, key)) await reloadDependants();
            }}
            onOpenStage={() => openPersonaAdvanced({ slotTarget: resolveDependantCardSlot(dep).slotTarget, depPubkey: dep.id })}
            onUnpaired={() => navigateBack()}
            readiness={guardianReady.forDependant(dep.id)}
            onWatchReadiness={() => guardianReady.watch(dep.id)}
          />
        )}
      </Layout>
    );
  }
  if (page === 'child-permissions' && childDirect && identity) {
    const payload = childDeviceLink.rules;
    return (
      <Layout title={CHILD_PERMISSIONS_COPY.titleChild} showBack onBack={() => navigateBack()}>
        {authOverlay}{nip55Overlay}
        {topBanners}
        <ChildPermissions
          viewer="child"
          childName={identity.persona.displayName || identity.naturalPerson.displayName || ''}
          personas={childAllowedInventory}
          stage={payload?.stage ?? null}
          paused={payload?.defaultSchedule?.paused === true}
          rules={payload?.rules ?? []}
          ceilingKinds={payload ? payload.ceilingKinds : null}
          apps={childGate.connectedApps}
          disconnectedApps={payload?.disconnectedApps ?? []}
          childAsks={childGate.askHistory}
          paired={!childDeviceLink.unpaired}
        />
      </Layout>
    );
  }

  // Pair a trusted app as this dependant — guardian-side QR for the
  // per-dependant app-bunker endpoint. Distinct
  // from device pairing — pairings live on `appBunkerEndpoint.pairings`,
  // capped at TRUSTED_APP_PAIRING_CAP, and don't evict the child's own
  // device pairing.
  if (page === 'pair-dependant-app' && activeDependant) {
    return (
      <Layout title={`Pair an app as ${activeDependant.displayName}`} showBack onBack={() => navigateBack()} {...guardianLayoutProps}>
        {/* See pair-dependant-device above — requestAuth() needs the overlay. */}
        {authOverlay}{nip55Overlay}
        <PairDependantApp
          dependant={activeDependant}
          relayUrl={preferences.relayUrl ?? DEFAULT_RELAY_URL}
          fallbackRelayUrls={preferences.fallbackBunkerRelays}
          // See PairDependantDevice render above — don't conjoin with
          // !!encryptionKey; the page's mount effect handles the locked case.
          bunkerServerEnabled={bunkerServerEnabled}
          ensureAppBunkerEndpoint={async (pubkey) => {
            const key = encryptionKey || await requestAuth({ purpose: 'manage-dependant', action: 'pair-app', depName: activeDependant.displayName });
            if (!key) throw new Error('Authentication required');
            const ep = await dbEnsureAppBunkerEndpoint(pubkey, key);
            await reloadDependants();
            return ep;
          }}
          setAppBunkerPairingSecret={async (pubkey, secret) => {
            const key = encryptionKey || await requestAuth({ purpose: 'manage-dependant', action: 'pair-app', depName: activeDependant.displayName });
            if (!key) throw new Error('Authentication required');
            await dbSetAppBunkerPairingSecret(pubkey, secret, key);
            await reloadDependants();
          }}
          listAppBunkerPairings={async (pubkey) => {
            const key = encryptionKey || await requestAuth({ purpose: 'manage-dependant', action: 'pair-app', depName: activeDependant.displayName });
            if (!key) throw new Error('Authentication required');
            return dbListAppBunkerPairings(pubkey, key);
          }}
          removeAppBunkerPairing={async (pubkey, clientPubkey) => {
            const key = encryptionKey || await requestAuth({ purpose: 'manage-dependant', action: 'remove-app', depName: activeDependant.displayName });
            if (!key) throw new Error('Authentication required');
            await dbRemoveAppBunkerPairing(pubkey, clientPubkey, key);
            await reloadDependants();
          }}
          onOpenSecuritySettings={() => { setPendingSecurityFocus('bunker'); navigateTo('settings-signing'); }}
          requestAuth={requestAuth}
          onBack={() => navigateBack()}
        />
      </Layout>
    );
  }

  // Migrate family to Heartwood — full-screen ceremony page, no Layout
  // wrapper (family-bunker migration §11.1.3). Guarded on identity +
  // encryptionKey; the effect above (`PAGE_AUTH_CONTEXTS`) already re-prompts
  // auth on arrival if locked, so this branch only needs the interim
  // "Unlocking..." state while that prompt is up.
  if (page === 'migrate-heartwood') {
    if (!identity || !encryptionKey) {
      return (
        <>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '100vh', color: 'var(--text-secondary)' }}>
            Unlocking...
          </div>
          {authOverlay}{nip55Overlay}
          {bunkerApprovalOverlay}
          {handoffPickerOverlay}
        </>
      );
    }
    return (
      <MigrateToHeartwood
        identity={identity}
        dependants={dependants}
        relayUrl={preferences.relayUrl}
        alreadyBunker={!identity.mnemonic && !!bunkerBackend}
        onConnect={handleMigrationConnect}
        requestFn={handleMigrationRequestFn}
        onFinalize={handleMigrationFinalize}
        onAbort={handleMigrationAbort}
        onDone={() => navigateReplace('home')}
        onCancel={() => navigateBack()}
        operatorImport={{
          imported: !!heartwoodOperator.credential,
          onImportLink: heartwoodOperator.importLink,
          onImportPhrase: heartwoodOperator.importPhrase,
        }}
      />
    );
  }

  // Activity — guardian-side audit log per dependant (v1).
  // Rendered as a separate route so the underlying useAuditLog hook only fires
  // when the page is actually open (avoids relay traffic on every Settings visit).
  if (page === 'activity' && activeDependant) {
    return (
      <Layout
        title={`${activeDependant.displayName}'s activity`}
        showBack
        onBack={() => navigateBack()}
        {...guardianLayoutProps}
      >
        {authOverlay}{nip55Overlay}
        {bunkerApprovalOverlay}
        {handoffPickerOverlay}
        {topBanners}
        <GuardianActivityRoute
          dependant={activeDependant}
          guardianPubkey={identity?.naturalPerson.publicKey ?? ''}
          guardianBackend={guardianAuditBackend}
          relayUrl={preferences.relayUrl ?? DEFAULT_RELAY_URL}
          encryptionKey={encryptionKey}
        />
      </Layout>
    );
  }

  // Activity — paired-child-side audit surface (v2).
  // Renders only on devices in `paired-child` signing mode, where the
  // guardian's app has chosen to surface the dep's own audit log via
  // the dual-address gift-wrap (see `audit-visibility.ts`).
  //
  // Identity in this mode is a stub record (`SignetIdentity` with empty
  // private keys — see `handlePairChild`). The dep's NIP-46 client
  // keypair lives on the `PairedChildRecord` row, loaded into
  // `pairedChildClientKeypair` on unlock.
  if (page === 'activity' && preferences.signingMode === 'paired-child' && pairedChildClientKeypair && identity) {
    // Minimal DependantIdentity shape for the child surface — the
    // ChildActivityRoute only reads `id` and `displayName`. Cast
    // through unknown so we don't have to populate every field of
    // the full type just to render a header.
    const depForChild = {
      id: identity.id,
      displayName: identity.naturalPerson.displayName || 'You',
    } as unknown as import('./types').DependantIdentity;
    return (
      <Layout
        title="Your activity"
        showBack
        onBack={() => navigateBack()}
      >
        {authOverlay}{nip55Overlay}
        {bunkerApprovalOverlay}
        {topBanners}
        <ChildActivityRoute
          dependant={depForChild}
          childClientPubkey={pairedChildClientKeypair.publicKey}
          childClientPrivkey={pairedChildClientKeypair.privateKey}
          guardianPubkey={pairedChildClientKeypair.guardianPubkey}
          relayUrl={preferences.relayUrl ?? DEFAULT_RELAY_URL}
        />
      </Layout>
    );
  }

  // Paired-child re-pair. Lets a kid whose
  // guardian replaced their phone (or otherwise revoked the endpoint)
  // scan a fresh pairing QR without wiping their app. Updates the
  // existing PairedChildRecord in place; PIN, audit cache, persona-
  // inventory revision cache, etc. all survive. Routed in via
  // SettingsMenu when signingMode === 'paired-child'.
  if (page === 'paired-child-repair' && preferences.signingMode === 'paired-child' && identity) {
    return (
      <Layout title="Re-pair" showBack onBack={() => navigateBack()} {...guardianLayoutProps}>
        {authOverlay}{nip55Overlay}
        <PairChildOnboarding
          expectedDependantPubkey={identity.id}
          onConfirm={async (parsed, rawUri) => {
            await handleRepairChild(parsed, rawUri);
            // Back to home — the bunker-setup effect re-runs from the
            // bumped counter and reconnects via the new endpoint.
            navigateReplace('home');
          }}
          onStartDirect={async (offer, ctl) => {
            await handlePairChildDirect(offer, ctl, true);
            navigateReplace('home');
          }}
          onCancel={() => navigateBack()}
        />
      </Layout>
    );
  }

  // Paired-child switcher. Lets the shared-device user flip the
  // active pairing between the children already paired to this device.
  if (page === 'paired-child-switcher') {
    return (
      <Layout title="Who's using this device?" showBack onBack={() => navigateBack()} {...guardianLayoutProps}>
        <PairedChildSwitcher
          metas={pairedChildMetas}
          activePubkey={preferences.activeAccountId}
          onSelect={async (dependantPubkey) => {
            if (dependantPubkey === preferences.activeAccountId) return;
            // Tear down the current bunker + signer state before switching —
            // prevents a WebSocket leak and stale activePublicKeyHex reaching
            // the next sign flow under the new identity.
            if (bunkerBackend) {
              bunkerBackend.destroy();
              setBunkerBackend(null);
            }
            setSignerStatus(null);
            await savePreferences({ ...(await getPreferences()), activeAccountId: dependantPubkey });
            // Full reload — keeps the identity / useIdentity / useEffect
            // graph coherent without surgical in-place state swaps.
            window.location.reload();
          }}
          onBack={() => navigateBack()}
        />
      </Layout>
    );
  }

  // Home (default) — card-swipe wallet carousel
  return (
    <>
      {activeDependant && (
        <GuardianBanner
          dependantName={activeDependant.displayName}
          actingAs={carousel.childMode}
          onSwitchBack={carousel.childMode
            ? () => { handleExitChildMode(); }
            : () => { chooseDependantScope(null); }}
          onOpenSwitcher={dependants.length > 1 ? () => setShowHandoffPicker(true) : undefined}
        />
      )}
      {showRepairBanner && (
        <RepairBanner
          onReview={() => {
            clearRecentRestore();
            setShowRepairBanner(false);
            navigateTo('home');
          }}
          onDismiss={() => {
            clearRecentRestore();
            setShowRepairBanner(false);
          }}
        />
      )}
      {rateLimitAlert && !showRepairBanner && childModeNow === 'off' && (
        <RateLimitBanner
          dependantName={rateLimitAlert.name}
          onReview={() => {
            setRateLimitAlert(null);
            if (rateLimitAutoDismissRef.current) {
              clearTimeout(rateLimitAutoDismissRef.current);
              rateLimitAutoDismissRef.current = null;
            }
            navigateTo('home');
          }}
          onDismiss={() => {
            setRateLimitAlert(null);
            if (rateLimitAutoDismissRef.current) {
              clearTimeout(rateLimitAutoDismissRef.current);
              rateLimitAutoDismissRef.current = null;
            }
          }}
        />
      )}
      {/* Where the child is: a link invite dropped in child mode says so here, not only on Settings. */}
      {childModeInviteDroppedBanner}
      {/* Not in child mode: its button leads to the guardian's security settings and Shamir split. */}
      {showBackupNudge && !signInChildMode && (
        <BackupCard
          {...backupNudgeCopy(dependants.map(d => d.displayName))}
          onBackup={() => { navigateTo('settings-security'); }}
          onDismiss={() => { void snoozeBackupNudge(Date.now() + backupNudgeSnoozeMs(dependants.length)); }}
        />
      )}
      {!apkPromoDismissed && shouldPromoteAndroidApp() && !showBackupNudge && (
        <AndroidAppPromo
          onGetApp={openAndroidApp}
          onSnooze={() => { snoozeApkPromo(); setApkPromoDismissed(true); }}
        />
      )}
      {contactsScope.directoryId === 'owner' && !carousel.activeIdentity.isDependant && !isPairedChild
        && contactsV2.records.filter(c => contactBelongsToList(c, carousel.activeIdentity.publicKey) && uncheckedAppConnection(c, carousel.activeIdentity.publicKey)).slice(0, 3).map(contact => {
          const notice = uncheckedAppConnection(contact, carousel.activeIdentity.publicKey);
          return notice ? <div className="card section" role="status" key={contact.contactId}>
            <p>{contact.displayName}: added via {notice.appName}, not checked.</p>
            <button className="btn btn-secondary" onClick={() => { setContactsIdentityChoice(carousel.activeIdentity.publicKey);
              setSelectedContactId(contact.contactId); navigateTo('contact-detail'); }}>Review app connection</button>
            {notice.canUndo && <button className="btn btn-ghost" onClick={() => { void contactsV2.removeContact(contact.contactId).catch(() => {}); }}>Undo app connection</button>}
          </div> : null;
        })}
      {isPairedChild ? childReadyNotice : null}
      <DependantBackdropContext.Provider value={dependantBackdropLookup}>
      <Carousel
        onHandshake={async (resolved, choose) => {
          const key = encryptionKey ?? await requestAuth({ purpose: 'unlock-app' });
          if (!key || !resolved.publicKey) return;
          setContactsIdentityChoice(resolved.publicKey);
          const info = contactCardInfoFor(identity, resolved.publicKey, { pairedChild: isPairedChild });
          // The persona exchanging rides on the entry with the scope whose
          // directory it writes to, so back/forward cannot pair them wrongly.
          openDependantPage('contact-handshake', cardPageScopeId(resolved),
            { persona: resolved.publicKey, choose, info: info ?? { name: '', hasPhoto: false } });
        }}
        renderInviteCard={(_row, resolved, renderPublicCard) => !signInChildMode && !resolved.isDependant && !isPairedChild && resolved.publicKey
          ? <ContactInviteQRCard key={resolved.publicKey} service={ownerInviteService} identityPubkey={resolved.publicKey}
            resolved={resolved} relays={syncRelays.write.filter(url => url.startsWith('wss:'))} version={contactsV2Version} renderPublicCard={renderPublicCard}
            locked={!encryptionKey} onRequestUnlock={() => { void requestFreshAuth({ purpose: 'unlock-app' }); }}
            onManage={() => { setContactsIdentityChoice(resolved.publicKey); openDependantPage('contact-invites', null); }} />
          : renderPublicCard()}
        renderBotCard={(row, col) => <BotCarouselCard key={row.bot.publicKey} bot={row.bot} col={col}
          placesCard={col === 3 ? knownPlacesColumn(row, resolveActiveIdentity(row)) : undefined}
          onSignIn={async (selection, request, valid) => {
            const key = encryptionKey, root = identity.naturalPerson.publicKey, mode = preferences.signingMode;
            const current = () => valid() && !!key && botSession.current.key === key && botSession.current.owner === root
              && botSession.current.mode === mode && mode !== 'paired-child';
            if (!key || mode === 'paired-child' || !current() || selection.botPubkey !== row.bot.publicKey) throw new Error('Unlock to sign in as this bot.');
            await approveBotAuth({ selection, request, isCurrent: current,
              signer: selected => createBotSigningBackend({ identityId: identity.id, ownerRoot: root, botPubkey: selected.botPubkey,
                encryptionKey: key, mode: mode ?? 'local', isCurrent: current,
                routed: target => mode === 'nip07' ? nip07Backend?.activePublicKeyHex === target ? nip07Backend : null
                  : resolveSlotBunkerBackend(bunkerBackend, bunkerRouter, target, slotResolveOpts) }) });
          }}
          onOpen={contacts => { setPendingBotContacts(contacts ? row.bot.publicKey : undefined); openDependantPage('bots', null); }}
          onHide={async () => {
            if (!encryptionKey) throw new Error('Unlock first');
            const root = identity.naturalPerson.publicKey;
            await updateBotRegistry(root, encryptionKey, value => {
              if (identityRef.current?.naturalPerson.publicKey !== root || encryptionKeyRef.current !== encryptionKey) throw new Error('Bot session changed');
              return { ...value, bots: value.bots.map(bot => bot.publicKey === row.bot.publicKey ? { ...bot, hidden: true, updatedAt: Math.floor(Date.now() / 1000) } : bot) };
            });
            setBotsVersion(v => v + 1); setBotsChangeVersion(v => v + 1);
          }} />}
        placesLocked={!encryptionKey}
        onUnlockRequest={() => { void requestAuth({ purpose: 'unlock-app' }); }}
        knownPlacesFor={resolved => {
          // Places link an identity to where it is used, and the store reads without the
          // key, so a locked card must not list them. Dependant cards keep their own surfaces.
          if (!encryptionKey || resolved.isDependant) return [];
          return knownPlacesFor(resolved.publicKey).map(place => {
            const ctx = knownPlaceCtx(place);
            const badge = primaryBadge(badgesFor(place, { askToSign: ctx.askToSign, nip55Grant: ctx.nip55Grant, loading: ctx.loading, signedBy: ctx.signedBy, now: Math.floor(Date.now() / 1000) }));
            return { place, badge, iconUrl: ctx.appIcon ?? null };
          });
        }}
        onOpenPlace={placeId => { setKnownPlaceFocus(f => ({ id: placeId, nonce: (f?.nonce ?? 0) + 1 })); }}
        renderKnownPlacesCard={knownPlacesColumn}
        contactsCountFor={resolved => {
          // Locked, the log is unreadable and reads as empty: hide the pill rather than invite a first contact.
          if (!encryptionKey || resolved.isDependant || !(contactsScope.directoryId === 'owner' || isPairedChild) || contactsV2.loading) return null;
          return contactsV2.effective.filter(contact =>
            !contact.blocked && !contact.archived && contact.lifecycle === 'active'
            && contactBelongsToList(contact, resolved.publicKey)).length;
        }}
        renderContactsCard={(_row, resolved) => <ContactsCard key={(resolved.dependantId ?? 'owner') + ':' + resolved.publicKey}
          name={resolved.displayName} available={!resolved.isDependant && (contactsScope.directoryId === 'owner' || isPairedChild) && !contactsV2.loading}
          contacts={!resolved.isDependant && (contactsScope.directoryId === 'owner' || isPairedChild)
            ? contactsV2.effective.filter(contact => contactBelongsToList(contact, resolved.publicKey)) : []}
          followsAvailable={!resolved.isDependant && !isPairedChild && !childDirect && hasPublicNostrProfile(identity, resolved.publicKey)}
          onOpen={async (action, query) => {
            const owner = identity.naturalPerson.publicKey;
            const key = await requestAuth({ purpose: 'manage-family-contacts' });
            if (!key || identityRef.current?.naturalPerson.publicKey !== owner) return;
            setContactsIdentityChoice(resolved.publicKey || null);
            setContactCardSearch(query);
            setContactsOpenFollows(action === 'follows');
            openDependantPage(action === 'new' ? 'contact-new' : 'contacts', cardPageScopeId(resolved));
          }} />}
        row={carousel.row}
        col={carousel.col}
        rows={carousel.rows}
        activeIdentity={carousel.activeIdentity}
        animating={carousel.animating}
        onCommit={carousel.commitPosition}
        onAnimatingChange={carousel.setAnimating}
        swipeLocked={!!pendingAuthRequest}
        onNavigateDeepPage={(p, opts) => {
          if (opts?.focusPersona) setPendingPersonaFocus(opts.focusPersona);
          if (opts?.section) setPendingSecurityFocus(opts.section);
          // A slot's Advanced page carries its slot on its history entry and
          // opens under that slot's scope: the dependant's, or the owner's (an
          // owner slot must not inherit a dependant scope left over from an
          // earlier visit; it hid the follows panel).
          if (p === 'persona-advanced' && opts?.slotTarget) {
            openPersonaAdvanced(opts.dependantId
              ? { slotTarget: opts.slotTarget, depPubkey: opts.dependantId }
              : { slotTarget: opts.slotTarget });
          }
          // Borrowed, not chosen: the page is opened for this dependant, and
          // reaching home puts back the scope from before (src/lib/dependant-scope.ts).
          else if (opts?.dependantId) openDependantPage(p as Page, opts.dependantId);
          else navigateTo(p as Page);
        }}
        onQRScanned={handleCarouselQRScanned}
        onEnterChildMode={handleEnterChildMode}
        onExitChildMode={handleExitChildMode}
        childMode={carousel.childMode}
        childDependant={carousel.childDependant}
        stableChildId={signInChildDependant?.id || null}
        childModeName={signInChildDependant?.displayName}
        childModeSaved={!carousel.childMode && !!savedChildMode}
        childModeSavedExitable={!carousel.childMode && (savedChildMode === CHILD_MODE_UNRESOLVED || (!!savedChildMode && !!encryptionKey))}
        onUnlockSavedChildMode={() => { void requestAuth({ purpose: 'unlock-app' }); }}
        onAddPersona={async (displayName) => {
          // Fresh-auth gate so a child who's shoulder-surfed the PIN can't
          // mint new personas on the guardian's identity. Same pattern as
          // IdentitySettings' Add Persona flow. See the authorisation matrix.
          const key = await requestFreshAuth(carousel.childMode && activeDependant ? { purpose: 'mutate-persona-child-mode', depName: activeDependant.displayName, action: 'create' } : { purpose: 'mutate-persona', action: 'create', personaName: displayName });
          if (!key) throw new Error('Authentication required');
          // Route the new persona to the currently-viewed identity. In child
          // mode the carousel is showing a dependant — the persona must land
          // on the dependant's record (derived from the guardian's mnemonic
          // under the dependant's derivation path), not on the guardian's
          // own identity. Matches the GuardianSettings "Add persona to
          // dependant" path.
          if (carousel.childMode && activeDependant) {
            await addDependantPersona(activeDependant.id, displayName, key, { deviceDerive: extraPersonaDeviceDeriveTracked });
          } else {
            await addPersona(displayName, key, { deviceDerive: extraPersonaDeviceDeriveTracked });
          }
        }}
        addPersonaHeartwoodHold={heartwoodHoldCount > 0}
        onAddDependant={() => navigateTo('add-dependant')}
        childDormant={preferences.signingMode === 'paired-child' && childIsDormant}
        childSignerKind={childSignerKind({ signingMode: preferences.signingMode, direct: childDirect, routerUp: !!bunkerRouter, unlocked: !!encryptionKey, stalled: childConnectStalled, lost: childHeartwoodLost, unpaired: childUnpaired })}
        onPairAgain={() => navigateTo('paired-child-repair')}
        cachedGuardianName={cachedGuardianName}
        dependantById={Object.fromEntries(dependants.map(d => [d.id, d]))}
        readyNoticeFor={isPairedChild || signInChildMode ? undefined : (id) => { const d = dependants.find(x => x.id === id); return d ? guardianReadyNotice(d, true) : null; }}
        proAnchorActive={!!proAnchor}
        onProPillTap={() => navigateTo('pro-dashboard')}
        recentSignInAck={recentSignInAck}
        signingMode={preferences.signingMode}
        dependantsCount={dependants.length}
        isPairedChild={isPairedChild}
        blurIdentityNames={blurIdentityNames}
        onRenameActive={isPairedChild ? undefined : async (target, name) => {
          // `target` is the slot of the row that was edited (Carousel resolves
          // it via `resolveRenameTarget`), NOT `identity.primaryKeypair` — on a
          // persona-primary install those differ, and naming a nameless real
          // identity from its own card used to rename the persona instead.
          await updateDisplayName(target, name);
        }}
        defaultBlossomUrl={preferences.defaultBlossomUrl ?? DEFAULT_BLOSSOM_URL}
        blossomConsent={blossomConsent}
        // ─── Inline SlotProfileFields handlers — mirror Personas.tsx /
        // GuardianSettings.tsx wiring so the carousel SettingsCard can host
        // the kind-0 editor + name editor inline. Phase 3 of the persona-
        // card-as-source-of-truth refactor. ───
        onSavePersonaConfig={async (target, config) => {
          if (isPairedChild) throw new Error(CHILD_SIDE_COPY.publicProfileGuardianOnly);
          if (!identity) return;
          let currentState: import('./types').PersonaPublicProfile | undefined;
          if (target === 'natural-person') currentState = identity.naturalPerson.publicProfile;
          else if (target === 'persona') currentState = identity.persona.publicProfile;
          else if (target === 'professional-persona') currentState = identity.professionalPersona?.publicProfile;
          else currentState = identity.extraPersonas?.find(p => p.publicKey === target)?.publicProfile;
          await setPersonaPublicProfile(target, config, currentState);
        }}
        onRepublishProfile={async (target) => {
          const result = await publishPersonaProfile(target, undefined);
          if (!result.ok) throw new Error(result.message || 'Republish failed.');
        }}
        // R2/R4: picture/banner blobs this install uploaded and no stored slot references any more.
        onDeletePublicBlob={isPairedChild ? undefined : (hash, server) => deleteOwnBlob(PUBLIC_PICTURE_UPLOADER_DOMAIN, hash, server)}
        onUploadPersonaPicture={async (file, kind, crop) => {
          if (isPairedChild) throw new Error(CHILD_SIDE_COPY.publicProfileGuardianOnly);
          const blossomUrl = preferences.defaultBlossomUrl ?? DEFAULT_BLOSSOM_URL;
          if (!blossomUrl) throw new Error('Set a Blossom server in Advanced Settings first.');
          if (!blossomConsent) throw new Error('Enable Blossom uploads in Advanced Settings first.');
          const MAX_RAW_BYTES = 20 * 1024 * 1024;
          if (file.size > MAX_RAW_BYTES) {
            throw new Error('That photo is too large. Pick one under 20 MB.');
          }
          // Re-encode via canvas to strip EXIF (GPS, device serial, capture
          // timestamp, etc.) before publishing the URL on a public Nostr
          // kind-0. `downscaleAvatar` is the same primitive used by the
          // encrypted-avatar path; here we just pass a larger max edge (and
          // the persona crop, for a picture). The upload auth is signed by a
          // one-off key, never the real-name key.
          const maxEdge = kind === 'banner' ? PUBLIC_BANNER_MAX_EDGE_PX : PUBLIC_PICTURE_MAX_EDGE_PX;
          const uploaderKey = encryptionKey || await requestAuth({ purpose: 'mutate-persona', action: 'edit-profile' });
          if (!uploaderKey) throw new Error('Authentication required');
          const reencoded = await downscaleAvatar(file, maxEdge, kind === 'picture' ? crop : undefined);
          const hash = await uploadPublicPicture(reencoded, blossomUrl, blossomConsent, uploaderKey);
          const url = `${blossomUrl.replace(/\/+$/, '')}/${hash}`;
          return { url, sha256: hash };
        }}
        onUpdateOwnPersonaName={async (target, name) => {
          const key = encryptionKey || await requestAuth({ purpose: 'mutate-persona', action: 'rename', personaName: name });
          if (!key) throw new Error('Authentication required');
          await updateDisplayName(target, name, undefined, key);
        }}
        onSaveDepPersonaConfig={async (depPubkey, target, config) => {
          const dep = dependants.find(d => d.id === depPubkey);
          if (!dep) return;
          let currentState: import('./types').PersonaPublicProfile | undefined;
          if (target === 'natural-person') currentState = dep.naturalPerson.publicProfile;
          else if (target === 'persona') currentState = dep.persona.publicProfile;
          else currentState = dep.extraPersonas?.find(p => p.publicKey === target)?.publicProfile;
          await setDependantPersonaPublicProfile(depPubkey, target, config, currentState);
        }}
        onRepublishDepProfile={async (depPubkey, target) => {
          const result = await publishPersonaProfile(target, depPubkey);
          if (!result.ok) throw new Error(result.message || 'Republish failed.');
        }}
        onUploadDepPersonaPicture={async (_depPubkey, file, kind, crop) => {
          // The Blossom auth is signed by a one-off key (not the guardian's
          // key, nor the dependant's) regardless of which dep slot the
          // picture is FOR.
          const blossomUrl = preferences.defaultBlossomUrl ?? DEFAULT_BLOSSOM_URL;
          if (!blossomUrl) throw new Error('Set a Blossom server in Advanced Settings first.');
          if (!blossomConsent) throw new Error('Enable Blossom uploads in Advanced Settings first.');
          const MAX_RAW_BYTES = 20 * 1024 * 1024;
          if (file.size > MAX_RAW_BYTES) {
            throw new Error('That photo is too large. Pick one under 20 MB.');
          }
          // Re-encode to strip EXIF — see `onUploadPersonaPicture` above.
          // Particularly important for dep public pictures: a guardian
          // uploading a phone photo of their child would otherwise leak
          // home GPS coordinates onto the public Nostr relay.
          const maxEdge = kind === 'banner' ? PUBLIC_BANNER_MAX_EDGE_PX : PUBLIC_PICTURE_MAX_EDGE_PX;
          const uploaderKey = encryptionKey || await requestAuth({ purpose: 'mutate-persona', action: 'edit-profile' });
          if (!uploaderKey) throw new Error('Authentication required');
          const reencoded = await downscaleAvatar(file, maxEdge, kind === 'picture' ? crop : undefined);
          const hash = await uploadPublicPicture(reencoded, blossomUrl, blossomConsent, uploaderKey);
          const url = `${blossomUrl.replace(/\/+$/, '')}/${hash}`;
          return { url, sha256: hash };
        }}
        onUpdateDepName={async (depPubkey, name) => {
          const key = encryptionKey || await requestAuth({ purpose: 'manage-dependant', action: 'rename', depName: dependants.find(d => d.id === depPubkey)?.displayName || 'your dependant' });
          if (!key) throw new Error('Authentication required');
          await updateDependantName(depPubkey, name);
        }}
        onUpdateDepPersonaName={async (depPubkey, target, name) => {
          const key = encryptionKey || await requestAuth({ purpose: 'mutate-persona', action: 'rename', personaName: name, depName: dependants.find(d => d.id === depPubkey)?.displayName });
          if (!key) throw new Error('Authentication required');
          await updateDependantPersonaName(depPubkey, target, name, key);
        }}
        // ─── Encrypted in-app avatar handlers — lifted from Personas.tsx /
        // GuardianSettings.tsx so the carousel SettingsCard hosts the
        // Set/Change/Remove flow inline. Same downscale → encrypt → Blossom
        // upload pipeline as before; only the host surface changed.
        // Suppressed on the paired-child surface: the kid's local writes
        // get overwritten by the next persona-inventory sync from the
        // guardian. (The Blossom auth is signed by a one-off key, so no sign
        // request reaches a bunker.)
        onSetPersonaAvatar={isPairedChild ? undefined : async (target, file, crop) => {
          const key = encryptionKey || await requestAuth({ purpose: 'mutate-persona', action: 'set-avatar' });
          if (!key) throw new Error('Authentication required');
          const MAX_RAW_BYTES = 20 * 1024 * 1024;
          if (file.size > MAX_RAW_BYTES) {
            throw new Error('That photo is too large. Pick one under 20 MB.');
          }
          const blossomUrl = preferences.defaultBlossomUrl ?? DEFAULT_BLOSSOM_URL;
          if (!blossomUrl) {
            throw new Error('Set a Blossom server in Advanced Settings before uploading photos.');
          }
          if (!blossomConsent) {
            throw new Error('Enable Blossom uploads in Advanced Settings first.');
          }
          const downscaled = await downscaleAvatar(file, AVATAR_MAX_EDGE_PX, crop);
          // Gap 6: newest set/clear on the slot wins; a lock mid-upload saves
          // nothing and leaves the blob for the next unlock's orphan sweep; the
          // replaced avatar (read from the record being replaced) is deleted
          // under the key live at that moment. See `avatar-send.ts`.
          const res = await setSlotAvatar({
            slotKey: `owner:${identity?.id ?? ''}:${target}`,
            encryptionKey: key,
            getKey: () => encryptionKeyRef.current,
            upload: () => uploadAvatar(downscaled, blossomUrl, blossomConsent, key),
            saveSlot: meta => setPersonaAvatar(target, meta),
            deleteBlob: (domain, hash, server) => deleteOwnBlob(domain, hash, server),
          });
          if (!res.ok) return avatarChangeOutcome(res);
          // Keep the contact-share avatar current (only if sharing was already enabled).
          try {
            await pushContactAvatar({ target, plaintext: new Uint8Array(await downscaled.arrayBuffer()), requireExisting: true });
          } catch { /* best-effort — never block the primary avatar set */ }
          // Started, not awaited: a slow server must not hold the spinner (M2).
          return { deletion: res.deletion };
        }}
        onClearPersonaAvatar={isPairedChild ? undefined : async (target) => {
          const key = encryptionKey || await requestAuth({ purpose: 'mutate-persona', action: 'remove-avatar' });
          if (!key) throw new Error('Authentication required');
          const res = await clearSlotAvatar({
            slotKey: `owner:${identity?.id ?? ''}:${target}`,
            encryptionKey: key,
            getKey: () => encryptionKeyRef.current,
            clearSlot: () => clearPersonaAvatar(target),
            deleteBlob: (domain, hash, server) => deleteOwnBlob(domain, hash, server),
          });
          if (!res.ok) return avatarChangeOutcome(res);
          return { deletion: res.deletion }; // M2: the line shows when the delete lands
        }}
        // Device-local NIP-05 check result — persisted straight to IDB, no
        // auth prompt (mirrors the read-only nature of the check itself;
        // the identity is already unlocked to be viewing this card at all).
        onNip05Checked={async (target, result, checkedAt) => {
          await setSlotNip05Check(target, { result, checkedAt });
        }}
        onSetDepPersonaAvatar={async (depPubkey, target, file, crop) => {
          const key = encryptionKey || await requestAuth({ purpose: 'mutate-persona', action: 'set-avatar', depName: dependants.find(d => d.id === depPubkey)?.displayName });
          if (!key) throw new Error('Authentication required');
          const MAX_RAW_BYTES = 20 * 1024 * 1024;
          if (file.size > MAX_RAW_BYTES) {
            throw new Error('That photo is too large. Pick one under 20 MB.');
          }
          // The Blossom auth is signed by a one-off key HMAC'd from this
          // install's uploader secret (see `uploadAvatar`), never a real key.
          const blossomUrl = preferences.defaultBlossomUrl ?? DEFAULT_BLOSSOM_URL;
          if (!blossomUrl) {
            throw new Error('Set a Blossom server in Advanced Settings before uploading photos.');
          }
          if (!blossomConsent) {
            throw new Error('Enable Blossom uploads in Advanced Settings first.');
          }
          const downscaled = await downscaleAvatar(file, AVATAR_MAX_EDGE_PX, crop);
          // Same guards as the owner set above (gap 6). The save reads the
          // dependant fresh in the dependant write queue, so a backdrop or a
          // sync that landed during the upload is kept.
          const res = await setSlotAvatar({
            slotKey: `${depPubkey}:${target}`,
            encryptionKey: key,
            getKey: () => encryptionKeyRef.current,
            upload: () => uploadAvatar(downscaled, blossomUrl, blossomConsent, key),
            saveSlot: meta => setDependantPersonaAvatar(depPubkey, target, meta),
            deleteBlob: (domain, hash, server) => deleteOwnBlob(domain, hash, server),
          });
          if (!res.ok) return avatarChangeOutcome(res);
          // Keep the contact-share avatar current (only if sharing was already enabled).
          try {
            await pushContactAvatar({ target, depPubkey, plaintext: new Uint8Array(await downscaled.arrayBuffer()), requireExisting: true });
          } catch { /* best-effort */ }
          return { deletion: res.deletion };
        }}
        onClearDepPersonaAvatar={async (depPubkey, target) => {
          const key = encryptionKey || await requestAuth({ purpose: 'mutate-persona', action: 'remove-avatar', depName: dependants.find(d => d.id === depPubkey)?.displayName });
          if (!key) throw new Error('Authentication required');
          const res = await clearSlotAvatar({
            slotKey: `${depPubkey}:${target}`,
            encryptionKey: key,
            getKey: () => encryptionKeyRef.current,
            clearSlot: () => clearDependantPersonaAvatar(depPubkey, target),
            deleteBlob: (domain, hash, server) => deleteOwnBlob(domain, hash, server),
          });
          if (!res.ok) return avatarChangeOutcome(res);
          return { deletion: res.deletion }; // M2: the line shows when the delete lands
        }}
        onDepNip05Checked={async (depPubkey, target, result, checkedAt) => {
          await setDependantSlotNip05Check(depPubkey, target, { result, checkedAt });
        }}
      >
        {pendingAuthRequest && page === 'home' && identity && childSignIn && (
          <ChildSignInRefusal key={authRequestKey(pendingAuthRequest)} overlay child={childSignIn.child} onDecline={handleDenyAuth} />
        )}
        {/* Not until child mode is known and live: a saved child mode not yet
            restored would show the guardian's row here. */}
        {pendingAuthRequest && page === 'home' && identity && !childSignInHold && !savedChildMode && (() => {
          // Display from the scan-time selection snapshot, not the live carousel
          // row — they can diverge if any state update rebuilds `carousel.rows`
          // or resets `carousel.row` between scan and overlay render. Falling
          // back to `carousel.activeIdentity` keeps the overlay sensible for
          // requests that arrived without a scan-time selection (e.g. URL auth
          // before the post-unlock navigation kicks in).
          const overlayIdentity = pendingAuthSelection
            ? (resolveAuthSelectionIdentity(pendingAuthSelection, identity, dependants)
              ?? carousel.activeIdentity)
            : carousel.activeIdentity;
          return (
            <ApprovalOverlay
              request={pendingAuthRequest}
              // Fall back to the hostname (bidi/control-safe via safeOrigin), not
              // the raw consumer-supplied origin — a QR-scanned auth request sets
              // no urlAuthSiteName, so the unsanitised origin would otherwise be
              // rendered verbatim in the approval prompt (UI spoofing). Security
              // audit 2026-06-15.
              siteName={urlAuthSiteName || safeOrigin(pendingAuthRequest.origin)}
              activeIdentity={overlayIdentity}
              consumerHint={consumerHint}
              requireNpConfirmation={requireNpConfirmation}
              onOpenFullPicker={() => navigateTo('approve-auth')}
              onApprove={handleApproveFromCarousel}
              onDeny={handleDenyAuth}
              isPairedChild={isPairedChild}
              childDirect={childDirect}
              heartwoodByDefault={signInLinkDefault}
              heartwoodSigner={preferences.signingMode === 'bunker'}
              heartwoodLinkOffered={!overlayIdentity.isDependant
                && !!overlayIdentity.publicKey
                && signInLinkOfferedFor(
                  overlayIdentity.publicKey,
                  pendingAuthSelection?.source ?? 'guardian',
                  pendingAuthSelection?.keypairType ?? (overlayIdentity.type === 'Natural Person' ? 'natural-person' : 'persona'),
                  !!signInAppPermissionsRef.current.get(pendingAuthRequest),
                  pendingAuthRequest,
                )}
              heartwoodUnavailable={overlayIdentity.isDependant || !overlayIdentity.publicKey ? null
                : signInLinkUnavailableFor(
                  overlayIdentity.publicKey,
                  pendingAuthSelection?.source ?? 'guardian',
                  pendingAuthSelection?.keypairType ?? (overlayIdentity.type === 'Natural Person' ? 'natural-person' : 'persona'),
                  !!signInAppPermissionsRef.current.get(pendingAuthRequest),
                  pendingAuthRequest,
                )}
            />
          );
        })()}
      </Carousel>
      {authOverlay}{nip55Overlay}{homeApprovalOverlay}
      </DependantBackdropContext.Provider>
          {handoffPickerOverlay}
    </>
  );
  };

  return (
    <>
      <AppShell
        page={page}
        // Child mode, live or only saved (locked cold start, no activeDependant yet), or
        // not yet known (the saved-session read is pending): a hand-the-phone-to-a-child
        // state, so the Bunker tab stays hidden.
        isDependantContext={!!activeDependant || preferences.signingMode === 'paired-child' || childModeNow !== 'off'}
        childBunker={childDirect && !activeDependant}
        bunkerPanelOpen={bunkerPanelOpen}
        bunkerTint={bunkerTint({
          serving: backgroundServing || stayAwakeUntil !== null,
          alwaysOnWanted: isNativeApp() && preferences.backgroundBunkerEnabled === true,
        })}
        onNavigate={(target) => {
          if (target === 'home') {
            // Child mode is left only through the guardian's unlock, so a
            // second tap goes to the top of whichever ring is showing.
            const action = homeTapAction({ onHome: page === 'home', row: carousel.row, col: carousel.col });
            if (action === 'front') carousel.navigateToCell(carousel.row, 0);
            else if (action === 'top') carousel.navigateToCell(0, 0);
          }
          void (async () => {
            if (target === 'contacts') setContactCardSearch('');
            if (target === 'contacts' && page === 'home' && !isPairedChild) {
              const current = carousel.activeIdentity;
              if (current.isDependant) {
                const key = await requestAuth({ purpose: 'manage-family-contacts' });
                if (!key) return;
              }
              setContactsIdentityChoice(current.publicKey || null);
              openDependantPage(target, cardPageScopeId(current));
              return;
            }
            navigateTo(target);
          })();
        }}
        onBunker={() => setBunkerPanelOpen(true)}
      >
        {renderPage()}
      </AppShell>
      {bunkerPanelOpen && childModeNow === 'off' && !isBarHiddenPage(page) && (
        <BunkerPanel
          onClose={() => setBunkerPanelOpen(false)}
          bunkerAllowed={bunkerServerEnabled}
          onGoToSecurity={() => { setBunkerPanelOpen(false); setPendingSecurityFocus('bunker'); navigateTo('settings-signing'); }}
          onSetBunkerAllowed={isPairedChild ? undefined : on => { void setBunkerServerEnabled(on); }}
          childDirect={childDirect}
          stayAwakeUntil={stayAwakeUntil}
          onArmStayAwake={armStayAwake}
          onCloseStayAwake={closeStayAwake}
          wakeLockSupported={isWakeLockSupported()}
          pendingApprovals={bunkerPendingApprovals}
          onApproveOnce={bunkerApproveOnce}
          onApproveAlways={bunkerApproveAlways}
          onDeny={bunkerDeny}
          onClear={bunkerClearApproval}
          ownerLabelFor={bunkerOwnerLabelFor}
          connectedClients={connectedClients}
          dependantNameFor={(depId) => (depId ? dependants.find((d) => d.id === depId)?.displayName : undefined)}
          hasDependants={hasDependantRoutes}
          serveStatus={bunkerServeStatus}
          locked={!encryptionKey}
          onRequestUnlockWithPendingArm={handleBunkerPendingArm}
          onRequestUnlockForAlwaysOn={handleBunkerPendingAlwaysOn}
          alwaysOnWanted={preferences.backgroundBunkerEnabled === true}
          isNative={isNativeApp()}
          backgroundServing={backgroundServing}
          onSetBackgroundServing={handleSetBackgroundServing}
          alwaysOnNote={encryptionKey && identity && !prefsLoading && !connectedClientsLoading && !dependantsLoading ? phoneDependenceSummary.bunkerLine : ''}
          escalationNotices={escalations.notices}
          onDismissEscalation={escalations.dismiss}
          resolveEscalationOwner={resolveEscalationOwner}
          onEscalationVerdict={handleEscalationVerdict}
          verdictAvailability={verdictAvailability}
          childAsks={childAsks.asks}
          childAskAlwaysAvailable={childAskAlwaysAvailable}
          childAskStandingAvailable={childAskStandingAvailable}
          onChildAskDecide={childAsks.decide}
        />
      )}
    </>
  );
}
