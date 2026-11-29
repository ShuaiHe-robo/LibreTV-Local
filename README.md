# LibreTV Local

我们把 [LibreTV](https://github.com/LibreSpark/LibreTV) 做成了 Windows 桌面客户端。双击 `LibreTV.exe` 即可搜索和观看视频，无需部署服务器、安装 Node.js 或输入密码。Electron 会自动启动仅本机可访问的 Next.js 服务，关闭窗口时服务也会退出。

首次使用请在「设置 → 源管理」中添加点播源或直播源。设置和观看记录保存在本机，搜索和在线播放仍需联网。

## 播放时开启超分辨率

在点播或直播的播放器底部控制栏，点击右侧的「超分」即可切换 Anime4K 2× 超分辨率，全屏时也可操作。默认关闭；「效率」档更省 GPU 资源，「质量」档适合显卡性能较好的设备。切换无需暂停，换集或换台后会记住选择。设备或视频源不支持时会自动恢复原画。

## 从源码构建

在装有 Node.js 22.12 或更高版本的 Windows 电脑上运行：

```sh
npm ci
npm run desktop:build
```

成品位于 `dist-desktop\LibreTV\LibreTV.exe`。复制到其他电脑时，请复制整个 `LibreTV` 文件夹。
