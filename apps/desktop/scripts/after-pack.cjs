// 打包完成后把图标与版本信息写进应用 exe。
//
// 为什么不直接开 electron-builder 的 signAndEditExecutable：
// 那一步要解压 winCodeSign，压缩包里含 macOS 的软链接，没有开发者模式或管理员权限时会解压失败。
// rcedit 是独立的小工具，直接改 PE 资源，不需要那套工具链，本机与 CI 都能用。
//
// 图标用 build/icon.ico（由 build/icon.png 生成并提交在仓库里），
// 从这里改过之后，桌面快捷方式、开始菜单、任务栏都会跟着变——它们都指向这个 exe。
const { existsSync } = require('node:fs')
const { join } = require('node:path')

module.exports = async function afterPack(context) {
  if (context.electronPlatformName !== 'win32') return

  const { appInfo, projectDir } = context.packager
  const exe = join(context.appOutDir, `${appInfo.productFilename}.exe`)
  const icon = join(projectDir, 'build', 'icon.ico')

  if (!existsSync(exe)) {
    console.warn(`[after-pack] 没找到 exe：${exe}`)
    return
  }

  if (!existsSync(icon)) {
    console.warn(`[after-pack] 没找到图标：${icon}`)
    return
  }

  // rcedit 是纯 ESM 包，这里用动态导入
  const { rcedit } = await import('rcedit')

  await rcedit(exe, {
    icon,
    'file-version': appInfo.version,
    'product-version': appInfo.version,
    'version-string': {
      CompanyName: 'mini-coding',
      FileDescription: appInfo.productName,
      ProductName: appInfo.productName,
      OriginalFilename: `${appInfo.productFilename}.exe`
    }
  })

  console.log(`[after-pack] 已写入图标与版本信息：${exe}`)
}
