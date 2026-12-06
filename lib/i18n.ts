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
  },
};
