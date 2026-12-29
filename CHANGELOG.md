# Changelog

## 2.8.0 - 2026-12-29

- 同版本修订：切换、隐藏或显示侧栏插画不再产生操作记录或回退快照。撤销题库操作时保留当前插画设置。已下载早期 2.8.0 的用户可重新下载安装包或便携包。
- 新增默认插画「秋日书房」。侧栏显示轻量缩略图，点击查看完整竖图；原有三张插画和已保存的偏好继续可用。
- 优化批量导入、题目保存、平台排序、算法搜索、列表筛选和编辑器选区更新。短程序运行结束后更快返回。
- 超过 1,000 道题时，列表只生成视口附近的行。筛选、排序和返回编辑前的题目仍按完整结果定位。
- 本地版刷新时只传输变化的题目与有变动的数据集合。大题库回退记录共享未变化的数据块，仍保留最多 15 步和 32 MiB 预算。
- 修复在线演示中批量导入同场比赛时可能产生重复排序序号的问题。

## 2.7.6 - 2026-12-19

- 本地启动终端新增操作记录、回退、打开网页、退出程序和清屏菜单。选择步骤后会列出将撤销的操作，回车确认后恢复到该步之前。
- 本次运行最多保留 15 步，压缩快照共用 32 MiB 预算。回退前的临时备份仅保留最近一份，正常退出清除，异常退出后下次启动同一题库时补清理。
- 日常成功操作不写入磁盘日志；警告和错误日志按 256 KiB 轮转，保留一份旧日志。手动备份独立保留。

## 2.7.5 - 2026-12-12

- 在题目编辑页点「带用例去试跑」，可复制所有已保存的输入与期望输出，保留当前选中的用例。首次从 C++ 初始模板开始，不带入原题代码。
- 每道题的试跑草稿和代码锁独立保存，与原题、普通试跑草稿互不影响。再次从原题进入会沿用练习代码并重新带入原题用例。
- 统一用例操作按钮的颜色和间距，窄屏按可用宽度排列；修正未保存的试跑草稿显示为已保存的问题。

## 2.7.4 - 2026-12-06

- 支持跨平台组题。AcWing 题可以加入 AtCoder 训练题单，题目保留原平台。

- 同版本修复版允许已有题目保存相同原题链接。修正旧记录都显示 ① 的问题，并在备份后为缺少语言约束的旧题库补齐校验。

- 按住题目、比赛或算法卡片的排序手柄，整行或卡片会跟随鼠标移动。拖动期间可使用滚轮，靠近窗口上下边缘时自动滚动，按 Esc 取消。
- 单独创建题目时，遇到同名或同链接可选择「继续创建」或「取消创建」。取消后保留已填写内容。独立记录在列表以圆圈数字区分，分别保存代码和用例。

## 2.7.3 - 2026-12-06

一道题可关联同平台的多场比赛。总览只显示最早保留的所属比赛，进入比赛则显示当前比赛。各比赛独立排序，代码、用例和复盘记录共享。删除比赛时会保留仍归属其他比赛的题目。

原有题目的比赛归属和顺序在升级时自动迁移。README、手册及在线演示新增横滨赛后补题示例。

## 2.7.2 - 2026-12-06

- 移除独立网址工作区及其接口、演示样例和手册入口。升级时保留现有数据库中的历史记录。
- 题目列表以线条标签表示未指定或自定义平台，以奖杯表示所属比赛。比赛按所属平台配色，无平台或未关联比赛时显示灰色。在线演示增加一道未指定平台的自编练习。

## 2.7.1 - 2026-12-05

- 便携 ZIP 附上启动器构建说明，并在打包校验中确认该文件存在。
- 发布时将重建的启动器输出到临时目录，区分源码状态与生成产物，避免污染仓库状态标记。
- 稳定卡片渲染、平台菜单滚动和代码锁冲突提示的浏览器回归。
- 在线演示首页明确示例改动刷新后重置；缩小手机侧栏插画占位。

## 2.7.0 - 2026-12-02

- 比赛表单的标签使用共享网格行，平台提示换行时，平台与比赛标题输入框仍保持对齐。



## 2.6.1 - 2026-11-30

- 编辑和预览代码时可直接点击方案标签，或使用左右方向键切换。

## 2.6.0 - 2026-11-30

- 同一题目支持多份命名代码，编辑器和预览均可切换方案。各方案独立选择语言，共享题目的测试用例。
- 附加代码随题目保存、备份和恢复，纳入代码锁定、冲突检测和本机恢复草稿。

## 2.5.0 - 2026-11-25

- 重整离线手册导航，明确键盘快捷键与 Windows 桌面/开始菜单 `.lnk` 启动入口的区别。
- 补充 MinGW-w64 GCC 8.1.0 下载、SHA-256 核验、完整解压、配置 g++.exe、保存、能力检查及加法用例首次运行步骤。
- 增加设置页直达入口、文件直开与服务停止时的启动说明，并修正文档中 Windows 固定入口的边界描述。
- README 与中文使用说明更新为 2.5.0 用户文档；GitHub Pages 手册明确为静态示例，不能调用本机编译器或创建系统快捷方式。
- 演示版的快捷方式设置提供本地版下载入口，不显示创建按钮。手册的设置导航不会探测本机服务。
- Windows 发布时从源码重建启动器并校验版本；验包检查手册资源，使用包内 Python 验证题目读写和正常退出。旧验证记录移至历史索引。
- 沿用已核验的 MinGW-w64 附件（SHA-256 `81a7de2010a66fa1a17b328bc9b8d7534596fe294d078d2cf4b6b706b083af97`）；不修改 GCC 工具链内容。

## 2.4.0 - 2026-11-25

- 保存题目时保留编辑器实例、光标、滚动位置、当前用例和既有运行结果；保存请求期间继续输入的内容会继续标记为未保存。
- 本机为每道题保存可恢复草稿，包含源码、错因笔记和测试用例；版本冲突时并排对照题库与草稿，明确选择后仍需再次保存。
- 返回题单时恢复搜索、筛选、滚动位置和焦点；完成待补题后移到当前清单中下一道待补题。
- 题目列表提供明确的代码预览入口，按 Esc 可关闭并回到原列表；保留指向原题的独立链接。
- 首页复用本地接口的题库统计，演示数据缺少统计字段时只汇总一次；比赛卡片使用接口题数。题目库非空时隐藏重复说明卡。
- 平台题单仅在题目新增、删除或更换平台时重算；演示版按写操作维护题单，不在只读请求上遍历并核对所有平台。
- 编辑器只在代码行数改变时重写行号，同一帧内合并选区更新；短视口下表单切为单列，平台下拉菜单不会遮住相邻字段。
- Windows CI 将后端和浏览器回归并行运行；文档专用改动执行链接/许可检查与便携包验收，发版仍等待两组完整回归。

## 2.3.1 - 2026-11-22

- 从桌面连接到后台服务时保留一个状态窗口；已有可见启动窗口时继续复用。
- 离线手册调整目录、章节与键帽样式；手动完成状态显示为「已通过」。
- 在线演示保留首页原来的六道题及顺序，为各题补充可预览的 C++ 程序与用例。

## 2.3.0 - 2026-11-22

AlgoArchive 2.3.0 为 Windows 本地题库加入补题和导入工具。在线演示继续使用独立数据。

- **补题清单与错因笔记**：无代码也能标为待补，首页支持按比赛筛选。
- **多算法标签**：同一题可归入多个算法题单，仍共享一份代码与用例。旧版已有的算法归属保留。
- **导入预览**：确认前逐条检查，重复题默认跳过，可明确选择更新。
- **平台入口与离线手册**：五个平台标题旁支持打开、复制官网地址；右上角查看本地手册。

## 2.2.10 - 2026-11-18

- 修复设置及其他弹窗打开后背景和侧栏仍可滚动的问题；保留弹窗内部滚动和关闭后的页面位置。
- 平台建议在表单内展开，推开后续字段；正常窗口显示四项并可继续滚动。标签右侧显示红色提示“可选择当前内置的平台，也可自行输入其他平台。”，比赛两列输入框保持对齐。
- 修复代码区末行和状态栏遮挡、长文本横向溢出及短窗口布局；搜索图标垂直居中，打开设置不自动选中用户名。
- 点击头像可查看原图，头像旁文字不再跳转。插画预览支持按钮、方向键和横向滑动，完整显示原图且不改变侧栏选择；切图按钮上方空白不再误触预览。
- 算法卡片内置树节点、分支树、代码、搜索、网格、图层六种 SVG，依次对应六色；改名、筛选、拖动和重启不改变对应关系。
- 五个平台工作区分别保存题目顺序，支持拖动和键盘操作；与全部题目、比赛和算法顺序独立，新增题目稳定追加。
- 状态读取校验请求代次；保存成功但列表刷新失败时保留结果并可单独重试刷新。跨窗口更新保留草稿、筛选、焦点和滚动位置。
- 插画独立读取偏好，保留加载中的上一张图并支持失败重试；缩略图约 47–52 KB，原始 PNG 保留供放大预览。
- 保存后的关联计数与平台统计改为单次遍历；版本化静态资源可缓存，HTML 和业务 API 保持不缓存。
- 自有代码与文档采用 MIT；补充平台、CPH 兼容功能和第三方素材声明，清理重复记录、无用截图及当前源码中的内部测试个人姓名，未改写 Git 历史。
- 更新独立演示截图和发布说明，修正截图脚本的旧缩略图尺寸与保存提示断言；Windows CI 任一组合浏览器回归失败即停止。
- 数据库 schema 保持 10；排序写入现有 settings，完整备份保留顺序并使旧窗口排序版本失效。

## 2.2.9 - 2026-11-15

- 力扣、POJ 增加本地打包的官网图标和填写建议，仅标识题目与比赛来源，不增加固定工作空间、首页统计或模块。
- 题目与比赛的所属平台统一为可搜索、可点击和键盘选择的十平台下拉；仍可自由输入自定义平台，同平台重复选择保留原比赛关联。
- 侧栏插画增加调试报错、优化思路、通过庆祝三张内置图，左右箭头手动循环，不自动轮播，点击查看完整原图。
- 设置增加侧栏插画选择、隐藏和恢复默认；默认庆祝图，本地重启及完整备份恢复保留偏好，隐藏释放空间，不提供自定义插画上传。
- 插画设置读写使用同一事务锁，旧异步设置响应不能覆盖新选择；保存失败恢复上次已保存的选项。窄屏也保留设置入口。
- 在线演示同步交互但仍只在当前页面保存，刷新重置；保持原有插画融合处理、固定五平台导航及源码换行规则。

## 2.2.8 - 2026-11-15

- 同版本重打包：Python、JS/CJS/MJS、CSS、HTML 统一 LF，Windows 批处理与 PowerShell 脚本使用 CRLF；安装器与 ZIP 使用同一规范化目录，发布检查增加换行门禁。核心源码与原 v2.2.8 标签逐字节一致，标签和版本号不变。
- 算法和比赛模块分别按蓝、青、绿、琥珀、玫红、紫六色循环分配，新建时确定颜色；名称、分类、筛选、拖动顺序、刷新及重启不改变已分配颜色。
- 存量模块按当前顺序补齐颜色，颜色和轮换进度随完整备份恢复；删除模块不会让其他模块变色，也不会回退轮换进度。
- 统一算法与比赛卡片的背景、图标强调色、边框和装饰配色，保留平台图标与平台徽标自身颜色；题目中的算法关联标识使用对应算法颜色。
- 在线演示同步六色分配规则，刷新仍重置演示改动；更新 README 的桌面和移动预览。
- 中文路径测试统一使用泛用的“测试用户 小林”，不再使用个人姓名；新增颜色持久化、旧数据兼容、备份恢复及真实浏览器回归。

## 2.2.7 - 2026-11-14

- 修复已有题目和模板在代码尚未保存时直接锁定，导致后续保存返回 code_locked 的问题；现在先保存修改，成功后再锁定。校验、保存或版本冲突失败时保留可编辑草稿。
- 锁定请求期间同步冻结代码与语言选择，避免慢请求中修改语言后再次触发锁定冲突。
- 编译器发现改为优先使用用户配置，其次查找系统 PATH，移除作者电脑的固定 D 盘路径；设置说明同步更新。
- 修复 Windows 中只在设置里指定 MinGW、未把工具链加入 PATH 时编译或运行失败的问题；仅为试跑子进程补充所选工具链的 DLL 搜索路径，不修改系统环境变量。
- 修复英文 Windows 环境中 MinGW 无法写入中文临时目录的问题：源码、输出程序和编译中间文件均使用隔离工作目录内的相对路径。
- 新增真实浏览器锁定回归，覆盖题目、模板、请求失败、版本冲突、重试和移动布局，并纳入 Windows 发布检查。
- 补充 Windows 中文及空格临时目录下的实际 C++ 编译运行回归。

## 2.2.6 - 2026-11-14

- 比赛内题目支持拖动和键盘上下调整顺序，刷新及重启后保留；与全部题目、算法题目顺序独立。旧数据库升级前自动备份，原有显示次序保持不变。
- 在线演示的下载和重置操作移至右上角顶栏，移除独立固定提示栏和侧栏高度偏移；演示说明保留在状态提示中。
- 明确 WebP 资源的 HTTP 图片类型，避免 Windows 类型关联缺失时侧栏图片无法显示。
- 更换侧栏庆祝插图；保留原图比例与完整文字，同步更新 README 界面预览，不改变版本号。
- 蓝桥杯、HDU、码蹄集在题目和比赛平台标识中使用本地打包的官网图标，不新增侧栏工作空间。
- 主操作改为蓝紫色，平台、算法和操作标识采用不同配色。
- 每道题目和每份模板新增默认关闭的代码锁定，锁定状态保存在本地数据库中并随备份恢复。
- 锁定后仍可全选、复制和试跑，修改源码或语言前需解锁。
- 代码预览新增全选和复制操作，预览中的 Ctrl+A 只选择当前代码。
- 侧栏插图支持等比缩放、柔化边缘和点击放大。
- 新增与真实数据隔离的 GitHub Pages 在线演示，支持会话内编辑、保存、锁定和复制；刷新重置，不执行本机系统操作。
- 更新 README 桌面及移动预览，使用 13 场比赛或选编、104 道题、12 类算法和 21 份模板；蓝桥杯省赛、国赛正确归入蓝桥杯，ICPC 横滨赛归入 Codeforces。

## 2.2.5 - 2026-11-01

- 修复代码选区终点位于文件末尾时漏掉最后一个字符的问题，末行背景只覆盖实际选择范围。
- 修复选择包含换行、横向滚动及调整窗口大小后出现的选区边界错误。
- 语法高亮层统一使用输入层的滚动偏移，避免滚到底部和滚动条占位时错位。
- 统一编辑器内注释与输入层的字体样式，改善中文、Tab 和页面缩放时的选区对齐。
- 在代码试跑、题目编辑和模板编辑页验证上述修复，覆盖全屏、小窗口和 100%～200% 页面缩放。

## 2.2.4 - 2026-11-01

- 将原生 `AlgoArchive.exe` 改为完整静态链接，移除对未随包分发的 MinGW GCC、libstdc++ 和 pthread DLL 的依赖。
- 新增启动器 PE 导入表校验，发布构建会拒绝重新引入上述运行库依赖。
- 修复 `start.bat` 未向应用透传 `--port`、`--data-dir`、`--config-path` 和 `--no-browser` 的问题；首个 `--create-shortcut` 仍只用于显式创建快捷方式。
- 安装器会规范化数据目录、拒绝相对路径，并在配置目录创建或写入失败时明确终止安装。
- 新增包含中文和空格路径的命令行参数回归测试。
- JSON 批量导入支持题目内的 `tests` 数组，并在返回结果中列出未识别的顶层字段。

## 2.2.3 - 2026-11-01

- 普通启动不再创建或恢复快捷方式，用户删除快捷方式后不会在下次启动时被强制恢复。
- 新增“设置 → 关于与诊断 → 创建快捷方式”操作，同时刷新桌面和开始菜单入口。
- `start.bat --create-shortcut` 支持显式创建或修复桌面及开始菜单快捷方式。
- 安装程序的桌面快捷方式改为可选任务，默认不勾选；开始菜单入口继续保留。
- 新增原生 `AlgoArchive.exe` 启动器，内置应用图标并保持便携目录移动后的相对启动。
- 修复 CI 下载的嵌入式 Python 未把程序目录加入模块搜索路径、导致发布包启动时找不到 `cph_runner` 的问题。

## 2.2.2 - 2026-11-01

- 移除与 `start.bat` 内容重复的 `启动.bat`，统一使用一个启动入口，并同步发布包与安装器。
- 移除重复的 `创建桌面快捷方式.bat`，桌面快捷方式继续由 `start.bat` 自动刷新。
- 修复 Windows 启动脚本换行符和 UTF-8 参数导致的 `cmd.exe` 命令碎片，并让发布构建强制使用 CRLF。

## 2.2.1 - 2026-10-31

- 修复题目与测试用例部分保存、并发覆盖和数据迁移期间遗漏修改的问题。
- 统一备份创建与恢复容量限制，支持 10,000 个以上成员，并在创建后校验完整性。
- 修复大输入绕开运行时限、截断输出误判通过，增加输出超限提示和子进程回收。
- 修复比赛详情和平台筛选因大小写、别名导致题目不可见，修正平台统计。
- 详细范围和验证见 TEST_REPORT.md 中的历史可靠性修复记录。

## 2.2.0 - 2026-10-30

- 新增 AcWing 工作区及独立平台统计，与 Codeforces、AtCoder、洛谷和牛客保持一致。
- 本地打包五个平台的官网图标，统一平台标签和比赛关联标签宽度，并优化浅色工作区导航。
- 首页统计精简为 7 项，保留比赛、题目和五个平台，使桌面宽屏保持一行显示。
- 比赛卡片和算法卡片支持拖动排序，增加版本冲突保护，并将数据库升级到 schema 9。
- 题目界面改为稳定的顺序编号，同时保留旧题库的内部编号数据。
- `/api/state` 从逐算法查询改为固定批量查询，并新增性能回归测试。
- 清理重复图标、过期截图、QA 产物和无用前端规则，并完善本地构建产物忽略规则。

## 2.1.6 - 2026-10-29

- Accept scheme-less domain links such as `example.com/problem/1` and
  `atcoder.jp` for problems, contests, and algorithm references, storing them
  with an HTTPS scheme while leaving notes and file names unchanged.
- Hide secondary problem-table columns at small widths so long Chinese titles
  wrap by word instead of one character per line.
- Match the VS Code light editor more closely with full-row blue selections
  and compact scrollbars without native arrow buttons.

## 2.1.5 - 2026-10-29

- Accept scheme-less links beginning with `www.` for algorithm references,
  problems, and contests, storing them with an HTTPS scheme.
- Keep free-form problem and contest notes unchanged when they contain spaces
  or do not represent a `www.` URL.
- Allow older stored `www.` links to remain clickable in the frontend.
- Add a `Copy link` action next to Edit and Original for valid problem links.
- Package a lightweight `自检.bat` with the portable ZIP and installer. It
  verifies core files and a temporary database without reading user data.

## 2.1.4 - 2026-10-29

- Reduced startup-window log noise by hiding successful static-file requests
  and repeated `/api/state` polling.
- Kept startup information, failed requests, warnings, exceptions, and concise
  records for successful create, update, and delete operations.

## 2.1.3 - 2026-10-29

- Fixed a Windows CI race where stopping a test run could be acknowledged
  before the compiler or student process was registered. A stopped runner no
  longer starts a new child process and now returns a cancelled result
  immediately.
- Added deterministic regression tests for stop-before-run and
  stop-before-process-launch behavior.

## 2.1.2 - 2026-10-29

- Added an actionable missing-compiler banner to the standalone code
  playground and per-problem test runner.
- The prompt links directly to compiler settings and explains that a complete
  MinGW-w64 toolchain is required, not just a copied `g++.exe`.
- Invalid explicitly configured compiler paths now report as unavailable
  instead of silently falling back to another compiler.

## 2.1.1 - 2026-10-29

- Added a standalone "Code Playground" workspace below All Problems in the
  sidebar for compiling and testing temporary C++ without creating a problem.
- Playground code, test cases, and time limit persist as a browser-local draft.
- Added a generic local compiler API shared with per-problem CPH testing.

## 2.1.0 - 2026-10-29

- Added a CPH-compatible C++ test-case panel with per-case and run-all
  execution, stop control, compile diagnostics, and CPH line-trim judging.
- Added `.prob` and JSON test-case import plus CPH-compatible `.prob` export.
- Test cases are stored in SQLite with the problem and survive backups,
  restarts, deletion, and schema upgrades.
- Defaulted C++ compilation to the current VS Code MinGW g++ 8.1.0 compiler
  with GNU++14, while allowing a custom compiler path and standard.
- Declared CPH author Divyanshu Agrawal, the upstream repository, reference
  commit, and GPL-3.0-or-later license in the app, third-party notices, and
  bundled license copy.

## 2.0.5 - 2026-10-28

- Added a built-in NowCoder workspace and NowCoder summary on the home page
  while preserving arbitrary platform input and unrestricted links.
- Added a NowCoder quick selection to the contest dialog.
- Recognized Luogu, NowCoder, and common NowCoder aliases across workspace
  filtering and counting.

## 2.0.4 - 2026-10-28

- Added a built-in Luogu workspace and Luogu summary on the home page while
  keeping arbitrary platform input and unrestricted competition links.
- Reworked the contest dialog into a compact two-column form with explicit
  Codeforces, AtCoder, and Luogu quick selections.
- Removed the browser-native platform suggestion overlay from the contest
  dialog so it no longer covers the footer actions.

## 2.0.3 - 2026-10-28

- Fixed startup failure when the installer wrote `config.json` using the
  Windows ANSI code page and the user profile contained non-ASCII characters.
- Read legacy UTF-8 BOM, UTF-16 BOM, Windows ANSI, and GB18030 configuration
  files while preferring a parsed `data_dir` that exists on disk.
- New installer configuration files are written as UTF-8 without a BOM.

## 2.0.2 - 2026-10-28

- Only show the installer data-directory page for a fresh current-user install,
  so the selected directory is never ignored by all-users or existing-config
  installations.
- Create the desktop shortcut automatically for installed and portable
  distributions.
- Clarify that users must download the Setup executable or Windows x64 ZIP,
  not GitHub's automatically generated source archive.

## 2.0.1 - 2026-10-28

- Added the project GitHub repository and author Aqiw labels to the top bar and
  About diagnostics.
- Updated release, download, documentation, and repository references to
  `Aqiw-source/AlgoArchive`.

## 2.0.0 - 2026-10-28

- Added per-user configuration with a saved custom data directory and explicit
  command-line override priority.
- Added safe data-directory classification, conflict detection, migration
  validation, and schema-version checks before database writes.
- Added browser selection, custom executable support, window mode fallback, and
  browser launch diagnostics.
- Added a tabbed settings interface for profile, browser, data management, and
  diagnostics.
- Added complete ZIP backup, import, restoration, rolling retention, and
  path-traversal protection.
- Added explicit graceful shutdown through the application interface.
- Added rotating local logs without request bodies or source-code contents.
- Added an Inno Setup installer with current-user/all-users privilege selection,
  custom program and data directory selection, and portable ZIP build scripts.
- Added Windows CI, release privacy checks, SHA-256 files, and release
  documentation.
