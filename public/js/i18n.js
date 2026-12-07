// Interface language (English / Arabic) and right-to-left layout.
// Each device remembers its own choice; without one, the restaurant's default language is used.
const I18N = (() => {
  const DICT = {
    en: {
      // general
      save: 'Save', cancel: 'Cancel', confirm: 'Confirm', close: 'Close', delete: 'Delete', edit: 'Edit', remove: 'Remove',
      done: 'Done', open: 'Open', move: 'Move', replace: 'Replace', print: 'Print', search: 'Search…', all: 'All', undo: 'Undo',
      otherLanguage: 'العربية', logIn: 'Log in', logOut: 'Log out', staffLogin: 'Staff login', username: 'Username', password: 'Password',
      newPasswordTitle: 'Choose a new password', newPasswordHint: 'For security, set your own password before you continue.',
      currentPassword: 'Current password', newPassword: 'New password', repeatPassword: 'Repeat new password',
      passwordsDiffer: 'The two new passwords do not match', savePassword: 'Save and continue', passwordChanged: 'Password changed',
      pleaseLogIn: 'Please log in', requestFailed: 'Request failed ({status})', restaurant: 'Restaurant', menu: 'Menu',
      justNow: 'just now', minutes: '{n} min', hoursMinutes: '{h}h {m}m', minShort: '{n}′',
      subtotal: 'Subtotal', discount: 'Discount', tax: 'Tax', total: 'Total', totalCaps: 'TOTAL',
      paidBy: 'Paid by {method}', thankYou: 'Thank you!', receipt: 'Receipt',
      pay_cash: 'Cash', pay_card: 'Card', pay_other: 'Other',
      kitchen: 'Kitchen', bar: 'Bar', barDrinks: 'Bar (drinks)', admin: 'Admin', bill: 'Bill', call: 'Call', ready: 'Ready',
      role_admin: 'Admin', role_waiter: 'Waiter', role_kitchen: 'Kitchen',
      item_pending: 'Sent', item_preparing: 'Preparing', item_ready: 'Ready', item_served: 'Served', item_cancelled: 'Cancelled',
      status_available: 'Available', status_occupied: 'Occupied', status_cleaning: 'Needs cleaning',
      order_open: 'Open', order_paid: 'Paid', order_cancelled: 'Cancelled',
      outOfStock: 'Out of stock',

      // admin
      navDashboard: 'Dashboard', navOrders: 'Orders', navTables: 'Tables & QR', navCategories: 'Categories', navProducts: 'Products',
      navUsers: 'Users', navSettings: 'Settings', navWaiter: 'Waiter screen', navKitchen: 'Kitchen screen',
      one_category: 'category', one_product: 'product', one_table: 'table', one_user: 'user', one_pushMessage: 'message',
      navNotifications: 'Notifications', liveMenu: 'Live menu', liveMenuHelp: 'What customers see right now.',
      menuPreview: 'Menu preview', menuPreviewHelp: 'Live preview: changes show here before you save.', pushTitleEn: 'Title (English)', pushTitleAr: 'Title (Arabic)', pushBodyEn: 'Message (English)', pushBodyAr: 'Message (Arabic)',
      sendTime: 'Send every day at', colSendTime: 'Time', lastSent: 'Last sent', notYet: 'Not yet', sendNow: 'Send now', pushActive: 'Send automatically',
      pushSubscribers: '{n} customer(s) get notifications', pushSendConfirm: 'Send now?', pushSendWarn: 'This message goes to all {n} customer(s) right away.',
      pushSent: 'Sent to {sent} customer(s)', pushSentFailed: 'Sent to {sent}, failed for {failed}',
      pushHelp: 'Customers are asked on the QR menu whether they want notifications. It only works when the menu is opened over https:// (see README).',
      pushAsk: 'Get our offers and news as notifications?', pushYes: 'Yes, notify me', pushNo: 'No thanks', pushOn: 'Done! We will keep you posted.', pushFailed: 'Notifications could not be turned on',
      addThing: 'Add {thing}', newThing: 'New {thing}', editThing: 'Edit {thing}', deleteThing: 'Delete {thing}?',
      deleteWarn: '"{name}" will be removed permanently.', deleted: 'Deleted', saved: 'Saved', added: 'Added',
      nothingYet: 'Nothing here yet.', allCategories: 'All categories', createCategoryFirst: 'Create a category first',
      active: 'Active', hidden: 'Hidden', disabled: 'Disabled',
      colName: 'Name', colCategory: 'Category', colPrice: 'Price', colOrder: 'Order', colStatus: 'Status',
      preparedAt: 'Prepared at', inStock: 'In stock', inStockLong: 'In stock (available to order)', showOnMenu: 'Show on menu',
      nameEn: 'Name (English)', nameAr: 'Name (Arabic)', descriptionEn: 'Description (English)', descriptionAr: 'Description (Arabic)',
      image: 'Image', photo: 'Photo', displayOrder: 'Display order', chooseImage: 'Choose image',
      backInStock: 'Back in stock', markedOut: 'Marked as out of stock',
      area: 'Area', areaPh: 'Main hall, Terrace…', seats: 'Seats', qr: 'QR', showQr: 'Show QR', tableName: 'Table name / number', tableNamePh: 'e.g. T9',
      printAllQr: 'Print all QR codes', qrFor: 'QR code · {table}', newQr: 'Generate new code',
      qrHelp: 'Customers scan this to see the menu and call a waiter. If the link is wrong, set the public address in Settings.',
      replaceQr: 'Replace QR code?', replaceQrWarn: 'The old printed QR code for this table will stop working.', newQrDone: 'New QR code generated – print it again',
      fullName: 'Full name', role: 'Role', accountActive: 'Account active', keepPassword: 'Leave password empty to keep the current one.',
      colDevices: 'Logged-in devices', logoutDevices: 'Log out devices', logoutDevicesTitle: 'Log out all devices?',
      logoutDevicesWarn: '{name} will be logged out on every phone and screen and must log in again.', loggedOutDevices: 'Logged out on {n} device(s)',
      range_today: 'Today', range_yesterday: 'Yesterday', range_7d: 'Last 7 days', range_30d: 'Last 30 days',
      revenue: 'Revenue', paidOrders: 'Paid orders', averageBill: 'Average bill', guests: 'Guests', discounts: 'Discounts',
      cancelledItems: 'Cancelled items', rightNow: 'Right now', occupiedTables: 'Occupied tables', needCleaning: 'Need cleaning',
      itemsInKitchen: 'Items in kitchen', openBillsValue: 'Open bills value', salesByHour: 'Sales by hour', bestSellers: 'Best sellers',
      byWaiter: 'By waiter', byPayment: 'By payment method', noSalesYet: 'No sales yet', nOrders: '{n} orders',
      allStatuses: 'All statuses', table: 'Table', waiter: 'Waiter', opened: 'Opened', closed: 'Closed', items: 'Items', payment: 'Payment',
      noOrders: 'No orders in this period', orderTitle: 'Order #{id} · {table}', orderMeta: 'Waiter: {waiter} · Guests: {guests} · Opened {time}',
      printReceipt: 'Print receipt',
      restaurantNameEn: 'Restaurant name (English)', restaurantNameAr: 'Restaurant name (Arabic)',
      taglineEn: 'Tagline (English)', taglineAr: 'Tagline (Arabic)',
      welcomeEn: 'Welcome message on the menu (English)', welcomeAr: 'Welcome message on the menu (Arabic)',
      logo: 'Logo', defaultLanguage: 'Default language', brandColour: 'Brand colour', theme: 'Theme', light: 'Light', dark: 'Dark',
      currency: 'Currency symbol', currencyPh: '$, €, SAR…', taxRate: 'Tax / service %',
      publicAddress: 'Public address used in QR codes (optional)', publicAddressPh: 'http://192.168.1.10:3000',
      defaultLanguageHelp: 'The default language is used on every screen until someone picks another one with the language button. Customers whose phone is set to Arabic see Arabic automatically. Arabic names are optional: empty ones fall back to English.',
      qrPointsTo: 'QR codes currently point to {url}. This computer\'s network addresses: {ips}. Leave the public address empty to detect it automatically. Give this computer a fixed IP on your router so printed QR codes keep working.',
      saveSettings: 'Save settings', settingsSaved: 'Settings saved',
      navThemes: 'Themes', one_theme: 'theme', decoration: 'Decoration',
      decor_none: 'None', decor_snow: '❄️ Snow', decor_bats: '🦇 Bats & pumpkins', decor_flowers: '🌷 Spring flowers', decor_lanterns: '🌙 Moons & lanterns',
      decor_confetti: '🎉 Confetti', decor_hearts: '❤️ Hearts', decor_custom: '✏️ My own emojis',
      colorPrimary: 'Main colour (buttons, prices)', colorAccent: 'Accent colour (greeting banner)', colorBg: 'Page background', colorSurface: 'Cards background',
      customEmojis: 'Your emojis (separate with spaces)', customEmojisPh: '🎂 🎈 ⭐',
      bannerEn: 'Greeting on the menu (English)', bannerAr: 'Greeting on the menu (Arabic)', bannerPh: 'e.g. Ramadan Kareem! 🌙',
      startDate: 'Show from', endDate: 'Show until', repeatYearly: 'Repeat every year on the same dates', heroImage: 'Header picture on the menu (optional)',
      themeDatesHelp: 'With dates set, this theme switches on by itself during those days (when automatic switching is on). Leave the dates empty to switch it on by hand.',
      previewDish: 'Grilled chicken', noDates: 'No dates – switch on by hand', everyYear: 'every year', copy: 'copy',
      themeAuto: 'Switch automatically on holiday dates',
      themeAutoHelp: 'The default theme is used every day. When a theme has dates for today, it is shown instead and the default comes back afterwards.',
      showingNow: 'Showing now', baseTheme: 'Default', useTheme: 'Make default', duplicate: 'Duplicate',
      themeActivated: 'Theme is now showing on every screen', holidayOverrides: 'Saved as default. A holiday theme is scheduled for today, so it stays on until its dates end.',
      serverOutdated: 'The server is running an older version of the app. Stop it and run "npm start" again to enable the newest features (AI photos).',
      takePhoto: 'Take photo', improveWithAi: 'Improve with AI', aiWorking: 'Nano Banana is creating a better photo… (10–30 seconds)',
      aiCompareTitle: 'Which photo should we use?', aiOriginal: 'Original', aiVersion: 'AI version',
      aiCheckHelp: 'Check that the AI kept the real dish (same food and portion) before using it on the menu.',
      aiTryAgain: 'Try again', aiUseThis: 'Use AI photo', aiKeepOriginal: 'Keep original', aiApplied: 'AI photo applied – remember to save',
      aiTitle: 'AI product photos (Nano Banana)',
      aiIntro: 'Take a quick photo of a new dish with your phone and Google\'s Nano Banana turns it into a clean, professional menu photo. You choose whether to keep the AI version or the original.',
      geminiKey: 'Gemini API key', geminiKeyPh: 'Paste your key from aistudio.google.com', geminiKeySaved: 'Saved – leave empty to keep it',
      geminiKeyEnv: 'Key set by the GEMINI_API_KEY environment variable', geminiKeyIsSet: 'API key saved', geminiKeyMissing: 'No API key yet – AI photos are off',
      geminiKeyRemove: 'Remove the saved API key', aiModel: 'Model', aiAuto: 'Improve new product photos automatically',
      aiStyle: 'Photo style (optional)', aiStylePh: 'e.g. dark wooden table, warm evening light',
      aiPrivacy: 'Photos are sent to Google to be processed and each AI photo is billed to your Google AI account. The key stays on this computer and is never shown to staff or customers.',

      // waiter
      filterAll: 'All ({n})', filterFree: 'Free ({n})', filterOccupied: 'Occupied ({n})', filterCleaning: 'To clean ({n})', filterAttention: 'Needs attention ({n})',
      noTablesHere: 'No tables here', legendFree: 'Free', legendOccupied: 'Occupied', legendCleaning: 'Needs cleaning',
      nReady: '{n} ready', tapWhenClean: 'Tap when clean', nGuests: '{n} guests', nSeats: '{n} seats',
      isClean: 'Is {table} clean?', isCleanHelp: 'The table will become free for new guests.', yesClean: 'Yes, it is clean', tableFree: '{table} is free',
      seatGuests: 'Seat guests at {table}', howManyGuests: 'How many guests?', openTable: 'Open table',
      noOpenOrderOn: '{table} has no open order', wantsBill: 'Wants the bill', callingWaiter: 'Calling waiter',
      serveAllReady: 'Mark {n} ready item(s) as served', roundAt: 'Round {n} · {time}', served: 'Served', noItemsYet: 'No items yet. Tap “Add items”.',
      printBill: 'Print bill', moveTable: 'Move table', cancelTable: 'Cancel table', billAndClose: 'Bill & close', addItems: 'Add items',
      cancelItemQ: 'Cancel item?', cancelItemWarn: '{item} will be removed from the bill.', cancelItem: 'Cancel item', itemCancelledToast: 'Item cancelled',
      cancelTableQ: 'Cancel {table}?', cancelTableWarn: 'The table will be freed without a bill.',
      noFreeTables: 'No free tables to move to', moveTo: 'Move {table} to…', moveHelp: '{table} will be marked for cleaning.', chooseTable: 'Choose a table', tableMoved: 'Table moved',
      billFor: 'Bill · {table}', discountAmount: 'Discount (amount)', paymentMethod: 'Payment method', afterPayment: 'After payment the table goes to “needs cleaning”.',
      confirmPayment: 'Confirm payment', itemsInKitchen: 'Items still in the kitchen', closeAnyway: 'Close anyway', paidNeedsCleaning: '{table} paid · table needs cleaning',
      addTo: 'Add to {table}', searchMenu: 'Search menu…', noProducts: 'No products', reviewSend: 'Review & send ({n})', tapToAdd: 'Tap products to add them',
      notePh: 'Note for kitchen (no onions, well done…)', cartEmpty: 'Cart is empty', newItemsFor: 'New items for {table}', sendToKitchen: 'Send to kitchen',
      keepAdding: 'Keep adding', nothingToSend: 'Nothing to send', sentToKitchen: 'Sent to kitchen',
      customerRequests: 'Customer requests', noRequests: 'No requests right now', readyAlert: '{table}: {items} ready',

      // kitchen
      colNew: 'New', colPreparing: 'Preparing', colReady: 'Ready – waiting for waiter', startCooking: 'Start cooking', allReady: 'All ready',
      roundShort: 'R{n}', nothingHere: 'Nothing here', soundOn: 'Sound on', enableSound: 'Enable sound', newOrder: 'New order!',
      outOfStockTitle: 'Out of stock (86)', outOfStockHelp: 'Switch off anything you ran out of. It disappears from the customer menu and waiters can\'t order it.',

      // customer menu
      tableN: 'Table {table}', searchTheMenu: 'Search the menu…', noMatch: 'Nothing matches your search', myOrder: 'My order ({n})',
      waiterComing: 'Waiter is coming', callWaiter: 'Call waiter', billRequested: 'Bill requested', yourOrder: 'Your order · {table}',
      cust_pending: 'Received', cust_preparing: 'Being prepared', cust_ready: 'On its way', cust_served: 'Served',
      orderMore: 'To order more, just call your waiter.', billComing: 'Your waiter will bring the bill', waiterNotified: 'Your waiter has been notified',
    },
    ar: {
      save: 'حفظ', cancel: 'إلغاء', confirm: 'تأكيد', close: 'إغلاق', delete: 'حذف', edit: 'تعديل', remove: 'إزالة',
      done: 'تم', open: 'فتح', move: 'نقل', replace: 'استبدال', print: 'طباعة', search: 'بحث…', all: 'الكل', undo: 'تراجع',
      otherLanguage: 'English', logIn: 'تسجيل الدخول', logOut: 'تسجيل الخروج', staffLogin: 'دخول الموظفين', username: 'اسم المستخدم', password: 'كلمة المرور',
      newPasswordTitle: 'اختر كلمة مرور جديدة', newPasswordHint: 'لأمانك، عيّن كلمة مرور خاصة بك قبل المتابعة.',
      currentPassword: 'كلمة المرور الحالية', newPassword: 'كلمة المرور الجديدة', repeatPassword: 'أعد كتابة كلمة المرور الجديدة',
      passwordsDiffer: 'كلمتا المرور الجديدتان غير متطابقتين', savePassword: 'حفظ ومتابعة', passwordChanged: 'تم تغيير كلمة المرور',
      pleaseLogIn: 'يرجى تسجيل الدخول', requestFailed: 'فشل الطلب ({status})', restaurant: 'المطعم', menu: 'القائمة',
      justNow: 'الآن', minutes: '{n} د', hoursMinutes: '{h} س {m} د', minShort: '{n} د',
      subtotal: 'المجموع الفرعي', discount: 'الخصم', tax: 'الضريبة', total: 'الإجمالي', totalCaps: 'الإجمالي',
      paidBy: 'الدفع: {method}', thankYou: 'شكراً لزيارتكم!', receipt: 'الفاتورة',
      pay_cash: 'نقداً', pay_card: 'بطاقة', pay_other: 'أخرى',
      kitchen: 'المطبخ', bar: 'البار', barDrinks: 'البار (المشروبات)', admin: 'الإدارة', bill: 'الحساب', call: 'نداء', ready: 'جاهز',
      role_admin: 'مدير', role_waiter: 'نادل', role_kitchen: 'مطبخ',
      item_pending: 'أُرسل', item_preparing: 'قيد التحضير', item_ready: 'جاهز', item_served: 'قُدّم', item_cancelled: 'ملغى',
      status_available: 'متاحة', status_occupied: 'مشغولة', status_cleaning: 'بحاجة لتنظيف',
      order_open: 'مفتوح', order_paid: 'مدفوع', order_cancelled: 'ملغى',
      outOfStock: 'نفد',

      navDashboard: 'لوحة المعلومات', navOrders: 'الطلبات', navTables: 'الطاولات ورموز QR', navCategories: 'الفئات', navProducts: 'المنتجات',
      navUsers: 'المستخدمون', navSettings: 'الإعدادات', navWaiter: 'شاشة النادل', navKitchen: 'شاشة المطبخ',
      one_category: 'فئة', one_product: 'منتج', one_table: 'طاولة', one_user: 'مستخدم', one_pushMessage: 'رسالة',
      navNotifications: 'الإشعارات', liveMenu: 'القائمة المباشرة', liveMenuHelp: 'ما يراه الزبائن الآن.',
      menuPreview: 'معاينة القائمة', menuPreviewHelp: 'معاينة مباشرة: تظهر التغييرات هنا قبل الحفظ.', pushTitleEn: 'العنوان (إنجليزي)', pushTitleAr: 'العنوان (عربي)', pushBodyEn: 'الرسالة (إنجليزي)', pushBodyAr: 'الرسالة (عربي)',
      sendTime: 'أرسل كل يوم الساعة', colSendTime: 'الوقت', lastSent: 'آخر إرسال', notYet: 'لم تُرسل بعد', sendNow: 'أرسل الآن', pushActive: 'إرسال تلقائي',
      pushSubscribers: '{n} زبون يستقبلون الإشعارات', pushSendConfirm: 'إرسال الآن؟', pushSendWarn: 'ستصل هذه الرسالة إلى جميع الزبائن ({n}) فوراً.',
      pushSent: 'أُرسلت إلى {sent} زبون', pushSentFailed: 'أُرسلت إلى {sent}، وفشلت لـ {failed}',
      pushHelp: 'يُسأل الزبائن في قائمة QR إن كانوا يريدون الإشعارات. يعمل ذلك فقط عند فتح القائمة عبر https:// (راجع README).',
      pushAsk: 'هل تريد استلام عروضنا وأخبارنا كإشعارات؟', pushYes: 'نعم، أرسلوا لي', pushNo: 'لا، شكراً', pushOn: 'تم! سنبقيك على اطلاع.', pushFailed: 'تعذّر تفعيل الإشعارات',
      addThing: 'إضافة {thing}', newThing: 'إضافة {thing}', editThing: 'تعديل {thing}', deleteThing: 'حذف {thing}؟',
      deleteWarn: 'سيتم حذف "{name}" نهائياً.', deleted: 'تم الحذف', saved: 'تم الحفظ', added: 'تمت الإضافة',
      nothingYet: 'لا يوجد شيء بعد.', allCategories: 'كل الفئات', createCategoryFirst: 'أنشئ فئة أولاً',
      active: 'ظاهر', hidden: 'مخفي', disabled: 'معطّل',
      colName: 'الاسم', colCategory: 'الفئة', colPrice: 'السعر', colOrder: 'الترتيب', colStatus: 'الحالة',
      preparedAt: 'مكان التحضير', inStock: 'متوفر', inStockLong: 'متوفر (يمكن طلبه)', showOnMenu: 'إظهار في القائمة',
      nameEn: 'الاسم (بالإنجليزية)', nameAr: 'الاسم (بالعربية)', descriptionEn: 'الوصف (بالإنجليزية)', descriptionAr: 'الوصف (بالعربية)',
      image: 'الصورة', photo: 'الصورة', displayOrder: 'ترتيب العرض', chooseImage: 'اختيار صورة',
      backInStock: 'عاد متوفراً', markedOut: 'تم تحديده كنافد',
      area: 'المنطقة', areaPh: 'الصالة الرئيسية، التراس…', seats: 'المقاعد', qr: 'QR', showQr: 'عرض QR', tableName: 'اسم / رقم الطاولة', tableNamePh: 'مثال: T9',
      printAllQr: 'طباعة كل رموز QR', qrFor: 'رمز QR · {table}', newQr: 'إنشاء رمز جديد',
      qrHelp: 'يمسح الزبائن هذا الرمز لرؤية القائمة وطلب النادل. إذا كان الرابط خاطئاً، اضبط العنوان العام في الإعدادات.',
      replaceQr: 'استبدال رمز QR؟', replaceQrWarn: 'سيتوقف رمز QR المطبوع القديم لهذه الطاولة عن العمل.', newQrDone: 'تم إنشاء رمز جديد – اطبعه مرة أخرى',
      fullName: 'الاسم الكامل', role: 'الدور', accountActive: 'الحساب مفعّل', keepPassword: 'اترك كلمة المرور فارغة للإبقاء على الحالية.',
      colDevices: 'الأجهزة المسجّلة', logoutDevices: 'تسجيل الخروج من الأجهزة', logoutDevicesTitle: 'تسجيل الخروج من كل الأجهزة؟',
      logoutDevicesWarn: 'سيتم تسجيل خروج {name} من كل الهواتف والشاشات وسيحتاج لتسجيل الدخول مجدداً.', loggedOutDevices: 'تم تسجيل الخروج من {n} جهاز',
      range_today: 'اليوم', range_yesterday: 'أمس', range_7d: 'آخر 7 أيام', range_30d: 'آخر 30 يوماً',
      revenue: 'الإيرادات', paidOrders: 'الطلبات المدفوعة', averageBill: 'متوسط الفاتورة', guests: 'الزبائن', discounts: 'الخصومات',
      cancelledItems: 'الأصناف الملغاة', rightNow: 'الآن', occupiedTables: 'الطاولات المشغولة', needCleaning: 'بحاجة لتنظيف',
      itemsInKitchen: 'أصناف في المطبخ', openBillsValue: 'قيمة الفواتير المفتوحة', salesByHour: 'المبيعات حسب الساعة', bestSellers: 'الأكثر مبيعاً',
      byWaiter: 'حسب النادل', byPayment: 'حسب طريقة الدفع', noSalesYet: 'لا توجد مبيعات بعد', nOrders: '{n} طلب',
      allStatuses: 'كل الحالات', table: 'الطاولة', waiter: 'النادل', opened: 'الفتح', closed: 'الإغلاق', items: 'الأصناف', payment: 'الدفع',
      noOrders: 'لا توجد طلبات في هذه الفترة', orderTitle: 'طلب رقم {id} · {table}', orderMeta: 'النادل: {waiter} · الزبائن: {guests} · فُتح {time}',
      printReceipt: 'طباعة الفاتورة',
      restaurantNameEn: 'اسم المطعم (بالإنجليزية)', restaurantNameAr: 'اسم المطعم (بالعربية)',
      taglineEn: 'الشعار (بالإنجليزية)', taglineAr: 'الشعار (بالعربية)',
      welcomeEn: 'رسالة الترحيب في القائمة (بالإنجليزية)', welcomeAr: 'رسالة الترحيب في القائمة (بالعربية)',
      logo: 'الشعار', defaultLanguage: 'اللغة الافتراضية', brandColour: 'لون العلامة', theme: 'المظهر', light: 'فاتح', dark: 'داكن',
      currency: 'رمز العملة', currencyPh: '$، €، ر.س…', taxRate: 'الضريبة / الخدمة ٪',
      publicAddress: 'العنوان العام المستخدم في رموز QR (اختياري)', publicAddressPh: 'http://192.168.1.10:3000',
      defaultLanguageHelp: 'تُستخدم اللغة الافتراضية في كل الشاشات حتى يختار أحدهم لغة أخرى بزر اللغة. الزبائن الذين لغة هواتفهم عربية يرون العربية تلقائياً. الأسماء العربية اختيارية: إذا تُركت فارغة تظهر الإنجليزية.',
      qrPointsTo: 'تشير رموز QR حالياً إلى {url}. عناوين هذا الجهاز على الشبكة: {ips}. اترك العنوان العام فارغاً ليتم اكتشافه تلقائياً. أعطِ هذا الجهاز عنوان IP ثابتاً في الراوتر حتى تبقى رموز QR المطبوعة صالحة.',
      saveSettings: 'حفظ الإعدادات', settingsSaved: 'تم حفظ الإعدادات',
      navThemes: 'المظاهر', one_theme: 'مظهر', decoration: 'الزينة',
      decor_none: 'بدون', decor_snow: '❄️ ثلج', decor_bats: '🦇 خفافيش ويقطين', decor_flowers: '🌷 زهور الربيع', decor_lanterns: '🌙 أهلّة وفوانيس',
      decor_confetti: '🎉 قصاصات احتفال', decor_hearts: '❤️ قلوب', decor_custom: '✏️ رموز من اختياري',
      colorPrimary: 'اللون الرئيسي (الأزرار والأسعار)', colorAccent: 'لون التهنئة', colorBg: 'خلفية الصفحة', colorSurface: 'خلفية البطاقات',
      customEmojis: 'رموزك (افصل بينها بمسافة)', customEmojisPh: '🎂 🎈 ⭐',
      bannerEn: 'التهنئة في القائمة (بالإنجليزية)', bannerAr: 'التهنئة في القائمة (بالعربية)', bannerPh: 'e.g. Ramadan Kareem! 🌙',
      startDate: 'يظهر من', endDate: 'يظهر حتى', repeatYearly: 'يتكرر كل سنة في نفس التواريخ', heroImage: 'صورة أعلى القائمة (اختياري)',
      themeDatesHelp: 'عند تحديد التواريخ يتفعّل هذا المظهر تلقائياً خلال تلك الأيام (إذا كان التبديل التلقائي مفعّلاً). اترك التواريخ فارغة لتفعيله يدوياً.',
      previewDish: 'دجاج مشوي', noDates: 'بدون تواريخ – يُفعّل يدوياً', everyYear: 'كل سنة', copy: 'نسخة',
      themeAuto: 'التبديل تلقائياً في أيام المناسبات',
      themeAutoHelp: 'يُستخدم المظهر الافتراضي كل يوم. إذا كان لمظهرٍ تواريخ تشمل اليوم، يظهر بدلاً منه ثم يعود الافتراضي بعدها.',
      showingNow: 'يظهر الآن', baseTheme: 'الافتراضي', useTheme: 'جعله الافتراضي', duplicate: 'نسخ',
      themeActivated: 'المظهر يظهر الآن على كل الشاشات', holidayOverrides: 'تم حفظه كافتراضي. يوجد مظهر مناسبة مجدول اليوم، لذا سيبقى ظاهراً حتى تنتهي تواريخه.',
      serverOutdated: 'الخادم يعمل بنسخة أقدم من التطبيق. أوقفه وشغّل "npm start" من جديد لتفعيل أحدث الميزات (صور الذكاء الاصطناعي).',
      takePhoto: 'التقاط صورة', improveWithAi: 'تحسين بالذكاء الاصطناعي', aiWorking: 'يقوم Nano Banana بإنشاء صورة أفضل… (10–30 ثانية)',
      aiCompareTitle: 'أي صورة نستخدم؟', aiOriginal: 'الأصلية', aiVersion: 'نسخة الذكاء الاصطناعي',
      aiCheckHelp: 'تأكد أن الذكاء الاصطناعي حافظ على الطبق الحقيقي (نفس الطعام والكمية) قبل استخدامها في القائمة.',
      aiTryAgain: 'حاول مرة أخرى', aiUseThis: 'استخدام صورة الذكاء الاصطناعي', aiKeepOriginal: 'الإبقاء على الأصلية', aiApplied: 'تم تطبيق الصورة – لا تنسَ الحفظ',
      aiTitle: 'صور المنتجات بالذكاء الاصطناعي (Nano Banana)',
      aiIntro: 'التقط صورة سريعة للطبق الجديد بهاتفك وسيحوّلها Nano Banana من Google إلى صورة احترافية للقائمة. أنت تختار بين نسخة الذكاء الاصطناعي والصورة الأصلية.',
      geminiKey: 'مفتاح Gemini API', geminiKeyPh: 'الصق مفتاحك من aistudio.google.com', geminiKeySaved: 'محفوظ – اتركه فارغاً للإبقاء عليه',
      geminiKeyEnv: 'المفتاح مضبوط عبر متغير البيئة GEMINI_API_KEY', geminiKeyIsSet: 'تم حفظ المفتاح', geminiKeyMissing: 'لا يوجد مفتاح بعد – صور الذكاء الاصطناعي متوقفة',
      geminiKeyRemove: 'حذف المفتاح المحفوظ', aiModel: 'النموذج', aiAuto: 'تحسين صور المنتجات الجديدة تلقائياً',
      aiStyle: 'أسلوب الصورة (اختياري)', aiStylePh: 'مثال: طاولة خشبية داكنة، إضاءة مسائية دافئة',
      aiPrivacy: 'تُرسل الصور إلى Google لمعالجتها ويُحتسب سعر كل صورة على حسابك في Google AI. يبقى المفتاح على هذا الجهاز ولا يظهر للموظفين أو الزبائن.',

      filterAll: 'الكل ({n})', filterFree: 'متاحة ({n})', filterOccupied: 'مشغولة ({n})', filterCleaning: 'للتنظيف ({n})', filterAttention: 'تحتاج انتباه ({n})',
      noTablesHere: 'لا توجد طاولات هنا', legendFree: 'متاحة', legendOccupied: 'مشغولة', legendCleaning: 'بحاجة لتنظيف',
      nReady: '{n} جاهز', tapWhenClean: 'اضغط عند التنظيف', nGuests: '{n} زبائن', nSeats: '{n} مقاعد',
      isClean: 'هل {table} نظيفة؟', isCleanHelp: 'ستصبح الطاولة متاحة لزبائن جدد.', yesClean: 'نعم، نظيفة', tableFree: '{table} متاحة الآن',
      seatGuests: 'إجلاس زبائن على {table}', howManyGuests: 'كم عدد الزبائن؟', openTable: 'فتح الطاولة',
      noOpenOrderOn: 'لا يوجد طلب مفتوح على {table}', wantsBill: 'يطلب الحساب', callingWaiter: 'يطلب النادل',
      serveAllReady: 'تقديم {n} صنف جاهز', roundAt: 'الدفعة {n} · {time}', served: 'قُدّم', noItemsYet: 'لا توجد أصناف بعد. اضغط "إضافة أصناف".',
      printBill: 'طباعة الحساب', moveTable: 'نقل الطاولة', cancelTable: 'إلغاء الطاولة', billAndClose: 'الحساب والإغلاق', addItems: 'إضافة أصناف',
      cancelItemQ: 'إلغاء الصنف؟', cancelItemWarn: 'سيتم حذف {item} من الحساب.', cancelItem: 'إلغاء الصنف', itemCancelledToast: 'تم إلغاء الصنف',
      cancelTableQ: 'إلغاء {table}؟', cancelTableWarn: 'ستصبح الطاولة متاحة بدون حساب.',
      noFreeTables: 'لا توجد طاولات متاحة للنقل إليها', moveTo: 'نقل {table} إلى…', moveHelp: 'سيتم تحديد {table} للتنظيف.', chooseTable: 'اختر طاولة', tableMoved: 'تم نقل الطاولة',
      billFor: 'الحساب · {table}', discountAmount: 'الخصم (مبلغ)', paymentMethod: 'طريقة الدفع', afterPayment: 'بعد الدفع تصبح الطاولة "بحاجة لتنظيف".',
      confirmPayment: 'تأكيد الدفع', itemsInKitchen: 'لا تزال هناك أصناف في المطبخ', closeAnyway: 'إغلاق على أي حال', paidNeedsCleaning: 'تم دفع {table} · الطاولة بحاجة لتنظيف',
      addTo: 'إضافة إلى {table}', searchMenu: 'ابحث في القائمة…', noProducts: 'لا توجد منتجات', reviewSend: 'مراجعة وإرسال ({n})', tapToAdd: 'اضغط على المنتجات لإضافتها',
      notePh: 'ملاحظة للمطبخ (بدون بصل، مستوية جيداً…)', cartEmpty: 'السلة فارغة', newItemsFor: 'أصناف جديدة لـ {table}', sendToKitchen: 'إرسال إلى المطبخ',
      keepAdding: 'متابعة الإضافة', nothingToSend: 'لا يوجد شيء للإرسال', sentToKitchen: 'أُرسل إلى المطبخ',
      customerRequests: 'طلبات الزبائن', noRequests: 'لا توجد طلبات حالياً', readyAlert: '{table}: {items} جاهز',

      colNew: 'جديد', colPreparing: 'قيد التحضير', colReady: 'جاهز – بانتظار النادل', startCooking: 'بدء التحضير', allReady: 'الكل جاهز',
      roundShort: 'د{n}', nothingHere: 'لا يوجد شيء', soundOn: 'الصوت مفعّل', enableSound: 'تفعيل الصوت', newOrder: 'طلب جديد!',
      outOfStockTitle: 'الأصناف النافدة', outOfStockHelp: 'أطفئ أي صنف نفد. سيختفي من قائمة الزبائن ولن يتمكن النُدُل من طلبه.',

      tableN: 'طاولة {table}', searchTheMenu: 'ابحث في القائمة…', noMatch: 'لا توجد نتائج مطابقة لبحثك', myOrder: 'طلبي ({n})',
      waiterComing: 'النادل قادم', callWaiter: 'اطلب النادل', billRequested: 'تم طلب الحساب', yourOrder: 'طلبك · {table}',
      cust_pending: 'تم الاستلام', cust_preparing: 'قيد التحضير', cust_ready: 'في الطريق إليك', cust_served: 'تم التقديم',
      orderMore: 'لطلب المزيد، اطلب النادل.', billComing: 'سيحضر النادل الحساب', waiterNotified: 'تم إبلاغ النادل',
    },
  };

  let stored = null;
  try { stored = localStorage.getItem('rms-lang'); } catch { /* storage blocked */ }
  let lang = stored === 'ar' || stored === 'en' ? stored : 'en';

  function apply() {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  }
  apply();

  // Used once settings are loaded: applies the restaurant default unless this device chose a language.
  function setDefault(def) {
    if (stored || (def !== 'ar' && def !== 'en') || def === lang) return;
    lang = def;
    apply();
  }

  function set(next) {
    lang = next === 'ar' ? 'ar' : 'en';
    stored = lang;
    try { localStorage.setItem('rms-lang', lang); } catch { /* storage blocked */ }
    apply();
  }

  function t(key, vars = {}) {
    const text = DICT[lang][key] ?? DICT.en[key] ?? key;
    return text.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? ''));
  }

  // Picks `field_ar` in Arabic when it has a value, otherwise the base (English) field.
  function loc(obj, field = 'name') {
    if (!obj) return '';
    return (lang === 'ar' && obj[`${field}_ar`]) || obj[field] || '';
  }

  // Arabic text with Western digits, which is what most restaurant receipts and prices use.
  const locale = () => (lang === 'ar' ? 'ar-u-nu-latn' : undefined);

  function translatePage(root = document) {
    root.querySelectorAll('[data-t]').forEach((el) => { el.textContent = t(el.dataset.t); });
  }

  const toggleHtml = (cls = 'btn sm ghost') => `<button type="button" class="${cls} lang-btn" data-lang-toggle>🌐 ${t('otherLanguage')}</button>`;

  const api = {
    t, loc, set, setDefault, locale, translatePage, toggleHtml,
    get lang() { return lang; },
    get dir() { return lang === 'ar' ? 'rtl' : 'ltr'; },
    // Pages that can re-render in place set this; otherwise switching reloads the page.
    onChange: null,
  };

  document.addEventListener('click', (e) => {
    if (!e.target.closest('[data-lang-toggle]')) return;
    set(lang === 'ar' ? 'en' : 'ar');
    if (api.onChange) api.onChange(); else location.reload();
  });

  return api;
})();
const t = I18N.t;
