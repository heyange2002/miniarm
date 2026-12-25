# MiniArm Final 整机套件

打开 [整机装配与接线](MiniArm_Final.html)，从「整机」切换至「整机爆炸」可按关节查看组件。「底板固定」保留了 H2 机仓的局部剖视和固定孔位。点击「线束」可查看参考姿态的线路。模型供断电试装，未完成实物承载、电气或制动验证。

[H2 电源仓电路接线图](MiniArm_Final_H2_Wiring.svg) · [A3 打印版](MiniArm_Final_H2_Wiring.pdf) · [高清图片](MiniArm_Final_H2_Wiring.png)

图中 N 号对应[路径表](MiniArm_Final_Routes.csv)的供电与启停线段。N013–N031 为舵机信号和主控连接，另见[线束表](MiniArm_Final_Harness.csv)。图纸用于断电核线，FC 规格、D0 脚位、K0 合闸能力和 [BR1–3 模块](https://www.pololu.com/product/3778)的标定仍需确认。

[PS1 桌面供电整机接线图](MiniArm_Final_PS1_Wiring.svg) · [A2 打印版](MiniArm_Final_PS1_Wiring.pdf) · [高清图片](MiniArm_Final_PS1_Wiring.png)

PS1 图覆盖交流插座、封闭适配器、H1–H4、主控和六台舵机，使用路径表中 81 个非电池线号。U2 逻辑地按线束表接入 XU1.2，路径表未单列这条短接线。

**制线前核对 U2 串口。** 旧表及交互图中 N028、N030 的 U2 端与[微雪 25514 接线说明](https://docs.waveshare.com/Bus_Servo_Adapter_A/Product-Wiring-Example)冲突。新图按该板 A 位丝印绘制，XU1.3 将 GPIO17 TX 接到 U2 TX，XU1.4 将 GPIO16 RX 接到 U2 RX。实物版次、跳帽、逻辑电平与腔号确认前请勿制线。U1 引脚及供电方式见[乐鑫 DevKitC V4 说明](https://docs.espressif.com/projects/esp-dev-kits/en/latest/esp32/esp32-devkitc/user_guide.html)。

![MiniArm Final 整机爆炸示意](Exploded.png)

## 设计基准

| 部位 | 合并版设计 |
| --- | --- |
| H2 电源仓及控制仓 | 340 × 340 × 90 mm 外壳，保留分体底座和控制仓安装接口 |
| J1 / J2 | 肩轴离桌 266 mm，J2 后置，左右侧板根部各外移 2 mm |
| J3 / J4 | 肩肘距 220 mm，肘腕距 240 mm |
| J5 / J6 | 15 mm 腕端快拆，QC01 固定在 J5 舵盘，QC02 随 J6 和双指拆下 |
| 工具参考点 | 腕轴局部坐标 (28, 0, −192) mm，桌面为 Z = 0 |
| 桌面抓取 | 20 mm 方块中心位于 (−370, 0, 10) mm，距底座直边 200 mm |

[合拢 GLB](MiniArm_Final.glb) 与 [爆炸 GLB](MiniArm_Final_Exploded.glb) 使用米和 glTF 的 Y 向上坐标，原点在桌面底座中心。合拢文件展示电池布局及相关走线，爆炸文件略去线束。装配网页可在电池与桌面适配器布局间切换。爆炸位移只用于识别零件。底板孔槽沿用原安装图坐标，查看 [安装图](MiniArm_Final_Mount.png) 和 [孔槽表](MiniArm_Final_Holes.csv)。

## 备料与试配

1. 以 [整机 BOM](MiniArm_Final_BOM.csv) 为准。H2 汇总项、线组内含项和原有成品附件应避免重复采购。电池与桌面供电按方案择一。电气候选和端口要求沿用 H2 设计，尚未按实物复核。主要结构调整见 [变更表](MiniArm_Final_Changes.csv)。
2. 按 [试配清单](MiniArm_Final_Prints.csv) 选择 [STL 单件](STL/) 或 [3MF 逐盘](3MF/)，单位 mm。P00、P18 是测试片。底仓 31 件、A01–A24 共 24 件、QC01 与 QC02 各一件。3MF 已按数量放置，未设切片工艺。长臂件以对角方向放置。打印前确认工作区、支撑、孔补偿和材料。轴、轴承、传动件和紧固件按机械采购项另核，试配件不能据此认定可承载。
3. 底仓延续 [H2 断电装配说明](../MiniArm_V3S_Kit/README.txt) 的装配检查步骤。按 A04 后置方向安装肩座，使用新主轴及调整垫，检查传动带与左右侧板。旧短臂、旧法兰、旧转接座不装入合并版。
4. 参考 [快拆结构及尺寸](../MiniArm_V4/README.md#腕端快拆)。QC03 为 4 颗低头螺钉，QC04 为 1 套带定位珠横销。卸载、断电并托住夹爪后，先拔 P6，再退出横销，沿滑轨移出夹爪。J4、J5 与腕座保留。重新锁定后检查止挡、定位珠及线束余量。
5. 对照 [线束表](MiniArm_Final_Harness.csv) 与 [83 段路径](MiniArm_Final_Routes.csv) 核号。J2–J6 电源与信号路径已按新位置重排。长度来自静态中心线，未验证动态弯折、夹线、线间干涉或连接器拆装空间，不能作为裁线尺寸。

## 仿真和复核

- [Studio](../MiniArm_Studio/MiniArm_Studio.html) 默认进入 Final 整机仿真。串口仍仅支持旧 V3S 台架，不可用旧固件的关节标定和短臂围栏控制长臂。
- [肩部扫描、快拆及抓取](../MiniArm_V4/MiniArm_V4.html) 提供专项回放。接触验证使用竖直滑台和双指模型，未模拟整机负载和挠度。
- [整臂 MuJoCo 文件](../MiniArm_Studio/simulation/MiniArm_Final.xml) 内嵌几何，用于运动和 TCP 对照。仿真省略活动线束，使用估计惯量和重力补偿。
- 生成入口为 [build.py](../MiniArm_V4/build.py)。在 MiniArm_V4 下安装 requirements.txt 后执行 `python build.py`，再执行 `python check_kit.py`。生成器读取 V3S 原始几何、装配数据、孔位和底仓打印件，应保留来源目录。
