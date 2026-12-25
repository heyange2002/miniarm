# MiniArm Final

MiniArm Final 将 H2 底仓、ESP32 控制仓、后置肩座、长臂和腕端快拆合并为一套桌面机械臂设计。大臂 220 mm，小臂 240 mm，肩轴离桌 266 mm。J6 夹爪可整体侧滑拆下，腕部保留在小臂上。

**[打开整机装配图](MiniArm_Final/MiniArm_Final.html) · [整机 BOM](MiniArm_Final/MiniArm_Final_BOM.csv) · [运动控制台](MiniArm_Studio/MiniArm_Studio.html) · [专项仿真](MiniArm_V4/MiniArm_V4.html)**

当前交付用于断电试配和软件仿真。整机承载、稳固性、线束动态净空、供电保护、温升、绝缘和制动距离均需实物验证。串口模式保留原 V3S 兼容台架。

![MiniArm Final 整机装配](MiniArm_Final/Assembly.png)

## 统一交付

| 资料 | 文件 |
| --- | --- |
| 整机套件 | [装配与试配说明](MiniArm_Final/README.md) · [合拢 GLB](MiniArm_Final/MiniArm_Final.glb) · [爆炸 GLB](MiniArm_Final/MiniArm_Final_Exploded.glb) |
| 结构试配 | [用量表](MiniArm_Final/MiniArm_Final_Prints.csv) · [STL](MiniArm_Final/STL/) · [3MF](MiniArm_Final/3MF/) |
| 电气和底仓 | [线束](MiniArm_Final/MiniArm_Final_Harness.csv) · [路径](MiniArm_Final/MiniArm_Final_Routes.csv) · [孔位](MiniArm_Final/MiniArm_Final_Holes.csv) · [定位图](MiniArm_Final/MiniArm_Final_Mount.png) |
| 仿真 | [整臂 XML](MiniArm_Studio/simulation/MiniArm_Final.xml) · [肩部扫描和夹爪接触测试](MiniArm_V4/README.md) · [Studio 指南](MiniArm_Studio/README.md) |

MiniArm_Final 是备料和装配入口。MiniArm_V4 存放几何生成器与专项仿真，MiniArm_V3S_Kit 保留原始数据及旧版兼容资料。备料只需使用整机 BOM。更新几何后按 [整机套件说明](MiniArm_Final/README.md#仿真和复核) 重新生成全部交付。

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

1. 使用桌面浏览器打开本地的 [MiniArm_Final.html](MiniArm_Final/MiniArm_Final.html)，查看整机、爆炸图和底板固定结构。
2. 使用桌面 Chrome 或 Edge 打开本地的 [MiniArm_Studio.html](MiniArm_Studio/MiniArm_Studio.html)。
3. 点击「播放桌面抓取」或「腕端快拆」，体验关节控制、轨迹观察和动作编程。此流程无需连接机械臂。

### 3. 运行 MuJoCo 仿真

在已安装 Python 的环境中执行以下命令。

```bash
cd MiniArm_Studio
python -m pip install -r simulation/requirements.txt
python simulation/replay.py --out report.json
```

打开交互式仿真窗口可使用以下命令。

```bash
python simulation/replay.py demo.arm --view --speed 0.7
```

macOS 使用 `mjpython` 启动交互窗口。示例程序见 [demo.arm](MiniArm_Studio/demo.arm)。

### 4. 开发 ESP32 固件

现有串口固件和实机标定仅支持 V3S 旧台架。Final 使用本地仿真，不要把短臂的标定和围栏用于长臂。固件入口为 [MiniArm.ino](MiniArm_Studio/firmware/MiniArm/MiniArm.ino)，使用 Arduino ESP32 和 Bluepad32 开发环境。默认 `MA_MOTION=0`，仅进行监看、标定及手柄配对，不发送舵机位置指令。

开发板包安装、串口接线、编译、配对及实机标定步骤见 [Studio 使用指南](MiniArm_Studio/README.md)。串口指令和反馈字段见 [通信协议](MiniArm_Studio/firmware/PROTOCOL.md)。

## 验证范围

已回读两份整机 GLB、49 种 STL 和对应 3MF，核对装配网页与 BOM、线束清单。两种试片不装入整机。桌面抓取采用 20 mm、10 g 的方块，中心距底座外沿 200 mm，回放结束时离桌 49.91 mm。该结果限于指定摩擦条件和夹爪接触模型。

[可复查测试](MiniArm_Studio/tests/README.md) 包括仿真姿态对照、虚拟串口和控制器替身测试，未进行实机联调。

## 许可证

本仓库根目录采用 [Apache License 2.0](LICENSE)。随附的 Three.js 使用其自身的 [许可证](MiniArm_Studio/console/THREE-LICENSE.txt)，其他第三方依赖遵循各自的许可条款。
