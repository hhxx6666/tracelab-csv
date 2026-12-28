# TraceLab · 实验数据对比器

拖入两份 CSV，按同一个触发事件对齐实验记录，找出超差时段并导出可离线打开的 HTML 报告。CSV 由浏览器读取和计算。

[English](README.md) · **[打开在线演示](https://hhxx6666.github.io/tracelab-csv/)** · [变更记录](CHANGELOG.md) · [MIT](LICENSE)

![电机样例对齐到启动指令后，超差区间被标红](docs/screenshot.png)

## 30 秒首发演示

1. 点击 **载入电机样例**（或点击 **载入 Tektronix 实测样例** 在浏览器一键对比真实示波器上升沿；顶部 **EN / 中文** 按钮可随时切换界面与导出报告语言，也支持 `?lang=en`）。电机样例中，基准记录与新版记录分别在原始时间 **1.2125 s** 和 **1.860 s** 穿越启动指令阈值，图表把两次启动时刻都移到 **t = 0**。
2. 保持绝对容差 **±50 rpm**。新版转速在启动后短时过冲，对齐后的约 **0.583–1.366 s** 标为红色。区间持续 **0.782 s**，最大偏差约为 **+167.0 rpm**。
3. 点击 **导出 HTML 报告** 下载一份包含两张图、超差区间和输入参数的报告。将下载文件复制到另一台电脑也能直接打开。
4. 把 [基准样例 CSV](samples/motor-baseline.csv) 和 [新版样例 CSV](samples/motor-v2.csv) 分别拖到 A、B，可走一遍实际导入流程。填入容差 **50**，然后换成自己的记录。

两份样例为确定性生成的模拟数据。基准每 25 ms 采样一次，新版每 20 ms 采样一次。

TraceLab 和 RailTrace 提供同一组 Tektronix 实测上升沿样例，可核对 CSV 导入参数、预期结果和离线报告。 [实测波形样例](samples/tektronix-mdo3024/README.md)

TraceLab CSV 也原生承接 [WeakGrid-GFM Lab](https://github.com/hhxx6666/weak-grid-lab) 导出的 500 Hz `GFM`（基准）与 `GFL`（待测）配对时域 CSV（10 kHz 求解器默认每 20 步记录一次），拖入后自动识别 `time_s` 时间列与 `trigger_event` 触发沿，无需手动列映射。

## CSV 格式和触发设置

使用 UTF-8 CSV，表头列名必须唯一。支持逗号、分号和制表符分隔，以及带引号的字段。

```csv
time_s,start_cmd,speed_rpm
0.000,0,0
0.025,0,0
0.050,1,105
0.075,1,284
```

- 两份文件可以使用不同列名，时间单位支持**秒（`s`）、毫秒（`ms`）、微秒（`us`）和纳秒（`ns`）**。时间列必须严格递增，所选列须为有限数值。两条信号应使用相同的测量单位。每个文件最大 10 MiB。
- 拖入 **Tektronix MDO/MSO**、**Keysight / Agilent InfiniiVision**、**Rigol DS/MSO** 或 **Saleae Logic 2** 导出的 CSV 时，会自动识别仪器预设并填入前置行、数据单位行与电压单位；也可在「列映射与触发参数」中手动切换预设。
- 设备在表头前写入元数据或在表头后紧接单位行时，可在「列映射与触发参数」中分别手动设置 A、B 的**跳过前置行**与**跳过数据行**，默认均为 0，且均会写入导出的离线 HTML 报告。
- 在 **列映射与触发参数** 内选择两个文件的时间、触发与信号列。上升沿从阈值下方穿越到阈值或以上，下降沿反之。触发时间在线性插值后确定。可选第几次穿越，也可以任选 **首个采样点** 对齐。
- 相邻采样点的间隔超过「最大采样间隔」时标记为缺口。留空时两份记录分别使用各自中位间隔的五倍，间隔数量为偶数时取中间较小的一项。稀疏或刻意不等间隔的记录可手动填写上限。所选触发沿跨缺口时，需要更换对齐方式或检查间隔设置。
- 两条曲线遇到任一记录的缺口时断线。离线报告列出每份记录的缺口及可比较时长，两份记录重合的缺口只扣除一次。带符号偏差为 **新版 B − 基准 A**。超差边界仅在两份记录都有采样支持的时段内做线性插值，较小的时间值可以科学计数法显示。
- 偏差始终连续超出同一容差边界时，相邻采样间的区间合并。回到边界、偏差反向或出现采样缺口时，超差区间结束。
- 时间加权 RMSE 对插值曲线的偏差平方积分，除以可比较时长后取平方根。缺口不计入误差或时长，在同一直线段上插入更多采样点不会改变结果。

## 本地运行与部署

下载仓库并在现代浏览器里打开 `index.html`。应用由原生 HTML、CSS 和 JavaScript 编写，图表使用 Canvas。无需安装依赖或运行构建。

在自己的 GitHub 仓库中，进入 **Settings → Pages**，从 **Deploy from a branch** 发布 **main / (root)**。详见 [GitHub Pages 文档](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)。

## 测试

`assets/compare.js` 同时以 CommonJS 导出，可以直接在 Node.js 22 或更新版本上测试，无需安装依赖：

```sh
npm run lint
node --test
```

用例覆盖 CSV 解析、列推断、触发对齐、容差边界与超差区间的切分合并，并锁定上面那组演示数字。

## 许可

TraceLab 代码采用 [MIT 许可证](LICENSE)。两份 Tektronix 实测 CSV 摘录采用 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。 [数据署名](samples/tektronix-mdo3024/README.md#data-provenance)
