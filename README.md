# 小肥鱼和豆包桌宠

小肥鱼和豆包轮流在桌面值班。窗口透明置顶，可以按住角色拖动。键盘和鼠标会跟着你的输入亮起，够得着的键位还会被角色的小手碰到。桌宠基于 Tauri 2，动画与配音都可以离线播放。

## 动画预览

| 小肥鱼 · 出水与入海 | 小肥鱼 · 噢鲸鲸 |
| --- | --- |
| ![小肥鱼从海里跳出，再旋转入海](docs/previews/xiaofeiyu-sea.gif) | ![小肥鱼举起双手开心蹦跳](docs/previews/xiaofeiyu-ojj.gif) |
| **豆包 · 喝咖啡** | **两位角色 · 拖拽腾空** |
| ![豆包端起杯子喝咖啡](docs/previews/doubao-coffee.gif) | ![小肥鱼和豆包腾空扑腾](docs/previews/drag-flight.gif) |

## Windows 免安装版

下载 **v0.1.0 · Windows x64 免安装 ZIP**，完整解压后双击根目录的 `xfy-keyboard-pet.exe`。请保留解压后的目录结构。运行需要 Microsoft Edge WebView2。

[Gitee 直接下载 ZIP](https://gitee.com/kylin93/xfy-keyboard-pet/releases/download/v0.1.0/xfy-keyboard-pet-v0.1.0-windows-x64-portable.zip) · [Gitee SHA-256 校验文件](https://gitee.com/kylin93/xfy-keyboard-pet/releases/download/v0.1.0/xfy-keyboard-pet-v0.1.0-windows-x64-portable.zip.sha256) · [GitHub Release](https://github.com/Kylin93CN/xfy-keyboard-pet/releases/tag/v0.1.0) · [GH-Proxy 加速下载](https://gh-proxy.org/https://github.com/Kylin93CN/xfy-keyboard-pet/releases/download/v0.1.0/xfy-keyboard-pet-v0.1.0-windows-x64-portable.zip)

| 免安装版文件 | 用途 |
| --- | --- |
| `xfy-keyboard-pet.exe` | 启动入口，负责窗口、菜单、动画和配音播放。 |
| `assets/` | 小肥鱼和豆包的动画与语音素材。 |
| `bin/keyboard-input.exe` | Windows Raw Input 后台组件，向主程序提供按键、鼠标按键、移动和滚轮状态，用来驱动键盘亮灯和小手跟随。主程序通过「跟随键鼠」开关管理它。 |

如果开发版正在运行，先右键选择「下班」，再启动免安装版。

### 通过 AI Agent 下载

从可信的项目仓库取得本页或下载脚本。脚本默认使用 GitHub 官方地址。国内网络需要加速时，附加 `-UseGhProxy`，脚本会给公开 Release 地址加上 `https://gh-proxy.org/` 前缀。两种方式都会校验同一个固定的 SHA-256，确认后才保留 ZIP。[GH-Proxy 使用文档](https://gh-proxy.com/docs/quick-start)

```powershell
.\scripts\download-windows-release.ps1 -UseGhProxy -OutputDirectory .\release
Expand-Archive -LiteralPath .\release\xfy-keyboard-pet-v0.1.0-windows-x64-portable.zip -DestinationPath .\xfy-keyboard-pet-portable
```

如果 Agent 只有本页，可以用上面的 Gitee 链接直接下载 ZIP，解压前用 `Get-FileHash -Algorithm SHA256` 核对以下值。代理只用于公开文件，GitHub 登录和发布操作始终走官方地址。

```text
2aa4f38cab266516a34ebc566deac93e98671b3281181fde4b644e900f1af7ff
```

## 怎么玩

| 操作 | 角色反馈 |
| --- | --- |
| 打字、移动鼠标或滚轮 | 键鼠跟随输入亮起或移动，角色用各自的小手跟随操作。 |
| 按住角色拖动 | 角色腾空扑腾并跟随指针，松手后落地。 |
| 点击小肥鱼头部，或在脸上来回滑动 | 播放 3 秒「噢鲸鲸」动画并配音，播完回到待机。 |
| 右键 → 播放待机 | 小肥鱼左右张望后吃米饭，豆包端杯喝咖啡。 |
| 右键 → 交班 | 当前角色旋转离场，另一位接岗，计时从零开始。小肥鱼从海面跃出，离场时跳回海里。 |
| 右键 → 下班 | 当前角色跳舞、离场，桌宠退出。 |

右键菜单还能切换「跟随键鼠」与「声音」、找回桌宠或调整下班申请设置。点菜单外的空白处可关闭菜单。角色、位置和设置会记住。

### 小肥鱼申请下班

右键点「触发下班申请」，默认等 3 秒后她会问「我可以下班了吗？」。申请卡显示 6 秒。点「否」，她会「哼」一声，跺脚震裂键盘，再抱臂生闷气，回到待机时键盘复原。点「是」，她会哼着「啦啦啦～」跳舞入海，豆包接岗。

「下班申请设置」可调整弹出延迟与自动申请频率。低档 30 分钟，中档 10 分钟，高档 3 分钟，也可以关闭。默认使用中档。

## Windows 开发和打包

开发环境需要 Node.js 22.12 或更新版本、Rust stable MSVC 工具链、Visual Studio 的 C++ 桌面开发组件，以及 WebView2。双击仓库根目录的 `start-dev.cmd` 即可启动开发版。首次编译会准备 Node.js 和 Rust 依赖，修改画面或素材后重启即可查看效果。

也可以在 Visual Studio 的 x64 开发者命令提示符中，从仓库根目录运行以下命令，构建 Windows x64 免安装版。

```powershell
npm ci
npm test
npm run build -- --no-bundle
```

编译完成后，将 `src-tauri/target/release/` 下的 `xfy-keyboard-pet.exe`、`assets/` 和 `bin/` 一起打包到 ZIP，并保留相对位置。本地交付的压缩包放在 `release/`。素材目录由 [Tauri 资源映射](https://v2.tauri.app/develop/resources/)准备。

| 路径 | 内容 |
| --- | --- |
| `renderer/pet.js` | 桌宠状态、互动、交班和动画播放。 |
| `renderer/workstation.js` | 键鼠反馈、袖口和手部绘制。 |
| `src-tauri/` 与 `native/` | 窗口、系统托盘、设置保存和本机键鼠监听。 |
| `assets/xiaofeiyu/` 与 `assets/doubao/` | 各角色的透明视频与本地配音。 |

## 更新动画和配音

每段 `assets/<角色>/<动作>.webm` 对应一个动作，可用同名 `.wav` 添加配音。`enter`、`exit`、`flight` 分别是入场、离场和腾空。角色动作使用 MiniMax H3，小肥鱼的入场与离场加入了海面和浪花。以方形构图生成后，抠像并导出 576 × 576 的透明 WebM。配音使用 Breeze TTS 2，合成完成后随应用离线播放。

需要在 Colab 更新素材时，打开 [`desktop-pets-colab.ipynb`](desktop-pets-colab.ipynb) 并挂载 Drive。素材包 `desktop-pet-assets.zip` 与动作图集 `desktop-pet-pose-atlases.zip` 位于 `MyDrive/DesktopPet-Colab/`。动画可用 CPU 环境导出。生成配音优先用 A100，没有时用 L4。将导出的 `desktop-pet-app-assets.zip` 解压到项目根目录，然后重启桌宠。
