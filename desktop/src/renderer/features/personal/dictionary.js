// Cantonese (Hong Kong style) wording for the most visible interface strings.
// Keys are the exact English strings; values are the playful Cantonese version.
// Resources live apart from logic (see translate.js) so more strings can be added without touching code.
export const YUE = {
  // Tabs
  'Transfers': '下載清單', 'Download machines': '下載機', 'Download machine': '下載機', 'Activity': '動態', 'Tools': '工具箱', 'RSS': 'RSS 訂閱',
  'Search': '搜尋', 'Log': '日誌', 'Help': '幫手', 'Settings': '設定', 'Open a closed tab': '開返關咗嘅分頁', 'Main tabs': '主要分頁',
  // Toolbar
  'Add': '加', 'Add torrent': '加個種子', 'Paste magnet': '貼上磁力連結', 'Paste magnet link': '貼上磁力連結', 'Search torrents': '搜尋種子',
  'Search name, tag or hash': '搜尋名、標籤或雜湊', 'Invalid regex': '正則表達式有問題', 'Use regular expression': '用正則表達式', 'Sort by': '排序方式',
  'Select all visible': '全選', 'Pause selected': '暫停已揀', 'Resume selected': '繼續已揀', 'Remove selected': '移除已揀', 'Seeding off': '做種已關',
  'Seeding on': '做種已開', 'Seed finished torrents': '完成嘅種子繼續做種', 'Create a torrent': '整個種子', 'Alternative speed limits': '備用限速',
  'Show details panel': '顯示詳情欄', 'Notifications': '通知', 'Sign out': '登出', 'Minimize': '縮到最細', 'Maximize': '放到最大', 'Close': '閂咗佢',
  'Filters': '篩選', 'Torrents': '種子', 'Torrent details': '種子詳情',
  // Rail filters and sorts
  'Status': '狀態', 'Categories': '分類', 'All': '全部', 'Downloading': '下載緊', 'Seeding': '做種緊', 'Paused': '暫停咗', 'Completed': '搞掂晒',
  'Errored': '出錯', 'Newest': '最新', 'Name': '名', 'Progress': '進度', 'Speed': '速度', 'Size': '大細',
  // Dialogs
  'Add a torrent': '加個種子', 'Remove torrents?': '要移除啲種子?', 'Command palette': '指令面板', 'Type a command': '打個指令',
  'Magnet link': '磁力連結', 'Save to': '儲存去', 'Save folder': '儲存資料夾', 'Browse': '瀏覽', 'Open .torrent file': '開 .torrent 檔案',
  'Add paused': '加咗先暫停', 'Speed limit for this download': '呢個下載嘅限速', 'Download goal': '下載目標', 'Everything': '全部',
  'Up to a percentage': '落到某個百分比', 'Up to a size': '落到某個大細', 'Download the whole torrent.': '成個種子都下載。',
  'Cancel': '算啦', 'Remove': '移除', 'Delete': '刪除', 'Also delete the downloaded files': '連落低咗嘅檔案一齊刪', 'Name (optional)': '名(可有可無)',
  'Comment (optional)': '備註(可有可無)', 'Share a whole folder': '分享成個資料夾', 'Choose files and create': '揀檔案嚟整', 'Welcome to Material qBittorrent': '歡迎使用 Material qBittorrent',
  'Pick a torrent': '揀個種子', 'Drop .torrent files or a magnet link': '將 .torrent 檔案或者磁力連結掉落嚟', 'Magnet caught': '捉到磁力連結喇',
  'Execution log': '執行日誌', 'Filter the log': '篩選日誌', 'Notification centre': '通知中心', 'Clear all': '全部清走', 'Dismiss': '收埋佢',
  'Yes': '係', 'No': '唔係', 'OK': '好', 'Save': '儲存', 'Apply': '套用', 'Back': '返回', 'Next': '下一步', 'Skip': '跳過', 'Skip this step': '跳過呢步',
  'Finish': '完成', 'Get started': '開始啦', 'Take a tour': '行個導覽', 'Start': '開始', 'Stop': '停', 'Edit': '改', 'Copy': '複製', 'Copy magnet link': '複製磁力連結',
  'Export .torrent': '匯出 .torrent', 'Force recheck': '強制重新檢查', 'Reannounce': '重新通報', 'Download now': '即刻下載', 'Check now': '即刻檢查', 'Try again': '再試一次',
  'Clear filters': '清走篩選', 'Open engine settings': '開引擎設定', 'Refresh all': '全部重新整理', 'Connect': '連接', 'Test connection': '試吓連唔連到',
  // Settings cards and labels
  'Appearance': '外觀', 'Theme': '主題', 'Accent colour': '強調色', 'Density': '密度', 'Motion': '動畫', 'Sounds': '聲音', 'Connection': '連線',
  'Engine': '引擎', 'Automation': '自動化', 'Backup': '備份', 'About': '關於', 'Extras': '額外功能', 'Language': '語言', 'Built-in': '內置',
  'Smart speed limits': '智能限速', 'Download rules': '下載規則', 'Downloads': '下載', 'Keyboard': '鍵盤', 'Sign-in': '登入', 'System': '系統',
  'Personal wording': '個人用詞', 'Wording file': '用詞檔案', 'Export settings': '匯出設定', 'Import settings': '匯入設定', 'Magnet links': '磁力連結',
  'Default app for magnet links': '磁力連結嘅預設程式', 'Add torrents paused': '加種子時先暫停', 'Sequential download': '順序下載', 'After the download': '下載完之後',
  'Speed limit for this torrent': '呢個種子嘅限速', 'Read only': '唯讀', 'FTP server': 'FTP 伺服器', 'Where should downloads go?': '下載去邊度?',
  'NordVPN details': 'NordVPN 資料', 'NordVPN is on': 'NordVPN 開咗', 'NordVPN is off': 'NordVPN 未開', 'Use download machines': '用下載機',
  'Your download machines': '你嘅下載機', 'No download machines yet': '仲未有下載機', 'Create a download machine now': '即刻整部下載機', 'System images': '系統映像',
  'This computer': '部電腦', 'One machine or many': '一部定幾部', 'Download images automatically': '自動下載映像', 'Light': '淺色', 'Dark': '深色',
  'Comfortable': '舒服', 'Compact': '緊湊', 'On': '開', 'Off': '關', 'Dim sum surprise': '點心驚喜', 'Surprise me': '驚喜一下', 'Another dish': '再嚟一款',
  'Fun level': '搞笑程度', 'Show emojis in dialog titles': '對話框標題加表情符號', 'School mode': '學校模式', 'Focus modes': '專注模式', 'Narrator': '朗讀員',
  'Focus': '專注', 'Calm': '平靜', 'Timer': '計時器', 'Voice': '聲音', 'Rate': '語速', 'Pitch': '音調', 'Test voice': '試聲', 'Read the selected torrent': '讀出已揀嘅種子',
  // Notifications
  'Torrent added': '加咗個種子', 'Torrent file added': '加咗個種子檔', 'Torrent created': '整好個種子', 'Download finished': '下載完晒', 'Download goal reached': '達到下載目標',
  'Removed': '移除咗', 'Category set': '分類設好', 'Save folder updated': '儲存資料夾更新咗', 'Speed limits applied': '限速套用咗', 'Automation saved': '自動化儲存咗',
  'Magnet link copied': '磁力連結複製咗', 'Info hash copied': '資訊雜湊複製咗', 'FTP URL copied': 'FTP 網址複製咗', 'Settings exported': '設定匯出咗', '.torrent exported': '.torrent 匯出咗',
  'Torrent list exported': '種子清單匯出咗', 'Switched engine': '轉咗引擎', 'RSS rule matched': 'RSS 規則對中', 'Refreshing feeds…': '更新緊訂閱…', 'Goal removed': '目標移除咗',
  'Share limit reached': '分享上限到咗', 'Download machine ready': '下載機準備好', 'Download machines are on': '下載機開咗', 'Download machines are off': '下載機關咗',
  'Download machine finished and deleted': '下載機做完同刪咗', 'Could not add the torrent': '加唔到個種子', 'Torrent problem': '種子有問題', 'Engine problem': '引擎有問題',
  'Engine could not start': '引擎起唔到', 'Search failed': '搜尋失敗', 'Export failed': '匯出失敗', 'Import failed': '匯入失敗', 'Goal not set': '目標冇設到',
  'Want a quick tour?': '想行個快速導覽嗎?', 'Type tracker addresses first': '請先打 tracker 地址', 'Not available on this computer': '呢部電腦用唔到',
  'New NordVPN server': '新嘅 NordVPN 伺服器', 'Changing NordVPN server': '轉緊 NordVPN 伺服器', 'VPN restored': 'VPN 恢復咗', 'Kill switch engaged': '緊急斷線開咗',
  // Empty states and status bar
  'No torrents yet': '仲未有種子', 'Nothing matches': '搵唔到相符嘅', 'The engine is not running': '引擎未開',
  'Add a magnet link, open a .torrent file, or click a magnet link in your browser.': '加條磁力連結、開個 .torrent 檔案,或者喺瀏覽器㩒磁力連結啦。',
  'No torrent fits this filter or search. Clear them to see everything.': '冇種子啱呢個篩選或搜尋。清走佢哋就睇到全部。',
  'Its files, peers, trackers and speed appear here.': '佢嘅檔案、對等端、tracker 同速度會喺呢度出現。',
  'Nothing yet. Finished downloads and problems show up here.': '暫時未有。下載完同出問題都會喺呢度出現。',
  'Starting engine': '啟動緊引擎', 'No speed limits': '冇限速', 'Download speed': '下載速度', 'Upload speed': '上傳速度', 'Download': '下載', 'Upload': '上傳',
  'Session': '今次連線', 'Live speed across every torrent.': '所有種子嘅即時速度。', 'What you give back to the swarm.': '你回饋畀大家嘅。',
  'Speed over the last five minutes': '最近五分鐘嘅速度', 'RSS feeds': 'RSS 訂閱源', 'Feeds': '訂閱源', 'Add feed': '加訂閱源', 'Results': '結果',
  'Add trackers': '加 tracker', 'Save automation': '儲存自動化', 'Save rule': '儲存規則', 'Use': '用',
};

export const YUE_COUNT = Object.keys(YUE).length;
