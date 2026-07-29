# Super MD

一款类 Typora 的桌面 Markdown 编辑器,内置 JetBrains 风格的 Git 管理面板。基于 Electron + React + Milkdown 构建,面向"文档即仓库"的写作与版本管理工作流。

## 功能特性

### 编辑器
- **所见即所得 Markdown 编辑**(Milkdown / ProseMirror),支持 CommonMark + GFM
- 代码块语法高亮、Mermaid 图表预览、表格编辑工具条(行列增删/移动)
- 大纲面板与标题跳转、大纲拖拽重排章节
- 专注模式 / 打字机模式、图片灯箱、字数统计
- 多格式文件打开与预览(HTML / JSON / CSV / Excel / Word docx 只读预览 / PDF 内置阅读器 / drawio 内嵌 diagrams.net 编辑 / 音频视频播放 / zip 内容列表 / 图片 / 代码文本等)
- 文档导出:PDF / HTML / Word 等,导出时自动处理本地图片防丢失
- 全局搜索（文件名模糊匹配 + 文件内容）、文件内搜索替换、命令面板、最近文件

### Git 集成(JetBrains 风格)
- 状态面板:勾选即提交,合并 staged / unstaged 的直观「Changes」列表
- 一键 Commit & Push,Push 失败自动变基重试
- 分支管理:切换 / 新建 / 删除 / 单分支 Pull & Push / 双向快速 Merge
- **合并冲突解决器**:冲突文件列表 + 逐冲突块解决(Accept Yours / Theirs / Both / 手工编辑),支持整文件接受与纯文本兜底编辑
- 分支切换被本地改动阻塞时提供 Smart Switch / Shelve / Discard 策略
- 提交历史、提交详情与文件 Diff、单文件历史、Git Graph 可视化
- Shelf(软件自持的搁置区,替代原生 stash 交互)、补丁导入导出

### 其他
- 标题栏 Space 菜单：新建 / 打开 / 克隆仓库 / 当前与最近工作区一键切换
- 文件树展开全部 / 收起全部，工具栏固定悬浮
- 工作区最近打开记录、设置存储位置可配置
- 主题与全局字体大小精细化配置
- 通知历史中心

## 技术栈

| 层 | 选型 |
| --- | --- |
| 桌面框架 | Electron + electron-forge(Vite 插件) |
| 前端 | React 18 + TypeScript + Zustand + Tailwind CSS |
| 编辑器内核 | Milkdown 7(ProseMirror) |
| Git | simple-git |
| 图表 | Mermaid |

## 目录结构

```
super-md/
├── src/
│   ├── main/            # Electron 主进程
│   │   ├── ipc/         # IPC handler(fs / git / dialog / export / search …)
│   │   └── services/    # FsService / GitService / StorageService
│   ├── preload/         # contextBridge API(window.api.*)
│   ├── renderer/        # React 渲染进程
│   │   ├── components/  # editor / file / git / layout / search / settings …
│   │   ├── stores/      # Zustand 状态(editor / git / settings / workspace)
│   │   └── hooks/
│   └── shared/          # 主/渲染进程共享的类型与 IPC 通道常量
├── forge.config.ts
└── vite.*.config.ts
```

## 开发与构建

```bash
# 安装依赖
npm install

# 开发模式
npm start

# 类型检查
npx tsc --noEmit -p tsconfig.json
npx tsc --noEmit -p tsconfig.node.json

# 打包(产物在 out/Super MD-win32-x64/super-md.exe)
npm run package
```

## License

MIT
