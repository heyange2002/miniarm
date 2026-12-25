#pragma once
struct Prop {uint8_t btaddr[6]={1,2,3,4,5,6};};
struct FakePad {
 bool l=false,r=false,stop=false,reset=false,active=true;
 int x=0,ry=0;
 bool isGamepad(){return true;}
 bool isConnected(){return active;}
 Prop getProperties(){return {};}
 bool l1(){return l;}bool r1(){return r;}bool b(){return stop;}
 bool miscStart(){return reset;}bool miscSelect(){return reset;}
 int axisX(){return x;}int axisY(){return 0;}int axisRX(){return 0;}int axisRY(){return ry;}int dpad(){return 0;}
 bool hasData(){return true;}void disconnect(){active=false;}
};
using ControllerPtr=FakePad*;
struct BT {
 bool fresh=true;
 void setup(void (*)(ControllerPtr),void (*)(ControllerPtr)){}
 void enableNewBluetoothConnections(bool){}
 void enableVirtualDevice(bool){}
 void forgetBluetoothKeys(){}
 bool update(){return fresh;}
}BP32;
