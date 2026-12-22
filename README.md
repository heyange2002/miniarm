# MiniArm

MiniArm 是一个桌面机械臂项目，包含可 3D 打印的底座与控制仓、供电及线束设计、ESP32 控制固件、浏览器控制台和 MuJoCo 仿真模型。

当前版本由 **MiniArm V3S 硬件套件**和 **MiniArm Studio 0.1.0** 组成，支持从结构装配、关节运动仿真到手柄遥控、动作示教与串口调试的开发流程。

> **开发状态**：V3S 硬件目前处于断电试装阶段，Studio 处于台架开发阶段。已完成模型检查、固件编译及部分软件测试，尚未完成实机联调、电气和负载验证。

## 项目组成

| 模块 | 内容 | 使用文档 |
| --- | --- | --- |
| [MiniArm V3S Kit](MiniArm_V3S_Kit/) | 3D 打印件、三维装配模型、电气选型、采购清单及走线资料 | [硬件套件说明](MiniArm_V3S_Kit/README.txt) |
| [MiniArm Studio](MiniArm_Studio/) | 浏览器数字孪生、ESP32 固件、蓝牙手柄遥控、动作编程及 MuJoCo 仿真 | [Studio 使用指南](MiniArm_Studio/README.md) |

## 硬件设计

- 底座及控制仓外形为 340 × 340 × 90 mm，V3S 采用 H2 单层电源仓设计。
- 主控为 ESP32-DevKitC-32E，通过总线适配器连接 6 台飞特 STS3215-C018 舵机。
- 机械臂由 J1 底座回转、J2 肩、J3 肘、J4 腕俯仰、J5 腕旋转及 J6 联动夹爪组成。
- 提供桌面直流适配器和成品电池包两种供电设计方案，择一使用。
- 提供合拢与爆炸三维模型，以及用于底座和控制仓的 STL、3MF 打印文件。臂部沿用原结构设计，当前套件未包含臂部打印文件。

![MiniArm V3S 底板安装定位图](MiniArm_V3S_Kit/MiniArm_V3S_Mount.png)

### 硬件资料

| 文件 | 用途 |
| --- | --- |
| [MiniArm_V3S.html](MiniArm_V3S_Kit/MiniArm_V3S.html) | 交互式装配视图、爆炸图、固定结构及整机走线 |
| [合拢 GLB](MiniArm_V3S_Kit/MiniArm_V3S.glb) / [爆炸 GLB](MiniArm_V3S_Kit/MiniArm_V3S_Exploded.glb) | 三维模型参考 |
| [STL](MiniArm_V3S_Kit/STL/) / [3MF](MiniArm_V3S_Kit/3MF/) | 底座及控制仓打印文件，任选一套 |
| [BOM](MiniArm_V3S_Kit/MiniArm_V3S_BOM.csv) | 器件型号、数量及采购验收要求 |
| [Harness](MiniArm_V3S_Kit/MiniArm_V3S_Harness.csv) / [Routes](MiniArm_V3S_Kit/MiniArm_V3S_Routes.csv) | 线束清单及走线路径 |
| [Holes](MiniArm_V3S_Kit/MiniArm_V3S_Holes.csv) | 底板精确孔位及固定槽 |
| [Changes](MiniArm_V3S_Kit/MiniArm_V3S_Changes.csv) | 电气方案变更记录 |

## MiniArm Studio

Studio 将浏览器控制台、ESP32 控制器和 MuJoCo 模型统一到同一套 J1–J6 关节定义。

- **数字孪生**：浏览器内离线三维仿真，支持关节点动、轨迹显示和末端位置计算。
- **动作编程**：记录关节姿态、编排运动和等待指令，保存为 `.arm` 文件并回放。
- **手柄遥控**：基于 Bluepad32 的蓝牙直连，支持在板端处理摇杆、控制权、限速和失联保护。
- **串口控制与监看**：通过 USB 串口读取舵机反馈、执行标定、显示实时曲线及导出日志。
- **MuJoCo 仿真**：独立回放 `.arm` 程序，检查关节角度和工具参考点（TCP）轨迹。

## 快速开始

### 1. 获取项目

```bash
git clone https://github.com/heyange2002/miniarm.git
cd miniarm
```

### 2. 查看结构与体验离线仿真

1. 使用桌面浏览器打开本地的 [MiniArm_V3S.html](MiniArm_V3S_Kit/MiniArm_V3S.html)，查看整机、爆炸图和底板固定结构。
2. 使用桌面 Chrome 或 Edge 打开本地的 [MiniArm_Studio.html](MiniArm_Studio/MiniArm_Studio.html)。
3. 点击「运行仿真示例」，体验关节控制、轨迹观察和动作编程。此流程无需连接机械臂。

### 3. 运行 MuJoCo 仿真

在已安装 Python 的环境中执行：

```bash
cd MiniArm_Studio
python -m pip install -r simulation/requirements.txt
python simulation/replay.py --out report.json
```

打开交互式仿真窗口：

```bash
python simulation/replay.py demo.arm --view --speed 0.7
```

macOS 使用 `mjpython` 启动交互窗口。示例程序见 [demo.arm](MiniArm_Studio/demo.arm)。

### 4. 开发 ESP32 固件

固件入口为 [MiniArm.ino](MiniArm_Studio/firmware/MiniArm/MiniArm.ino)，使用 Arduino ESP32 和 Bluepad32 开发环境。默认 `MA_MOTION=0`，仅进行监看、标定及手柄配对，不发送舵机位置指令。

开发板包安装、串口接线、编译、配对及实机标定步骤见 [Studio 使用指南](MiniArm_Studio/README.md)。串口指令和反馈字段见 [通信协议](MiniArm_Studio/firmware/PROTOCOL.md)。

## 目录结构

```text
miniarm/
├── MiniArm_V3S_Kit/           # V3S 硬件设计与装配资料
│   ├── STL/                  # STL 打印模型
│   ├── 3MF/                  # 3MF 逐盘打印模型
│   ├── MiniArm_V3S.html        # 交互式装配说明
│   └── README.txt            # 打印、装配及验证说明
├── MiniArm_Studio/            # 控制与仿真软件
│   ├── MiniArm_Studio.html     # 独立离线控制台
│   ├── console/              # 浏览器控制台源码
│   ├── firmware/             # ESP32 固件及串口协议
│   ├── simulation/           # MuJoCo 模型与回放脚本
│   ├── tests/                # 测试源码与验证记录
│   ├── make_console.py        # 控制台生成脚本
│   ├── demo.arm              # 示例动作程序
│   └── README.md             # 软件使用指南
├── LICENSE
└── README.md
```

## 验证状态

- 硬件套件已检查 23 种 STL、逐盘 3MF 和底板孔槽。
- 固件监看版与运动版均有交叉编译记录，并通过替身控制器测试。
- 浏览器已使用虚拟串口进行测试，MuJoCo 已完成示例回放和姿态对比。
- 实机试装、真实蓝牙配对、总线时序、负载、碰撞、温升、绝缘及电气保护仍待验证。

测试命令及历史验证记录见 [Studio 测试说明](MiniArm_Studio/tests/README.md) 和 [tests 目录](MiniArm_Studio/tests/)。

**安全提示**：当前硬件仅供断电试装。应完成供电、绝缘、散热、线束、负载和独立硬件急停验证，并按 Studio 指南完成标定后，才开展实机运动测试。软件停止仅阻止后续轨迹指令，无法切断动力。

## 许可证

本仓库根目录采用 [Apache License 2.0](LICENSE)。随附的 Three.js 使用其自身的 [许可证](MiniArm_Studio/console/THREE-LICENSE.txt)，其他第三方依赖遵循各自的许可条款。
