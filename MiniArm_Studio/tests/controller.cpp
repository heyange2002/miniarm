#include "../firmware/MiniArm/Bench.h"
void command(std::string a){serialCmd(&a[0]);}
void advance(int n){while(n--){clockms+=25;benchLoop();}}
int main(){
 benchSetup();advance(2);assert(!cal&&allOk()&&Serial2.writes==0);
 command("CLAIM");assert(owner==IDLE);
 std::string c="CAL";for(int i=0;i<6;i++)c+=" 2048 1 -120 120";
 command(c);assert(cal);
 for(int j=0;j<6;j++)for(int i=-120;i<=120;i++)assert(abs(decode(cfg,j,encode(cfg,j,i))-i)<=1);
 assert(dz(83)==0&&dz(-512)==-1&&dz(512)==1);
 auto wrong=cfg;wrong.zero[1]=90;assert(!valid(wrong));
 assert(timeout(PC,21,UINT32_MAX-400u,0));
 FakePad controller;
 command("PAIR");connected(&controller);advance(2);assert(!paired);
 command("BIND");assert(paired);controller.l=controller.r=true;advance(64);
 if(!MA_MOTION){command("CLAIM");advance(3);assert(Serial2.writes==0&&owner==IDLE);puts("monitor-only: no motion packets PASS");return 0;}
 assert(owner==PAD&&needRelease);controller.l=controller.r=false;advance(2);
 controller.l=true;advance(1);controller.x=512;advance(8);
 assert(cmd[0]>0&&Serial2.writes>0);
 command("CLAIM");assert(owner==PAD);command("G 50 50 50 50 50 50");assert(goal[1]==0);
 controller.l=false;advance(1);float stopped=cmd[0];advance(4);assert(cmd[0]==stopped);
 BP32.fresh=false;advance(10);assert(owner==STOPPED);int writes=Serial2.writes;
 advance(4);assert(Serial2.writes==writes);
 BP32.fresh=true;controller.x=0;controller.reset=true;advance(81);assert(owner==IDLE);controller.reset=false;
 command("CLAIM");assert(owner==PC);command("G 10 10 -5 7 8 1");advance(2);assert(cmd[0]>0&&cmd[0]<10);
 command("G 3000 0 0 0 0 0");assert(owner==STOPPED);
 command("RESET");command("CLAIM");advance(13);assert(owner==STOPPED);
 command("RESET");command("CLAIM");Serial2.bad=true;advance(1);assert(owner==STOPPED&&!allOk());
 Serial2.bad=false;advance(2);command("RESET");command("CLAIM");Serial2.hot=true;advance(2);assert(owner==STOPPED);
 Serial2.hot=false;advance(2);command("RESET");command("CLAIM");controller.stop=true;advance(1);assert(owner==STOPPED);
 controller.stop=false;advance(1);command("RESET");controller.l=controller.r=true;advance(64);assert(owner==PAD);disconnected(&controller);assert(owner==STOPPED);
 puts("calibration, packet checksums, pad-only motion, ownership, LB release, reset, limit, heartbeat, bad packets, temperature, B stop, disconnect PASS");
}
