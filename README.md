# EasyResearch

一个面向课题组的中文科研智能体。输入研究问题，或上传已有工作，沿着**文献调研 → 发现动机 → 创新构思 → 实验规划**逐步推进。你可以选择方向、追问理由、预览修订稿，也可以回到之前的步骤另开一份研究。

[Agent 技术文档](docs/architecture.md) · [下载离线技术手册](https://github.com/Pangyh2001/EasyResearch/raw/refs/heads/main/docs/architecture.html) · [下载离线交互指南](https://github.com/Pangyh2001/EasyResearch/raw/refs/heads/main/docs/index.html) · [查看 HTML 源码](docs/index.html) · [快速启动](#快速启动)

![EasyResearch 四步研究流程预览](docs/preview.png)

## 用一个例子理解工作流

> 多个模型一起回答问题时，怎样减少开销，同时保留答案质量？

| 阶段 | 系统做什么 | 研究者要判断什么 |
| --- | --- | --- |
| 文献调研 | 扩展英文术语，查询 OpenAlex、Crossref 或本地论文库，去重并筛查摘要 | 是否混淆了生成前选择与生成后融合 |
| 发现动机 | 对照已有结果，补查反例，给出有引用的候选问题 | 平均成本是否掩盖了单次请求超预算 |
| 创新构思 | 基于所选动机提出机制，补查相似方法 | 动态调整门槛与直接限制模型数有何区别 |
| 实验规划 | 独立质疑假设，梳理基线、数据划分、统计指标与判停条件 | 对照能否分离成本变化与质量变化 |

这个示例用于说明流程。检索会受来源限流、摘要覆盖和筛选上限影响。系统不会自动证明创新性，也不会代替研究者训练模型或完成实验。

- **探索与延续**　没有已有工作时从公开文献出发。上传多份材料时，可分别标注已有工作、参考文献和其他材料。
- **可回看**　每个阶段和候选方向单独保存讨论。采纳较早阶段的修订会另开研究。支持暂停、继续和 Markdown 导出。
- **其他工具**　支持 CSV 描述统计、绘图、论文审稿以及组内复用的论文总结。研究任务按账号隔离。

## 快速启动

建议使用 Linux 或 WSL 与 Python 3.12。文件解析和超时处理依赖 Linux 系统接口。使用外部模型服务时无需本地 GPU。仅体验交互指南时，直接下载并打开 [docs/index.html](docs/index.html) 即可，无需安装依赖。

### 1. 安装和配置

```bash
git clone https://github.com/Pangyh2001/EasyResearch.git
cd EasyResearch
umask 077
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
cp -n config.example.toml config.toml
python init_session.py
```

编辑本地 `config.toml`，两个进程都从项目根目录读取配置。也可以通过下表的环境变量覆盖对应字段。

| 字段 | 环境变量 | 内容 |
| --- | --- | --- |
| `api_url` | `EASYRESEARCH_API_URL` | 完整的 HTTPS Chat Completions 请求地址，包含接口路径 |
| `api_key` | `EASYRESEARCH_API_KEY` | 模型服务密钥 |
| `model` | `EASYRESEARCH_MODEL` | 模型服务支持的模型或部署名称 |

模型需支持 Bearer 认证、JSON 对象响应和足够的上下文。仅当服务商支持 `enable_thinking=false` 时才开启配置项 `disable_thinking`。修改配置后重启两个进程。

### 2. 首次注册与启动

```bash
python settings.py
python portal.py
gunicorn --bind localhost:18765 --workers 2 --threads 4 --timeout 100 portal:app
```

配置检查仅在本地进行。首次运行 `python portal.py` 会在终端生成管理员邀请码，请妥善保存。第一位管理员注册后，初始化入口关闭，组员通过管理员签发的邀请码注册。

另开终端，在同一项目目录启动一个后台进程。

```bash
source .venv/bin/activate
umask 077
python scholar_worker.py
```

打开 [本机工作台](http://localhost:18765/)，点击「登录 / 注册」。新安装时本地论文库为空，可以直接选择联网调研。仅启动网页进程时，研究任务会停留在队列中。

### 3. 可选的后台服务

[deploy/](deploy/) 提供两个用户级 systemd 模板，默认项目位于 `~/EasyResearch`，使用本地配置文件。若路径不同请同时调整工作目录和可执行文件路径。先关闭手动启动的进程，再执行以下命令。

```bash
mkdir -p ~/.config/systemd/user
cp deploy/*.service ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now easyresearch-web.service easyresearch-worker.service
systemctl --user status easyresearch-web.service easyresearch-worker.service
```

无人登录时启动还需要主机允许该用户使用 linger。服务默认监听本机。对外访问需要自行配置 HTTPS、访问控制和可信主机。GitHub Pages 只能展示静态指南。

## 代码结构

| 路径 | 作用 |
| --- | --- |
| `web/` | 浏览器工作台、研究步骤、讨论与工具记录 |
| `portal.py`、`accounts.py`、`lab.py` | Flask 入口、账号、邀请码及组内数据接口 |
| `research.py` | 任务状态、所有权、对话与修订分支 |
| `scholar_worker.py` | LangGraph 工作流、模型调用、引用检查和断点恢复 |
| `discovery.py`、`posters.py` | 联网检索、排序、去重和摘要补充 |
| `research_tools.py`、`extract_material.py` | 工具选择、统计分析、审稿和文件提取 |
| `collect.py`、`venues.py` | 可选的本地论文元数据采集脚本 |
| `metrics.py` | 可选的主机资源采样，默认服务不启用 |
| `docs/`、`tests/` | 离线交互指南与回归测试 |

## 数据与隐私

源码不包含部署配置、用户数据库、论文原件、真实对话或服务器连接信息。研究记录和确认后的材料文本保存在本机 SQLite 数据库中。请限制目录访问并单独保护备份。

模型调用会将相关问题、材料片段、笔记或统计结果发送到配置的服务。联网调研会将检索词发送给学术索引。请勿上传未经授权的未发表成果。API 调用可能产生费用。

## 离线测试

```bash
python tests/run.py
```

各脚本在独立进程运行，使用临时数据库或模拟数据，覆盖检索降级、账号隔离、长文阅读、流程推进、修订分支和共享总结。离线测试不验证真实模型质量及外部索引可用性。
