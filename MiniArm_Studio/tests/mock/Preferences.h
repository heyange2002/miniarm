#pragma once
struct Preferences {
 void begin(const char*,bool){}
 bool remove(const char*){return true;}
 unsigned getBytesLength(const char*){return 0;}
 int getBytes(const char*,void*,int){return 0;}
 int putBytes(const char*,void*,int n){return n;}
};
