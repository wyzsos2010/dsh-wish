---
name: wish-visual
description: "许愿的视觉伴侣：起一个零依赖本地页面，把布局、风格、方向稿放进浏览器让用户看和点选，点击回流给代理；只回答视觉问题，不替代场景卡与审批门。"
whenToUse: "界面类愿望在澄清或设计阶段，用户需要看着样稿选布局、风格或方向时，配合 wish-design 加载。"
---
# wish-visual：把「长什么样」放到浏览器里让用户看和点

配合 wish-flow 与 wish-design 使用。只回答视觉问题：布局、风格、组件外观、并排比较、可点的静态原型。需求、范围、取舍、技术选型仍用场景卡和文字，不走这里。取自 superpowers 的 Visual Companion 思路，用零依赖 Node 服务实现。

## 什么时候用

每题单独判断：这件事让用户「看见」是不是比「读到」更好？

- 用：界面草图、布局、导航结构、并排风格对比、设计打磨、流程图或状态图。
- 不用：需求范围、概念 A/B/C、优缺点清单、接口或数据建模。关于 UI 的问题不自动是视觉问题——「你要哪种向导」是概念题，「哪种向导布局顺眼」才是视觉题。

先问一句愿不愿意看样稿（「这个可能给你看更直观，要我开个本地页面放几个样稿吗？」）。用户不想要就留在文字与截图，不再反复推销。

## 怎么开

1. 用后台命令启动（插件目录下的 lib/visual/server.cjs；插件通常在 ~/.dsh/plugins/dsh-wish 或 ~/.dsh/profiles/desktop/node_modules/dsh-wish）：
   node "<插件目录>/lib/visual/server.cjs" --project-dir "<当前项目目录>"
   它会在 stdout 打印一行 JSON：{ type:"server-started", port, url, screen_dir, state_dir, events_file }，同时写到 <项目>/.wish/visual/state/server-info。
2. 把完整 url（带 ?key= 会话密钥）原样给用户，不要去掉查询串，不要发裸端口。密钥同时管页面和写入接口。
3. 记下 screen_dir、state_dir、events_file；后面的画面都写进 screen_dir，不要手写进 state_dir。

## 循环

1. 往 screen_dir 写一个新的 HTML 文件，文件名有意义且不复用：layout.html、layout-v2.html、style-b.html。用文件写入工具写，不要用 heredoc 往终端里灌。
2. 默认写片段，不写 <html>：服务会自动套上主题、标题栏和交互脚本。片段里可直接用这些类：
   - 选项：<div class="options"><div class="option" data-choice="a" tabindex="0" onclick="toggleSelect(this)"><div class="letter">A</div><div class="content"><h3>标题</h3><p>说明</p></div></div></div>；容器加 data-multiselect 可多选。选项和卡片支持 Tab 聚焦、Enter 或空格选择。
   - 卡片：<div class="cards"><div class="card" data-choice="x" tabindex="0" onclick="toggleSelect(this)"><div class="card-image">…样稿…</div><div class="card-body"><h3>名字</h3><p>说明</p></div></div></div>。
   - 容器：.mockup > .mockup-header + .mockup-body；.split 并排；.pros-cons > .pros + .cons；线框积木 .mock-nav、.mock-sidebar、.mock-content、.mock-button、.mock-input、.placeholder。
   - 文字：h2 页标题、h3 小节、.subtitle、.section、.label。要完全控制页面时才写完整 HTML 文档。
3. 写完后告诉用户：链接、这页展示的是什么、请他看完在对话里回一句（也可以直接点选）。然后结束这一轮，等用户回应。
4. 用户回应后读 events_file（每行一个 JSON：type、choice、text、timestamp）。终端里的原话是主要反馈，events 是结构化的点选记录；最后一次 choice 通常是最终选择，点选路径能看出犹豫。文件不存在或为空表示用户没点，只看文字。
5. 反馈要改就写新版本文件（layout-v2.html），不要覆盖旧文件；服务自动显示最新一张，并把新画面的 events 清空。
6. 下一步回到文字讨论时，推一张 waiting.html（居中一句「继续在对话里聊…」），别让用户盯着已经结束的选择。

## 守则

- 每屏 2–4 个选项，直接回答用户此刻要定的那一个视觉问题；页面里写清问的是什么，不要只写「选一个」。
- 用真实或接近真实的内容与数据，少用占位符；草图保真度跟着问题走：布局题用线框，风格题才打磨细节。
- 不替用户选：给并排对比和你的推荐理由，最终选择权在用户。
- 密钥只给本机用户；不要把带 key 的链接发到外部。用完告诉用户可以在对话里说停；停止时结束这个后台进程即可（或等空闲超时自动退出，默认 4 小时）。
- 画面文件放在 .wish/visual 下，属于过程件；交付前按 wish-flow 的现场清点处理，别提交进仓库。
- 视觉伴侣只是把方向稿给用户看和点的渠道；定下来的方向仍用 wish { action:"design", id, ... } 写进愿望单，选方向不等于开工授权。
