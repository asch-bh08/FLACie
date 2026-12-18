// Loads the iPod engine (libipodsync.so) and sends it one JSON request from a file; prints the reply.
#include <dlfcn.h>
#include <stdio.h>
#include <stdlib.h>
typedef char* (*call_t)(const char*, int, int*);
typedef void (*free_t)(void*);
int main(int argc, char** argv) {
  if (argc < 3) { fprintf(stderr, "usage: call <lib.so> <request.json>\n"); return 2; }
  void* h = dlopen(argv[1], RTLD_NOW); if (!h) { fprintf(stderr, "dlopen: %s\n", dlerror()); return 3; }
  call_t call = (call_t)dlsym(h, "ipodsync_call"); free_t fr = (free_t)dlsym(h, "ipodsync_free");
  if (!call) { fprintf(stderr, "no ipodsync_call\n"); return 4; }
  FILE* f = fopen(argv[2], "rb"); if (!f) { perror("request"); return 5; }
  fseek(f, 0, SEEK_END); long n = ftell(f); fseek(f, 0, SEEK_SET); char* buf = malloc(n); fread(buf, 1, n, f); fclose(f);
  int outLen = 0; char* out = call(buf, (int)n, &outLen);
  if (!out) { fprintf(stderr, "engine returned null\n"); return 6; }
  fwrite(out, 1, outLen, stdout); printf("\n"); if (fr) fr(out); return 0;
}
