# AI 语音绘图工具

一个可在本机直接体验的比赛原型。

- 前端：原生 HTML/CSS/JS + Canvas
- 后端：Node.js + Express
- 交互：浏览器语音识别、语音播报、命令解析、画布绘制、撤销重做、PNG 导出
- AI 解析：优先使用阿里云百炼兼容接口，失败时自动回退到本地规则解析

## 本地运行

1. 安装依赖

```powershell
npm.cmd install
```

2. 如需接入 AI 命令解析，复制配置模板

```powershell
Copy-Item .\config\ai-providers.example.json .\config\ai-providers.json
```

3. 手动编辑 `config/ai-providers.json`

- 将 `apiKey` 替换为你的阿里云 DashScope / 百炼 Key
- 默认模型为 `qwen-plus`
- 默认兼容接口地址为 `https://dashscope.aliyuncs.com/compatible-mode/v1`

如果不填写 key，项目仍然可以运行，只是会回退到本地规则解析。

4. 启动服务

```powershell
npm.cmd start
```

5. 打开浏览器访问

```text
http://localhost:3000
```

## 当前支持的能力

- 通过语音或快捷指令生成场景
- 添加常见元素，如树、云、建筑、人物、汽车
- 删除对象
- 调整天空或整体颜色
- 调整对象大小和位置
- 撤销、重做、清空
- 导出 PNG 图片
- 展示系统对指令的理解结果
- 优先使用 AI 解析命令，失败后回退到规则解析

## AI 配置说明

示例配置文件：

- `config/ai-providers.example.json`

实际使用配置文件：

- `config/ai-providers.json`

该文件已加入 `.gitignore`，方便你后续手动填入 key，而不会误提交到仓库。

## 示例指令

- 生成一幅未来城市夜景，赛博朋克风格，有霓虹灯和悬浮汽车
- 生成一张海边日落场景，有椰树和人物剪影
- 天空更蓝一点
- 删除左边的建筑，右边建筑更高一点
- 撤销上一步
