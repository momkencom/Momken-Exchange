export type Locale = 'en' | 'ar';

export const UI_COPY: Record<
  Locale,
  {
    brand: string;
    navMail: string;
    navCalendar: string;
    navContacts: string;
    navTasks: string;
    navTransport: string;
    navAdmin: string;
    newMessage: string;
    searchPlaceholder: string;
    tenantLabel: string;
    favorites: string;
    folders: string;
    inbox: string;
    sent: string;
    drafts: string;
    archive: string;
    junk: string;
    deleted: string;
    sharedMailboxes: string;
    allMessages: string;
    unreadOnly: string;
    flaggedOnly: string;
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
    emptyFolderTitle: string;
    emptyFolderBody: string;
    selectMessagePrompt: string;
    darkMode: string;
    lightMode: string;
    switchLanguage: string;
  }
> = {
  en: {
    brand: 'Vanguard Exchange',
    navMail: 'Mail',
    navCalendar: 'Calendar',
    navContacts: 'People',
    navTasks: 'To Do',
    navTransport: 'Transport',
    navAdmin: 'Admin',
    newMessage: 'New mail',
    searchPlaceholder: 'Search mail, senders, or message ID...',
    tenantLabel: 'Tenant',
    favorites: 'Favorites',
    folders: 'Folders',
    inbox: 'Inbox',
    sent: 'Sent Items',
    drafts: 'Drafts',
    archive: 'Archive',
    junk: 'Junk Email',
    deleted: 'Deleted Items',
    sharedMailboxes: 'Shared Mailboxes',
    allMessages: 'All',
    unreadOnly: 'Unread',
    flaggedOnly: 'Flagged',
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
    emptyFolderTitle: 'Nothing in this folder',
    emptyFolderBody: 'Messages routed here or matching your current filter will appear here.',
    selectMessagePrompt: 'Select an item to read',
    darkMode: 'Dark',
    lightMode: 'Light',
    switchLanguage: 'العربية',
  },
  ar: {
    brand: 'فانغارد إكستشينج',
    navMail: 'البريد',
    navCalendar: 'التقويم',
    navContacts: 'الأشخاص',
    navTasks: 'المهام',
    navTransport: 'النقل',
    navAdmin: 'الإدارة',
    newMessage: 'بريد جديد',
    searchPlaceholder: 'ابحث في البريد أو المرسلين أو المعرف...',
    tenantLabel: 'المؤسسة',
    favorites: 'المفضلة',
    folders: 'المجلدات',
    inbox: 'البريد الوارد',
    sent: 'العناصر المرسلة',
    drafts: 'المسودات',
    archive: 'الأرشيف',
    junk: 'غير المرغوب',
    deleted: 'المحذوفات',
    sharedMailboxes: 'الصناديق المشتركة',
    allMessages: 'الكل',
    unreadOnly: 'غير مقروء',
    flaggedOnly: 'المميزة بعلم',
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
    emptyFolderTitle: 'لا توجد عناصر في هذا المجلد',
    emptyFolderBody: 'ستظهر هنا الرسائل الموجهة إلى هذا المجلد أو المطابقة لبحثك.',
    selectMessagePrompt: 'اختر عنصراً لقراءته',
    darkMode: 'داكن',
    lightMode: 'فاتح',
    switchLanguage: 'English',
  },
};
