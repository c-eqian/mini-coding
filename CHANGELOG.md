## [1.2.4](https://github.com/c-eqian/mini-coding/compare/v1.2.3...v1.2.4) (2026-12-06)

### Features

* **chat:** 支持用户消息图片附件在气泡外独立展示 ([c1360bb](https://github.com/c-eqian/mini-coding/commit/c1360bb48f90d5720ad38f81e5267582d4ede790))
* **plugin:** 新增自动化测试示例插件并延长执行类工具超时 ([2c5092b](https://github.com/c-eqian/mini-coding/commit/2c5092b21ef0f4075f0570be2bc1124fde2227fc))
* **preview:** 支持预览面板切换源码视图并点击文件引用预览 ([1d761e5](https://github.com/c-eqian/mini-coding/commit/1d761e5dd0fa76f8094e3d8c5de67ae80a19cd0f))
* **skill:** 支持读取外部工具技能目录并标记来源 ([df97795](https://github.com/c-eqian/mini-coding/commit/df977958b575207a7b8e19a6adc78d3a429f5af5))

### Bug Fixes

* **model:** 修复切换数据目录后模型密钥失效且无提示的问题 ([d9087ae](https://github.com/c-eqian/mini-coding/commit/d9087aee176fdbb9023d4fb424e69a7a025908a7))
* **update:** 修复更新下载进度卡住与进度条失效问题 ([78a6d0f](https://github.com/c-eqian/mini-coding/commit/78a6d0fb77d7ea079c83990bcc3e6bca45bf66f1))

## [1.2.3](https://github.com/c-eqian/mini-coding/compare/v1.2.2...v1.2.3) (2026-12-05)

### Features

* **chat:** 支持聊天文件引用以标签形式展示与发送 ([80e4230](https://github.com/c-eqian/mini-coding/commit/80e423018406f7ded630e2db7747cbe5e372f34c))
* **context:** 增强上下文压缩：任务锚点、预算检查与压缩提示 ([dc3ca95](https://github.com/c-eqian/mini-coding/commit/dc3ca95d075734e51a0d63aa0c1911b49ffb5fde))
* **preview:** 支持在右侧预览面板查看文件差异 ([06fd96a](https://github.com/c-eqian/mini-coding/commit/06fd96a5e11e41ee33d18b7b9193a1654dc080fa))
* **sessions:** 为会话列表增加相对活跃时间展示与自动刷新 ([20bbdfc](https://github.com/c-eqian/mini-coding/commit/20bbdfcc38f7d24743937cc00e6bba2ba9b5e08b))
* **workspace:** 支持 @ 引用按目录浏览并搜索目录条目 ([cdcf1e5](https://github.com/c-eqian/mini-coding/commit/cdcf1e57452c23ef9cbc26ee36835ba39e0636a7))

## [1.2.2](https://github.com/c-eqian/mini-coding/compare/v1.2.1...v1.2.2) (2026-11-29)

### Bug Fixes

* **update:** 修复更新弹窗关闭与后台下载状态处理 ([750333a](https://github.com/c-eqian/mini-coding/commit/750333a794e19c74d898363ef7ec1c8e1696ab58))

## [1.2.1](https://github.com/c-eqian/mini-coding/compare/v1.2.0...v1.2.1) (2026-11-29)

### Features

* **appearance:** 新增字体大小设置并统一语义化字号样式 ([cbaaf08](https://github.com/c-eqian/mini-coding/commit/cbaaf085842d4d1ab5d2f1261ae70af68715573f))
* **chat:** 支持在输入框粘贴图片并预览待发送附件 ([b51f79d](https://github.com/c-eqian/mini-coding/commit/b51f79d0354d9a96ce00c5286adbfaf4eda18237))
* **chat:** 支持在消息气泡内显示粘贴的附件图片 ([0af26c6](https://github.com/c-eqian/mini-coding/commit/0af26c6d2a9380933d4ac4cc962bb6e1d8f327c8))

## [1.2.0](https://github.com/c-eqian/mini-coding/compare/v1.1.0...v1.2.0) (2026-11-28)

### Bug Fixes

* **ci:** 打包时提供 GH_TOKEN，避免 github provider 构造失败 ([9fe3dc6](https://github.com/c-eqian/mini-coding/commit/9fe3dc65b37a01ac37bbe6c36a475568ea554963))

## [1.1.0](https://github.com/c-eqian/mini-coding/compare/v1.0.0...v1.1.0) (2026-11-28)

### Features

* **agent:** 新增会话级权限模式支持计划与询问切换 ([d031306](https://github.com/c-eqian/mini-coding/commit/d0313065179232f9e3529202dafbdd4d34e33fc3))
* **chat:** 工具调用卡片展示行数统计并优化描述文案 ([5bf03d0](https://github.com/c-eqian/mini-coding/commit/5bf03d0d64ce5a430b3a60f81eaf56c88ac8a034))
* **plan:** 新增候选方案推荐标记与选择请求排队 ([d5cedaf](https://github.com/c-eqian/mini-coding/commit/d5cedaf832fa366fce57d3d2d1e315c10e94396f))
* **plan:** 新增计划模式候选方案选择与方案卡展示 ([e4a84c7](https://github.com/c-eqian/mini-coding/commit/e4a84c799411cdddcb8a9577a9118a563aafe12f))
* **preview:** 新增 HTML 代码块直接预览并随会话清理预览产物 ([3e9bf27](https://github.com/c-eqian/mini-coding/commit/3e9bf27b6423bf8744ec010e91420731b56d6d70))
* **update:** 支持 GitHub Releases 作为应用更新源 ([4abe3c4](https://github.com/c-eqian/mini-coding/commit/4abe3c41dc98d940eb0cbe49041fbd93488fce51))
* **update:** 支持 GitHub Releases 作为应用更新源 ([91035c3](https://github.com/c-eqian/mini-coding/commit/91035c3e231d84efb909b55892759a0b45a102ef))
* **update:** 重构更新机制为静默检查并引入弹窗交互 ([016bdd9](https://github.com/c-eqian/mini-coding/commit/016bdd9839f1d7a23854c1e4f9765cb58718be1c))

### Bug Fixes

* **agent:** 修复停止生成无响应及用量数字展示优化 ([7610289](https://github.com/c-eqian/mini-coding/commit/761028945a7b33a6473610f60e4dd47a69c79685))
* **chat:** 修复中断请求参数校验及斜杠命令输入逻辑 ([13dc44f](https://github.com/c-eqian/mini-coding/commit/13dc44fc39809e34678bef5fe9387d1cf4ead2e7))
* **preview:** 修复预览面板拖拽调整宽度时指针被 iframe 捕获导致卡住 ([9975caa](https://github.com/c-eqian/mini-coding/commit/9975caac7de413c07af1ed2f94c4550ae093c7f8))
* **release:** 补回被回滚掉的 release:prepare 脚本 ([6f801b1](https://github.com/c-eqian/mini-coding/commit/6f801b1955e043d9e18c5dc89014a6bca35eb14e))
* **release:** 发版提交带上 execute 生成的 CHANGELOG ([0e786e0](https://github.com/c-eqian/mini-coding/commit/0e786e09bc2f480a8a54c5740c85e196456c6de6))



## [1.0.0](https://github.com/c-eqian/mini-coding/compare/f860e36574b13186be9a2bb838007313b219d9ba...v1.0.0) (2026-11-20)

### Features

* **agent:** 集成 MCP、联网搜索及子任务执行能力 ([6e52ba9](https://github.com/c-eqian/mini-coding/commit/6e52ba9a834515beab5e0b77efd98de4235708ef))
* **agent:** 实现编辑预览、快照回滚及工作区索引功能 ([06f45e3](https://github.com/c-eqian/mini-coding/commit/06f45e33390890540c89b3c6e490be5bf6b86e5e))
* **desktop:** 实现应用自动更新检查与安装流程 ([be792ca](https://github.com/c-eqian/mini-coding/commit/be792cabe34b8a1348e76e4944aa7a1cfd95c035))
* **desktop:** 应用窗口与标题栏集成真实图标 ([82df091](https://github.com/c-eqian/mini-coding/commit/82df091142ea6222dae68fbf7df8fc3957b4603d))
* **desktop:** 优化聊天历史召回交互并更新应用图标与设置面板布局 ([e489dbf](https://github.com/c-eqian/mini-coding/commit/e489dbf480f061c3d03638f5e9cdde8bc7f9cee6))
* **desktop:** 优化上下文压缩估算并增强错误处理与工具调用容错 ([21bdc08](https://github.com/c-eqian/mini-coding/commit/21bdc080e78820db8d3926cf57982f17fe70d8f6))
* **desktop:** 支持模型上下文窗口配置并实现用量实时监控 ([7837292](https://github.com/c-eqian/mini-coding/commit/783729276411b308c44d1893a8444593762ae9a0))
* **desktop:** 支持模型上下文窗口配置并实现用量实时监控 ([ec31da2](https://github.com/c-eqian/mini-coding/commit/ec31da2432a7df91ee7a091b02560f41964ce2ec))
* **desktop:** 支持在设置中控制是否显示模型思考过程 ([1405f80](https://github.com/c-eqian/mini-coding/commit/1405f80827f456bc76bb377e5a73e48f4990c8cd))
* **desktop:** 支持自定义数据保存目录并迁移现有数据 ([caa01a4](https://github.com/c-eqian/mini-coding/commit/caa01a48252b0112bf0b551e003218054f486b5f))
* **desktop:** 支持自定义数据保存目录并迁移现有数据 ([14392d6](https://github.com/c-eqian/mini-coding/commit/14392d61b7706ee630555f6c29fefd19181e95fb))
* **desktop:** 支持自定义数据保存目录并迁移现有数据 ([6b8157f](https://github.com/c-eqian/mini-coding/commit/6b8157f213ec7084093beb2bb5c9b8c759517c76))
* **llm:** 支持 LLM 供应商前缀缓存用量统计与展示 ([be2696d](https://github.com/c-eqian/mini-coding/commit/be2696daea0cbf3a922095cf7e222910adeb9886))
* **plugin:** 完善插件与技能系统并优化文件交互 ([f860e36](https://github.com/c-eqian/mini-coding/commit/f860e36574b13186be9a2bb838007313b219d9ba))
