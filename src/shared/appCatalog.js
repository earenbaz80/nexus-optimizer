/**
 * Application catalog inspired by ChrisTitusTech/winutil.
 * Each app has: id, name, description, category, wingetId (for winget install).
 */

export const APP_CATEGORIES = {
  BROWSERS: 'Browsers',
  DEVELOPMENT: 'Development',
  UTILITIES: 'Utilities',
  MEDIA: 'Media',
  SECURITY: 'Security',
  PRODUCTIVITY: 'Productivity',
  GAMING: 'Gaming',
};

export const APP_CATALOG = [
  // Browsers
  { id: 'chrome', name: 'Google Chrome', description: 'Web browser by Google', category: APP_CATEGORIES.BROWSERS, wingetId: 'Google.Chrome' },
  { id: 'firefox', name: 'Mozilla Firefox', description: 'Open-source web browser', category: APP_CATEGORIES.BROWSERS, wingetId: 'Mozilla.Firefox' },
  { id: 'brave', name: 'Brave Browser', description: 'Privacy-focused browser', category: APP_CATEGORIES.BROWSERS, wingetId: 'Brave.Brave' },
  { id: 'edge', name: 'Microsoft Edge', description: 'Chromium-based browser by Microsoft', category: APP_CATEGORIES.BROWSERS, wingetId: 'Microsoft.Edge' },
  { id: 'opera', name: 'Opera', description: 'Web browser with built-in VPN', category: APP_CATEGORIES.BROWSERS, wingetId: 'Opera.Opera' },
  // Development
  { id: 'vscode', name: 'Visual Studio Code', description: 'Code editor by Microsoft', category: APP_CATEGORIES.DEVELOPMENT, wingetId: 'Microsoft.VisualStudioCode' },
  { id: 'git', name: 'Git', description: 'Version control system', category: APP_CATEGORIES.DEVELOPMENT, wingetId: 'Git.Git' },
  { id: 'nodejs', name: 'Node.js', description: 'JavaScript runtime', category: APP_CATEGORIES.DEVELOPMENT, wingetId: 'OpenJS.NodeJS' },
  { id: 'python', name: 'Python', description: 'Programming language', category: APP_CATEGORIES.DEVELOPMENT, wingetId: 'Python.Python.3.12' },
  { id: 'docker', name: 'Docker Desktop', description: 'Container platform', category: APP_CATEGORIES.DEVELOPMENT, wingetId: 'Docker.DockerDesktop' },
  { id: 'postman', name: 'Postman', description: 'API testing tool', category: APP_CATEGORIES.DEVELOPMENT, wingetId: 'Postman.Postman' },
  // Utilities
  { id: '7zip', name: '7-Zip', description: 'File archiver', category: APP_CATEGORIES.UTILITIES, wingetId: '7zip.7zip' },
  { id: 'powertoys', name: 'PowerToys', description: 'Windows utilities by Microsoft', category: APP_CATEGORIES.UTILITIES, wingetId: 'Microsoft.PowerToys' },
  { id: 'notepadpp', name: 'Notepad++', description: 'Text editor', category: APP_CATEGORIES.UTILITIES, wingetId: 'Notepad++.Notepad++' },
  { id: 'everything', name: 'Everything', description: 'Fast file search', category: APP_CATEGORIES.UTILITIES, wingetId: 'voidtools.Everything' },
  { id: 'rufus', name: 'Rufus', description: 'USB bootable creator', category: APP_CATEGORIES.UTILITIES, wingetId: 'Rufus.Rufus' },
  { id: 'bleachbit', name: 'BleachBit', description: 'System cleaner', category: APP_CATEGORIES.UTILITIES, wingetId: 'BleachBit.BleachBit' },
  // Media
  { id: 'vlc', name: 'VLC Media Player', description: 'Media player', category: APP_CATEGORIES.MEDIA, wingetId: 'VideoLAN.VLC' },
  { id: 'spotify', name: 'Spotify', description: 'Music streaming', category: APP_CATEGORIES.MEDIA, wingetId: 'Spotify.Spotify' },
  { id: 'obs', name: 'OBS Studio', description: 'Streaming software', category: APP_CATEGORIES.MEDIA, wingetId: 'OBSProject.OBSStudio' },
  { id: 'handbrake', name: 'HandBrake', description: 'Video transcoder', category: APP_CATEGORIES.MEDIA, wingetId: 'HandBrake.HandBrake' },
  // Security
  { id: 'malwarebytes', name: 'Malwarebytes', description: 'Anti-malware', category: APP_CATEGORIES.SECURITY, wingetId: 'Malwarebytes.Malwarebytes' },
  // Productivity
  { id: 'notion', name: 'Notion', description: 'Note-taking and collaboration', category: APP_CATEGORIES.PRODUCTIVITY, wingetId: 'Notion.Notion' },
  { id: 'obsidian', name: 'Obsidian', description: 'Knowledge base', category: APP_CATEGORIES.PRODUCTIVITY, wingetId: 'Obsidian.Obsidian' },
  { id: 'libreoffice', name: 'LibreOffice', description: 'Office suite', category: APP_CATEGORIES.PRODUCTIVITY, wingetId: 'TheDocumentFoundation.LibreOffice' },
  // Gaming
  { id: 'steam', name: 'Steam', description: 'Game platform', category: APP_CATEGORIES.GAMING, wingetId: 'Valve.Steam' },
  { id: 'discord', name: 'Discord', description: 'Voice and text chat', category: APP_CATEGORIES.GAMING, wingetId: 'Discord.Discord' },
];

export function getAppsByCategory(category) {
  return APP_CATALOG.filter((a) => a.category === category);
}