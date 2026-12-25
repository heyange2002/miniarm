# 可复查测试

以下命令在解压目录运行。C++ 测试不连接硬件，浏览器测试用替身取代系统串口。

```sh
python -m pip install -r simulation/requirements.txt
python simulation/replay.py --out tests/final.json
python simulation/replay.py --legacy-v3s --out tests/mujoco.json
python -m pip install playwright
python -m playwright install chromium
python tests/browser.py
g++ -std=c++17 -I tests/mock -DMA_MOTION=0 tests/controller.cpp -o monitor_test
./monitor_test
g++ -std=c++17 -I tests/mock -DMA_MOTION=1 tests/controller.cpp -o motion_test
./motion_test
```

合并版整臂在 MuJoCo 3.3.7 下复测。旧版台架记录使用 MuJoCo 4.2.0、Three.js r160、ESP32 + Bluepad32 板包索引 4.1.0、Arduino CLI 与 Xtensa GCC 8.4.0。主控两种构建均使用经典 ESP32、4 MB Huge APP。针对测试目录中的替身，只验证逻辑和数据封装。未验证无线硬件、串口收发器、物理时序、扭矩以及安全停止距离。
