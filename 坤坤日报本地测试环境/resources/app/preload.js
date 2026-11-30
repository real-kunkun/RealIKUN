const { contextBridge, ipcRenderer } = require('electron');

// 渲染层唯一的数据/系统通道。3.0.0 起不再有主题、导出接口；
// 久坐提醒在 3.0.1 重新补回，通道见下方 standup*。
contextBridge.exposeInMainWorld('todoAPI', {
  // 应用版本号（唯一来源 package.json）
  appVersion: (() => { try { return ipcRenderer.sendSync('boot-version'); } catch (e) { return ''; } })(),

  loadData: () => ipcRenderer.invoke('load-data'),
  saveData: (data) => ipcRenderer.invoke('save-data', data),

  // 无边框自绘窗口：拖拽 / 最大化切换 / 贴边分屏 / 最小化 / 关闭
  winControl: (action, payload) => ipcRenderer.invoke('win-control', action, payload),
  // 最大化/还原的逐帧动画开始与结束（主进程每帧改窗口尺寸，这里只用来省掉装饰动效）
  onWinAnim: (callback) => ipcRenderer.on('win-anim', (e, on) => callback(on)),
  setAutoStart: (enabled) => ipcRenderer.invoke('set-auto-start', enabled),

  // 久坐提醒：配置写在 settings.standup（走 saveData），这里只管状态查询与用户响应
  standupGet: () => ipcRenderer.invoke('standup-get'),
  standupRespond: (kind) => ipcRenderer.invoke('standup-respond', kind),
  onStandUpState: (callback) => ipcRenderer.on('standup-state', (e, payload) => callback(payload)),
  onStandUpShow: (callback) => ipcRenderer.on('show-standup', (e, payload) => callback(payload)),

  // 提醒音乐：列表来自 exe 旁边的 music 文件夹（拖进去就出现），
  // 也可以用系统选文件框加歌（music-add 负责复制进那个目录），music-open 打开文件夹
  audioList: () => ipcRenderer.invoke('audio-list'),

  musicAdd: (paths) => ipcRenderer.invoke('music-add', paths),
  musicOpen: () => ipcRenderer.invoke('music-open'),

  // 升级检测：手动检查 / 打开外链 / 下载安装包并覆盖更新 / 「先不更新」记住版本
  checkUpdate: () => ipcRenderer.invoke('check-update'),
  startUpdate: () => ipcRenderer.invoke('one-click-update'),
  skipUpdate: (version) => ipcRenderer.invoke('skip-update', version),
  onUpdateAvailable: (callback) => ipcRenderer.on('update-available', (e, payload) => callback(payload)),
  onUpdateProgress: (callback) => ipcRenderer.on('update-progress', (e, payload) => callback(payload)),
  onUpdateRollback: (callback) => ipcRenderer.on('update-rollback', (e, payload) => callback(payload))
});
