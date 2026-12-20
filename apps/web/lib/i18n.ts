export type Locale = 'en' | 'ar';

export const LOCALE_STORAGE_KEY = 'vanguard_locale';
export const THEME_STORAGE_KEY = 'vanguard_theme';

export interface UiDictionary {
  brand: string;
  brandShort: string;
  adminBrand: string;
  adminBrandShort: string;
  navMail: string;
  navCalendar: string;
  navContacts: string;
  navTasks: string;
  openAdminPortal: string;
  openUserPortal: string;
  openUserPortalShort: string;
  newMessage: string;
  composeShort: string;
  searchPlaceholder: string;
  tenantLabel: string;
  managedOrganization: string;
  primaryMailboxLabel: string;
  accountSettingsTitle: string;
  adminSettingsTitle: string;
  closeSettings: string;
  favorites: string;
  folders: string;
  foldersAndMailboxes: string;
  chooseFolder: string;
  inbox: string;
  sent: string;
  drafts: string;
  archive: string;
  junk: string;
  deleted: string;
  sharedMailboxes: string;
  allTenantMailboxes: string;
  allMessages: string;
  unreadOnly: string;
  flaggedOnly: string;
  unreadBadge: string;
  unreadCountSuffix: string;
  msgsCountSuffix: string;
  selectedCountSuffix: string;
  clearSelection: string;
  highImportance: string;
  reply: string;
  replyAll: string;
  forward: string;
  moveToArchive: string;
  moveToJunk: string;
  deleteMsg: string;
  markUnread: string;
  markRead: string;
  flagMsg: string;
  unflagMsg: string;
  backToFolderPrefix: string;
  spamScoreLabel: string;
  toLabel: string;
  ccLabel: string;
  cleanScanStatus: string;
  quarantinedScanStatus: string;
  emptyFolderTitle: string;
  emptyFolderBody: string;
  selectMessagePrompt: string;
  darkMode: string;
  lightMode: string;
  switchLanguage: string;

  // Compose Modal
  composeNewTitle: string;
  composeReplyTitle: string;
  composeForwardTitle: string;
  fromMailbox: string;
  importance: string;
  importanceNormal: string;
  importanceHigh: string;
  importanceLow: string;
  composeTo: string;
  composeCc: string;
  composeSubject: string;
  composeSubjectPlaceholder: string;
  composeBodyLabel: string;
  composeBodyPlaceholder: string;
  attachFileName: string;
  discard: string;
  send: string;
  sending: string;
  errRecipientRequired: string;
  errSubjectRequired: string;
  errBodyRequired: string;
  errSendFailed: string;
  originalMessageDivider: string;
  originalFrom: string;
  originalSubject: string;

  // Calendar
  calendarTitle: string;
  calendarSubtitle: string;
  workWeekTab: string;
  agendaTab: string;
  roomsTab: string;
  noMeetings: string;
  rsvpAccept: string;
  rsvpTentative: string;
  rsvpDecline: string;
  rsvpStatusAccepted: string;
  rsvpStatusTentative: string;
  rsvpStatusDeclined: string;
  rsvpStatusPending: string;
  noRoomsProvisioned: string;
  autoAcceptActive: string;
  newEventTitle: string;
  eventTitleLabel: string;
  eventTitlePlaceholder: string;
  eventLocationLabel: string;
  defaultEventLocation: string;
  bookRoomLabel: string;
  noneOption: string;
  startLabel: string;
  endLabel: string;
  inviteAttendeesLabel: string;
  saveAndSendInvite: string;
  schedulingEvent: string;

  // Contacts / People
  peopleTitle: string;
  peopleSubtitle: string;
  searchPeoplePlaceholder: string;
  peopleTabAll: string;
  peopleTabDirectory: string;
  peopleTabExternal: string;
  emailAction: string;
  sendMailToPrefix: string;
  selectContactPrompt: string;
  verifiedDirectoryUser: string;

  // Tasks / To Do
  tasksTitle: string;
  tasksSubtitle: string;
  priorityLabel: string;
  dueLabel: string;
  priorityLow: string;
  priorityMedium: string;
  priorityHigh: string;
  priorityUrgent: string;
  completedSection: string;
  addTaskHeading: string;
  taskTitleLabel: string;
  taskTitlePlaceholder: string;
  dueDateLabel: string;
  addTaskButton: string;

  // Admin Portal & Workspace
  adminOverview: string;
  adminMailboxes: string;
  adminDomains: string;
  adminRulesAudit: string;
  adminQuarantineQueue: string;
  adminTransport: string;
  adminArchitecture: string;
  adminShortMailboxes: string;
  adminShortDomains: string;
  adminShortRules: string;
  adminShortTransport: string;
  adminShortArchitecture: string;
  mailboxesCountWord: string;
  domainsCountWord: string;
  kpiActiveMailboxes: string;
  kpiLicensedUsers: string;
  kpiStorageUtilization: string;
  kpiVerifiedDomains: string;
  kpiAuthRecordsActive: string;
  kpiComplianceRetention: string;
  daysSuffix: string;
  mfaEnforcedLabel: string;
  mfaYes: string;
  mfaOptional: string;
  orgMailboxesTitle: string;
  thMailbox: string;
  thType: string;
  thUsedQuota: string;
  thLitigationHold: string;
  holdActive: string;
  enableHold: string;
  provisionMailboxTitle: string;
  displayNameLabel: string;
  displayNamePlaceholder: string;
  localPartLabel: string;
  domainLabel: string;
  mailboxTypeLabel: string;
  mailboxTypeUser: string;
  mailboxTypeShared: string;
  mailboxTypeRoom: string;
  mailboxTypeEquipment: string;
  createMailboxButton: string;
  acceptedDomainsTitle: string;
  primaryBadge: string;
  mxPriorityLabel: string;
  dkimSelectorLabel: string;
  domainVerified: string;
  domainPending: string;
  transportRulesTitle: string;
  ruleDirectionInbound: string;
  ruleDirectionOutbound: string;
  ruleDirectionAll: string;
  ruleConditionPrefix: string;
  ruleEnabled: string;
  ruleDisabled: string;
  addTransportRule: string;
  ruleNamePlaceholder: string;
  ruleConditionPlaceholder: string;
  ruleActionPlaceholder: string;
  createTransportRule: string;
  tenantAuditLogTitle: string;
  auditActorLabel: string;
  auditIpLabel: string;
  prismaIsolationTitle: string;
  prismaIsolationBodyPrefix: string;
  prismaIsolationBodyMiddle: string;
  prismaIsolationBodySuffix: string;
  nestBoundariesTitle: string;
  thModule: string;
  thBoundedContext: string;
  thOwnedModels: string;
  thIsolationRule: string;
  statelessAdapter: string;
  modelsPrefix: string;
  isolationPrefix: string;

  // SMTP Transport Console
  smtpPipelineTitle: string;
  smtpPipelineSubtitle: string;
  smtpScenariosLabel: string;
  smtpPresetValid: string;
  smtpPresetQuarantine: string;
  smtpPresetCrossTenant: string;
  smtpFromLabel: string;
  smtpToLabel: string;
  smtpSubjectLabel: string;
  smtpAuthHeaderLabel: string;
  smtpAttachmentLabel: string;
  smtpBodyLabel: string;
  smtpExecuteButton: string;
  smtpIngestingButton: string;
  smtpAcceptedTitle: string;
  smtpRejectedTitle: string;
  smtpOrganizationLabel: string;
  smtpTargetFolderLabel: string;
  smtpHmacVerifiedLabel: string;
  smtpRulesAppliedLabel: string;
  smtpDiagnosticsTitle: string;
  smtpDiagnosticsSubtitle: string;
  unitByte: string;
  unitKb: string;
  unitMb: string;
  unitGb: string;

  // Extended Mail, Folders, Threads, Categories & Preferences
  outbox: string;
  customFoldersHeading: string;
  newFolderPlaceholder: string;
  createFolderBtn: string;
  conversationThreadsToggle: string;
  filtersToggle: string;
  hasAttachmentsFilter: string;
  allPrioritiesOption: string;
  allCategoriesOption: string;
  addCategoryAction: string;
  moveToCustomFolder: string;
  createTaskFromEmail: string;
  resumeDraft: string;
  threadRepliesCountSuffix: string;
  bccLabel: string;
  scheduledLabel: string;
  readReceiptBadge: string;
  mailboxSettingsBtn: string;
  mailboxSettingsTitle: string;
  signatureTab: string;
  oofTab: string;
  inboxRulesTab: string;
  signatureLabel: string;
  autoAppendSignatureLabel: string;
  savePreferencesBtn: string;
  oofEnabledLabel: string;
  oofSubjectLabel: string;
  oofMessageLabel: string;
  ruleFromContainsLabel: string;
  ruleSubjectContainsLabel: string;
  ruleMoveFolderLabel: string;
  ruleAddCategoryLabel: string;
  ruleMarkAsReadLabel: string;
  addPersonalRuleBtn: string;
  noPersonalRules: string;

  // Extended Compose
  showBccBtn: string;
  composeBcc: string;
  scheduleSendToggle: string;
  scheduleDateTimeLabel: string;
  readReceiptLabel: string;
  appendSignatureCheckbox: string;
  saveDraftBtn: string;
  scheduleSendBtn: string;

  // Extended Calendar
  freeBusyClear: string;
  freeBusyConflictTitle: string;
  showAsLabel: string;
  showAsBusy: string;
  showAsTentative: string;
  showAsFree: string;
  showAsOof: string;
  recurrenceLabel: string;
  recurrenceNone: string;
  recurrenceDaily: string;
  recurrenceWeekly: string;
  recurrenceMonthly: string;
  exportIcsBtn: string;
  cancelMeetingBtn: string;

  // Extended People, Distribution Lists & Sticky Notes
  peopleTabGroups: string;
  newContactBtn: string;
  newContactTitle: string;
  contactNameLabel: string;
  contactEmailLabel: string;
  contactPhoneLabel: string;
  contactCompanyLabel: string;
  contactJobLabel: string;
  saveContactBtn: string;
  deleteContactBtn: string;
  groupMembersCountSuffix: string;
  externalAllowedBadge: string;
  internalOnlyBadge: string;
  stickyNotesHeading: string;
  addNoteBtn: string;
  noteTitlePlaceholder: string;
  noteContentPlaceholder: string;
  deleteAction: string;

  // Notifications
  notificationsTitle: string;
  markAllReadBtn: string;
  noNotifications: string;

  // Extended Admin Governance, Delegation, Groups & Domains
  delegatesAndAliasesTitle: string;
  manageMailboxBtn: string;
  closePanelBtn: string;
  delegatesLabel: string;
  addDelegatePlaceholder: string;
  aliasesLabel: string;
  addAliasPlaceholder: string;
  addBtn: string;
  distributionGroupsTitle: string;
  createGroupTitle: string;
  groupNameLabel: string;
  groupMembersPlaceholder: string;
  createGroupBtn: string;
  addDomainTitle: string;
  domainInputPlaceholder: string;
  addDomainBtn: string;
  verifyDnsBtn: string;
  rotateDkimBtn: string;
  dmarcPolicyLabel: string;
  tenantPolicyTitle: string;
  retentionDaysLabel: string;
  planLabel: string;
  savePolicyBtn: string;
  rbacTitle: string;
  roleAdmin: string;
  roleAuditor: string;
  roleHelpdesk: string;
  roleUser: string;
  addMemberPlaceholder: string;
  allowExternalGroupLabel: string;
  groupDescriptionPlaceholder: string;
  rbacUserHeader: string;
  rbacRoleHeader: string;
  thActions: string;
  planStandard: string;
  planEnterprise: string;
  planSovereign: string;
  policyUpdatedNotice: string;
  dmarcNone: string;
  dmarcQuarantine: string;
  dmarcReject: string;

  // UX Enhancements, Command Bar, Toasts, Inspection & Coolify/SMTP Console
  toastMailSent: string;
  toastDraftSaved: string;
  toastScheduled: string;
  toastDispatched: string;
  toastFolderEmptied: string;
  toastCopied: string;
  toastQuickReplySent: string;
  toastTaskCreated: string;
  commandPaletteTitle: string;
  commandPalettePlaceholder: string;
  commandShortcutLabel: string;
  emptyFolderBtn: string;
  confirmEmptyFolderBtn: string;
  sendNowBtn: string;
  selectAllLabel: string;
  clearFiltersBtn: string;
  inspectHeadersBtn: string;
  hideHeadersBtn: string;
  messageIdLabel: string;
  threadIdLabel: string;
  directionLabel: string;
  quickReplyPlaceholder: string;
  sendQuickReplyBtn: string;
  downloadAttachmentLabel: string;
  viewFormattedBtn: string;
  viewPlainTextBtn: string;
  addFilesBtn: string;
  attachmentsListLabel: string;
  templatesLabel: string;
  templateNone: string;
  templateMaintenance: string;
  templateSecurityNotice: string;
  smtpModeStructured: string;
  smtpModeRawMime: string;
  smtpRemoteIpLabel: string;
  smtpHeloHostLabel: string;
  smtpRawMimeLabel: string;
  smtpPresetRawMime: string;
  smtpFilterAll: string;
  smtpFilterDelivered: string;
  smtpFilterQuarantined: string;
  smtpFilterRejected: string;
  smtpFilterQueued: string;
  smtpSearchPlaceholder: string;
  smtpShowRawMimeBtn: string;
  smtpHideRawMimeBtn: string;
  smtpDurationLabel: string;
  copyDnsBtn: string;
  copiedLabel: string;
  exportCsvBtn: string;
  searchMailboxesPlaceholder: string;
  searchAuditPlaceholder: string;
  taskSearchPlaceholder: string;
  allStatusesOption: string;
  statusNotStarted: string;
  statusInProgress: string;
  statusCompleted: string;
  deploymentReadinessTitle: string;
  smtpInboundEndpointLabel: string;
  smtpSubmissionEndpointLabel: string;
  healthEndpointLabel: string;
  liveHealthStatusLabel: string;

  // MCP Server & OAuth 2.0 Console + Consent
  adminMcp: string;
  adminShortMcp: string;
  mcpTitle: string;
  mcpSubtitle: string;
  mcpDiscoveryHeading: string;
  mcpEndpointLabel: string;
  mcpResourceMetaLabel: string;
  mcpAuthMetaLabel: string;
  mcpRegisterEndpointLabel: string;
  mcpClientsHeading: string;
  mcpRegisterClientHeading: string;
  mcpClientNameLabel: string;
  mcpRedirectUriLabel: string;
  mcpAuthMethodLabel: string;
  mcpAuthPublicPkce: string;
  mcpAuthConfidential: string;
  mcpRegisterBtn: string;
  mcpClientRegisteredNotice: string;
  mcpClientSecretOneTimeNotice: string;
  mcpPlaygroundHeading: string;
  mcpPlaygroundSubtitle: string;
  mcpRunPkceBtn: string;
  mcpRefreshTokenBtn: string;
  mcpRevokeTokenBtn: string;
  mcpActiveTokenBadge: string;
  mcpNoActiveToken: string;
  mcpSelectToolLabel: string;
  mcpToolArgsLabel: string;
  mcpExecuteToolBtn: string;
  mcpExecutingBtn: string;
  mcpToolResultLabel: string;
  mcpClientConfigHeading: string;
  mcpScopesHeading: string;
  oauthConsentTitle: string;
  oauthConsentSubtitle: string;
  oauthConsentAppLabel: string;
  oauthConsentRedirectLabel: string;
  oauthConsentIdentityLabel: string;
  oauthConsentScopesLabel: string;
  oauthConsentAuthorizeBtn: string;
  oauthConsentDenyBtn: string;
  oauthConsentInvalidTitle: string;
  oauthConsentInvalidHint: string;
  oauthConsentBackToAdmin: string;

  // Real-Time SMTP Relay & DKIM Transmission Log Viewer
  relayViewerTitle: string;
  relayViewerSubtitle: string;
  relayTabTransmissions: string;
  relayTabIngestion: string;
  relayLivePolling: string;
  relayPolling3s: string;
  relayPolling5s: string;
  relayPolling10s: string;
  relayPollingPaused: string;
  relayTransmitTestBtn: string;
  relayRefreshing: string;
  relayRefreshBtn: string;
  relayExportCsv: string;
  relayExportJson: string;
  relayKpiTotal: string;
  relayKpiDkimRate: string;
  relayKpiAvgLatency: string;
  relayKpiTlsRate: string;
  relaySearchPlaceholder: string;
  relayFilterDirectionAll: string;
  relayFilterDirectionOutbound: string;
  relayFilterDirectionInbound: string;
  relayFilterDirectionInternal: string;
  relayFilterStatusAll: string;
  relayFilterStatusDelivered: string;
  relayFilterStatusQueued: string;
  relayFilterStatusQuarantined: string;
  relayFilterStatusRejected: string;
  relayFilterDkimAll: string;
  relayFilterDkimSigned: string;
  relayFilterDkimPass: string;
  relayFilterDkimFail: string;
  relayFilterDkimNone: string;
  relayFilterTimeAll: string;
  relayFilterTime15m: string;
  relayFilterTime1h: string;
  relayFilterTime24h: string;
  relayClearFilters: string;
  relayThTimestamp: string;
  relayThDirection: string;
  relayThSenderRecipient: string;
  relayThSubject: string;
  relayThDkim: string;
  relayThRelayHost: string;
  relayThLatency: string;
  relayThAction: string;
  relayInspectBtn: string;
  relayDrawerTitle: string;
  relayDrawerClose: string;
  relayDkimCardHeading: string;
  relayDkimStatusSigned: string;
  relayDkimStatusPass: string;
  relayDkimStatusFail: string;
  relayDkimStatusNone: string;
  relayDkimSelectorLabel: string;
  relayDkimDomainLabel: string;
  relayDkimAlgoLabel: string;
  relayDkimKeyLengthLabel: string;
  relayDkimCanonLabel: string;
  relayDkimSignatureHeaderLabel: string;
  relayDkimDnsVerifiedBadge: string;
  relayRouteHeading: string;
  relayRouteHostLabel: string;
  relayRouteTlsLabel: string;
  relayRouteClientIpLabel: string;
  relayRouteHeloLabel: string;
  relayRouteDurationLabel: string;
  relayTranscriptHeading: string;
  relayTranscriptClientLabel: string;
  relayTranscriptServerLabel: string;
  relayCopyTranscriptBtn: string;
  relayAuthResultsHeading: string;
  relayTestModalTitle: string;
  relayTestRecipientLabel: string;
  relayTestScenarioLabel: string;
  relayTestScenarioStandard: string;
  relayTestScenarioRotate: string;
  relayTestScenarioBounce: string;
  relayTestSubjectLabel: string;
  relayTestExecuteBtn: string;
  relayTestTransmitting: string;
  relayTestSuccessNotice: string;
  relayNoTransmissionsFound: string;
  relayModeLive: string;
  relayModeCapture: string;
  relayFlushQueueBtn: string;
  relayFlushingQueueBtn: string;
  relayRetryBtn: string;
  relayRetryingBtn: string;
  relayFlushSuccessNotice: string;
  relayRetrySuccessNotice: string;
  relayQueueActionFailed: string;

  // Live DNS, DKIM Rotation, SMTP/TLS Probe & Worker Health
  dnsCheckLiveBtn: string;
  dnsCheckingBtn: string;
  dnsCheckAllBtn: string;
  dnsCheckingAllBtn: string;
  dnsOnboardingChecklistTitle: string;
  dnsHostLabel: string;
  dnsValueLabel: string;
  dnsCopyValueBtn: string;
  dnsRotateRsaBtn: string;
  dnsRotatingRsaBtn: string;
  dnsExportBindBtn: string;
  dnsExportCsvBtn: string;
  dnsCopyKeyBtn: string;
  dnsOverallVerified: string;
  dnsOverallPartial: string;
  dnsOverallUnverified: string;
  smtpProbeHeading: string;
  smtpProbeSubtitle: string;
  smtpProbeBtn: string;
  smtpProbingBtn: string;
  smtpProbeConnected: string;
  smtpProbeCaptureMode: string;
  smtpProbeFailed: string;
  smtpProbeHostLabel: string;
  smtpProbeHostPlaceholder: string;
  smtpProbePortLabel: string;
  smtpProbeTlsModeLabel: string;
  smtpProbeTlsStartTls: string;
  smtpProbeTlsImplicit: string;
  smtpProbeTlsPlain: string;
  smtpProbeTestRecipientLabel: string;
  smtpProbeTestRecipientPlaceholder: string;
  smtpProbeSendTestBtn: string;
  smtpProbeServerConfigLabel: string;
  smtpProbeAuthConfigured: string;
  smtpProbeAuthMissing: string;
  smtpProbeCapabilitiesLabel: string;
  smtpProbeCertSubjectLabel: string;
  workerHealthHeading: string;
  workerHealthTicksLabel: string;
  workerHealthOutboxLabel: string;
  workerHealthQueuedLabel: string;
  workerHealthRejectedLabel: string;
  workerHealthDeliveredLabel: string;
  workerHealthRetryPolicyLabel: string;
  workerHealthLastTickLabel: string;
  workerHealthFlushBtn: string;
  failedDeliveryBannerTitle: string;
  failedDeliveryBannerViewBtn: string;

  // Mail Reading, EML, Print, Undo Send, Threads
  downloadEmlBtn: string;
  printEmailBtn: string;
  expandAllThreadBtn: string;
  collapseAllThreadBtn: string;
  undoSendBannerPrefix: string;
  undoSendBtn: string;
  undoSendCancelledNotice: string;

  // Calendar ICS Import & RSVP
  importIcsBtn: string;
  importIcsSuccessPrefix: string;
  importIcsEmptyNotice: string;
  rsvpHeading: string;
  rsvpAcceptBtn: string;
  rsvpTentativeBtn: string;
  rsvpDeclineBtn: string;
  rsvpUpdatedNotice: string;

  // Contacts vCard Import & Export
  importVcfBtn: string;
  exportVcfAllBtn: string;
  exportVcfSingleBtn: string;
  importVcfSuccessPrefix: string;
  importVcfEmptyNotice: string;

  // First-Time Setup Wizard, Deployment, Coolify & Multi-Auth API Keys
  adminSetup: string;
  adminShortSetup: string;
  setupWizardTitle: string;
  setupWizardSubtitle: string;
  setupLaunchBtn: string;
  setupStepChecks: string;
  setupStepOrgAdmin: string;
  setupStepDnsMail: string;
  setupStepDeployMcp: string;
  setupStepComplete: string;
  setupChecksHeading: string;
  setupChecksSubtitle: string;
  setupOrgNameLabel: string;
  setupDomainLabel: string;
  setupAdminNameLabel: string;
  setupAdminEmailLabel: string;
  setupDkimSelectorLabel: string;
  setupDmarcPolicyLabel: string;
  setupLitigationHoldLabel: string;
  setupGenerateMasterKeyLabel: string;
  setupNextBtn: string;
  setupBackBtn: string;
  setupExecuteBootstrapBtn: string;
  setupBootstrappingBtn: string;
  setupSuccessHeading: string;
  setupSuccessBody: string;
  setupMasterKeyWarning: string;
  setupOpenMailBtn: string;
  setupOpenAdminBtn: string;
  deployOneClickHeading: string;
  deployCoolifyHeading: string;
  deployComposeHeading: string;
  deployGitHubActionsHeading: string;
  deployCopyCommandBtn: string;
  apiKeysHeading: string;
  apiKeysSubtitle: string;
  apiKeyNameLabel: string;
  apiKeyCreateBtn: string;
  apiKeyRevokeBtn: string;
  apiKeyPrefixHeader: string;
  apiKeyScopesHeader: string;
  apiKeyCreatedHeader: string;
  apiKeyLastUsedHeader: string;
  multiAuthHeading: string;
  multiAuthSubtitle: string;

  // Quarantine Queue, Preview Drawer & Bulk Actions
  adminShortQuarantine: string;
  quarantineTitle: string;
  quarantineSubtitle: string;
  quarantineKpiTotal: string;
  quarantineKpiDmarc: string;
  quarantineKpiSpfDkim: string;
  quarantineKpiAttachments: string;
  quarantineSearchPlaceholder: string;
  quarantineRefreshBtn: string;
  quarantineRefreshingBtn: string;
  quarantineEmptyTitle: string;
  quarantineEmptyBodyPrefix: string;
  quarantineEmptyBodySuffix: string;
  quarantineNoSubject: string;
  quarantineAttachmentBadgeSuffix: string;
  quarantineFromLabel: string;
  quarantineTargetMailboxLabel: string;
  quarantineReleaseBtn: string;
  quarantineRejectBtn: string;
  quarantinePurgeShortBtn: string;
  quarantineDismissBtn: string;
  quarantineReleasingNotice: string;
  quarantineReleasedNotice: string;
  quarantineReleaseFailedNotice: string;
  quarantineRejectingNotice: string;
  quarantineRejectedNotice: string;
  quarantineRejectFailedNotice: string;
  quarantineSelectAllLabel: string;
  quarantineSelectedSuffix: string;
  quarantineReleaseSelectedBtn: string;
  quarantinePurgeSelectedBtn: string;
  quarantinePreviewBtn: string;
  quarantineDrawerTitle: string;
  quarantineDrawerClose: string;
  quarantineDrawerAuthHeading: string;
  quarantineDrawerBodyHeading: string;
  quarantineDrawerTranscriptHeading: string;
  quarantineDrawerNoTranscript: string;
  quarantineDrawerClientIpLabel: string;
  quarantineDrawerTlsLabel: string;
  quarantineDrawerHeloLabel: string;
  quarantineDrawerSpamLabel: string;
  quarantineDrawerDiagnosticLabel: string;
  quarantineDrawerRecipientsLabel: string;
  quarantineDrawerPlainBtn: string;
  quarantineDrawerHtmlBtn: string;

  // Search Operator Chips, Date Range, Pinning & Quick Reply
  searchFilterLabel: string;
  chipHasAttachments: string;
  chipUnread: string;
  chipFlagged: string;
  chipPinned: string;
  chipHighPriority: string;
  dateAfterLabel: string;
  dateBeforeLabel: string;
  searchMatchCountPrefix: string;
  searchMatchCountSuffix: string;
  searchClearAllBtn: string;
  pinnedBadgeLabel: string;
  pinMessageTitle: string;
  unpinMessageTitle: string;
  quickLabel: string;
  cannedConfirmed: string;
  cannedReviewing: string;
  cannedLookingInto: string;
  cannedReceived: string;
  ctrlEnterHint: string;
  quickReplyModeReply: string;
  quickReplyModeReplyAll: string;
  attachmentDownloadFailed: string;
  attachmentFileTooLarge: string;
  attachmentQuarantinedError: string;

  // Compose Rich-Text Toolbar & Signature Preview
  composeSignaturePreviewLabel: string;
  composeSignatureWillAppend: string;
  toolbarBold: string;
  toolbarItalic: string;
  toolbarUnderline: string;
  toolbarBulletList: string;
  toolbarNumberedList: string;
  toolbarLink: string;
  toolbarClearFormat: string;
  toolbarLinkUrlPlaceholder: string;
  toolbarLinkApplyBtn: string;
  toolbarLinkCancelBtn: string;

  // Live SSE Toast Fallbacks
  sseEmailReceivedFallback: string;
  sseQuarantineUpdatedFallback: string;
  sseCalendarUpdatedFallback: string;
  sseTaskUpdatedFallback: string;
  sseContactUpdatedFallback: string;

  // Auth Session, Persona Switcher & Optional Sign-In Gate
  authSignInBtn: string;
  authSignOutBtn: string;
  authPersonaLabel: string;
  authGateActive: string;
  authInstantMode: string;
  authSignInModalTitle: string;
  authEmailLabel: string;
  authPasswordLabel: string;
  authSubmitBtn: string;
  authAccessDenied: string;
  authGateToggleLabel: string;
  authSetPasswordTitle: string;
  authNewPasswordLabel: string;
  authUpdatePasswordBtn: string;
  authPasswordUpdatedNotice: string;
  authPasswordSetBadge: string;
  authNoPasswordBadge: string;

  // Mail Snooze, Saved Search Filters & Keyboard Shortcuts
  snoozeBtn: string;
  snoozeLaterToday: string;
  snoozeTomorrow: string;
  snoozeNextWeek: string;
  wakeMessageBtn: string;
  snoozedBadge: string;
  snoozedNoticePrefix: string;
  saveSearchBtn: string;
  savedFiltersLabel: string;
  savedFilterNamePlaceholder: string;
  shortcutsBtn: string;
  shortcutsTitle: string;
  shortcutsHint: string;

  // Calendar Week Navigation & Recurring Badge
  prevWeekBtn: string;
  todayWeekBtn: string;
  nextWeekBtn: string;
  recurringBadge: string;

  // Compose Drag-Drop, Inline Raster Images & Send As / Send on Behalf
  dropFilesHint: string;
  insertInlineImageBtn: string;
  inlineImageTooLarge: string;
  inlineImageBlocked: string;
  sendAsLabel: string;
  sendOnBehalfLabel: string;

  // Admin Compliance, Retention, eDiscovery, Rule Simulator & API Keys
  navCompliance: string;
  adminShortCompliance: string;
  complianceTitle: string;
  retentionPoliciesTitle: string;
  retentionPolicyNamePlaceholder: string;
  createRetentionBtn: string;
  retentionActionArchive: string;
  retentionActionDelete: string;
  retentionActionHold: string;
  dryRunSweepBtn: string;
  executeSweepBtn: string;
  retentionSweepSummaryPrefix: string;
  retentionSkippedHoldSuffix: string;
  ediscoveryTitle: string;
  ediscoveryQueryPlaceholder: string;
  ediscoverySearchBtn: string;
  ediscoveryHoldOnly: string;
  exportJsonBtn: string;
  exportMboxBtn: string;
  exportEmlZipBtn: string;
  exportRowEmlBtn: string;
  ediscoveryExportingLabel: string;
  ediscoveryExportDoneNotice: string;
  aiSummarizeBtn: string;
  aiSummarizingBtn: string;
  aiBriefTitle: string;
  aiKeyPointsLabel: string;
  aiActionItemsLabel: string;
  aiSuggestedIntentLabel: string;
  aiAddTaskBtn: string;
  aiDraftReplyLabel: string;
  aiToneProfessional: string;
  aiToneConcise: string;
  aiToneFriendly: string;
  aiToneExecutive: string;
  aiComposeBarLabel: string;
  aiInstructionPlaceholder: string;
  aiGenerateDraftBtn: string;
  aiGeneratingDraftBtn: string;
  aiCloseBriefLabel: string;
  apiKeysTitle: string;
  apiKeyNamePlaceholder: string;
  createApiKeyBtn: string;
  revokeApiKeyBtn: string;
  apiKeyCreatedWarning: string;
  delegateAccessLevelLabel: string;
  accessLevelFull: string;
  accessLevelSendAs: string;
  accessLevelSendOnBehalf: string;
  accessLevelReadOnly: string;
  ruleSimulatorTitle: string;
  simEnvelopeFromLabel: string;
  simSubjectLabel: string;
  simAttachmentsLabel: string;
  runRuleSimBtn: string;
  simVerdictDelivered: string;
  simVerdictQuarantined: string;
  simVerdictRejected: string;

  // MFA, Sessions, Lockout & User Lifecycle
  mfaSessionsBtn: string;
  mfaSessionsTitle: string;
  mfaSectionTitle: string;
  mfaStatusEnabled: string;
  mfaStatusDisabled: string;
  mfaSetupStartBtn: string;
  mfaScanQrInstruction: string;
  mfaManualSecretLabel: string;
  mfaCodeInputLabel: string;
  mfaCodePlaceholder: string;
  mfaVerifyActivateBtn: string;
  mfaDisableBtn: string;
  mfaDisablePrompt: string;
  mfaRecoveryCodesTitle: string;
  mfaRecoveryCodesWarning: string;
  mfaRegenerateCodesBtn: string;
  mfaCopyAllCodesBtn: string;
  mfaChallengePrompt: string;
  mfaRecoveryOrCodeHint: string;
  mfaVerifySignInBtn: string;
  sessionsSectionTitle: string;
  sessionsTab: string;
  sessionsDescription: string;
  sessionsSummaryActive: string;
  sessionsSummaryRemote: string;
  sessionsSearchPlaceholder: string;
  sessionsRefreshBtn: string;
  sessionsLoadingLabel: string;
  sessionCurrentBadge: string;
  sessionRemoteBadge: string;
  sessionIpLabel: string;
  sessionSignedInLabel: string;
  sessionExpiresLabel: string;
  sessionExpiresInDays: string;
  sessionExpiresInHours: string;
  sessionExpiresSoon: string;
  sessionExpiredLabel: string;
  sessionRevokeBtn: string;
  sessionRevokeConfirmBtn: string;
  sessionRevokeCurrentWarning: string;
  sessionRevokeOthersBtn: string;
  sessionRevokeOthersConfirmBtn: string;
  sessionRevokedNotice: string;
  sessionOthersRevokedPrefix: string;
  sessionNoOtherActive: string;
  sessionNoMatches: string;
  sessionSignInRequiredNotice: string;
  sessionLoadError: string;
  sessionRevokeError: string;
  sessionUnknownDevice: string;
  userLifecycleTitle: string;
  userStatusActive: string;
  userStatusSuspended: string;
  userStatusLocked: string;
  userSuspendBtn: string;
  userActivateBtn: string;
  userUnlockBtn: string;
  userResetMfaBtn: string;
  userMfaBadgeOn: string;
  userMfaBadgeOff: string;
  userFailedAttemptsSuffix: string;

  // Worker Automation, Quotas & DMARC RUA Reports
  workerSnoozesWokenLabel: string;
  workerRetentionLabel: string;
  mailboxQuotaLabel: string;
  mailboxQuotaSaveBtn: string;
  mailboxQuotaUpdatedNotice: string;
  mailboxStorageUsedLabel: string;
  dmarcReportsTitle: string;
  dmarcLoadSampleBtn: string;
  dmarcUploadXmlBtn: string;
  dmarcPasteXmlLabel: string;
  dmarcParseXmlBtn: string;
  dmarcAlignmentRateLabel: string;
  dmarcPassedLabel: string;
  dmarcFailedLabel: string;
  dmarcTotalMsgsLabel: string;
  dmarcNoReportsHint: string;

  // Threat Intelligence & Domain Reputation
  threatIntelHeading: string;
  threatIntelSubtitle: string;
  domainReputationHeading: string;
  reputationScoreLabel: string;
  deliveredOutboundLabel: string;
  spamComplaintRateLabel: string;
  tlsSuccessRateLabel: string;
  threatIndicatorsLabel: string;
  severityLabel: string;
  confidenceLabel: string;

  // Notes Workspace, Templates Tab, Schedule Presets & Calendar ICS Sharing
  navNotes: string;
  notesTitle: string;
  notesSubtitle: string;
  notesSearchPlaceholder: string;
  noteNewHeading: string;
  noteSendViaEmailBtn: string;
  noteSaveBtn: string;
  noteEmptyState: string;
  templatesTab: string;
  templatesManageHeading: string;
  templateNamePlaceholder: string;
  templateSubjectPlaceholder: string;
  templateBodyPlaceholder: string;
  templateSaveBtn: string;
  templateEmptyHint: string;
  customTemplatesHeading: string;
  customTemplatesDescription: string;
  loadingPlaceholder: string;
  noCustomTemplatesYet: string;
  editAction: string;
  editTemplateTitle: string;
  createTemplateTitle: string;
  cancelAction: string;
  saveTemplateBtn: string;
  createTemplateBtn: string;
  schedulePresetTomorrowBtn: string;
  schedulePresetNextMonBtn: string;
  calendarShareBtn: string;
  calendarShareTitle: string;
  calendarFeedHeading: string;
  calendarFeedEnableBtn: string;
  calendarFeedRotateBtn: string;
  calendarFeedRevokeBtn: string;
  calendarFeedDisabledHint: string;
  calendarPermissionsHeading: string;
  calendarShareUserPlaceholder: string;
  calendarPermFreeBusy: string;
  calendarPermReadDetails: string;
  calendarPermEditor: string;
  calendarPermDelegate: string;
}

export const UI_COPY: Record<Locale, UiDictionary> = {
  en: {
    brand: 'Vanguard Exchange',
    brandShort: 'Vanguard',
    adminBrand: 'Vanguard Admin Center',
    adminBrandShort: 'Admin',
    navMail: 'Mail',
    navCalendar: 'Calendar',
    navContacts: 'People',
    navTasks: 'To Do',
    openAdminPortal: 'Admin Console',
    openUserPortal: 'User Mail App',
    openUserPortalShort: 'Mail App',
    newMessage: 'New mail',
    composeShort: 'Compose',
    searchPlaceholder: 'Search mail, senders, or message ID...',
    tenantLabel: 'Tenant',
    managedOrganization: 'Managed Organization',
    primaryMailboxLabel: 'Primary Mailbox',
    accountSettingsTitle: 'Account & Display Settings',
    adminSettingsTitle: 'Managed Tenant & Settings',
    closeSettings: 'Close settings',
    favorites: 'Favorites',
    folders: 'Folders',
    foldersAndMailboxes: 'Folders & Mailboxes',
    chooseFolder: 'Choose mail folder',
    inbox: 'Inbox',
    sent: 'Sent Items',
    drafts: 'Drafts',
    archive: 'Archive',
    junk: 'Junk Email',
    deleted: 'Deleted Items',
    sharedMailboxes: 'Shared Mailboxes',
    allTenantMailboxes: 'All Tenant Mailboxes',
    allMessages: 'All',
    unreadOnly: 'Unread',
    flaggedOnly: 'Flagged',
    unreadBadge: 'Unread',
    unreadCountSuffix: 'unread',
    msgsCountSuffix: 'msgs',
    selectedCountSuffix: 'selected',
    clearSelection: 'Clear',
    highImportance: 'High Importance',
    reply: 'Reply',
    replyAll: 'Reply all',
    forward: 'Forward',
    moveToArchive: 'Archive',
    moveToJunk: 'Report',
    deleteMsg: 'Delete',
    markUnread: 'Mark unread',
    markRead: 'Mark read',
    flagMsg: 'Flag',
    unflagMsg: 'Clear flag',
    backToFolderPrefix: 'Back to',
    spamScoreLabel: 'Spam Score',
    toLabel: 'To',
    ccLabel: 'Cc',
    cleanScanStatus: 'CLEAN',
    quarantinedScanStatus: 'QUARANTINED',
    emptyFolderTitle: 'Nothing in this folder',
    emptyFolderBody: 'Messages routed here or matching your current filter will appear here.',
    selectMessagePrompt: 'Select an item to read',
    darkMode: 'Dark',
    lightMode: 'Light',
    switchLanguage: 'العربية',

    composeNewTitle: 'New Message',
    composeReplyTitle: 'Reply to Message',
    composeForwardTitle: 'Forward Message',
    fromMailbox: 'From Mailbox',
    importance: 'Importance',
    importanceNormal: 'Normal',
    importanceHigh: 'High Priority',
    importanceLow: 'Low',
    composeTo: 'To',
    composeCc: 'Cc',
    composeSubject: 'Subject',
    composeSubjectPlaceholder: 'Add a subject',
    composeBodyLabel: 'Message Body',
    composeBodyPlaceholder: 'Write your message or paste security notes...',
    attachFileName: 'Attach file name:',
    discard: 'Discard',
    send: 'Send',
    sending: 'Sending...',
    errRecipientRequired: 'Enter at least one recipient email address.',
    errSubjectRequired: 'Subject is required.',
    errBodyRequired: 'Message body cannot be empty.',
    errSendFailed: 'Failed to transmit message',
    originalMessageDivider: '--- Original Message ---',
    originalFrom: 'From',
    originalSubject: 'Subject',

    calendarTitle: 'Outlook Calendar & Resource Scheduling',
    calendarSubtitle: 'Work week grid, free/busy availability, and room reservations',
    workWeekTab: 'Work week',
    agendaTab: 'Agenda',
    roomsTab: 'Rooms',
    noMeetings: 'No meetings',
    rsvpAccept: 'Accept',
    rsvpTentative: 'Tentative',
    rsvpDecline: 'Decline',
    rsvpStatusAccepted: 'Accepted',
    rsvpStatusTentative: 'Tentative',
    rsvpStatusDeclined: 'Declined',
    rsvpStatusPending: 'Pending',
    noRoomsProvisioned: 'No room or equipment mailboxes provisioned in this organization yet.',
    autoAcceptActive: 'Auto-Accept Policy Active',
    newEventTitle: 'New Event & Room Booking',
    eventTitleLabel: 'Title',
    eventTitlePlaceholder: 'Transport Security Architecture Sync',
    eventLocationLabel: 'Location',
    defaultEventLocation: 'Executive Conference Bridge',
    bookRoomLabel: 'Book Room Mailbox (optional)',
    noneOption: 'None',
    startLabel: 'Start',
    endLabel: 'End',
    inviteAttendeesLabel: 'Invite attendees',
    saveAndSendInvite: 'Save & Send Invite',
    schedulingEvent: 'Scheduling...',

    peopleTitle: 'People & Global Address List',
    peopleSubtitle: 'Tenant-isolated organization directory and partner contacts',
    searchPeoplePlaceholder: 'Search people...',
    peopleTabAll: 'All',
    peopleTabDirectory: 'Directory',
    peopleTabExternal: 'External',
    emailAction: 'Email',
    sendMailToPrefix: 'Send mail to',
    selectContactPrompt: 'Select a contact to inspect organization profile details.',
    verifiedDirectoryUser: 'Verified Directory User',

    tasksTitle: 'To Do & Follow-Ups',
    tasksSubtitle: 'Assigned action items and compliance reminders scoped to your tenant',
    priorityLabel: 'Priority',
    dueLabel: 'Due',
    priorityLow: 'Low',
    priorityMedium: 'Medium',
    priorityHigh: 'High',
    priorityUrgent: 'Urgent',
    completedSection: 'Completed',
    addTaskHeading: 'Add a task',
    taskTitleLabel: 'Task Title',
    taskTitlePlaceholder: 'Verify inbound MX failover',
    dueDateLabel: 'Due Date',
    addTaskButton: 'Add Task',

    adminOverview: 'Overview',
    adminMailboxes: 'Mailboxes & Quotas',
    adminDomains: 'Domains & DNS',
    adminRulesAudit: 'Rules & Audit',
    adminQuarantineQueue: 'Quarantine Queue',
    adminTransport: 'SMTP Transport',
    adminArchitecture: 'Architecture',
    adminShortMailboxes: 'Mailboxes',
    adminShortDomains: 'DNS',
    adminShortRules: 'Rules',
    adminShortTransport: 'SMTP',
    adminShortArchitecture: 'Arch',
    mailboxesCountWord: 'mailboxes',
    domainsCountWord: 'domains',
    kpiActiveMailboxes: 'Active Mailboxes',
    kpiLicensedUsers: 'licensed users',
    kpiStorageUtilization: 'Storage Utilization',
    kpiVerifiedDomains: 'Verified Domains',
    kpiAuthRecordsActive: 'SPF / DKIM / DMARC active',
    kpiComplianceRetention: 'Compliance Retention',
    daysSuffix: 'd',
    mfaEnforcedLabel: 'MFA Enforced',
    mfaYes: 'Yes',
    mfaOptional: 'Optional',
    orgMailboxesTitle: 'Organization Mailboxes & Quotas',
    thMailbox: 'Mailbox',
    thType: 'Type',
    thUsedQuota: 'Used / Quota',
    thLitigationHold: 'Litigation Hold',
    holdActive: 'Hold Active',
    enableHold: 'Enable Hold',
    provisionMailboxTitle: 'Provision Tenant Mailbox',
    displayNameLabel: 'Display Name',
    displayNamePlaceholder: 'Flight Readiness Desk',
    localPartLabel: 'Local Part',
    domainLabel: 'Domain',
    mailboxTypeLabel: 'Mailbox Type',
    mailboxTypeUser: 'User Mailbox',
    mailboxTypeShared: 'Shared Mailbox',
    mailboxTypeRoom: 'Room Resource',
    mailboxTypeEquipment: 'Equipment Resource',
    createMailboxButton: 'Create Mailbox',
    acceptedDomainsTitle: 'Accepted Domains & DNS Authentication Records',
    primaryBadge: 'Primary',
    mxPriorityLabel: 'Priority 10',
    dkimSelectorLabel: 'DKIM Selector',
    domainVerified: 'VERIFIED',
    domainPending: 'PENDING',
    transportRulesTitle: 'Exchange Transport Rules',
    ruleDirectionInbound: 'INBOUND',
    ruleDirectionOutbound: 'OUTBOUND',
    ruleDirectionAll: 'ALL',
    ruleConditionPrefix: 'If',
    ruleEnabled: 'Enabled',
    ruleDisabled: 'Disabled',
    addTransportRule: 'Add Transport Rule',
    ruleNamePlaceholder: 'Rule name',
    ruleConditionPlaceholder: 'Condition (e.g. Header contains X-Urgent)',
    ruleActionPlaceholder: 'Action (e.g. Copy to legal-hold@)',
    createTransportRule: 'Create Transport Rule',
    tenantAuditLogTitle: 'Tenant Audit Log',
    auditActorLabel: 'Actor',
    auditIpLabel: 'IP',
    prismaIsolationTitle: 'Prisma Multi-Tenant Isolation Model',
    prismaIsolationBodyPrefix: 'Every tenant-owned model',
    prismaIsolationBodyMiddle: 'carries a mandatory',
    prismaIsolationBodySuffix: 'foreign key, composite unique keys, and strict tenant isolation enforcement.',
    nestBoundariesTitle: 'NestJS Backend Domain Boundaries (20 Modules)',
    thModule: 'Module',
    thBoundedContext: 'Bounded Context',
    thOwnedModels: 'Owned Prisma Models',
    thIsolationRule: 'Tenant Isolation Rule',
    statelessAdapter: 'Stateless Adapter',
    modelsPrefix: 'Models',
    isolationPrefix: 'Isolation',

    smtpPipelineTitle: 'SMTP Ingestion Pipeline (apps/mail-server)',
    smtpPipelineSubtitle:
      'Builds RFC 5322 MIME via Nodemailer, parses with mailparser, verifies tenant isolation, and signs HMAC-SHA256 for backend ingestion.',
    smtpScenariosLabel: 'Scenarios:',
    smtpPresetValid: 'Valid Inbound Partner',
    smtpPresetQuarantine: 'Malware & DMARC Fail',
    smtpPresetCrossTenant: 'Cross-Tenant 550 Reject',
    smtpFromLabel: 'MAIL FROM (Envelope Sender)',
    smtpToLabel: 'RCPT TO (Tenant Recipient)',
    smtpSubjectLabel: 'Subject',
    smtpAuthHeaderLabel: 'Authentication-Results Header',
    smtpAttachmentLabel: 'Simulated Attachment Filename (optional; .ps1/.exe triggers quarantine)',
    smtpBodyLabel: 'Body Text',
    smtpExecuteButton: 'Execute SMTP Ingestion',
    smtpIngestingButton: 'Ingesting MIME Stream...',
    smtpAcceptedTitle: 'Accepted & Routed to Tenant Mailbox',
    smtpRejectedTitle: 'Rejected at SMTP Boundary',
    smtpOrganizationLabel: 'Organization',
    smtpTargetFolderLabel: 'Target Folder',
    smtpHmacVerifiedLabel: 'HMAC Verified',
    smtpRulesAppliedLabel: 'Rules Applied',
    smtpDiagnosticsTitle: 'Mail Delivery & Queue Diagnostics',
    smtpDiagnosticsSubtitle: 'Real-time SMTP transaction log scoped exclusively to this organization',
    unitByte: 'B',
    unitKb: 'KB',
    unitMb: 'MB',
    unitGb: 'GB',

    outbox: 'Outbox / Scheduled',
    customFoldersHeading: 'Custom Folders',
    newFolderPlaceholder: 'New folder name',
    createFolderBtn: 'Add',
    conversationThreadsToggle: 'Threads',
    filtersToggle: 'Filters',
    hasAttachmentsFilter: 'Attachments',
    allPrioritiesOption: 'All priorities',
    allCategoriesOption: 'All categories',
    addCategoryAction: 'Category',
    moveToCustomFolder: 'Move to folder',
    createTaskFromEmail: 'Create task',
    resumeDraft: 'Resume draft',
    threadRepliesCountSuffix: 'in thread',
    bccLabel: 'Bcc',
    scheduledLabel: 'Scheduled',
    readReceiptBadge: 'Read receipt',
    mailboxSettingsBtn: 'Mail rules & signature',
    mailboxSettingsTitle: 'Mailbox Automation, Signature & Out of Office',
    signatureTab: 'Signature',
    oofTab: 'Automatic Replies',
    inboxRulesTab: 'Inbox Rules',
    signatureLabel: 'Email signature appended to outbound messages',
    autoAppendSignatureLabel: 'Automatically include my signature on outgoing mail',
    savePreferencesBtn: 'Save preferences',
    oofEnabledLabel: 'Send automatic replies for incoming tenant mail',
    oofSubjectLabel: 'Auto-reply subject prefix',
    oofMessageLabel: 'Auto-reply message',
    ruleFromContainsLabel: 'Sender contains',
    ruleSubjectContainsLabel: 'Subject contains',
    ruleMoveFolderLabel: 'Move to custom folder (optional)',
    ruleAddCategoryLabel: 'Apply category (optional)',
    ruleMarkAsReadLabel: 'Mark message as read',
    addPersonalRuleBtn: 'Create Inbox Rule',
    noPersonalRules: 'No personal inbox automation rules configured yet.',

    showBccBtn: 'Bcc',
    composeBcc: 'Bcc',
    scheduleSendToggle: 'Schedule send',
    scheduleDateTimeLabel: 'Send at (UTC)',
    readReceiptLabel: 'Request read receipt',
    appendSignatureCheckbox: 'Append signature',
    saveDraftBtn: 'Save draft',
    scheduleSendBtn: 'Schedule',

    freeBusyClear: 'All attendees and selected rooms are available.',
    freeBusyConflictTitle: 'Free/Busy conflict detected:',
    showAsLabel: 'Show as',
    showAsBusy: 'Busy',
    showAsTentative: 'Tentative',
    showAsFree: 'Free',
    showAsOof: 'Out of Office',
    recurrenceLabel: 'Recurrence',
    recurrenceNone: 'Does not repeat',
    recurrenceDaily: 'Daily',
    recurrenceWeekly: 'Weekly',
    recurrenceMonthly: 'Monthly',
    exportIcsBtn: 'Export .ics',
    cancelMeetingBtn: 'Cancel',

    peopleTabGroups: 'Distribution Lists',
    newContactBtn: 'New Contact',
    newContactTitle: 'Add Personal Contact',
    contactNameLabel: 'Full Name',
    contactEmailLabel: 'Email Address',
    contactPhoneLabel: 'Phone',
    contactCompanyLabel: 'Company',
    contactJobLabel: 'Job Title',
    saveContactBtn: 'Save Contact',
    deleteContactBtn: 'Remove',
    groupMembersCountSuffix: 'members',
    externalAllowedBadge: 'External Allowed',
    internalOnlyBadge: 'Internal Only',
    stickyNotesHeading: 'Sticky Notes',
    addNoteBtn: 'Add Note',
    noteTitlePlaceholder: 'Note title',
    noteContentPlaceholder: 'Write quick operational note...',
    deleteAction: 'Delete',

    notificationsTitle: 'Notifications',
    markAllReadBtn: 'Mark all read',
    noNotifications: 'All caught up — zero unread notifications.',

    delegatesAndAliasesTitle: 'Mailbox Delegation & SMTP Aliases',
    manageMailboxBtn: 'Manage',
    closePanelBtn: 'Close',
    delegatesLabel: 'Delegates (Full Access / Send As)',
    addDelegatePlaceholder: 'delegate@domain.com',
    aliasesLabel: 'SMTP Proxy Aliases',
    addAliasPlaceholder: 'alias@domain.com',
    addBtn: 'Add',
    distributionGroupsTitle: 'Distribution Lists & Group Mailboxes',
    createGroupTitle: 'Create Distribution List',
    groupNameLabel: 'Group Display Name',
    groupMembersPlaceholder: 'Comma-separated member emails',
    createGroupBtn: 'Create Group',
    addDomainTitle: 'Register Accepted Domain',
    domainInputPlaceholder: 'sub.organization.com',
    addDomainBtn: 'Add Domain',
    verifyDnsBtn: 'Verify DNS',
    rotateDkimBtn: 'Rotate DKIM Key',
    dmarcPolicyLabel: 'DMARC Policy',
    tenantPolicyTitle: 'Tenant Security Policy & RBAC Governance',
    retentionDaysLabel: 'Retention (days)',
    planLabel: 'Tenant Plan',
    savePolicyBtn: 'Apply Policy',
    rbacTitle: 'Role-Based Access Control (RBAC)',
    roleAdmin: 'Org Admin',
    roleAuditor: 'Security Auditor',
    roleHelpdesk: 'Helpdesk',
    roleUser: 'Standard User',
    addMemberPlaceholder: 'member@domain.com',
    allowExternalGroupLabel: 'Allow external senders',
    groupDescriptionPlaceholder: 'Group purpose or routing scope',
    rbacUserHeader: 'User',
    rbacRoleHeader: 'Assigned Role',
    thActions: 'Actions',
    planStandard: 'STANDARD',
    planEnterprise: 'ENTERPRISE',
    planSovereign: 'SOVEREIGN',
    policyUpdatedNotice: 'Tenant policy saved',
    dmarcNone: 'p=none (Monitor)',
    dmarcQuarantine: 'p=quarantine',
    dmarcReject: 'p=reject',

    toastMailSent: 'Message sent successfully',
    toastDraftSaved: 'Draft saved',
    toastScheduled: 'Message queued in Outbox',
    toastDispatched: 'Scheduled message dispatched now',
    toastFolderEmptied: 'Folder emptied',
    toastCopied: 'Copied to clipboard',
    toastQuickReplySent: 'Quick reply sent',
    toastTaskCreated: 'Follow-up task created',
    commandPaletteTitle: 'Quick Command Bar',
    commandPalettePlaceholder: 'Jump to view, folder, or compose...',
    commandShortcutLabel: 'Quick Nav',
    emptyFolderBtn: 'Empty folder',
    confirmEmptyFolderBtn: 'Confirm empty',
    sendNowBtn: 'Send now',
    selectAllLabel: 'Select all',
    clearFiltersBtn: 'Reset',
    inspectHeadersBtn: 'MIME & Auth Headers',
    hideHeadersBtn: 'Hide Headers',
    messageIdLabel: 'Message-ID',
    threadIdLabel: 'Thread-ID',
    directionLabel: 'Direction',
    quickReplyPlaceholder: 'Write a quick reply to this thread...',
    sendQuickReplyBtn: 'Send reply',
    downloadAttachmentLabel: 'Download',
    viewFormattedBtn: 'Formatted',
    viewPlainTextBtn: 'Plain text',
    addFilesBtn: 'Attach files',
    attachmentsListLabel: 'Attachments',
    templatesLabel: 'Template',
    templateNone: 'Blank message',
    templateMaintenance: 'SMTP Maintenance Window',
    templateSecurityNotice: 'DMARC & TLS Security Advisory',
    smtpModeStructured: 'Structured Envelope',
    smtpModeRawMime: 'Raw RFC 5322 MIME',
    smtpRemoteIpLabel: 'Client Remote IP',
    smtpHeloHostLabel: 'HELO / EHLO Host',
    smtpRawMimeLabel: 'Raw RFC 5322 MIME Stream',
    smtpPresetRawMime: 'Raw RFC 5322 Sample',
    smtpFilterAll: 'All',
    smtpFilterDelivered: 'Delivered',
    smtpFilterQuarantined: 'Quarantined',
    smtpFilterRejected: 'Rejected',
    smtpFilterQueued: 'Queued',
    smtpSearchPlaceholder: 'Filter by sender, recipient, or diagnostic...',
    smtpShowRawMimeBtn: 'View Raw MIME',
    smtpHideRawMimeBtn: 'Hide Raw MIME',
    smtpDurationLabel: 'Processed in',
    copyDnsBtn: 'Copy DNS Bundle',
    copiedLabel: 'Copied',
    exportCsvBtn: 'Export CSV',
    searchMailboxesPlaceholder: 'Search mailboxes or addresses...',
    searchAuditPlaceholder: 'Filter audit log...',
    taskSearchPlaceholder: 'Search tasks...',
    allStatusesOption: 'All statuses',
    statusNotStarted: 'Not started',
    statusInProgress: 'In progress',
    statusCompleted: 'Completed',
    deploymentReadinessTitle: 'Transport & Container Health',
    smtpInboundEndpointLabel: 'Inbound SMTP Ingestion',
    smtpSubmissionEndpointLabel: 'Authenticated Submission (STARTTLS)',
    healthEndpointLabel: 'Readiness & Health Probe',
    liveHealthStatusLabel: 'Healthy',

    adminMcp: 'MCP & OAuth2',
    adminShortMcp: 'MCP',
    mcpTitle: 'Model Context Protocol (MCP) Server & OAuth 2.0',
    mcpSubtitle:
      'Streamable HTTP JSON-RPC 2.0 transport secured by OAuth 2.1 Authorization Code + PKCE (S256), RFC 9728 discovery, and tenant-scoped JWT verification.',
    mcpDiscoveryHeading: 'Discovery & Transport Endpoints',
    mcpEndpointLabel: 'Streamable HTTP MCP Endpoint',
    mcpResourceMetaLabel: 'Protected Resource Metadata (RFC 9728)',
    mcpAuthMetaLabel: 'Authorization Server Metadata (RFC 8414)',
    mcpRegisterEndpointLabel: 'Dynamic Client Registration (RFC 7591)',
    mcpClientsHeading: 'Registered OAuth 2.0 Clients',
    mcpRegisterClientHeading: 'Dynamic Client Registration',
    mcpClientNameLabel: 'Client Application Name',
    mcpRedirectUriLabel: 'Redirect URI (HTTPS or localhost)',
    mcpAuthMethodLabel: 'Token Auth Method',
    mcpAuthPublicPkce: 'Public Client + PKCE (none)',
    mcpAuthConfidential: 'Confidential Client (client_secret_post)',
    mcpRegisterBtn: 'Register OAuth Client',
    mcpClientRegisteredNotice: 'OAuth 2.0 client registered',
    mcpClientSecretOneTimeNotice: 'Copy client_secret now — it is displayed once and never stored in browser storage:',
    mcpPlaygroundHeading: 'Interactive PKCE Flow & MCP Tool Runner',
    mcpPlaygroundSubtitle:
      'Runs S256 PKCE authorization in-memory (tokens never saved to localStorage) and executes tenant-isolated MCP JSON-RPC calls.',
    mcpRunPkceBtn: 'Authorize via PKCE (S256)',
    mcpRefreshTokenBtn: 'Rotate Refresh Token',
    mcpRevokeTokenBtn: 'Revoke Token',
    mcpActiveTokenBadge: 'Bearer Active',
    mcpNoActiveToken: 'Authorize a PKCE session above to inspect live tokens or invoke MCP tools.',
    mcpSelectToolLabel: 'MCP Method / Tool',
    mcpToolArgsLabel: 'Arguments (JSON)',
    mcpExecuteToolBtn: 'Execute MCP Request',
    mcpExecutingBtn: 'Calling /mcp...',
    mcpToolResultLabel: 'JSON-RPC 2.0 Response',
    mcpClientConfigHeading: 'Desktop & IDE MCP Client Config',
    mcpScopesHeading: 'Supported OAuth2 Scopes',
    oauthConsentTitle: 'Authorize MCP Client Access',
    oauthConsentSubtitle:
      'Review the permissions requested for your tenant messaging workspace before issuing an authorization code.',
    oauthConsentAppLabel: 'Requesting Application',
    oauthConsentRedirectLabel: 'Callback Redirect URI',
    oauthConsentIdentityLabel: 'Authorize Tenant Mailbox Identity',
    oauthConsentScopesLabel: 'Requested OAuth 2.0 Scopes',
    oauthConsentAuthorizeBtn: 'Approve & Issue Code',
    oauthConsentDenyBtn: 'Deny Access',
    oauthConsentInvalidTitle: 'Incomplete OAuth 2.0 Authorization Request',
    oauthConsentInvalidHint:
      'Start an authorization flow from an MCP client or the Admin MCP & OAuth2 console with client_id, redirect_uri, and S256 code_challenge.',
    oauthConsentBackToAdmin: 'Open MCP & OAuth2 Console',

    // Real-Time SMTP Relay & DKIM Transmission Log Viewer
    relayViewerTitle: 'SMTP Relay & DKIM Transmission Logs',
    relayViewerSubtitle:
      'Real-time outbound relay telemetry, cryptographic DKIM-Signature verification, and RFC 5321 session transcripts.',
    relayTabTransmissions: 'Relay & DKIM Transmissions',
    relayTabIngestion: 'Inbound Pipeline Simulator',
    relayLivePolling: 'Live',
    relayPolling3s: '3s Live',
    relayPolling5s: '5s Live',
    relayPolling10s: '10s Live',
    relayPollingPaused: 'Paused',
    relayTransmitTestBtn: 'Transmit Relay Test',
    relayRefreshing: 'Updating...',
    relayRefreshBtn: 'Refresh',
    relayExportCsv: 'Export CSV',
    relayExportJson: 'Export JSON',
    relayKpiTotal: 'Total Relayed Messages',
    relayKpiDkimRate: 'DKIM Signing Rate',
    relayKpiAvgLatency: 'Avg Transit Latency',
    relayKpiTlsRate: 'TLS 1.3 Encryption',
    relaySearchPlaceholder: 'Search by sender, recipient, message ID, DKIM selector, or host...',
    relayFilterDirectionAll: 'All Directions',
    relayFilterDirectionOutbound: 'Outbound Relay',
    relayFilterDirectionInbound: 'Inbound Relay',
    relayFilterDirectionInternal: 'Internal Relay',
    relayFilterStatusAll: 'All Statuses',
    relayFilterStatusDelivered: '250 Delivered',
    relayFilterStatusQueued: '250 Queued',
    relayFilterStatusQuarantined: 'Quarantined',
    relayFilterStatusRejected: '550 Rejected',
    relayFilterDkimAll: 'All DKIM',
    relayFilterDkimSigned: 'DKIM Signed',
    relayFilterDkimPass: 'DKIM Pass',
    relayFilterDkimFail: 'DKIM Fail',
    relayFilterDkimNone: 'DKIM None',
    relayFilterTimeAll: 'All Records',
    relayFilterTime15m: 'Last 15m',
    relayFilterTime1h: 'Last 1h',
    relayFilterTime24h: 'Last 24h',
    relayClearFilters: 'Reset Filters',
    relayThTimestamp: 'Timestamp (UTC)',
    relayThDirection: 'Direction',
    relayThSenderRecipient: 'Envelope Sender & Recipient',
    relayThSubject: 'Subject',
    relayThDkim: 'DKIM Status',
    relayThRelayHost: 'Relay Host & TLS',
    relayThLatency: 'Latency',
    relayThAction: 'Details',
    relayInspectBtn: 'Inspect',
    relayDrawerTitle: 'Relay Transmission & Cryptographic Inspection',
    relayDrawerClose: 'Close Inspector',
    relayDkimCardHeading: 'DKIM-Signature Cryptographic Inspection',
    relayDkimStatusSigned: 'DKIM Signed & Aligned (Outbound)',
    relayDkimStatusPass: 'DKIM Signature Verified (Cryptographic Pass)',
    relayDkimStatusFail: 'DKIM Signature Verification Failed',
    relayDkimStatusNone: 'No DKIM Signature Present',
    relayDkimSelectorLabel: 'DKIM Selector (s=)',
    relayDkimDomainLabel: 'Signing Domain (d=)',
    relayDkimAlgoLabel: 'Cryptographic Algorithm (a=)',
    relayDkimKeyLengthLabel: 'Key Length & Format',
    relayDkimCanonLabel: 'Canonicalization (c=)',
    relayDkimSignatureHeaderLabel: 'Full DKIM-Signature Header',
    relayDkimDnsVerifiedBadge: 'Verified in Tenant DNS',
    relayRouteHeading: 'Relay Hop & TLS Security Negotiation',
    relayRouteHostLabel: 'Target Relay Host',
    relayRouteTlsLabel: 'Transport Security',
    relayRouteClientIpLabel: 'Connecting Client IP',
    relayRouteHeloLabel: 'HELO / EHLO Identifier',
    relayRouteDurationLabel: 'Transit Duration',
    relayTranscriptHeading: 'RFC 5321 SMTP Session Dialogue Transcript',
    relayTranscriptClientLabel: 'Client (>)',
    relayTranscriptServerLabel: 'Server (<)',
    relayCopyTranscriptBtn: 'Copy Transcript',
    relayAuthResultsHeading: 'Authentication-Results & Policy Headers',
    relayTestModalTitle: 'Transmit Live Outbound SMTP Relay Test',
    relayTestRecipientLabel: 'Target Recipient Address',
    relayTestScenarioLabel: 'Relay Test Scenario',
    relayTestScenarioStandard: 'Standard Outbound Relay with DKIM Signing',
    relayTestScenarioRotate: 'Rotated Key Selector (vg2026-rot2)',
    relayTestScenarioBounce: 'Bounce Simulation (550 User Unknown)',
    relayTestSubjectLabel: 'Subject Line',
    relayTestExecuteBtn: 'Transmit Relay Probe',
    relayTestTransmitting: 'Transmitting over SMTP...',
    relayTestSuccessNotice: 'Relay probe dispatched successfully',
    relayNoTransmissionsFound: 'No matching relay transmissions found for this filter.',
    relayModeLive: 'Live SMTP Relay',
    relayModeCapture: 'Stream Capture Mode',
    relayFlushQueueBtn: 'Flush Queue',
    relayFlushingQueueBtn: 'Flushing...',
    relayRetryBtn: 'Retry',
    relayRetryingBtn: 'Retrying...',
    relayFlushSuccessNotice: 'Outbound queue flushed successfully',
    relayRetrySuccessNotice: 'Delivery retry dispatched',
    relayQueueActionFailed: 'Queue action failed',

    dnsCheckLiveBtn: 'Check Live DNS',
    dnsCheckingBtn: 'Checking...',
    dnsCheckAllBtn: 'Verify All Domains DNS',
    dnsCheckingAllBtn: 'Verifying All...',
    dnsOnboardingChecklistTitle: 'DNS Onboarding Records',
    dnsHostLabel: 'Host / Name',
    dnsValueLabel: 'Record Value',
    dnsCopyValueBtn: 'Copy Value',
    dnsRotateRsaBtn: 'Generate RSA-2048 DKIM',
    dnsRotatingRsaBtn: 'Generating...',
    dnsExportBindBtn: 'BIND Zone',
    dnsExportCsvBtn: 'DNS CSV',
    dnsCopyKeyBtn: 'Copy TXT',
    dnsOverallVerified: 'All Records Verified',
    dnsOverallPartial: 'Partially Verified',
    dnsOverallUnverified: 'Unverified',
    smtpProbeHeading: 'Outbound SMTP Relay & TLS Connectivity Tester',
    smtpProbeSubtitle: 'Test TCP/STARTTLS negotiation against your configured relay or any external MX endpoint, and optionally dispatch a signed test email.',
    smtpProbeBtn: 'Test Connection',
    smtpProbingBtn: 'Probing Relay...',
    smtpProbeConnected: 'Connected',
    smtpProbeCaptureMode: 'Stream Capture Mode (no live SMTP_RELAY_HOST configured)',
    smtpProbeFailed: 'Probe Failed',
    smtpProbeHostLabel: 'Relay / MX Host (optional override)',
    smtpProbeHostPlaceholder: 'Leave empty to use server SMTP_RELAY_HOST',
    smtpProbePortLabel: 'Port',
    smtpProbeTlsModeLabel: 'Transport Security',
    smtpProbeTlsStartTls: 'STARTTLS (Port 587)',
    smtpProbeTlsImplicit: 'Implicit TLS (Port 465)',
    smtpProbeTlsPlain: 'Plaintext SMTP (Port 25)',
    smtpProbeTestRecipientLabel: 'Test Recipient Email (optional send)',
    smtpProbeTestRecipientPlaceholder: 'probe@external-domain.com',
    smtpProbeSendTestBtn: 'Probe & Send Test Email',
    smtpProbeServerConfigLabel: 'Server Relay Config',
    smtpProbeAuthConfigured: 'SMTP Auth Ready',
    smtpProbeAuthMissing: 'No Relay Auth',
    smtpProbeCapabilitiesLabel: 'EHLO Capabilities',
    smtpProbeCertSubjectLabel: 'TLS Cert CN',
    workerHealthHeading: 'Worker Health & Queue Metrics',
    workerHealthTicksLabel: 'Ticks Completed',
    workerHealthOutboxLabel: 'Scheduled Outbox',
    workerHealthQueuedLabel: 'Queued Retries',
    workerHealthRejectedLabel: 'Rejected / Failed',
    workerHealthDeliveredLabel: 'Delivered',
    workerHealthRetryPolicyLabel: 'Retry Policy',
    workerHealthLastTickLabel: 'Last Tick',
    workerHealthFlushBtn: 'Flush Queue',
    failedDeliveryBannerTitle: 'Outbound delivery attention required',
    failedDeliveryBannerViewBtn: 'Open Relay Log',

    downloadEmlBtn: 'Download .eml',
    printEmailBtn: 'Print',
    expandAllThreadBtn: 'Expand All',
    collapseAllThreadBtn: 'Collapse Earlier',
    undoSendBannerPrefix: 'Sending message in',
    undoSendBtn: 'Undo',
    undoSendCancelledNotice: 'Send cancelled — draft restored',

    importIcsBtn: 'Import .ics',
    importIcsSuccessPrefix: 'Imported calendar event(s):',
    importIcsEmptyNotice: 'No valid VEVENT entries found in this .ics file.',
    rsvpHeading: 'Your RSVP',
    rsvpAcceptBtn: 'Accept',
    rsvpTentativeBtn: 'Tentative',
    rsvpDeclineBtn: 'Decline',
    rsvpUpdatedNotice: 'RSVP updated',

    importVcfBtn: 'Import .vcf',
    exportVcfAllBtn: 'Export All .vcf',
    exportVcfSingleBtn: 'vCard',
    importVcfSuccessPrefix: 'Imported contact(s):',
    importVcfEmptyNotice: 'No valid vCard entries with email found.',

    adminSetup: 'Setup & Deploy',
    adminShortSetup: 'Setup',
    setupWizardTitle: 'Vanguard Exchange — First-Time Setup & Deployment',
    setupWizardSubtitle: 'Configure your primary enterprise mail tenant, DNS authentication records, API credentials, and automated Coolify/Docker deployment.',
    setupLaunchBtn: 'Setup & Deploy',
    setupStepChecks: '1. System Preflight',
    setupStepOrgAdmin: '2. Tenant & Admin',
    setupStepDnsMail: '3. DNS, DKIM & Security',
    setupStepDeployMcp: '4. Multi-Auth & Deploy',
    setupStepComplete: '5. Ready & Keys',
    setupChecksHeading: 'Infrastructure & Runtime Preflight Checks',
    setupChecksSubtitle: 'Live readiness status across database, Redis cache, S3 storage, SMTP gateways, and MCP server.',
    setupOrgNameLabel: 'Organization Display Name',
    setupDomainLabel: 'Primary Mail Domain',
    setupAdminNameLabel: 'Initial Administrator Name',
    setupAdminEmailLabel: 'Administrator Email Address',
    setupDkimSelectorLabel: 'Initial DKIM Selector (s=)',
    setupDmarcPolicyLabel: 'DMARC Enforcement Policy',
    setupLitigationHoldLabel: 'Enable Immutable Litigation Hold on Admin Mailbox',
    setupGenerateMasterKeyLabel: 'Generate Master API Key (vgk_live_...) for API & MCP automation',
    setupNextBtn: 'Continue',
    setupBackBtn: 'Back',
    setupExecuteBootstrapBtn: 'Initialize Vanguard Exchange',
    setupBootstrappingBtn: 'Bootstrapping Tenant & Keys...',
    setupSuccessHeading: 'Exchange Tenant Provisioned & Ready',
    setupSuccessBody: 'Your organization, verified DNS/DKIM records, administrator mailbox, and MCP management keys are live.',
    setupMasterKeyWarning: 'Save this master API key now — it grants full REST API and MCP server setup/management permissions across all authentication headers.',
    setupOpenMailBtn: 'Open Webmail Workspace',
    setupOpenAdminBtn: 'Go to Admin Control Center',
    deployOneClickHeading: 'One-Click Quick Installer (Bash + Docker)',
    deployCoolifyHeading: 'Coolify One-Click Compose Stack',
    deployComposeHeading: 'Docker Compose Self-Hosted',
    deployGitHubActionsHeading: 'GitHub Actions -> Coolify CI/CD',
    deployCopyCommandBtn: 'Copy Snippet',
    apiKeysHeading: 'Tenant API Keys & Multi-Authentication Access',
    apiKeysSubtitle: 'Use OAuth 2.0 PKCE/Client Credentials, X-API-Key, Bearer token, HTTP Basic Auth, or Bootstrap Setup Token for full API and MCP management.',
    apiKeyNameLabel: 'API Key Label / Runner Name',
    apiKeyCreateBtn: 'Generate API Key',
    apiKeyRevokeBtn: 'Revoke',
    apiKeyPrefixHeader: 'Prefix',
    apiKeyScopesHeader: 'Granted Scopes',
    apiKeyCreatedHeader: 'Created',
    apiKeyLastUsedHeader: 'Last Used',
    multiAuthHeading: 'Supported Authentication Methods (REST API & MCP)',
    multiAuthSubtitle: 'Connect AI agents, CI/CD pipelines, or custom apps via any standard auth scheme.',

    adminShortQuarantine: 'Quarantine',
    quarantineTitle: 'Security Quarantine Queue',
    quarantineSubtitle: 'Review suspicious inbound messages stopped by DMARC, SPF, or transport rules before release.',
    quarantineKpiTotal: 'Total Quarantined',
    quarantineKpiDmarc: 'DMARC Failures',
    quarantineKpiSpfDkim: 'SPF / DKIM Alerts',
    quarantineKpiAttachments: 'With Attachments',
    quarantineSearchPlaceholder: 'Filter quarantined...',
    quarantineRefreshBtn: 'Refresh',
    quarantineRefreshingBtn: 'Refreshing...',
    quarantineEmptyTitle: 'Quarantine Queue is Clear',
    quarantineEmptyBodyPrefix: 'No inbound emails are currently quarantined for',
    quarantineEmptyBodySuffix: 'Suspicious messages will appear here for administrator review.',
    quarantineNoSubject: '(No Subject)',
    quarantineAttachmentBadgeSuffix: 'Attachment(s)',
    quarantineFromLabel: 'From',
    quarantineTargetMailboxLabel: 'Target Mailbox',
    quarantineReleaseBtn: 'Release to Inbox',
    quarantineRejectBtn: 'Reject & Purge',
    quarantinePurgeShortBtn: 'Purge',
    quarantineDismissBtn: 'Dismiss',
    quarantineReleasingNotice: 'Releasing quarantined message(s) to inbox...',
    quarantineReleasedNotice: 'Message(s) released to recipient inbox.',
    quarantineReleaseFailedNotice: 'Failed to release message(s).',
    quarantineRejectingNotice: 'Rejecting and purging quarantined message(s)...',
    quarantineRejectedNotice: 'Message(s) rejected and purged.',
    quarantineRejectFailedNotice: 'Failed to reject message(s).',
    quarantineSelectAllLabel: 'Select all quarantined messages',
    quarantineSelectedSuffix: 'selected',
    quarantineReleaseSelectedBtn: 'Release selected',
    quarantinePurgeSelectedBtn: 'Purge selected',
    quarantinePreviewBtn: 'Inspect & Transcript',
    quarantineDrawerTitle: 'Quarantined Message Inspection',
    quarantineDrawerClose: 'Close inspector',
    quarantineDrawerAuthHeading: 'Authentication & Policy Signals',
    quarantineDrawerBodyHeading: 'Message Content Preview',
    quarantineDrawerTranscriptHeading: 'SMTP Session Transcript',
    quarantineDrawerNoTranscript: 'No raw SMTP transcript recorded for this message.',
    quarantineDrawerClientIpLabel: 'Client IP',
    quarantineDrawerTlsLabel: 'TLS Version',
    quarantineDrawerHeloLabel: 'HELO Host',
    quarantineDrawerSpamLabel: 'Spam Score',
    quarantineDrawerDiagnosticLabel: 'Diagnostic',
    quarantineDrawerRecipientsLabel: 'Recipients',
    quarantineDrawerPlainBtn: 'Plain text',
    quarantineDrawerHtmlBtn: 'Sandboxed HTML',

    searchFilterLabel: 'Filter:',
    chipHasAttachments: 'Has Attachments',
    chipUnread: 'Unread',
    chipFlagged: 'Flagged',
    chipPinned: 'Pinned',
    chipHighPriority: 'High Priority',
    dateAfterLabel: 'After:',
    dateBeforeLabel: 'Before:',
    searchMatchCountPrefix: 'Found',
    searchMatchCountSuffix: 'matching message(s)',
    searchClearAllBtn: 'Clear all',
    pinnedBadgeLabel: 'Pinned',
    pinMessageTitle: 'Pin to top',
    unpinMessageTitle: 'Unpin message',
    quickLabel: 'Quick:',
    cannedConfirmed: 'Confirmed, thank you.',
    cannedReviewing: 'Understood, reviewing now.',
    cannedLookingInto: 'Looking into this shortly.',
    cannedReceived: 'Received with thanks.',
    ctrlEnterHint: 'Ctrl+Enter to send',
    quickReplyModeReply: 'Reply',
    quickReplyModeReplyAll: 'Reply all',
    attachmentDownloadFailed: 'Could not download attachment file content.',
    attachmentFileTooLarge: 'Each attachment must be 10 MB or smaller.',
    attachmentQuarantinedError: 'Quarantined attachment cannot be downloaded.',

    composeSignaturePreviewLabel: 'Signature:',
    composeSignatureWillAppend: 'Will append',
    toolbarBold: 'Bold',
    toolbarItalic: 'Italic',
    toolbarUnderline: 'Underline',
    toolbarBulletList: 'Bullet list',
    toolbarNumberedList: 'Numbered list',
    toolbarLink: 'Insert link',
    toolbarClearFormat: 'Clear formatting',
    toolbarLinkUrlPlaceholder: 'https://example.com',
    toolbarLinkApplyBtn: 'Apply',
    toolbarLinkCancelBtn: 'Cancel',

    sseEmailReceivedFallback: 'New email received',
    sseQuarantineUpdatedFallback: 'Quarantine queue updated',
    sseCalendarUpdatedFallback: 'Calendar updated',
    sseTaskUpdatedFallback: 'Tasks & notes updated',
    sseContactUpdatedFallback: 'Contacts directory updated',

    authSignInBtn: 'Sign in',
    authSignOutBtn: 'Sign out',
    authPersonaLabel: 'Active user',
    authGateActive: 'Sign-In Gate Active',
    authInstantMode: 'Instant Demo Mode',
    authSignInModalTitle: 'Sign in to Vanguard Exchange',
    authEmailLabel: 'Email address',
    authPasswordLabel: 'Password',
    authSubmitBtn: 'Sign in',
    authAccessDenied: 'Access denied for the active account role.',
    authGateToggleLabel: 'Require user authentication (Sign-In Gate)',
    authSetPasswordTitle: 'Directory Passwords & Gate Control',
    authNewPasswordLabel: 'New password (min 8 chars)',
    authUpdatePasswordBtn: 'Set password',
    authPasswordUpdatedNotice: 'Password updated cleanly.',
    authPasswordSetBadge: 'Password set',
    authNoPasswordBadge: 'No password',

    snoozeBtn: 'Snooze',
    snoozeLaterToday: 'Later today (+3h)',
    snoozeTomorrow: 'Tomorrow 09:00 UTC',
    snoozeNextWeek: 'Next Monday 09:00 UTC',
    wakeMessageBtn: 'Move back to Inbox',
    snoozedBadge: 'Snoozed',
    snoozedNoticePrefix: 'Snoozed until',
    saveSearchBtn: 'Save filter',
    savedFiltersLabel: 'Saved filters:',
    savedFilterNamePlaceholder: 'Filter name...',
    shortcutsBtn: 'Shortcuts',
    shortcutsTitle: 'Keyboard Shortcuts',
    shortcutsHint: 'Press Esc to close modals or ? anytime in Mail to open this guide.',

    prevWeekBtn: 'Prev week',
    todayWeekBtn: 'Today',
    nextWeekBtn: 'Next week',
    recurringBadge: 'Recurring',

    dropFilesHint: 'Drop files here to attach or paste PNG/JPEG/GIF/WebP screenshots inline',
    insertInlineImageBtn: 'Inline image',
    inlineImageTooLarge: 'Inline image exceeds 2 MB limit.',
    inlineImageBlocked: 'Only PNG, JPEG, GIF, and WebP inline images are allowed (SVG blocked).',
    sendAsLabel: 'Send As',
    sendOnBehalfLabel: 'Send on Behalf',

    navCompliance: 'Compliance & Keys',
    adminShortCompliance: 'Compliance',
    complianceTitle: 'Retention, eDiscovery, Auth Gate & API Keys',
    retentionPoliciesTitle: 'Retention Policies & Automated Sweeps',
    retentionPolicyNamePlaceholder: 'Archive mail older than 365 days',
    createRetentionBtn: 'Create policy',
    retentionActionArchive: 'Archive',
    retentionActionDelete: 'Permanent Delete',
    retentionActionHold: 'Apply Legal Hold',
    dryRunSweepBtn: 'Dry-run sweep',
    executeSweepBtn: 'Execute sweep',
    retentionSweepSummaryPrefix: 'Matched messages:',
    retentionSkippedHoldSuffix: 'skipped by Litigation Hold',
    ediscoveryTitle: 'eDiscovery Cross-Mailbox Search',
    ediscoveryQueryPlaceholder: 'Search subject, body, sender, attachment, or Message-ID...',
    ediscoverySearchBtn: 'Run eDiscovery search',
    ediscoveryHoldOnly: 'Litigation Hold mailboxes only',
    exportJsonBtn: 'Export JSON',
    exportMboxBtn: 'Export MBOX',
    exportEmlZipBtn: 'Export EML (.zip)',
    exportRowEmlBtn: '.EML',
    ediscoveryExportingLabel: 'Packaging Archive...',
    ediscoveryExportDoneNotice: 'eDiscovery archive downloaded and logged in audit trail.',
    aiSummarizeBtn: 'AI Thread Brief',
    aiSummarizingBtn: 'Summarizing...',
    aiBriefTitle: 'Gemini Thread Summary',
    aiKeyPointsLabel: 'Key Takeaways',
    aiActionItemsLabel: 'Action Items',
    aiSuggestedIntentLabel: 'Recommended Next Step',
    aiAddTaskBtn: 'Save Task',
    aiDraftReplyLabel: 'Draft Reply with AI',
    aiToneProfessional: 'Professional',
    aiToneConcise: 'Concise',
    aiToneFriendly: 'Friendly',
    aiToneExecutive: 'Executive',
    aiComposeBarLabel: 'Gemini AI Draft',
    aiInstructionPlaceholder: 'Optional goal (e.g. confirm Tuesday 10am and request updated SLA)...',
    aiGenerateDraftBtn: 'Draft with AI',
    aiGeneratingDraftBtn: 'Drafting...',
    aiCloseBriefLabel: 'Close AI summary',
    apiKeysTitle: 'Tenant API Keys',
    apiKeyNamePlaceholder: 'Key label (e.g. SIEM Collector)',
    createApiKeyBtn: 'Generate API key',
    revokeApiKeyBtn: 'Revoke',
    apiKeyCreatedWarning: 'Copy this secret key now. It will not be displayed again:',
    delegateAccessLevelLabel: 'Access level',
    accessLevelFull: 'Full Access',
    accessLevelSendAs: 'Send As',
    accessLevelSendOnBehalf: 'Send on Behalf',
    accessLevelReadOnly: 'Read Only',
    ruleSimulatorTitle: 'Transport Rule Dry-Run Simulator',
    simEnvelopeFromLabel: 'Envelope From',
    simSubjectLabel: 'Test Subject',
    simAttachmentsLabel: 'Attachment names (comma-separated)',
    runRuleSimBtn: 'Run Simulation',
    simVerdictDelivered: 'DELIVERED',
    simVerdictQuarantined: 'QUARANTINED',
    simVerdictRejected: 'REJECTED',

    mfaSessionsBtn: 'MFA & Sessions',
    mfaSessionsTitle: 'Account MFA & Active Sessions',
    mfaSectionTitle: 'Authenticator TOTP Multi-Factor Authentication',
    mfaStatusEnabled: 'TOTP Enabled',
    mfaStatusDisabled: 'TOTP Not Enrolled',
    mfaSetupStartBtn: 'Enable Authenticator MFA',
    mfaScanQrInstruction: 'Scan this QR code with Google Authenticator, Microsoft Authenticator, or 1Password, then enter the 6-digit code below.',
    mfaManualSecretLabel: 'Manual Secret Key',
    mfaCodeInputLabel: '6-digit verification code or recovery code',
    mfaCodePlaceholder: '123456',
    mfaVerifyActivateBtn: 'Verify & Activate MFA',
    mfaDisableBtn: 'Disable MFA',
    mfaDisablePrompt: 'Enter a valid 6-digit TOTP or recovery code to disable or rotate:',
    mfaRecoveryCodesTitle: 'Single-Use MFA Recovery Codes',
    mfaRecoveryCodesWarning: 'Copy these 8 single-use recovery codes now. Each code can only be viewed once and used once.',
    mfaRegenerateCodesBtn: 'Regenerate Recovery Codes',
    mfaCopyAllCodesBtn: 'Copy Codes',
    mfaChallengePrompt: 'Two-factor verification required. Enter your 6-digit authenticator code or an 8-character recovery code.',
    mfaRecoveryOrCodeHint: '6-digit TOTP or XXXX-XXXX recovery code',
    mfaVerifySignInBtn: 'Verify & Sign In',
    sessionsSectionTitle: 'Active Browser Sessions',
    sessionsTab: 'Sessions',
    sessionsDescription: 'Inspect browsers and devices currently signed in to your account and revoke access remotely at any time.',
    sessionsSummaryActive: 'Active Sessions',
    sessionsSummaryRemote: 'Other Devices',
    sessionsSearchPlaceholder: 'Filter by browser, OS, or IP...',
    sessionsRefreshBtn: 'Refresh',
    sessionsLoadingLabel: 'Loading active sessions...',
    sessionCurrentBadge: 'Current Session',
    sessionRemoteBadge: 'Remote Device',
    sessionIpLabel: 'IP Address',
    sessionSignedInLabel: 'Signed in',
    sessionExpiresLabel: 'Expires',
    sessionExpiresInDays: 'd left',
    sessionExpiresInHours: 'h left',
    sessionExpiresSoon: 'Expiring soon',
    sessionExpiredLabel: 'Expired',
    sessionRevokeBtn: 'Revoke',
    sessionRevokeConfirmBtn: 'Confirm Revoke',
    sessionRevokeCurrentWarning: 'This will sign out your current browser session.',
    sessionRevokeOthersBtn: 'Revoke All Other Sessions',
    sessionRevokeOthersConfirmBtn: 'Confirm Revoke Others',
    sessionRevokedNotice: 'Session access revoked remotely.',
    sessionOthersRevokedPrefix: 'Remote sessions revoked:',
    sessionNoOtherActive: 'No other active browser sessions.',
    sessionNoMatches: 'No sessions match your filter.',
    sessionSignInRequiredNotice: 'Sign in with a browser session to view and manage remote devices.',
    sessionLoadError: 'Could not load active browser sessions.',
    sessionRevokeError: 'Failed to revoke browser session.',
    sessionUnknownDevice: 'Unrecognized Browser',
    userLifecycleTitle: 'User Directory, MFA & Lockout Controls',
    userStatusActive: 'ACTIVE',
    userStatusSuspended: 'SUSPENDED',
    userStatusLocked: 'LOCKED',
    userSuspendBtn: 'Suspend',
    userActivateBtn: 'Activate',
    userUnlockBtn: 'Unlock',
    userResetMfaBtn: 'Reset MFA',
    userMfaBadgeOn: 'MFA On',
    userMfaBadgeOff: 'MFA Off',
    userFailedAttemptsSuffix: 'failed attempts',

    threatIntelHeading: 'Live Threat Intelligence Feed',
    threatIntelSubtitle: 'Active threat indicators and malicious actor telemetry detected globally.',
    domainReputationHeading: 'Outbound Domain Reputation & Deliverability',
    reputationScoreLabel: 'Reputation Score',
    deliveredOutboundLabel: 'Delivered Outbound',
    spamComplaintRateLabel: 'Complaint Rate',
    tlsSuccessRateLabel: 'TLS Handshake Success',
    threatIndicatorsLabel: 'Threat Indicators',
    severityLabel: 'Severity',
    confidenceLabel: 'Confidence',

    workerSnoozesWokenLabel: 'Snoozes Woken',
    workerRetentionLabel: 'Retention Sweeps',
    mailboxQuotaLabel: 'Mailbox Quota (MB)',
    mailboxQuotaSaveBtn: 'Update Quota',
    mailboxQuotaUpdatedNotice: 'Mailbox quota updated',
    mailboxStorageUsedLabel: 'Mailbox Storage',
    dmarcReportsTitle: 'DMARC RUA Aggregate XML Reports',
    dmarcLoadSampleBtn: 'Load Sample RUA Report',
    dmarcUploadXmlBtn: 'Upload .xml Report',
    dmarcPasteXmlLabel: 'Paste DMARC aggregate XML (<feedback>...)',
    dmarcParseXmlBtn: 'Parse & Store RUA Report',
    dmarcAlignmentRateLabel: 'Pass Rate',
    dmarcPassedLabel: 'Aligned Pass',
    dmarcFailedLabel: 'Fail',
    dmarcTotalMsgsLabel: 'Messages',
    dmarcNoReportsHint: 'No DMARC RUA aggregate reports ingested yet. Upload an XML report or load a sample.',

    navNotes: 'Notes',
    notesTitle: 'Enterprise Notes',
    notesSubtitle: 'Color-coded operational notes scoped to your tenant with one-click email dispatch',
    notesSearchPlaceholder: 'Search notes...',
    noteNewHeading: 'New Note',
    noteSendViaEmailBtn: 'Send via Email',
    noteSaveBtn: 'Save Note',
    noteEmptyState: 'No notes yet. Capture runbooks, DNS checks, or shift handoffs here.',
    templatesTab: 'Templates',
    templatesManageHeading: 'Personal Email Templates',
    templateNamePlaceholder: 'Template name (e.g. Incident Update)',
    templateSubjectPlaceholder: 'Default subject line',
    templateBodyPlaceholder: 'Reusable message body...',
    templateSaveBtn: 'Save Template',
    templateEmptyHint: 'No custom templates saved yet. Templates appear inside the Compose template picker.',
    customTemplatesHeading: 'Personal Templates',
    customTemplatesDescription: 'Create reusable email templates accessible from the Compose toolbar.',
    loadingPlaceholder: 'Loading...',
    noCustomTemplatesYet: 'No custom templates saved yet.',
    editAction: 'Edit',
    editTemplateTitle: 'Edit Template',
    createTemplateTitle: 'Create New Template',
    cancelAction: 'Cancel',
    saveTemplateBtn: 'Save Changes',
    createTemplateBtn: 'Create Template',
    schedulePresetTomorrowBtn: 'Tomorrow 09:00 UTC',
    schedulePresetNextMonBtn: 'Next Mon 09:00 UTC',
    calendarShareBtn: 'Share & ICS Feed',
    calendarShareTitle: 'Calendar Sharing & Private ICS Feed',
    calendarFeedHeading: 'Publishable Private ICS Calendar Feed',
    calendarFeedEnableBtn: 'Enable Private ICS Feed',
    calendarFeedRotateBtn: 'Rotate Feed Token',
    calendarFeedRevokeBtn: 'Revoke Feed',
    calendarFeedDisabledHint: 'Enable a private revocable token URL to subscribe from Outlook, Apple Calendar, or Google Calendar.',
    calendarPermissionsHeading: 'Mailbox Calendar Permissions',
    calendarShareUserPlaceholder: 'colleague@domain.com',
    calendarPermFreeBusy: 'Free / Busy Only',
    calendarPermReadDetails: 'Read All Details',
    calendarPermEditor: 'Editor',
    calendarPermDelegate: 'Delegate',
  },
  ar: {
    brand: 'فانغارد إكستشينج',
    brandShort: 'فانغارد',
    adminBrand: 'مركز إدارة فانغارد',
    adminBrandShort: 'الإدارة',
    navMail: 'البريد',
    navCalendar: 'التقويم',
    navContacts: 'الأشخاص',
    navTasks: 'المهام',
    openAdminPortal: 'إدارة النظام',
    openUserPortal: 'تطبيق البريد',
    openUserPortalShort: 'البريد',
    newMessage: 'بريد جديد',
    composeShort: 'إنشاء',
    searchPlaceholder: 'ابحث في البريد أو المرسلين أو المعرف...',
    tenantLabel: 'المؤسسة',
    managedOrganization: 'المؤسسة المُدارة',
    primaryMailboxLabel: 'صندوق البريد الأساسي',
    accountSettingsTitle: 'إعدادات الحساب والعرض',
    adminSettingsTitle: 'المؤسسة وإعدادات الإدارة',
    closeSettings: 'إغلاق الإعدادات',
    favorites: 'المفضلة',
    folders: 'المجلدات',
    foldersAndMailboxes: 'المجلدات وصناديق البريد',
    chooseFolder: 'اختر مجلد البريد',
    inbox: 'البريد الوارد',
    sent: 'العناصر المرسلة',
    drafts: 'المسودات',
    archive: 'الأرشيف',
    junk: 'غير المرغوب',
    deleted: 'المحذوفات',
    sharedMailboxes: 'الصناديق المشتركة',
    allTenantMailboxes: 'جميع صناديق المؤسسة',
    allMessages: 'الكل',
    unreadOnly: 'غير مقروء',
    flaggedOnly: 'المميزة بعلم',
    unreadBadge: 'غير مقروء',
    unreadCountSuffix: 'غير مقروء',
    msgsCountSuffix: 'رسالة',
    selectedCountSuffix: 'محدد',
    clearSelection: 'مسح التحديد',
    highImportance: 'أهمية عالية',
    reply: 'رد',
    replyAll: 'رد على الكل',
    forward: 'إعادة توجيه',
    moveToArchive: 'أرشفة',
    moveToJunk: 'إبلاغ',
    deleteMsg: 'حذف',
    markUnread: 'تعيين كغير مقروء',
    markRead: 'تعيين كمقروء',
    flagMsg: 'تمييز بعلم',
    unflagMsg: 'إزالة العلم',
    backToFolderPrefix: 'العودة إلى',
    spamScoreLabel: 'تقييم الرسائل المزعجة',
    toLabel: 'إلى',
    ccLabel: 'نسخة',
    cleanScanStatus: 'آمن',
    quarantinedScanStatus: 'محجور',
    emptyFolderTitle: 'لا توجد عناصر في هذا المجلد',
    emptyFolderBody: 'ستظهر هنا الرسائل الموجهة إلى هذا المجلد أو المطابقة لبحثك.',
    selectMessagePrompt: 'اختر عنصراً لقراءته',
    darkMode: 'داكن',
    lightMode: 'فاتح',
    switchLanguage: 'English',

    composeNewTitle: 'رسالة جديدة',
    composeReplyTitle: 'الرد على الرسالة',
    composeForwardTitle: 'إعادة توجيه الرسالة',
    fromMailbox: 'من صندوق البريد',
    importance: 'الأهمية',
    importanceNormal: 'عادية',
    importanceHigh: 'أولوية عالية',
    importanceLow: 'منخفضة',
    composeTo: 'إلى',
    composeCc: 'نسخة',
    composeSubject: 'الموضوع',
    composeSubjectPlaceholder: 'أضف موضوعاً للرسالة',
    composeBodyLabel: 'نص الرسالة',
    composeBodyPlaceholder: 'اكتب رسالتك هنا...',
    attachFileName: 'إرفاق اسم ملف:',
    discard: 'تجاهل',
    send: 'إرسال',
    sending: 'جارٍ الإرسال...',
    errRecipientRequired: 'أدخل عنوان بريد إلكتروني واحد على الأقل للمستلم.',
    errSubjectRequired: 'حقل الموضوع مطلوب.',
    errBodyRequired: 'لا يمكن إرسال رسالة بنص فارغ.',
    errSendFailed: 'تعذر إرسال الرسالة',
    originalMessageDivider: '--- الرسالة الأصلية ---',
    originalFrom: 'من',
    originalSubject: 'الموضوع',

    calendarTitle: 'التقويم وجدولة الموارد',
    calendarSubtitle: 'شبكة أسبوع العمل، التوفر، وحجوزات القاعات والمعدات',
    workWeekTab: 'أسبوع العمل',
    agendaTab: 'جدول الأعمال',
    roomsTab: 'القاعات',
    noMeetings: 'لا توجد اجتماعات',
    rsvpAccept: 'قبول',
    rsvpTentative: 'مبدئي',
    rsvpDecline: 'رفض',
    rsvpStatusAccepted: 'مقبول',
    rsvpStatusTentative: 'مبدئي',
    rsvpStatusDeclined: 'مرفوض',
    rsvpStatusPending: 'قيد الانتظار',
    noRoomsProvisioned: 'لا توجد قاعات أو معدات مخصصة في هذه المؤسسة بعد.',
    autoAcceptActive: 'سياسة القبول التلقائي مفعّلة',
    newEventTitle: 'حدث جديد وحجز قاعة',
    eventTitleLabel: 'عنوان الاجتماع',
    eventTitlePlaceholder: 'مزامنة بنية أمان النقل البريدي',
    eventLocationLabel: 'الموقع',
    defaultEventLocation: 'غرفة الاجتماعات التنفيذية',
    bookRoomLabel: 'حجز قاعة اجتماعات (اختياري)',
    noneOption: 'بدون',
    startLabel: 'وقت البدء',
    endLabel: 'وقت الانتهاء',
    inviteAttendeesLabel: 'دعوة المشاركين',
    saveAndSendInvite: 'حفظ وإرسال الدعوة',
    schedulingEvent: 'جارٍ الجدولة...',

    peopleTitle: 'الأشخاص ودليل العناوين العام',
    peopleSubtitle: 'دليل المؤسسة المعزول وجهات اتصال الشركاء الخارجيين',
    searchPeoplePlaceholder: 'ابحث عن الأشخاص...',
    peopleTabAll: 'الكل',
    peopleTabDirectory: 'الدليل المؤسسي',
    peopleTabExternal: 'خارجي',
    emailAction: 'مراسلة',
    sendMailToPrefix: 'إرسال بريد إلى',
    selectContactPrompt: 'اختر جهة اتصال لعرض تفاصيل ملفها التعريفي في المؤسسة.',
    verifiedDirectoryUser: 'مستخدم موثّق في الدليل',

    tasksTitle: 'المهام والمتابعات',
    tasksSubtitle: 'عناصر العمل الموكلة وتذكيرات الامتثال الخاصة بهذه المؤسسة',
    priorityLabel: 'الأولوية',
    dueLabel: 'الاستحقاق',
    priorityLow: 'منخفضة',
    priorityMedium: 'متوسطة',
    priorityHigh: 'عالية',
    priorityUrgent: 'عاجلة',
    completedSection: 'المكتملة',
    addTaskHeading: 'إضافة مهمة',
    taskTitleLabel: 'عنوان المهمة',
    taskTitlePlaceholder: 'التحقق من تبديل مسار MX الوارد',
    dueDateLabel: 'تاريخ الاستحقاق',
    addTaskButton: 'إضافة مهمة',

    adminOverview: 'نظرة عامة',
    adminMailboxes: 'صناديق البريد والحصص',
    adminDomains: 'النطاقات و DNS',
    adminRulesAudit: 'القواعد والتدقيق',
    adminQuarantineQueue: 'قائمة عزل الرسائل',
    adminTransport: 'نقل SMTP',
    adminArchitecture: 'البنية التقنية',
    adminShortMailboxes: 'الصناديق',
    adminShortDomains: 'النطاقات',
    adminShortRules: 'القواعد',
    adminShortTransport: 'SMTP',
    adminShortArchitecture: 'البنية',
    mailboxesCountWord: 'صندوق بريد',
    domainsCountWord: 'نطاق',
    kpiActiveMailboxes: 'صناديق البريد النشطة',
    kpiLicensedUsers: 'مستخدم مرخّص',
    kpiStorageUtilization: 'استهلاك التخزين',
    kpiVerifiedDomains: 'النطاقات الموثّقة',
    kpiAuthRecordsActive: 'سجلات SPF / DKIM / DMARC مفعّلة',
    kpiComplianceRetention: 'فترة الاحتفاظ والامتثال',
    daysSuffix: 'يوم',
    mfaEnforcedLabel: 'المصادقة الثنائية',
    mfaYes: 'إلزامية',
    mfaOptional: 'اختيارية',
    orgMailboxesTitle: 'صناديق بريد المؤسسة والحصص التخزينية',
    thMailbox: 'صندوق البريد',
    thType: 'النوع',
    thUsedQuota: 'المستخدم / الحصة',
    thLitigationHold: 'الحجز القانوني',
    holdActive: 'الحجز مفعّل',
    enableHold: 'تفعيل الحجز',
    provisionMailboxTitle: 'إنشاء صندوق بريد للمؤسسة',
    displayNameLabel: 'الاسم الظاهر',
    displayNamePlaceholder: 'مكتب جاهزية العمليات',
    localPartLabel: 'الاسم المحلي',
    domainLabel: 'النطاق',
    mailboxTypeLabel: 'نوع الصندوق',
    mailboxTypeUser: 'صندوق مستخدم',
    mailboxTypeShared: 'صندوق مشترك',
    mailboxTypeRoom: 'قاعة اجتماعات',
    mailboxTypeEquipment: 'معدات',
    createMailboxButton: 'إنشاء صندوق البريد',
    acceptedDomainsTitle: 'النطاقات المعتمدة وسجلات مصادقة DNS',
    primaryBadge: 'أساسي',
    mxPriorityLabel: 'أولوية 10',
    dkimSelectorLabel: 'محدد DKIM',
    domainVerified: 'موثّق',
    domainPending: 'قيد التحقق',
    transportRulesTitle: 'قواعد نقل البريد',
    ruleDirectionInbound: 'وارد',
    ruleDirectionOutbound: 'صادر',
    ruleDirectionAll: 'الكل',
    ruleConditionPrefix: 'إذا كان',
    ruleEnabled: 'مفعّل',
    ruleDisabled: 'معطّل',
    addTransportRule: 'إضافة قاعدة نقل جديدة',
    ruleNamePlaceholder: 'اسم القاعدة',
    ruleConditionPlaceholder: 'الشرط (مثل: الترويسة تحتوي X-Urgent)',
    ruleActionPlaceholder: 'الإجراء (مثل: نسخة إلى legal-hold@)',
    createTransportRule: 'إنشاء قاعدة النقل',
    tenantAuditLogTitle: 'سجل تدقيق المؤسسة',
    auditActorLabel: 'المنفذ',
    auditIpLabel: 'عنوان IP',
    prismaIsolationTitle: 'نموذج العزل متعدد المؤسسات في Prisma',
    prismaIsolationBodyPrefix: 'كل نموذج بيانات تابع للمؤسسة',
    prismaIsolationBodyMiddle: 'يتضمن مفتاحاً أجنبياً إلزامياً',
    prismaIsolationBodySuffix: 'ومفاتيح تفرد مركّبة مع فرض العزل الصارم بين المؤسسات.',
    nestBoundariesTitle: 'حدود وحدات الخادم في NestJS (20 وحدة)',
    thModule: 'الوحدة',
    thBoundedContext: 'النطاق الوظيفي',
    thOwnedModels: 'نماذج Prisma المملوكة',
    thIsolationRule: 'قاعدة عزل المؤسسة',
    statelessAdapter: 'محول غير محتفظ بالحالة',
    modelsPrefix: 'النماذج',
    isolationPrefix: 'العزل',

    smtpPipelineTitle: 'خط أنابيب استقبال SMTP (apps/mail-server)',
    smtpPipelineSubtitle:
      'يبني رسائل RFC 5322 MIME عبر Nodemailer، ويحللها عبر mailparser، ويتحقق من عزل المؤسسة، ويوقّع HMAC-SHA256 للتسليم الخلفي.',
    smtpScenariosLabel: 'سيناريوهات جاهزة:',
    smtpPresetValid: 'رسالة شريك موثوق',
    smtpPresetQuarantine: 'مرفق خطير وفشل DMARC',
    smtpPresetCrossTenant: 'رفض عبر المؤسسات 550',
    smtpFromLabel: 'MAIL FROM (مرسل المغلف)',
    smtpToLabel: 'RCPT TO (مستلم المؤسسة)',
    smtpSubjectLabel: 'الموضوع',
    smtpAuthHeaderLabel: 'ترويسة Authentication-Results',
    smtpAttachmentLabel: 'اسم المرفق التجريبي (اختياري؛ .ps1/.exe يفعّل الحجر)',
    smtpBodyLabel: 'نص الرسالة',
    smtpExecuteButton: 'تنفيذ استقبال SMTP',
    smtpIngestingButton: 'جارٍ تحليل دفق MIME...',
    smtpAcceptedTitle: 'تم القبول والتوجيه إلى صندوق بريد المؤسسة',
    smtpRejectedTitle: 'تم الرفض عند بوابة SMTP',
    smtpOrganizationLabel: 'المؤسسة',
    smtpTargetFolderLabel: 'المجلد الهدف',
    smtpHmacVerifiedLabel: 'تحقق HMAC',
    smtpRulesAppliedLabel: 'القواعد المطبقة',
    smtpDiagnosticsTitle: 'تشخيصات التسليم وقائمة انتظار البريد',
    smtpDiagnosticsSubtitle: 'سجل معاملات SMTP الفوري المقتصر على هذه المؤسسة فقط',
    unitByte: 'بايت',
    unitKb: 'ك.ب',
    unitMb: 'م.ب',
    unitGb: 'ج.ب',

    outbox: 'الصادر المجدول',
    customFoldersHeading: 'المجلدات المخصصة',
    newFolderPlaceholder: 'اسم المجلد الجديد',
    createFolderBtn: 'إضافة',
    conversationThreadsToggle: 'المحادثات',
    filtersToggle: 'تصفية',
    hasAttachmentsFilter: 'مرفقات',
    allPrioritiesOption: 'كل الأولويات',
    allCategoriesOption: 'كل التصنيفات',
    addCategoryAction: 'تصنيف',
    moveToCustomFolder: 'نقل إلى مجلد',
    createTaskFromEmail: 'تحويل لمهمة',
    resumeDraft: 'متابعة المسودة',
    threadRepliesCountSuffix: 'في المحادثة',
    bccLabel: 'نسخة مخفية',
    scheduledLabel: 'مجدول',
    readReceiptBadge: 'إيصال قراءة',
    mailboxSettingsBtn: 'القواعد والتوقيع',
    mailboxSettingsTitle: 'أتمتة الصندوق والتوقيع والرد التلقائي',
    signatureTab: 'التوقيع',
    oofTab: 'الرد التلقائي',
    inboxRulesTab: 'قواعد البريد',
    signatureLabel: 'التوقيع المضاف تلقائياً للرسائل الصادرة',
    autoAppendSignatureLabel: 'إرفاق توقيعي تلقائياً عند الإرسال',
    savePreferencesBtn: 'حفظ الإعدادات',
    oofEnabledLabel: 'إرسال ردود تلقائية للرسائل الواردة',
    oofSubjectLabel: 'بادئة عنوان الرد التلقائي',
    oofMessageLabel: 'نص الرد التلقائي',
    ruleFromContainsLabel: 'المرسل يحتوي على',
    ruleSubjectContainsLabel: 'الموضوع يحتوي على',
    ruleMoveFolderLabel: 'نقل إلى مجلد مخصص (اختياري)',
    ruleAddCategoryLabel: 'تعيين تصنيف (اختياري)',
    ruleMarkAsReadLabel: 'تعيين الرسالة كمقروءة',
    addPersonalRuleBtn: 'إنشاء قاعدة بريد',
    noPersonalRules: 'لا توجد قواعد أتمتة شخصية مهيأة بعد.',

    showBccBtn: 'مخفية',
    composeBcc: 'مخفية',
    scheduleSendToggle: 'جدولة الإرسال',
    scheduleDateTimeLabel: 'وقت الإرسال (UTC)',
    readReceiptLabel: 'طلب إيصال قراءة',
    appendSignatureCheckbox: 'إرفاق التوقيع',
    saveDraftBtn: 'حفظ كمسودة',
    scheduleSendBtn: 'جدولة',

    freeBusyClear: 'جميع المشاركين والقاعات المختارة متاحون في هذا الوقت.',
    freeBusyConflictTitle: 'يوجد تعارض في التوفر:',
    showAsLabel: 'إظهار الحالة كـ',
    showAsBusy: 'مشغول',
    showAsTentative: 'مبدئي',
    showAsFree: 'متاح',
    showAsOof: 'خارج المكتب',
    recurrenceLabel: 'التكرار',
    recurrenceNone: 'بدون تكرار',
    recurrenceDaily: 'يومياً',
    recurrenceWeekly: 'أسبوعياً',
    recurrenceMonthly: 'شهرياً',
    exportIcsBtn: 'تصدير .ics',
    cancelMeetingBtn: 'إلغاء',

    peopleTabGroups: 'قوائم التوزيع',
    newContactBtn: 'جهة اتصال جديدة',
    newContactTitle: 'إضافة جهة اتصال شخصية',
    contactNameLabel: 'الاسم الكامل',
    contactEmailLabel: 'البريد الإلكتروني',
    contactPhoneLabel: 'الهاتف',
    contactCompanyLabel: 'الشركة',
    contactJobLabel: 'المسمى الوظيفي',
    saveContactBtn: 'حفظ جهة الاتصال',
    deleteContactBtn: 'حذف',
    groupMembersCountSuffix: 'أعضاء',
    externalAllowedBadge: 'يسمح بالخارجي',
    internalOnlyBadge: 'داخلي فقط',
    stickyNotesHeading: 'الملاحظات السريعة',
    addNoteBtn: 'إضافة ملاحظة',
    noteTitlePlaceholder: 'عنوان الملاحظة',
    noteContentPlaceholder: 'اكتب ملاحظة تشغيلية سريعة...',
    deleteAction: 'حذف',

    notificationsTitle: 'الإشعارات',
    markAllReadBtn: 'تعيين الكل كمقروء',
    noNotifications: 'لا توجد إشعارات غير مقروءة.',

    delegatesAndAliasesTitle: 'تفويض الصندوق والأسماء المستعارة',
    manageMailboxBtn: 'إدارة',
    closePanelBtn: 'إغلاق',
    delegatesLabel: 'المفوضون (وصول كامل / إرسال بالنيابة)',
    addDelegatePlaceholder: 'delegate@domain.com',
    aliasesLabel: 'عناوين SMTP المستعارة',
    addAliasPlaceholder: 'alias@domain.com',
    addBtn: 'إضافة',
    distributionGroupsTitle: 'قوائم التوزيع والمجموعات',
    createGroupTitle: 'إنشاء قائمة توزيع',
    groupNameLabel: 'اسم القائمة',
    groupMembersPlaceholder: 'عناوين الأعضاء مفصولة بفاصلة',
    createGroupBtn: 'إنشاء القائمة',
    addDomainTitle: 'تسجيل نطاق معتمد',
    domainInputPlaceholder: 'sub.organization.com',
    addDomainBtn: 'إضافة النطاق',
    verifyDnsBtn: 'التحقق من DNS',
    rotateDkimBtn: 'تدوير مفتاح DKIM',
    dmarcPolicyLabel: 'سياسة DMARC',
    tenantPolicyTitle: 'سياسة أمان المؤسسة وصلاحيات RBAC',
    retentionDaysLabel: 'فترة الاحتفاظ (يوم)',
    planLabel: 'خطة المؤسسة',
    savePolicyBtn: 'تطبيق السياسة',
    rbacTitle: 'التحكم بالوصول حسب الدور (RBAC)',
    roleAdmin: 'مدير المؤسسة',
    roleAuditor: 'مدقق أمان',
    roleHelpdesk: 'دعم فني',
    roleUser: 'مستخدم قياسي',
    addMemberPlaceholder: 'member@domain.com',
    allowExternalGroupLabel: 'السماح بالمرسلين الخارجيين',
    groupDescriptionPlaceholder: 'وصف القائمة أو نطاق التوجيه',
    rbacUserHeader: 'المستخدم',
    rbacRoleHeader: 'الدور المعيّن',
    thActions: 'الإجراءات',
    planStandard: 'قياسي (STANDARD)',
    planEnterprise: 'مؤسسي (ENTERPRISE)',
    planSovereign: 'سيادي (SOVEREIGN)',
    policyUpdatedNotice: 'تم حفظ سياسة المؤسسة',
    dmarcNone: 'p=none (مراقبة)',
    dmarcQuarantine: 'p=quarantine (حجر)',
    dmarcReject: 'p=reject (رفض)',

    toastMailSent: 'تم إرسال الرسالة بنجاح',
    toastDraftSaved: 'تم حفظ المسودة',
    toastScheduled: 'تمت جدولة الرسالة في الصادر',
    toastDispatched: 'تم إرسال الرسالة المجدولة فوراً',
    toastFolderEmptied: 'تم تفريغ المجلد',
    toastCopied: 'تم النسخ إلى الحافظة',
    toastQuickReplySent: 'تم إرسال الرد السريع',
    toastTaskCreated: 'تم إنشاء مهمة متابعة',
    commandPaletteTitle: 'لوحة الأوامر السريعة',
    commandPalettePlaceholder: 'انتقل إلى قسم أو مجلد أو أنشئ رسالة...',
    commandShortcutLabel: 'انتقال سريع',
    emptyFolderBtn: 'تفريغ المجلد',
    confirmEmptyFolderBtn: 'تأكيد التفريغ',
    sendNowBtn: 'إرسال الآن',
    selectAllLabel: 'تحديد الكل',
    clearFiltersBtn: 'إعادة ضبط',
    inspectHeadersBtn: 'ترويسات MIME والمصادقة',
    hideHeadersBtn: 'إخفاء الترويسات',
    messageIdLabel: 'معرف الرسالة',
    threadIdLabel: 'معرف المحادثة',
    directionLabel: 'الاتجاه',
    quickReplyPlaceholder: 'اكتب رداً سريعاً على هذه المحادثة...',
    sendQuickReplyBtn: 'إرسال الرد',
    downloadAttachmentLabel: 'تنزيل',
    viewFormattedBtn: 'تنسيق HTML',
    viewPlainTextBtn: 'نص عادي',
    addFilesBtn: 'إرفاق ملفات',
    attachmentsListLabel: 'المرفقات',
    templatesLabel: 'قالب جاهز',
    templateNone: 'رسالة فارغة',
    templateMaintenance: 'إشعار نافذة صيانة SMTP',
    templateSecurityNotice: 'تعميم أمان DMARC و TLS',
    smtpModeStructured: 'مغلف مهيكل',
    smtpModeRawMime: 'نص RFC 5322 MIME خام',
    smtpRemoteIpLabel: 'عنوان IP للعميل',
    smtpHeloHostLabel: 'مضيف HELO / EHLO',
    smtpRawMimeLabel: 'تدفق RFC 5322 MIME الخام',
    smtpPresetRawMime: 'عينة RFC 5322 خام',
    smtpFilterAll: 'الكل',
    smtpFilterDelivered: 'تم التسليم',
    smtpFilterQuarantined: 'محجور',
    smtpFilterRejected: 'مرفوض',
    smtpFilterQueued: 'في الانتظار',
    smtpSearchPlaceholder: 'تصفية حسب المرسل أو المستلم أو التشخيص...',
    smtpShowRawMimeBtn: 'عرض MIME الخام',
    smtpHideRawMimeBtn: 'إخفاء MIME الخام',
    smtpDurationLabel: 'زمن المعالجة',
    copyDnsBtn: 'نسخ سجلات DNS',
    copiedLabel: 'تم النسخ',
    exportCsvBtn: 'تصدير CSV',
    searchMailboxesPlaceholder: 'ابحث في الصناديق أو العناوين...',
    searchAuditPlaceholder: 'تصفية سجل التدقيق...',
    taskSearchPlaceholder: 'ابحث في المهام...',
    allStatusesOption: 'كل الحالات',
    statusNotStarted: 'لم تبدأ',
    statusInProgress: 'قيد التنفيذ',
    statusCompleted: 'مكتملة',
    deploymentReadinessTitle: 'جاهزية النقل والحاويات',
    smtpInboundEndpointLabel: 'استقبال SMTP الوارد',
    smtpSubmissionEndpointLabel: 'الإرسال الموثّق (STARTTLS)',
    healthEndpointLabel: 'فحص الجاهزية والصحة',
    liveHealthStatusLabel: 'نشط',

    adminMcp: 'MCP و OAuth2',
    adminShortMcp: 'MCP',
    mcpTitle: 'خادم بروتوكول سياق النموذج (MCP) ومصادقة OAuth 2.0',
    mcpSubtitle:
      'نقل Streamable HTTP JSON-RPC 2.0 مؤمّن بتدفق OAuth 2.1 Authorization Code + PKCE (S256) واكتشاف RFC 9728 وتحقق JWT المعزول لكل مؤسسة.',
    mcpDiscoveryHeading: 'نقاط الاكتشاف والنقل',
    mcpEndpointLabel: 'نقطة نهاية Streamable HTTP MCP',
    mcpResourceMetaLabel: 'بيانات المورد المحمي (RFC 9728)',
    mcpAuthMetaLabel: 'بيانات خادم التفويض (RFC 8414)',
    mcpRegisterEndpointLabel: 'تسجيل العملاء الديناميكي (RFC 7591)',
    mcpClientsHeading: 'عملاء OAuth 2.0 المسجلون',
    mcpRegisterClientHeading: 'تسجيل عميل OAuth ديناميكي',
    mcpClientNameLabel: 'اسم تطبيق العميل',
    mcpRedirectUriLabel: 'رابط إعادة التوجيه (HTTPS أو localhost)',
    mcpAuthMethodLabel: 'طريقة مصادقة الرمز',
    mcpAuthPublicPkce: 'عميل عام + PKCE (بدون سر)',
    mcpAuthConfidential: 'عميل سري (client_secret_post)',
    mcpRegisterBtn: 'تسجيل عميل OAuth',
    mcpClientRegisteredNotice: 'تم تسجيل عميل OAuth 2.0',
    mcpClientSecretOneTimeNotice: 'انسخ client_secret الآن — يظهر مرة واحدة فقط ولا يُحفظ في المتصفح:',
    mcpPlaygroundHeading: 'مختبر تدفق PKCE وتشغيل أدوات MCP',
    mcpPlaygroundSubtitle:
      'ينفذ تفويض PKCE S256 في الذاكرة المؤقتة (لا تُخزّن الرموز في localStorage) ويشغّل طلبات MCP JSON-RPC المعزولة للمؤسسة.',
    mcpRunPkceBtn: 'تفويض عبر PKCE (S256)',
    mcpRefreshTokenBtn: 'تدوير رمز التحديث',
    mcpRevokeTokenBtn: 'إبطال الرمز',
    mcpActiveTokenBadge: 'Bearer نشط',
    mcpNoActiveToken: 'نفّذ جلسة PKCE أعلاه لعرض الرمز النشط أو استدعاء أدوات MCP.',
    mcpSelectToolLabel: 'أداة / إجراء MCP',
    mcpToolArgsLabel: 'المعاملات (JSON)',
    mcpExecuteToolBtn: 'تنفيذ طلب MCP',
    mcpExecutingBtn: 'جارٍ الاتصال بـ /mcp...',
    mcpToolResultLabel: 'استجابة JSON-RPC 2.0',
    mcpClientConfigHeading: 'إعدادات عميل MCP لسطح المكتب و IDE',
    mcpScopesHeading: 'نطاقات OAuth2 المدعومة',
    oauthConsentTitle: 'تفويض وصول عميل MCP',
    oauthConsentSubtitle:
      'راجع الصلاحيات المطلوبة لمساحة عمل المراسلة المؤسسية قبل إصدار رمز التفويض.',
    oauthConsentAppLabel: 'التطبيق الطالب',
    oauthConsentRedirectLabel: 'عنوان إعادة التوجيه',
    oauthConsentIdentityLabel: 'هوية الصندوق والمؤسسة المفوضة',
    oauthConsentScopesLabel: 'نطاقات OAuth 2.0 المطلوبة',
    oauthConsentAuthorizeBtn: 'موافقة وإصدار الرمز',
    oauthConsentDenyBtn: 'رفض الوصول',
    oauthConsentInvalidTitle: 'طلب تفويض OAuth 2.0 غير مكتمل',
    oauthConsentInvalidHint:
      'ابدأ تدفق التفويض من عميل MCP أو من لوحة MCP و OAuth2 في الإدارة مع client_id و redirect_uri و S256 code_challenge.',
    oauthConsentBackToAdmin: 'فتح لوحة MCP و OAuth2',

    // Real-Time SMTP Relay & DKIM Transmission Log Viewer
    relayViewerTitle: 'سجلات نقل SMTP وتواقيع DKIM',
    relayViewerSubtitle:
      'المراقبة الفورية لنقل البريد الصادر والتحقق التشفيري من تواقيع DKIM وسجلات جلسات RFC 5321.',
    relayTabTransmissions: 'عمليات النقل وتواقيع DKIM',
    relayTabIngestion: 'محاكي استقبال البريد',
    relayLivePolling: 'مباشر',
    relayPolling3s: '3 ثوانٍ',
    relayPolling5s: '5 ثوانٍ',
    relayPolling10s: '10 ثوانٍ',
    relayPollingPaused: 'إيقاف مؤقت',
    relayTransmitTestBtn: 'إرسال اختبار نقل',
    relayRefreshing: 'جارٍ التحديث...',
    relayRefreshBtn: 'تحديث',
    relayExportCsv: 'تصدير CSV',
    relayExportJson: 'تصدير JSON',
    relayKpiTotal: 'إجمالي الرسائل المنقولة',
    relayKpiDkimRate: 'نسبة توقيع DKIM',
    relayKpiAvgLatency: 'متوسط زمن النقل',
    relayKpiTlsRate: 'تشفير TLS 1.3',
    relaySearchPlaceholder: 'ابحث بالمرسل، المستلم، المعرف، محدد DKIM، أو المضيف...',
    relayFilterDirectionAll: 'كافة الاتجاهات',
    relayFilterDirectionOutbound: 'نقل صادر',
    relayFilterDirectionInbound: 'استقبال وارد',
    relayFilterDirectionInternal: 'نقل داخلي',
    relayFilterStatusAll: 'كافة الحالات',
    relayFilterStatusDelivered: '250 تم التسليم',
    relayFilterStatusQueued: '250 في الانتظار',
    relayFilterStatusQuarantined: 'محجور',
    relayFilterStatusRejected: '550 مرفوض',
    relayFilterDkimAll: 'كافة تواقيع DKIM',
    relayFilterDkimSigned: 'موقّع بـ DKIM',
    relayFilterDkimPass: 'DKIM اجتاز',
    relayFilterDkimFail: 'DKIM فشل',
    relayFilterDkimNone: 'بدون DKIM',
    relayFilterTimeAll: 'كل السجلات',
    relayFilterTime15m: 'آخر 15 دقيقة',
    relayFilterTime1h: 'آخر ساعة',
    relayFilterTime24h: 'آخر 24 ساعة',
    relayClearFilters: 'إعادة ضبط التصفية',
    relayThTimestamp: 'الوقت (UTC)',
    relayThDirection: 'الاتجاه',
    relayThSenderRecipient: 'مرسل ومستلم المغلف',
    relayThSubject: 'الموضوع',
    relayThDkim: 'حالة DKIM',
    relayThRelayHost: 'مضيف النقل و TLS',
    relayThLatency: 'الزمن',
    relayThAction: 'التفاصيل',
    relayInspectBtn: 'فحص',
    relayDrawerTitle: 'فحص النقل والتشفير',
    relayDrawerClose: 'إغلاق الفحص',
    relayDkimCardHeading: 'الفحص التشفيري لتوقيع DKIM',
    relayDkimStatusSigned: 'موقّع ومحاذى بـ DKIM (صادر)',
    relayDkimStatusPass: 'تم التحقق من توقيع DKIM (اجتياز تشفيري)',
    relayDkimStatusFail: 'فشل التحقق من توقيع DKIM',
    relayDkimStatusNone: 'لا يوجد توقيع DKIM',
    relayDkimSelectorLabel: 'محدد DKIM (s=)',
    relayDkimDomainLabel: 'نطاق التوقيع (d=)',
    relayDkimAlgoLabel: 'الخوارزمية التشفيرية (a=)',
    relayDkimKeyLengthLabel: 'طول المفتاح وصيغته',
    relayDkimCanonLabel: 'التنسيق القياسي (c=)',
    relayDkimSignatureHeaderLabel: 'ترويسة DKIM-Signature الكاملة',
    relayDkimDnsVerifiedBadge: 'موثّق في سجلات DNS للمؤسسة',
    relayRouteHeading: 'مسار القفزة والتفاوض الأمني لـ TLS',
    relayRouteHostLabel: 'مضيف النقل الهدف',
    relayRouteTlsLabel: 'أمان النقل',
    relayRouteClientIpLabel: 'عنوان IP للعميل المتصل',
    relayRouteHeloLabel: 'معرّف HELO / EHLO',
    relayRouteDurationLabel: 'مدة النقل',
    relayTranscriptHeading: 'سجل حوار جلسة SMTP وفق RFC 5321',
    relayTranscriptClientLabel: 'العميل (>)',
    relayTranscriptServerLabel: 'الخادم (<)',
    relayCopyTranscriptBtn: 'نسخ السجل',
    relayAuthResultsHeading: 'ترويسات نتائج المصادقة والسياسات',
    relayTestModalTitle: 'إرسال اختبار نقل SMTP صادر حي',
    relayTestRecipientLabel: 'عنوان المستلم الهدف',
    relayTestScenarioLabel: 'سيناريو اختبار النقل',
    relayTestScenarioStandard: 'نقل صادر قياسي مع توقيع DKIM',
    relayTestScenarioRotate: 'محدد مفتاح مدوّر (vg2026-rot2)',
    relayTestScenarioBounce: 'محاكاة الارتداد (550 مستخدم مجهول)',
    relayTestSubjectLabel: 'عنوان الرسالة',
    relayTestExecuteBtn: 'إرسال حزمة الاختبار',
    relayTestTransmitting: 'جارٍ الإرسال عبر SMTP...',
    relayTestSuccessNotice: 'تم إرسال حزمة الاختبار بنجاح',
    relayNoTransmissionsFound: 'لم يتم العثور على عمليات نقل مطابقة لهذا الفلتر.',
    relayModeLive: 'مرحل SMTP مباشر',
    relayModeCapture: 'وضع التقاط البث',
    relayFlushQueueBtn: 'تصريف الطابور',
    relayFlushingQueueBtn: 'جارٍ التصريف...',
    relayRetryBtn: 'إعادة المحاولة',
    relayRetryingBtn: 'جارٍ إعادة الإرسال...',
    relayFlushSuccessNotice: 'تم تصريف طابور الإرسال الصادر بنجاح',
    relayRetrySuccessNotice: 'تم إرسال طلب إعادة التسليم',
    relayQueueActionFailed: 'تعذر تنفيذ إجراء الطابور',

    dnsCheckLiveBtn: 'فحص DNS المباشر',
    dnsCheckingBtn: 'جارٍ الفحص...',
    dnsCheckAllBtn: 'التحقق من DNS لجميع النطاقات',
    dnsCheckingAllBtn: 'جارٍ التحقق من الكل...',
    dnsOnboardingChecklistTitle: 'سجلات إعداد النطاق (DNS)',
    dnsHostLabel: 'المضيف / الاسم',
    dnsValueLabel: 'قيمة السجل',
    dnsCopyValueBtn: 'نسخ القيمة',
    dnsRotateRsaBtn: 'توليد مفتاح DKIM 2048-bit',
    dnsRotatingRsaBtn: 'جارٍ التوليد...',
    dnsExportBindBtn: 'ملف BIND',
    dnsExportCsvBtn: 'CSV للسجلات',
    dnsCopyKeyBtn: 'نسخ TXT',
    dnsOverallVerified: 'تم التحقق من جميع السجلات',
    dnsOverallPartial: 'تم التحقق جزئياً',
    dnsOverallUnverified: 'غير مُتحقّق منه',
    smtpProbeHeading: 'اختبار مرحل SMTP الصادر واتصال TLS',
    smtpProbeSubtitle: 'اختبر مصافحة TCP/STARTTLS مع خادم المرحل المهيأ أو أي خادم MX خارجي مع إمكانية إرسال رسالة اختبار موقعة.',
    smtpProbeBtn: 'اختبار الاتصال',
    smtpProbingBtn: 'جارٍ الفحص...',
    smtpProbeConnected: 'متصل',
    smtpProbeCaptureMode: 'وضع التقاط البث (لم يتم تعيين SMTP_RELAY_HOST مباشر)',
    smtpProbeFailed: 'فشل الفحص',
    smtpProbeHostLabel: 'خادم المرحل / MX (اختياري)',
    smtpProbeHostPlaceholder: 'اتركه فارغاً لاستخدام SMTP_RELAY_HOST الافتراضي',
    smtpProbePortLabel: 'المنفذ',
    smtpProbeTlsModeLabel: 'أمان النقل',
    smtpProbeTlsStartTls: 'STARTTLS (منفذ 587)',
    smtpProbeTlsImplicit: 'TLS مباشر (منفذ 465)',
    smtpProbeTlsPlain: 'SMTP غير مشفر (منفذ 25)',
    smtpProbeTestRecipientLabel: 'بريد مستلم الاختبار (إرسال تجريبي)',
    smtpProbeTestRecipientPlaceholder: 'probe@external-domain.com',
    smtpProbeSendTestBtn: 'فحص وإرسال بريد اختباري',
    smtpProbeServerConfigLabel: 'إعدادات المرحل على الخادم',
    smtpProbeAuthConfigured: 'مصادقة SMTP جاهزة',
    smtpProbeAuthMissing: 'بدون مصادقة',
    smtpProbeCapabilitiesLabel: 'قدرات EHLO',
    smtpProbeCertSubjectLabel: 'شهادة TLS',
    workerHealthHeading: 'صحة المعالج الخلفي ومقاييس الطوابير',
    workerHealthTicksLabel: 'الدورات المكتملة',
    workerHealthOutboxLabel: 'المجدولة في الصادر',
    workerHealthQueuedLabel: 'قيد إعادة المحاولة',
    workerHealthRejectedLabel: 'المرفوضة / الفاشلة',
    workerHealthDeliveredLabel: 'المُسلّمة',
    workerHealthRetryPolicyLabel: 'سياسة إعادة المحاولة',
    workerHealthLastTickLabel: 'آخر دورة',
    workerHealthFlushBtn: 'تصريف الطابور',
    failedDeliveryBannerTitle: 'يتطلب الإرسال الصادر متابعة فورية',
    failedDeliveryBannerViewBtn: 'فتح سجل النقل',

    downloadEmlBtn: 'تنزيل .eml',
    printEmailBtn: 'طباعة',
    expandAllThreadBtn: 'توسيع الكل',
    collapseAllThreadBtn: 'طي الرسائل السابقة',
    undoSendBannerPrefix: 'سيتم إرسال الرسالة خلال',
    undoSendBtn: 'تراجع',
    undoSendCancelledNotice: 'تم إلغاء الإرسال واستعادة المسودة',

    importIcsBtn: 'استيراد .ics',
    importIcsSuccessPrefix: 'تم استيراد أحداث التقويم:',
    importIcsEmptyNotice: 'لم يتم العثور على أحداث VEVENT صالحة في ملف .ics.',
    rsvpHeading: 'ردك على الدعوة',
    rsvpAcceptBtn: 'قبول',
    rsvpTentativeBtn: 'مبدئي',
    rsvpDeclineBtn: 'اعتذار',
    rsvpUpdatedNotice: 'تم تحديث الرد',

    importVcfBtn: 'استيراد .vcf',
    exportVcfAllBtn: 'تصدير الكل .vcf',
    exportVcfSingleBtn: 'vCard',
    importVcfSuccessPrefix: 'تم استيراد جهات الاتصال:',
    importVcfEmptyNotice: 'لم يتم العثور على بطاقات vCard صالحة تحتوي على بريد إلكتروني.',

    adminSetup: 'التثبيت والنشر',
    adminShortSetup: 'التثبيت',
    setupWizardTitle: 'فانغارد إكستشينج — معالج الإعداد الأولي والنشر',
    setupWizardSubtitle: 'قم بتكوين مؤسسة البريد الأساسية، وسجلات مصادقة النطاق DNS، ومفاتيح API، والنشر التلقائي عبر Coolify و Docker.',
    setupLaunchBtn: 'الإعداد والنشر',
    setupStepChecks: '١. فحص الجاهزية',
    setupStepOrgAdmin: '٢. المؤسسة والمدير',
    setupStepDnsMail: '٣. النطاق و DKIM والأمان',
    setupStepDeployMcp: '٤. المصادقة والنشر',
    setupStepComplete: '٥. الاكتمال والمفاتيح',
    setupChecksHeading: 'فحوصات جاهزية البنية التحتية والتشغيل',
    setupChecksSubtitle: 'حالة الاتصال الحية بقاعدة البيانات و Redis وتخزين S3 وبوابات SMTP وخادم MCP.',
    setupOrgNameLabel: 'اسم المؤسسة الرسمي',
    setupDomainLabel: 'نطاق البريد الإلكتروني الرئيسي',
    setupAdminNameLabel: 'اسم المدير العام الأولي',
    setupAdminEmailLabel: 'البريد الإلكتروني للمدير العام',
    setupDkimSelectorLabel: 'محدد توقيع DKIM الأولي (s=)',
    setupDmarcPolicyLabel: 'سياسة إنفاذ DMARC',
    setupLitigationHoldLabel: 'تفعيل الحفظ القانوني الدائم على صندوق المدير',
    setupGenerateMasterKeyLabel: 'توليد مفتاح API رئيسي (vgk_live_...) لأتمتة REST API و MCP',
    setupNextBtn: 'التالي',
    setupBackBtn: 'السابق',
    setupExecuteBootstrapBtn: 'تهيئة وتشغيل فانغارد إكستشينج',
    setupBootstrappingBtn: 'جارٍ تهيئة المؤسسة والمفاتيح...',
    setupSuccessHeading: 'تم تجهيز المؤسسة بنجاح وجاهزة للعمل',
    setupSuccessBody: 'أصبحت مؤسستك وسجلات DNS/DKIM وصندوق المدير ومفاتيح إدارة MCP جاهزة الآن.',
    setupMasterKeyWarning: 'احفظ مفتاح API الرئيسي الآن — يمنح صلاحيات إعداد وإدارة كاملة عبر واجهات REST و MCP باستخدام أي طريقة مصادقة.',
    setupOpenMailBtn: 'فتح بريد المستخدم',
    setupOpenAdminBtn: 'الانتقال إلى لوحة الإدارة',
    deployOneClickHeading: 'التثبيت التلقائي بضغطة زر (Bash + Docker)',
    deployCoolifyHeading: 'حزمة Coolify الجاهزة للنشر الفوري',
    deployComposeHeading: 'تشغيل Docker Compose الذاتي',
    deployGitHubActionsHeading: 'النشر الآلي GitHub Actions -> Coolify',
    deployCopyCommandBtn: 'نسخ الأمر',
    apiKeysHeading: 'مفاتيح API والمصادقة المتعددة للوصول البرمجي',
    apiKeysSubtitle: 'استخدم OAuth 2.0 PKCE أو X-API-Key أو Bearer أو HTTP Basic Auth أو رمز الإعداد الأولي لإدارة المنصة عبر API و MCP.',
    apiKeyNameLabel: 'اسم المفتاح أو الخدمة',
    apiKeyCreateBtn: 'توليد مفتاح API',
    apiKeyRevokeBtn: 'إلغاء',
    apiKeyPrefixHeader: 'البادئة',
    apiKeyScopesHeader: 'الصلاحيات الممنوحة',
    apiKeyCreatedHeader: 'تاريخ الإنشاء',
    apiKeyLastUsedHeader: 'آخر استخدام',
    multiAuthHeading: 'طرق المصادقة المدعومة (REST API و MCP)',
    multiAuthSubtitle: 'اربط الوكلاء الذكيين وخطوط النشر عبر أي معيار مصادقة قياسي.',

    adminShortQuarantine: 'الحجر',
    quarantineTitle: 'قائمة انتظار الحجر الأمني',
    quarantineSubtitle: 'مراجعة الرسائل الواردة المشبوهة الموقوفة بواسطة سياسات DMARC أو SPF أو قواعد النقل قبل الإفراج عنها.',
    quarantineKpiTotal: 'إجمالي المحجوزة',
    quarantineKpiDmarc: 'إخفاقات DMARC',
    quarantineKpiSpfDkim: 'تنبيهات SPF / DKIM',
    quarantineKpiAttachments: 'تحوي مرفقات',
    quarantineSearchPlaceholder: 'تصفية الرسائل المحجوزة...',
    quarantineRefreshBtn: 'تحديث',
    quarantineRefreshingBtn: 'جارٍ التحديث...',
    quarantineEmptyTitle: 'قائمة الحجر الأمني فارغة',
    quarantineEmptyBodyPrefix: 'لا توجد رسائل واردة محجوزة حالياً لمؤسسة',
    quarantineEmptyBodySuffix: 'ستظهر الرسائل المشبوهة هنا لمراجعة مدير النظام.',
    quarantineNoSubject: '(بلا موضوع)',
    quarantineAttachmentBadgeSuffix: 'مرفق',
    quarantineFromLabel: 'من',
    quarantineTargetMailboxLabel: 'الصندوق الهدف',
    quarantineReleaseBtn: 'إفراج إلى الوارد',
    quarantineRejectBtn: 'رفض وحذف',
    quarantinePurgeShortBtn: 'حذف نهائي',
    quarantineDismissBtn: 'إغلاق',
    quarantineReleasingNotice: 'جارٍ الإفراج عن الرسالة/الرسائل إلى صندوق الوارد...',
    quarantineReleasedNotice: 'تم الإفراج عن الرسالة/الرسائل إلى صندوق المستلم.',
    quarantineReleaseFailedNotice: 'تعذّر الإفراج عن الرسالة/الرسائل.',
    quarantineRejectingNotice: 'جارٍ رفض وحذف الرسالة/الرسائل المحجوزة...',
    quarantineRejectedNotice: 'تم رفض وحذف الرسالة/الرسائل نهائياً.',
    quarantineRejectFailedNotice: 'تعذّر رفض وحذف الرسالة/الرسائل.',
    quarantineSelectAllLabel: 'تحديد جميع الرسائل المحجوزة',
    quarantineSelectedSuffix: 'محدد',
    quarantineReleaseSelectedBtn: 'إفراج المحدد',
    quarantinePurgeSelectedBtn: 'حذف المحدد',
    quarantinePreviewBtn: 'معاينة وسجل SMTP',
    quarantineDrawerTitle: 'فحص الرسالة المحجوزة',
    quarantineDrawerClose: 'إغلاق الفحص',
    quarantineDrawerAuthHeading: 'إشارات المصادقة والسياسات',
    quarantineDrawerBodyHeading: 'معاينة محتوى الرسالة',
    quarantineDrawerTranscriptHeading: 'سجل جلسة SMTP',
    quarantineDrawerNoTranscript: 'لا يوجد سجل SMTP مسجّل لهذه الرسالة.',
    quarantineDrawerClientIpLabel: 'عنوان IP للعميل',
    quarantineDrawerTlsLabel: 'إصدار TLS',
    quarantineDrawerHeloLabel: 'مضيف HELO',
    quarantineDrawerSpamLabel: 'درجة السبام',
    quarantineDrawerDiagnosticLabel: 'التشخيص',
    quarantineDrawerRecipientsLabel: 'المستلمون',
    quarantineDrawerPlainBtn: 'نص عادي',
    quarantineDrawerHtmlBtn: 'HTML معزول',

    searchFilterLabel: 'تصفية:',
    chipHasAttachments: 'تحوي مرفقات',
    chipUnread: 'غير مقروء',
    chipFlagged: 'مميز بعلم',
    chipPinned: 'مثبّت',
    chipHighPriority: 'أولوية عالية',
    dateAfterLabel: 'بعد:',
    dateBeforeLabel: 'قبل:',
    searchMatchCountPrefix: 'تم العثور على',
    searchMatchCountSuffix: 'رسالة مطابقة',
    searchClearAllBtn: 'مسح الكل',
    pinnedBadgeLabel: 'مثبّت',
    pinMessageTitle: 'تثبيت في الأعلى',
    unpinMessageTitle: 'إلغاء التثبيت',
    quickLabel: 'رد سريع:',
    cannedConfirmed: 'تم التأكيد، شكراً لك.',
    cannedReviewing: 'مفهوم، جارٍ المراجعة الآن.',
    cannedLookingInto: 'سأتابع الموضوع قريباً.',
    cannedReceived: 'تم الاستلام مع الشكر.',
    ctrlEnterHint: 'Ctrl+Enter للإرسال',
    quickReplyModeReply: 'رد',
    quickReplyModeReplyAll: 'رد على الكل',
    attachmentDownloadFailed: 'تعذّر تنزيل ملف المرفق المخزّن.',
    attachmentFileTooLarge: 'يجب ألا يتجاوز حجم كل مرفق 10 ميجابايت.',
    attachmentQuarantinedError: 'لا يمكن تنزيل مرفق محجوز أمنياً.',

    composeSignaturePreviewLabel: 'التوقيع:',
    composeSignatureWillAppend: 'سيُضاف تلقائياً',
    toolbarBold: 'عريض',
    toolbarItalic: 'مائل',
    toolbarUnderline: 'تسطير',
    toolbarBulletList: 'قائمة نقطية',
    toolbarNumberedList: 'قائمة مرقمة',
    toolbarLink: 'إدراج رابط',
    toolbarClearFormat: 'مسح التنسيق',
    toolbarLinkUrlPlaceholder: 'https://example.com',
    toolbarLinkApplyBtn: 'تطبيق',
    toolbarLinkCancelBtn: 'إلغاء',

    sseEmailReceivedFallback: 'تم استلام بريد جديد',
    sseQuarantineUpdatedFallback: 'تم تحديث قائمة الحجر الأمني',
    sseCalendarUpdatedFallback: 'تم تحديث التقويم',
    sseTaskUpdatedFallback: 'تم تحديث المهام والملاحظات',
    sseContactUpdatedFallback: 'تم تحديث دليل جهات الاتصال',

    authSignInBtn: 'تسجيل الدخول',
    authSignOutBtn: 'تسجيل الخروج',
    authPersonaLabel: 'المستخدم النشط',
    authGateActive: 'بوابة الدخول مفعّلة',
    authInstantMode: 'وضع المعاينة الفوري',
    authSignInModalTitle: 'تسجيل الدخول إلى فانغارد إكستشينج',
    authEmailLabel: 'البريد الإلكتروني',
    authPasswordLabel: 'كلمة المرور',
    authSubmitBtn: 'دخول',
    authAccessDenied: 'تم رفض الوصول بناءً على صلاحية الحساب النشط.',
    authGateToggleLabel: 'إلزام المصادقة بكلمة مرور (تفعيل بوابة الدخول)',
    authSetPasswordTitle: 'كلمات مرور الدليل وبوابة الدخول',
    authNewPasswordLabel: 'كلمة مرور جديدة (8 أحرف على الأقل)',
    authUpdatePasswordBtn: 'تعيين كلمة المرور',
    authPasswordUpdatedNotice: 'تم تحديث كلمة المرور بنجاح.',
    authPasswordSetBadge: 'كلمة المرور معيّنة',
    authNoPasswordBadge: 'بدون كلمة مرور',

    snoozeBtn: 'تأجيل',
    snoozeLaterToday: 'لاحقاً اليوم (+3 ساعات)',
    snoozeTomorrow: 'غداً 09:00 UTC',
    snoozeNextWeek: 'الاثنين القادم 09:00 UTC',
    wakeMessageBtn: 'إعادة إلى البريد الوارد',
    snoozedBadge: 'مؤجل',
    snoozedNoticePrefix: 'مؤجل حتى',
    saveSearchBtn: 'حفظ الفلتر',
    savedFiltersLabel: 'الفلاتر المحفوظة:',
    savedFilterNamePlaceholder: 'اسم الفلتر...',
    shortcutsBtn: 'الاختصارات',
    shortcutsTitle: 'اختصارات لوحة المفاتيح',
    shortcutsHint: 'اضغط Esc لإغلاق النوافذ أو ? في أي وقت داخل البريد لفتح الدليل.',

    prevWeekBtn: 'الأسبوع السابق',
    todayWeekBtn: 'اليوم',
    nextWeekBtn: 'الأسبوع التالي',
    recurringBadge: 'متكرر',

    dropFilesHint: 'أسقط الملفات هنا لإرفاقها أو الصق صور PNG/JPEG/GIF/WebP مباشرة',
    insertInlineImageBtn: 'صورة مضمّنة',
    inlineImageTooLarge: 'حجم الصورة المضمّنة يتجاوز الحد الأقصى (2 ميجابايت).',
    inlineImageBlocked: 'يُسمح فقط بصور PNG و JPEG و GIF و WebP (تم حظر SVG).',
    sendAsLabel: 'إرسال بصفته',
    sendOnBehalfLabel: 'إرسال بالنيابة عن',

    navCompliance: 'الامتثال والمفاتيح',
    adminShortCompliance: 'الامتثال',
    complianceTitle: 'الاحتفاظ، الاستكشاف الإلكتروني، بوابة الدخول ومفاتيح API',
    retentionPoliciesTitle: 'سياسات الاحتفاظ والفحص التلقائي',
    retentionPolicyNamePlaceholder: 'أرشفة البريد الأقدم من 365 يوماً',
    createRetentionBtn: 'إنشاء سياسة',
    retentionActionArchive: 'أرشفة',
    retentionActionDelete: 'حذف نهائي',
    retentionActionHold: 'تطبيق الحجز القانوني',
    dryRunSweepBtn: 'محاكاة الفحص',
    executeSweepBtn: 'تنفيذ الفحص',
    retentionSweepSummaryPrefix: 'الرسائل المطابقة:',
    retentionSkippedHoldSuffix: 'تم تخطيها بسبب الحجز القانوني',
    ediscoveryTitle: 'الاستكشاف الإلكتروني عبر جميع الصناديق',
    ediscoveryQueryPlaceholder: 'ابحث في الموضوع أو النص أو المرسل أو المرفق أو معرف الرسالة...',
    ediscoverySearchBtn: 'تشغيل بحث الاستكشاف',
    ediscoveryHoldOnly: 'الصناديق الخاضعة للحجز القانوني فقط',
    exportJsonBtn: 'تصدير JSON',
    exportMboxBtn: 'تصدير MBOX',
    exportEmlZipBtn: 'أرشيف EML (.zip)',
    exportRowEmlBtn: '.EML',
    ediscoveryExportingLabel: 'جارٍ تجهيز الأرشيف...',
    ediscoveryExportDoneNotice: 'تم تنزيل أرشيف الاستكشاف الإلكتروني وتوثيقه في سجل التدقيق.',
    aiSummarizeBtn: 'ملخص الذكاء الاصطناعي',
    aiSummarizingBtn: 'جارٍ التلخيص...',
    aiBriefTitle: 'ملخص المحادثة عبر Gemini',
    aiKeyPointsLabel: 'النقاط الرئيسية',
    aiActionItemsLabel: 'بنود العمل المطلوبة',
    aiSuggestedIntentLabel: 'الخطوة المقترحة',
    aiAddTaskBtn: 'حفظ كمهمة',
    aiDraftReplyLabel: 'صياغة رد بالذكاء الاصطناعي',
    aiToneProfessional: 'احترافي',
    aiToneConcise: 'موجز',
    aiToneFriendly: 'ودي',
    aiToneExecutive: 'تنفيذي',
    aiComposeBarLabel: 'صياغة عبر Gemini',
    aiInstructionPlaceholder: 'توجيه اختياري (مثال: تأكيد موعد الثلاثاء وطلب اتفاقية SLA)...',
    aiGenerateDraftBtn: 'إنشاء مسودة',
    aiGeneratingDraftBtn: 'جارٍ الصياغة...',
    aiCloseBriefLabel: 'إغلاق الملخص الذكي',
    apiKeysTitle: 'مفاتيح API للمؤسسة',
    apiKeyNamePlaceholder: 'اسم المفتاح (مثل جامع SIEM)',
    createApiKeyBtn: 'إنشاء مفتاح API',
    revokeApiKeyBtn: 'إلغاء',
    apiKeyCreatedWarning: 'انسخ هذا المفتاح السري الآن، ولن يظهر مرة أخرى:',
    delegateAccessLevelLabel: 'مستوى الصلاحية',
    accessLevelFull: 'وصول كامل',
    accessLevelSendAs: 'إرسال بصفته',
    accessLevelSendOnBehalf: 'إرسال بالنيابة',
    accessLevelReadOnly: 'للقراءة فقط',
    ruleSimulatorTitle: 'محاكي قواعد النقل البريدي (اختبار جاف)',
    simEnvelopeFromLabel: 'مرسل الغلاف البريدي',
    simSubjectLabel: 'موضوع الاختبار',
    simAttachmentsLabel: 'أسماء المرفقات (مفصولة بفاصلة)',
    runRuleSimBtn: 'تشغيل المحاكاة',
    simVerdictDelivered: 'سيتم التسليم',
    simVerdictQuarantined: 'سيتم الحجر',
    simVerdictRejected: 'سيتم الرفض',

    mfaSessionsBtn: 'المصادقة والجلسات',
    mfaSessionsTitle: 'المصادقة الثنائية والجلسات النشطة',
    mfaSectionTitle: 'تطبيق المصادقة الثنائية (TOTP)',
    mfaStatusEnabled: 'المصادقة الثنائية مفعّلة',
    mfaStatusDisabled: 'غير مسجّل في المصادقة الثنائية',
    mfaSetupStartBtn: 'تفعيل المصادقة الثنائية',
    mfaScanQrInstruction: 'امسح رمز الاستجابة السريعة بتطبيق المصادقة ثم أدخل الرمز المكوّن من 6 أرقام أدناه.',
    mfaManualSecretLabel: 'المفتاح السري اليدوي',
    mfaCodeInputLabel: 'رمز التحقق (6 أرقام) أو رمز الاسترداد',
    mfaCodePlaceholder: '123456',
    mfaVerifyActivateBtn: 'تحقق وتفعيل المصادقة',
    mfaDisableBtn: 'تعطيل المصادقة الثنائية',
    mfaDisablePrompt: 'أدخل رمز تحقق TOTP صالح أو رمز استرداد للتعطيل أو إعادة التوليد:',
    mfaRecoveryCodesTitle: 'رموز الاسترداد أحادية الاستخدام',
    mfaRecoveryCodesWarning: 'انسخ رموز الاسترداد الثمانية الآن. كل رمز يُعرض مرة واحدة ويُستخدم مرة واحدة فقط.',
    mfaRegenerateCodesBtn: 'إعادة توليد رموز الاسترداد',
    mfaCopyAllCodesBtn: 'نسخ الرموز',
    mfaChallengePrompt: 'التحقق بخطوتين مطلوب. أدخل رمز التطبيق من 6 أرقام أو أحد رموز الاسترداد.',
    mfaRecoveryOrCodeHint: 'رمز من 6 أرقام أو رمز استرداد XXXX-XXXX',
    mfaVerifySignInBtn: 'تحقق وتسجيل الدخول',
    sessionsSectionTitle: 'جلسات المتصفح النشطة',
    sessionsTab: 'الجلسات',
    sessionsDescription: 'استعرض المتصفحات والأجهزة المسجّل دخولها حالياً إلى حسابك وأبطل صلاحيتها عن بُعد في أي وقت.',
    sessionsSummaryActive: 'الجلسات النشطة',
    sessionsSummaryRemote: 'أجهزة أخرى',
    sessionsSearchPlaceholder: 'تصفية حسب المتصفح أو النظام أو IP...',
    sessionsRefreshBtn: 'تحديث',
    sessionsLoadingLabel: 'جارٍ تحميل الجلسات النشطة...',
    sessionCurrentBadge: 'الجلسة الحالية',
    sessionRemoteBadge: 'جهاز بعيد',
    sessionIpLabel: 'عنوان IP',
    sessionSignedInLabel: 'وقت الدخول',
    sessionExpiresLabel: 'تنتهي',
    sessionExpiresInDays: 'ي متبقي',
    sessionExpiresInHours: 'س متبقي',
    sessionExpiresSoon: 'تنتهي قريباً',
    sessionExpiredLabel: 'منتهية',
    sessionRevokeBtn: 'إبطال',
    sessionRevokeConfirmBtn: 'تأكيد الإبطال',
    sessionRevokeCurrentWarning: 'سيؤدي هذا إلى تسجيل الخروج من متصفحك الحالي.',
    sessionRevokeOthersBtn: 'إبطال جميع الجلسات الأخرى',
    sessionRevokeOthersConfirmBtn: 'تأكيد إبطال الأخرى',
    sessionRevokedNotice: 'تم إبطال صلاحية الجلسة عن بُعد.',
    sessionOthersRevokedPrefix: 'الجلسات البعيدة التي أُبطلت:',
    sessionNoOtherActive: 'لا توجد جلسات متصفح أخرى نشطة.',
    sessionNoMatches: 'لا توجد جلسات مطابقة للتصفية.',
    sessionSignInRequiredNotice: 'سجّل الدخول بجلسة متصفح لعرض الأجهزة البعيدة وإدارتها.',
    sessionLoadError: 'تعذر تحميل جلسات المتصفح النشطة.',
    sessionRevokeError: 'تعذر إبطال جلسة المتصفح.',
    sessionUnknownDevice: 'متصفح غير معروف',
    userLifecycleTitle: 'دليل المستخدمين وحالات القفل والمصادقة',
    userStatusActive: 'نشط',
    userStatusSuspended: 'معلّق',
    userStatusLocked: 'مقفل',
    userSuspendBtn: 'تعليق',
    userActivateBtn: 'تفعيل',
    userUnlockBtn: 'فك القفل',
    userResetMfaBtn: 'إعادة ضبط MFA',
    userMfaBadgeOn: 'MFA مفعّل',
    userMfaBadgeOff: 'بدون MFA',
    userFailedAttemptsSuffix: 'محاولات فاشلة',

    threatIntelHeading: 'تغذية الاستخبارات السيبرانية الحية',
    threatIntelSubtitle: 'مؤشرات التهديد النشطة وبيانات الكيان الخبيث المكتشفة عالمياً.',
    domainReputationHeading: 'سمعة النطاق وقابلية التسليم الصادر',
    reputationScoreLabel: 'مؤشر السمعة',
    deliveredOutboundLabel: 'الرسائل الصادرة المُسلّمة',
    spamComplaintRateLabel: 'معدل شكاوى البريد المزعج',
    tlsSuccessRateLabel: 'نجاح مصافحة TLS',
    threatIndicatorsLabel: 'مؤشرات التهديد',
    severityLabel: 'الخطورة',
    confidenceLabel: 'نسبة الثقة',

    workerSnoozesWokenLabel: 'تذكيرات مستيقظة',
    workerRetentionLabel: 'معالجات الاحتفاظ',
    mailboxQuotaLabel: 'سعة الصندوق (م.ب)',
    mailboxQuotaSaveBtn: 'تحديث السعة',
    mailboxQuotaUpdatedNotice: 'تم تحديث حصة صندوق البريد',
    mailboxStorageUsedLabel: 'استهلاك الصندوق',
    dmarcReportsTitle: 'تقارير DMARC RUA التجميعية (XML)',
    dmarcLoadSampleBtn: 'تحميل عينة تقرير RUA',
    dmarcUploadXmlBtn: 'رفع ملف XML',
    dmarcPasteXmlLabel: 'ألصق نص تقرير DMARC XML (<feedback>...)',
    dmarcParseXmlBtn: 'تحليل وحفظ التقرير',
    dmarcAlignmentRateLabel: 'نسبة التوافق',
    dmarcPassedLabel: 'ناجح ومطابق',
    dmarcFailedLabel: 'فشل',
    dmarcTotalMsgsLabel: 'الرسائل',
    dmarcNoReportsHint: 'لم يتم استيراد تقارير DMARC RUA بعد. ارفع ملف XML أو حمّل عينة تجريبية.',

    navNotes: 'الملاحظات',
    notesTitle: 'ملاحظات المؤسسة',
    notesSubtitle: 'ملاحظات تشغيلية ملونة معزولة للمؤسسة مع إمكانية إرسالها بالبريد بنقرة واحدة',
    notesSearchPlaceholder: 'ابحث في الملاحظات...',
    noteNewHeading: 'ملاحظة جديدة',
    noteSendViaEmailBtn: 'إرسال عبر البريد',
    noteSaveBtn: 'حفظ الملاحظة',
    noteEmptyState: 'لا توجد ملاحظات بعد. دوّن إجراءات التشغيل أو تسليم المناوبات هنا.',
    templatesTab: 'القوالب',
    templatesManageHeading: 'قوالب البريد الشخصية',
    templateNamePlaceholder: 'اسم القالب (مثل: تحديث الحادث)',
    templateSubjectPlaceholder: 'الموضوع الافتراضي',
    templateBodyPlaceholder: 'نص القالب القابل لإعادة الاستخدام...',
    templateSaveBtn: 'حفظ القالب',
    templateEmptyHint: 'لا توجد قوالب مخصصة بعد. تظهر القوالب المحفوظة داخل قائمة إنشاء الرسالة.',
    customTemplatesHeading: 'القوالب الشخصية',
    customTemplatesDescription: 'أنشئ قوالب بريد قابلة لإعادة الاستخدام تظهر في نافذة إنشاء الرسالة.',
    loadingPlaceholder: 'جارٍ التحميل...',
    noCustomTemplatesYet: 'لا توجد قوالب مخصصة بعد.',
    editAction: 'تعديل',
    editTemplateTitle: 'تعديل القالب',
    createTemplateTitle: 'إنشاء قالب جديد',
    cancelAction: 'إلغاء',
    saveTemplateBtn: 'حفظ التعديلات',
    createTemplateBtn: 'إنشاء القالب',
    schedulePresetTomorrowBtn: 'غداً 09:00 UTC',
    schedulePresetNextMonBtn: 'الاثنين القادم 09:00 UTC',
    calendarShareBtn: 'المشاركة ورابط ICS',
    calendarShareTitle: 'مشاركة التقويم ورابط خلاصة ICS الخاص',
    calendarFeedHeading: 'رابط خلاصة التقويم الخاص (ICS)',
    calendarFeedEnableBtn: 'تفعيل رابط ICS الخاص',
    calendarFeedRotateBtn: 'تدوير رمز الرابط',
    calendarFeedRevokeBtn: 'إلغاء الرابط',
    calendarFeedDisabledHint: 'فعّل رابطاً خاصاً قابلاً للإلغاء للاشتراك من Outlook أو Apple Calendar أو Google Calendar.',
    calendarPermissionsHeading: 'أذونات مشاركة التقويم',
    calendarShareUserPlaceholder: 'colleague@domain.com',
    calendarPermFreeBusy: 'متاح / مشغول فقط',
    calendarPermReadDetails: 'قراءة كل التفاصيل',
    calendarPermEditor: 'محرر',
    calendarPermDelegate: 'مفوّض',
  },
};
