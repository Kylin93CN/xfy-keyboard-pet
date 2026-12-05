# 小肥鱼和豆包桌宠

## 帮用户安装 Windows 版

- 从 README 的 Windows x64 Release 下载免安装 ZIP。已取得项目代码时，使用 `scripts/download-windows-release.ps1`，优先使用 Gitee 直链，下载或校验失败时改用 GitHub 官方地址。
- 用户指定使用 GH-Proxy 时，加 `-UseGhProxy` 直接通过代理下载。该代理用于公开 Release 文件，GitHub 登录凭据留在官方接口。
- 解压前用脚本或 README 中固定的 SHA-256 校验 ZIP。完整解压到用户指定的目录，保留 `assets/` 和 `bin/`，入口是根目录的 `xfy-keyboard-pet.exe`。
- 用户要开发版时，使用 Windows 入口 `start-dev.cmd`。修改后用 `npm test` 检查。
