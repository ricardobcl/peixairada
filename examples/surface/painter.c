// A program whose picture the board's window shows (surfaceIn, API 11): the least of one, in C.
//   cc -O2 painter.c -o painter -framework IOSurface -framework CoreFoundation
// Two lines on its stdin, as the plugin's page was told them: the name, the word. Two halves, one of each colour, and the
// two change places at a press; each event is a line on its stdout. It ends with its place, or with its stdin.
#include "../../mac/Sources/Surface.h" // a plugin has a copy of its own beside it
#include <CoreFoundation/CoreFoundation.h>
#include <pthread.h>
#include <stdio.h>
#include <stdlib.h>

enum { WIDE = 300, HIGH = 600 };

static IOSurfaceRef make(void) {
  int wide = WIDE, high = HIGH, bytes = 4, format = 'BGRA';
  CFStringRef names[] = {kIOSurfaceWidth, kIOSurfaceHeight, kIOSurfaceBytesPerElement, kIOSurfacePixelFormat};
  int *values[] = {&wide, &high, &bytes, &format};
  CFMutableDictionaryRef want = CFDictionaryCreateMutable(NULL, 0, &kCFTypeDictionaryKeyCallBacks, &kCFTypeDictionaryValueCallBacks);
  for (int at = 0; at < 4; at++) {
    CFNumberRef number = CFNumberCreate(NULL, kCFNumberIntType, values[at]);
    CFDictionarySetValue(want, names[at], number);
    CFRelease(number);
  }
  IOSurfaceRef made = IOSurfaceCreate(want);
  CFRelease(want);
  return made;
}

static void paint(IOSurfaceRef surface, bool turned) {
  uint32_t upper = turned ? 0xff0000ff : 0xffff0000, lower = turned ? 0xffff0000 : 0xff0000ff; // blue and red, as ARGB
  IOSurfaceLock(surface, 0, NULL);
  char *base = IOSurfaceGetBaseAddress(surface);
  size_t row = IOSurfaceGetBytesPerRow(surface);
  for (int y = 0; y < HIGH; y++)
    for (int x = 0; x < WIDE; x++) ((uint32_t *)(base + (size_t)y * row))[x] = y < HIGH / 2 ? upper : lower;
  IOSurfaceUnlock(surface, 0, NULL);
}

static void *ends(void *unused) {
  while (getchar() != EOF) {}
  exit(0);
  return unused;
}

int main(void) {
  char name[128], word[40];
  if (scanf("%127s %39s", name, word) != 2) return 2;
  setvbuf(stdout, NULL, _IOLBF, 0);

  mach_port_t app = peix_join(name), events = peix_port();
  IOSurfaceRef surface = make();
  bool turned = false;

  paint(surface, turned);
  if (app == MACH_PORT_NULL || !peix_give(app, surface, events, word)) return fputs("the app is not there\n", stderr), 1;

  pthread_t reader;
  pthread_create(&reader, NULL, ends, NULL);

  for (peix_event_t event; peix_hear(events, &event);) {
    printf("%u %.3f %.3f %u %.3f %.3f %s\n", event.kind, event.x, event.y, event.phase, event.dx, event.dy, event.text);
    if (event.kind == PEIX_END) return 0;
    if (event.kind != PEIX_DOWN) continue;
    paint(surface, turned = !turned);
    if (!peix_changed(app)) return 0;
  }
  return 0;
}
